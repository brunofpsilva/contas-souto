// The files a simulation came from (docs/credito-habitacao.md, section 8): what the app accepts
// and how it names them. Pure functions, tested; the upload is in src/actions/mortgage.ts.
import type { Messages } from "@/i18n/config";
import { DOCUMENT_NAME_MAX, DOCUMENT_SIZE_MAX, DOCUMENT_TYPES, type DocumentType } from "./domain";

/** Each kind's first bytes, and the extension its files get when the name has none. */
const SIGNATURES: { type: DocumentType; ext: string; test: (b: Uint8Array) => boolean }[] = [
  // "%PDF-": the standard lets it sit within the first 1024 bytes.
  { type: "application/pdf", ext: "pdf", test: (b) => indexOf(b.subarray(0, 1024), [0x25, 0x50, 0x44, 0x46, 0x2d]) >= 0 },
  { type: "image/png", ext: "png", test: (b) => starts(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) },
  { type: "image/jpeg", ext: "jpg", test: (b) => starts(b, [0xff, 0xd8, 0xff]) },
  // "RIFF", the size, "WEBP".
  { type: "image/webp", ext: "webp", test: (b) => starts(b, [0x52, 0x49, 0x46, 0x46]) && starts(b.subarray(8), [0x57, 0x45, 0x42, 0x50]) },
];

const starts = (b: Uint8Array, sig: number[]) => b.length >= sig.length && sig.every((x, i) => b[i] === x);

function indexOf(b: Uint8Array, sig: number[]): number {
  for (let i = 0; i + sig.length <= b.length; i++) if (sig.every((x, j) => b[i + j] === x)) return i;
  return -1;
}

/** The file's kind by its first bytes (never by its name or what the browser says); null when it isn't one the app takes. */
export function documentType(bytes: Uint8Array): DocumentType | null {
  return SIGNATURES.find((s) => s.test(bytes))?.type ?? null;
}

export const isImage = (type: string) => type.startsWith("image/");

/**
 * The name the file is kept under: without control or invisible characters, on one line, at most
 * DOCUMENT_NAME_MAX characters with its extension kept. Without one, "documento.pdf" and the like.
 */
export function documentName(name: string, type: DocumentType, fallback: string): string {
  const ext = SIGNATURES.find((s) => s.type === type)!.ext;
  const clean = name
    .replace(/[\u0000-\u001F\u007F-\u009F\p{Cf}]/gu, "")
    .replace(/[\\/]/g, "-")
    .replace(/\s+/g, " ")
    .trim();
  const named = clean && !/^\.+$/.test(clean) ? clean : `${fallback}.${ext}`;
  if (named.length <= DOCUMENT_NAME_MAX) return named;
  const dot = named.lastIndexOf(".");
  const tail = dot > 0 && named.length - dot <= 10 ? named.slice(dot) : "";
  return `${named.slice(0, DOCUMENT_NAME_MAX - tail.length - 1)}…${tail}`;
}

export type DocumentCheck = { ok: true; type: DocumentType } | { ok: false; error: string };

/** Whether a file can be attached: not empty, at most DOCUMENT_SIZE_MAX, a PDF or an image the app takes. */
export function checkDocument(bytes: Uint8Array, t: Messages): DocumentCheck {
  const v = t.validation;
  if (bytes.length === 0) return { ok: false, error: v.documentMissing };
  if (bytes.length > DOCUMENT_SIZE_MAX) return { ok: false, error: v.documentTooLarge(DOCUMENT_SIZE_MAX / 1024 / 1024) };
  const type = documentType(bytes);
  return type ? { ok: true, type } : { ok: false, error: v.documentType };
}

/** The kinds the file picker offers. */
export const DOCUMENT_ACCEPT = DOCUMENT_TYPES.join(",");

/**
 * How the file is served: in the browser (a PDF in its viewer, an image as it is) under its name.
 * The name goes as UTF-8 (filename*) and, for old browsers, without what isn't plain ASCII.
 */
export function documentHeaders(doc: { name: string; type: string; size: number }): Record<string, string> {
  const ascii = doc.name.replace(/[^\x20-\x7E]/g, "_").replace(/["\\]/g, "_");
  return {
    "Content-Type": doc.type,
    "Content-Length": String(doc.size),
    "Content-Disposition": `inline; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(doc.name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)}`,
    // A file never changes under its id; only whoever is signed in sees it.
    "Cache-Control": "private, max-age=86400, immutable",
  };
}
