"use client";

import { useLumesecElement, type LumesecElementProps } from "@/lib/lumesec/react";
import "@/components/lumesec/sv-certs.element";
import type * as ElementModule from "@/components/lumesec/sv-certs.element";

/** The `<sv-certs>` element, with its properties and methods. */
export type SvCertsElement = ElementModule.SvCerts;

export interface SvCertsProps extends Omit<LumesecElementProps<SvCertsElement>, "data" | "onChange"> {
  /** Your certificates, in display order: `{ name, expires | daysLeft, id?, issuer?, issued?, lifetimeDays?, usedBy?, autoRenew?, renewing? }` (dates as ISO strings or epoch ms). Entries without a name or without `expires` and `daysLeft` are dropped. Observed: changing it re-renders the list. Without it the list shows demo certificates. */
  data?: readonly ElementModule.SvCertsDatum[];
  /** Fires when auto-renew is toggled or a renewal is requested. `cert` is the common name, for example `s3.lumesec.local`; `id` is the certificate's `id` from `data`, or its common name. With `data`, `renew-cert` fires when Renew is pressed and your app does the renewal; in demo mode it fires when the simulated renewal finishes. */
  onChange?: (event: ElementModule.SvCertsEventMap["change"]) => void;
}

/**
 * Certificates · `<sv-certs>` · LumeSec Elements, Service Map.
 * Certificates by remaining lifetime with what uses them and an auto-renew switch. Those within 21 days of expiry can be renewed.
 *
 * Data: Pass your certificates as `data` (name, expiry or days left, usage, auto-renew); without it the list shows demo certificates and a simulated renewal.
 * @see https://elements.lumesec.ai/components/service-map/certs
 */
export function SvCerts({ data, onChange, ...props }: SvCertsProps) {
  return useLumesecElement(
    "sv-certs",
    props,
    { "data": data },
    { "change": onChange },
  );
}
