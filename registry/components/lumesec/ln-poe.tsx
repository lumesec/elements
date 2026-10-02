"use client";

import { useLumesecElement, type LumesecElementProps } from "@/lib/lumesec/react";
import "@/components/lumesec/ln-poe.element";
import type * as ElementModule from "@/components/lumesec/ln-poe.element";

/** The `<ln-poe>` element, with its properties and methods. */
export type LnPoeElement = ElementModule.LnPoe;

export interface LnPoeProps extends Omit<LumesecElementProps<LnPoeElement>, "onCycle" | "onShed"> {
  /** Fires when a power-cycled port draws power again, 2.6 s after its button is pressed. */
  onCycle?: (event: ElementModule.LnPoeEventMap["cycle"]) => void;
  /** Fires once when the simulated load pushes demand over the budget. `ports` are the port numbers that were switched off. */
  onShed?: (event: ElementModule.LnPoeEventMap["shed"]) => void;
}

/**
 * PoE budget · `<ln-poe>` · LumeSec Elements, Network.
 * PoE draw per port against the switch budget; when demand exceeds it, low-priority ports are shed first so critical devices keep power.
 *
 * Demo data: The ports, budget and the varying power draw are invented and simulated; nothing can be set. It cannot show your own data yet; use it as a template.
 * @see https://elements.lumesec.ai/components/network/poe
 */
export function LnPoe({ onCycle, onShed, ...props }: LnPoeProps) {
  return useLumesecElement(
    "ln-poe",
    props,
    {},
    { "cycle": onCycle, "shed": onShed },
  );
}
