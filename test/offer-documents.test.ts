import { describe, expect, test } from "vitest";
import { pt } from "@/i18n/pt";
import { DOCUMENT_NAME_MAX, DOCUMENT_SIZE_MAX, ORIGIN_MAX } from "@/lib/domain";
import { offerOrigin } from "@/lib/mortgage";
import { checkDocument, documentHeaders, documentName, documentType } from "@/lib/offer-documents";
import { groupByBank } from "@/lib/offer-ranking";
import { EMPTY_OFFER, originSuggestions, readOfferForm, validateOffer, type OfferValues } from "@/lib/offer-validation";

const bytes = (...parts: (number[] | string)[]) =>
  new Uint8Array(parts.flatMap((p) => (typeof p === "string" ? [...p].map((c) => c.charCodeAt(0)) : p)));

const PDF = bytes("%PDF-1.7\n%âãÏÓ\n1 0 obj");
const PNG = bytes([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], "IHDR");
const JPEG = bytes([0xff, 0xd8, 0xff, 0xe0], "JFIF");
const WEBP = bytes("RIFF", [0x24, 0, 0, 0], "WEBPVP8 ");

describe("a simulation's file", () => {
  test("is told by its first bytes: a PDF or a PNG, JPEG or WebP print", () => {
    expect(documentType(PDF)).toBe("application/pdf");
    expect(documentType(PNG)).toBe("image/png");
    expect(documentType(JPEG)).toBe("image/jpeg");
    expect(documentType(WEBP)).toBe("image/webp");
    // The standard lets a PDF's header come after some bytes.
    expect(documentType(bytes(" ".repeat(100), "%PDF-1.4"))).toBe("application/pdf");
  });

  test("anything else is refused, whatever its name says: HTML, SVG, a RIFF that isn't WebP, a header too far in", () => {
    expect(documentType(bytes("<!DOCTYPE html><script>alert(1)</script>"))).toBeNull();
    expect(documentType(bytes('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>'))).toBeNull();
    expect(documentType(bytes("RIFF", [0, 0, 0, 0], "WAVEfmt "))).toBeNull();
    expect(documentType(bytes(" ".repeat(1100), "%PDF-1.4"))).toBeNull();
    expect(documentType(new Uint8Array())).toBeNull();
  });

  test("an empty, too large or unknown file says why", () => {
    expect(checkDocument(new Uint8Array(), pt)).toEqual({ ok: false, error: pt.validation.documentMissing });
    const large = new Uint8Array(DOCUMENT_SIZE_MAX + 1);
    large.set(PDF);
    expect(checkDocument(large, pt)).toEqual({ ok: false, error: "O ficheiro tem de ter no máximo 4 MB." });
    expect(checkDocument(bytes("GIF89a"), pt)).toEqual({ ok: false, error: pt.validation.documentType });
    expect(checkDocument(PNG, pt)).toEqual({ ok: true, type: "image/png" });
  });

  test("keeps its name on one line, without what could hide in it, and short with its extension", () => {
    expect(documentName("FINE  Banco‮fdp.exe\n.pdf", "application/pdf", "documento")).toBe("FINE Bancofdp.exe.pdf");
    expect(documentName("../../etc/passwd", "image/png", "documento")).toBe("..-..-etc-passwd");
    expect(documentName("  ", "image/jpeg", "documento")).toBe("documento.jpg");
    expect(documentName("..", "application/pdf", "documento")).toBe("documento.pdf");
    const long = documentName(`${"Simulação ".repeat(20)}.pdf`, "application/pdf", "documento");
    expect(long).toHaveLength(DOCUMENT_NAME_MAX);
    expect(long.endsWith("….pdf")).toBe(true);
  });

  test("is shown in the browser under its name, with the kind it was told by", () => {
    const h = documentHeaders({ name: 'Simulação "BPI" (1).pdf', type: "application/pdf", size: 1234 });
    expect(h["Content-Type"]).toBe("application/pdf");
    expect(h["Content-Length"]).toBe("1234");
    expect(h["Content-Disposition"]).toBe(`inline; filename="Simula__o _BPI_ (1).pdf"; filename*=UTF-8''Simula%C3%A7%C3%A3o%20%22BPI%22%20%281%29.pdf`);
    expect(h["Cache-Control"]).toContain("private");
  });
});

// Made-up simulation.
const offer = (fields: Partial<OfferValues>): OfferValues => ({ ...EMPTY_OFFER, bank: "Banco A", amount: "180 000", term: "35", installment: "812,40", ...fields });

describe("a simulation's origin", () => {
  test("is free text, on one line, optional", () => {
    const r = validateOffer(offer({ origin: "  Intermediário   X " }), pt);
    expect(r.ok && r.offer.origin).toBe("Intermediário X");
    const none = validateOffer(offer({}), pt);
    expect(none.ok && none.offer.origin).toBe("");
  });

  test("has a most length", () => {
    const r = validateOffer(offer({ origin: "x".repeat(ORIGIN_MAX + 1) }), pt);
    expect(r.ok ? null : r.errors.origin).toBe(`A origem tem no máximo ${ORIGIN_MAX} caracteres.`);
  });

  test("comes from the form", () => {
    expect(readOfferForm([["origin", "Banco"]]).origin).toBe("Banco");
  });

  test("is suggested with the bank itself first, once", () => {
    expect(originSuggestions(pt, ["banco", "Intermediário X"])).toEqual(["Banco", "Intermediário X"]);
    expect(originSuggestions(pt, [])).toEqual(["Banco"]);
  });

  test("reads with the simulation's date; without it, the date alone", () => {
    const createdAt = new Date("2026-11-20T10:00:00Z");
    expect(offerOrigin(pt, { origin: "Intermediário X", receivedOn: "2026-11-12", createdAt })).toBe("Intermediário X · Simulação de 12 nov");
    expect(offerOrigin(pt, { origin: "", receivedOn: null, createdAt })).toBe("Simulação de 20 nov");
  });
});

describe("groupByBank", () => {
  test("each bank where its first simulation is, its simulations in the list's order", () => {
    const list = [
      { id: 1, bank: "Banco B" },
      { id: 2, bank: "Banco A" },
      { id: 3, bank: "banco b" },
      { id: 4, bank: "Bánco A" },
      { id: 5, bank: "Banco C" },
    ];
    expect(groupByBank(list, (o) => o.bank)).toEqual([
      { bank: "Banco B", offers: [list[0], list[2]] },
      { bank: "Banco A", offers: [list[1], list[3]] },
      { bank: "Banco C", offers: [list[4]] },
    ]);
  });

  test("nothing to group, no groups", () => {
    expect(groupByBank([], (o: { bank: string }) => o.bank)).toEqual([]);
  });
});
