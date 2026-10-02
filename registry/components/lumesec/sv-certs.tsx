"use client";

import { useLumesecElement, type LumesecElementProps } from "@/lib/lumesec/react";
import "@/components/lumesec/sv-certs.element";
import type * as ElementModule from "@/components/lumesec/sv-certs.element";

/** The `<sv-certs>` element, with its properties and methods. */
export type SvCertsElement = ElementModule.SvCerts;

export interface SvCertsProps extends Omit<LumesecElementProps<SvCertsElement>, "onChange"> {
  /** Fires when auto-renew is toggled or a renewal finishes. `cert` is the common name, for example `s3.lumesec.local`. */
  onChange?: (event: ElementModule.SvCertsEventMap["change"]) => void;
}

/**
 * Certificates · `<sv-certs>` · LumeSec Elements, Service Map.
 * Certificates by remaining lifetime with what uses them and an auto-renew switch. Those within 21 days of expiry can be renewed.
 * @see https://elements.lumesec.ai/components/service-map/certs
 */
export function SvCerts({ onChange, ...props }: SvCertsProps) {
  return useLumesecElement(
    "sv-certs",
    props,
    {  },
    { "change": onChange },
  );
}
