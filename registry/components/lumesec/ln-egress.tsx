"use client";

import { useLumesecElement, type LumesecElementProps } from "@/lib/lumesec/react";
import "@/components/lumesec/ln-egress.element";
import type * as ElementModule from "@/components/lumesec/ln-egress.element";

/** The `<ln-egress>` element, with its properties and methods. */
export type LnEgressElement = ElementModule.LnEgress;

export interface LnEgressProps extends Omit<LumesecElementProps<LnEgressElement>, "onPolicy"> {
  /** Fires when EU-only routing is switched on or off. */
  onPolicy?: (event: ElementModule.LnEgressEventMap["policy"]) => void;
}

/**
 * AI egress · `<ln-egress>` · LumeSec Elements, Network.
 * AI model traffic from AIOP to each endpoint; with EU-only routing on, requests to endpoints outside the EU stop at the policy point.
 *
 * Demo data: The model endpoints, their rates and the blocked-request counters are invented and simulated; nothing can be set. It cannot show your own data yet; use it as a template.
 * @see https://elements.lumesec.ai/components/network/egress
 */
export function LnEgress({ onPolicy, ...props }: LnEgressProps) {
  return useLumesecElement(
    "ln-egress",
    props,
    {},
    { "policy": onPolicy },
  );
}
