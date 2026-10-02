"use client";

import { useLumesecElement, type LumesecElementProps } from "@/lib/lumesec/react";
import "@/components/lumesec/sv-exposure.element";
import type * as ElementModule from "@/components/lumesec/sv-exposure.element";

/** The `<sv-exposure>` element, with its properties and methods. */
export type SvExposureElement = ElementModule.SvExposure;

export interface SvExposureProps extends Omit<LumesecElementProps<SvExposureElement>, "onChange"> {
  /** Fires when an endpoint is opened or blocked, with its host id and port. */
  onChange?: (event: ElementModule.SvExposureEventMap["change"]) => void;
}

/**
 * Reachable from the Internet · `<sv-exposure>` · LumeSec Elements, Service Map.
 * What the edge firewall lets through from the Internet. Endpoints toggle open or blocked; open ports outside the reverse proxy are flagged.
 *
 * Demo data: The five endpoints, their reasons and their traffic are hard-coded; nothing can be set. It cannot show your own data yet; use it as a template.
 * @see https://elements.lumesec.ai/components/service-map/exposure
 */
export function SvExposure({ onChange, ...props }: SvExposureProps) {
  return useLumesecElement(
    "sv-exposure",
    props,
    {},
    { "change": onChange },
  );
}
