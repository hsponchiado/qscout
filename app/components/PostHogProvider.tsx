"use client";

import { useEffect } from "react";
import posthog from "posthog-js";
import { sanitiseAnalyticsEvent } from "../lib/analytics-privacy";

const POSTHOG_KEY = process.env.NEXT_PUBLIC_POSTHOG_KEY;
const POSTHOG_HOST = process.env.NEXT_PUBLIC_POSTHOG_HOST || "https://us.i.posthog.com";

export function PostHogProvider({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    if (!POSTHOG_KEY || posthog.__loaded) return;
    posthog.init(POSTHOG_KEY, {
      api_host: POSTHOG_HOST,
      capture_pageview: { path: true, search: true },
      person_profiles: "identified_only",
      // Supabase recovery links carry session tokens in the URL hash; see analytics-privacy.ts.
      disable_capture_url_hashes: true,
      before_send: sanitiseAnalyticsEvent
    });
  }, []);

  return <>{children}</>;
}
