"use client";

import { useLumesecElement, type LumesecElementProps } from "@/lib/lumesec/react";
import "@/components/lumesec/ln-ap.element";
import type * as ElementModule from "@/components/lumesec/ln-ap.element";

/** The `<ln-ap>` element, with its properties and methods. */
export type LnApElement = ElementModule.LnAp;

export interface LnApProps extends Omit<LumesecElementProps<LnApElement>, "onBand"> {
  /** Fires when a radio is selected. */
  onBand?: (event: ElementModule.LnApEventMap["band"]) => void;
}

/**
 * Access point · `<ln-ap>` · LumeSec Elements, Network.
 * One access point's three radios: clients sit on a ring per band, and each bar splits airtime between this AP and its neighbours.
 *
 * Demo data: Both access points, their radios, clients and simulated airtime are invented; nothing can be set. It cannot show your own data yet; use it as a template.
 * @see https://elements.lumesec.ai/components/network/ap
 */
export function LnAp({ onBand, ...props }: LnApProps) {
  return useLumesecElement(
    "ln-ap",
    props,
    {},
    { "band": onBand },
  );
}
