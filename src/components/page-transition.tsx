"use client";

import { usePathname } from "next/navigation";
import { ViewTransition } from "react";

/**
 * Animates a change of screen (CSS in globals.css): the new screen rises in as the old one fades out.
 * Nothing animates within a screen: a snapshot of <main> would hide the open popovers and dialogs.
 * Browsers without view transitions just swap the content.
 */
export function PageTransition({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  return (
    <ViewTransition key={path} enter="page-enter" exit="page-exit" default="none">
      {children}
    </ViewTransition>
  );
}
