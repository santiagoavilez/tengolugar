"use client";

import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";

import { redactUrl } from "~/lib/analytics-url";

export function VercelInsights() {
  return (
    <>
      <Analytics
        beforeSend={(event) => ({ ...event, url: redactUrl(event.url) })}
      />
      <SpeedInsights
        beforeSend={(data) => ({ ...data, url: redactUrl(data.url) })}
      />
    </>
  );
}
