"use client";

import { useLumesecElement, type LumesecElementProps } from "@/lib/lumesec/react";
import "@/components/lumesec/ln-link.element";
import type * as ElementModule from "@/components/lumesec/ln-link.element";

/** The `<ln-link>` element, with its properties and methods. */
export type LnLinkElement = ElementModule.LnLink;

export interface LnLinkProps extends Omit<LumesecElementProps<LnLinkElement>, "onCabletest"> {
  /** Fires when the cable test finishes. The demo always reports `ok: true`. */
  onCabletest?: (event: ElementModule.LnLinkEventMap["cabletest"]) => void;
}

/**
 * Link · `<ln-link>` · LumeSec Elements, Network.
 * One cable between two switch ports with speed, duplex, live rates in both directions and utilisation, plus a test of all four pairs.
 *
 * Demo data: The link, its rates and the cable test result are invented and simulated; nothing can be set. It cannot show your own data yet; use it as a template.
 * @see https://elements.lumesec.ai/components/network/link
 */
export function LnLink({ onCabletest, ...props }: LnLinkProps) {
  return useLumesecElement(
    "ln-link",
    props,
    {},
    { "cabletest": onCabletest },
  );
}
