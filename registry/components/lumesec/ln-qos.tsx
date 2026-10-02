"use client";

import { useLumesecElement, type LumesecElementProps } from "@/lib/lumesec/react";
import "@/components/lumesec/ln-qos.element";
import type * as ElementModule from "@/components/lumesec/ln-qos.element";

/** The `<ln-qos>` element, with its properties and methods. */
export type LnQosElement = ElementModule.LnQos;

export interface LnQosProps extends Omit<LumesecElementProps<LnQosElement>, "onChange"> {
  /** Fires when a ceiling slider is released. `ceiling` is in Mb/s. */
  onChange?: (event: ElementModule.LnQosEventMap["change"]) => void;
}

/**
 * Traffic shaping · `<ln-qos>` · LumeSec Elements, Network.
 * Strict-priority traffic shaping with guaranteed minimums and per-class ceilings; each lane shows what a class actually receives.
 *
 * Demo data: The traffic classes and their demand are invented and simulated; nothing can be set. It cannot show your own data yet; use it as a template.
 * @see https://elements.lumesec.ai/components/network/qos
 */
export function LnQos({ onChange, ...props }: LnQosProps) {
  return useLumesecElement(
    "ln-qos",
    props,
    {},
    { "change": onChange },
  );
}
