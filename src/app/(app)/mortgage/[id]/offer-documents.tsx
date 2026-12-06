"use client";

import { FileText, ImageIcon, Paperclip, Trash2 } from "lucide-react";
import { startTransition, useActionState, useRef, useState } from "react";
import { attachOfferDocument, deleteOfferDocument } from "@/actions/mortgage";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Button } from "@/components/ui/button";
import { useT } from "@/i18n/client";
import { DOCUMENT_SIZE_MAX, DOCUMENT_TYPES, OFFER_DOCUMENTS_MAX } from "@/lib/domain";
import { shortDate } from "@/lib/format";
import { DOCUMENT_ACCEPT, isImage } from "@/lib/offer-documents";

/** A file attached to the simulation, as the page lists it. */
export interface DocumentItem {
  id: number;
  name: string;
  type: string;
  size: number;
  /** The day it was attached (YYYY-MM-DD). */
  addedOn: string;
}

/** A print up to this size goes as it is; a larger one is made smaller first. */
const IMAGE_KEEP_MAX = 1.5 * 1024 * 1024;
/** The longest side of a print made smaller: still sharp for reading figures, Claude included. */
const IMAGE_SIDE_MAX = 2400;

/**
 * A print too large to keep as it is (or of a kind the app doesn't take, like an iPhone's HEIC,
 * when the browser can read it) becomes a JPEG at most IMAGE_SIDE_MAX px on its longest side.
 * When that can't be done or isn't smaller, the file goes as it is and the app says what's wrong.
 */
async function shrink(file: File): Promise<File> {
  const taken = (DOCUMENT_TYPES as readonly string[]).includes(file.type);
  if (!file.type.startsWith("image/") || (taken && file.size <= IMAGE_KEEP_MAX)) return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, IMAGE_SIDE_MAX / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    // JPEG has no transparency: white behind it, as a print is seen.
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.88));
    if (!blob || (taken && blob.size >= file.size)) return file;
    return new File([blob], `${file.name.replace(/\.[^.]+$/, "")}.jpg`, { type: "image/jpeg" });
  } catch {
    return file;
  }
}

/**
 * The files the simulation came from (the bank's PDF, prints): each opens in the browser and can be
 * deleted; "Anexar documento" adds one, up to OFFER_DOCUMENTS_MAX. They stay with the simulation so
 * a later chat with Claude can check it against them.
 */
export function OfferDocuments({ offerId, documents }: { offerId: number; documents: DocumentItem[] }) {
  const t = useT();
  const m = t.mortgage;
  const [state, attach, attaching] = useActionState(attachOfferDocument.bind(null, offerId), null);
  const [preparing, setPreparing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const busy = attaching || preparing;
  const full = documents.length >= OFFER_DOCUMENTS_MAX;
  const size = new Intl.NumberFormat(t.intl, { style: "unit", unit: "kilobyte", maximumFractionDigits: 0 });

  async function onPick(ev: React.ChangeEvent<HTMLInputElement>) {
    const file = ev.target.files?.[0];
    // The same file can be picked again after an error.
    ev.target.value = "";
    if (!file) return;
    setError(null);
    setPreparing(true);
    const ready = await shrink(file);
    setPreparing(false);
    // Too large never reaches the app: the request itself would be refused.
    if (ready.size > DOCUMENT_SIZE_MAX) {
      setError(t.validation.documentTooLarge(DOCUMENT_SIZE_MAX / 1024 / 1024));
      return;
    }
    const form = new FormData();
    form.set("file", ready);
    startTransition(() => attach(form));
  }

  const shown = error ?? state?.error;
  return (
    <div className="grid gap-3">
      {documents.length > 0 ? (
        <ul className="grid gap-1">
          {documents.map((d) => {
            const Icon = isImage(d.type) ? ImageIcon : FileText;
            return (
              <li key={d.id} className="flex items-center gap-2">
                {/* In a tab of its own: the installed app has no back button. */}
                <a
                  href={`/mortgage/${offerId}/documents/${d.id}`}
                  target="_blank"
                  rel="noopener"
                  className="focus-visible:ring-ring/50 hover:bg-surface-muted/40 -mx-2 flex min-h-11 min-w-0 flex-1 items-center gap-3 rounded-md px-2 py-1 outline-none focus-visible:ring-3"
                >
                  <Icon className="text-ink-muted size-5 shrink-0" aria-hidden />
                  <span className="grid min-w-0">
                    <span className="truncate font-medium">{d.name}</span>
                    <span className="text-ink-muted text-sm">
                      {[isImage(d.type) ? m.documentImage : m.documentPdf, size.format(Math.max(1, Math.round(d.size / 1024))), shortDate(t, d.addedOn)].join(" · ")}
                    </span>
                  </span>
                </a>
                <DeleteDocument offerId={offerId} id={d.id} name={d.name} />
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-ink-muted text-sm">{m.noDocuments}</p>
      )}

      {full ? (
        <p className="text-ink-muted text-sm">{t.validation.documentsTooMany(OFFER_DOCUMENTS_MAX)}</p>
      ) : (
        <div className="grid justify-items-start gap-1">
          <input ref={input} type="file" accept={DOCUMENT_ACCEPT} className="sr-only" tabIndex={-1} aria-hidden onChange={onPick} />
          <Button type="button" variant="outline" disabled={busy} onClick={() => input.current?.click()}>
            <Paperclip aria-hidden />
            {busy ? m.attaching : m.attachDocument}
          </Button>
          <p className="text-ink-muted text-sm">{m.attachHint(DOCUMENT_SIZE_MAX / 1024 / 1024)}</p>
        </div>
      )}
      {shown && (
        <p role="alert" className="text-negative text-sm">
          {shown}
        </p>
      )}
    </div>
  );
}

/** The bin next to a file, with confirmation. */
function DeleteDocument({ offerId, id, name }: { offerId: number; id: number; name: string }) {
  const t = useT();
  const m = t.mortgage;
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <ConfirmDialog
        title={m.deleteDocumentConfirm(name)}
        confirmText={m.deleteDocument}
        onConfirm={async () => {
          const r = await deleteOfferDocument(offerId, id);
          if (!r.ok) setError(r.message);
        }}
      >
        <Button type="button" variant="ghost" size="icon" className="text-negative shrink-0" aria-label={m.deleteDocumentLabel(name)}>
          <Trash2 aria-hidden />
        </Button>
      </ConfirmDialog>
      {error && (
        <p role="alert" className="text-negative text-sm">
          {error}
        </p>
      )}
    </>
  );
}
