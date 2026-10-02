/**
 * Cookieless, anonymous event beacon. No identifiers are created or stored on the device.
 * Respects Do Not Track and Global Privacy Control.
 */
export type TrackType =
  | "page_view"
  | "copy_code"
  | "copy_install"
  | "copy_page"
  | "open_in"
  | "feedback"
  | "preview_action"
  | "search";

export function track(type: TrackType, item?: string | null, meta?: Record<string, string | number | boolean | null>) {
  if (typeof navigator === "undefined") return;
  const nav = navigator as Navigator & { globalPrivacyControl?: boolean };
  if (nav.doNotTrack === "1" || nav.globalPrivacyControl) return;
  try {
    let ref: string | null = null;
    if (document.referrer) {
      const host = new URL(document.referrer).host;
      ref = host === location.host ? null : host;
    }
    const body = JSON.stringify({ type, item: item ?? null, path: location.pathname, ref, meta: meta ?? null });
    const blob = new Blob([body], { type: "application/json" });
    if (!nav.sendBeacon?.("/api/track", blob)) {
      fetch("/api/track", { method: "POST", body, keepalive: true, headers: { "content-type": "application/json" } }).catch(() => {});
    }
  } catch {}
}
