"use client";

import { saveUtmAttribution } from "@/lib/marketing/utm";
import { trackMarketingEvent } from "@/lib/marketing/track";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

/** Fires page_view on marketing route changes for analytics. */
export function PageViewTracker() {
  const pathname = usePathname();
  const lastPath = useRef<string | null>(null);

  useEffect(() => {
    if (
      !pathname ||
      pathname.startsWith("/dashboard") ||
      pathname.startsWith("/sms-consent/kikrealty")
    )
      return;
    if (lastPath.current === pathname) return;
    lastPath.current = pathname;
    saveUtmAttribution();
    trackMarketingEvent("page_view", { path: pathname });
  }, [pathname]);

  return null;
}
