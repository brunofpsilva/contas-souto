import Image, { type StaticImageData } from "next/image";
import abanca from "@/assets/banks/abanca.png";
import activobank from "@/assets/banks/activobank.png";
import bancoctt from "@/assets/banks/bancoctt.png";
import bankinter from "@/assets/banks/bankinter.png";
import bpi from "@/assets/banks/bpi.png";
import cgd from "@/assets/banks/cgd.png";
import creditoagricola from "@/assets/banks/creditoagricola.png";
import millennium from "@/assets/banks/millennium.png";
import montepio from "@/assets/banks/montepio.png";
import novobanco from "@/assets/banks/novobanco.png";
import santander from "@/assets/banks/santander.png";
import uci from "@/assets/banks/uci.png";
import { bankInitials, bankKey, type BankKey } from "@/lib/bank-logos";
import { cn } from "@/lib/utils";

const LOGOS: Record<BankKey, StaticImageData> = {
  abanca,
  activobank,
  bancoctt,
  bankinter,
  bpi,
  cgd,
  creditoagricola,
  millennium,
  montepio,
  novobanco,
  santander,
  uci,
};

const SIZES = {
  sm: { box: "size-8", text: "text-xs", px: 32 },
  md: { box: "size-10", text: "text-sm", px: 40 },
  lg: { box: "size-12", text: "text-base", px: 48 },
} as const;

/**
 * The bank's logo, as a rounded tile; for a bank without one, its initials, so the names stay
 * aligned. Always next to the bank's name, so it says nothing more: hidden from screen readers.
 * Served as it is: the files are small and already the right size, from /_next/static (outside
 * the sign-in, cached for good).
 */
export function BankLogo({ bank, size = "md", className }: { bank: string; size?: keyof typeof SIZES; className?: string }) {
  const s = SIZES[size];
  const key = bankKey(bank);
  const tile = cn("ring-line shrink-0 overflow-hidden rounded-[22%] ring-1", s.box, className);
  if (!key) {
    return (
      <span aria-hidden className={cn(tile, s.text, "bg-surface-muted text-ink-muted grid place-items-center font-semibold")}>
        {bankInitials(bank)}
      </span>
    );
  }
  return <Image src={LOGOS[key]} alt="" width={s.px} height={s.px} unoptimized className={cn(tile, "bg-white")} />;
}
