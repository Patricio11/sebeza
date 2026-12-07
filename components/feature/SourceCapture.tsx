"use client";

/**
 * Notes the first touch of a visit (referring site + campaign tags) so a
 * later sign-up can say where it came from. Renders nothing. See
 * lib/attribution/source.ts for exactly what is and is not kept.
 */

import { useEffect } from "react";
import { usePathname } from "@/i18n/navigation";
import { noteVisit } from "@/lib/attribution/client";

export function SourceCapture() {
  const pathname = usePathname();
  useEffect(() => {
    noteVisit();
  }, [pathname]);
  return null;
}
