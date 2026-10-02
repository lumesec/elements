"use client";

import { useLumesecElement, type LumesecElementProps } from "@/lib/lumesec/react";
import "@/components/lumesec/ln-port-panel.element";
import type * as ElementModule from "@/components/lumesec/ln-port-panel.element";

/** The `<ln-port-panel>` element, with its properties and methods. */
export type LnPortPanelElement = ElementModule.LnPortPanel;

export interface LnPortPanelProps extends Omit<LumesecElementProps<LnPortPanelElement>, "onPort" | "onPowercycle"> {
  /** Fires when Disable or Enable is pressed for the selected port. `enabled` is the new state. */
  onPort?: (event: ElementModule.LnPortPanelEventMap["port"]) => void;
  /** Fires when Power-cycle is pressed. PoE power is off for 1.8 s. Only ports that draw PoE offer this action. */
  onPowercycle?: (event: ElementModule.LnPortPanelEventMap["powercycle"]) => void;
}

/**
 * Switch ports · `<ln-port-panel>` · LumeSec Elements, Network.
 * Front panel of a 24-port PoE switch with two SFP+ cages and blinking activity LEDs; select a port for its device, speed and PoE draw.
 *
 * Demo data: The switch, its connected devices, speeds, PoE draw and activity LEDs are invented; nothing can be set. It cannot show your own data yet; use it as a template.
 * @see https://elements.lumesec.ai/components/network/port-panel
 */
export function LnPortPanel({ onPort, onPowercycle, ...props }: LnPortPanelProps) {
  return useLumesecElement(
    "ln-port-panel",
    props,
    {},
    { "port": onPort, "powercycle": onPowercycle },
  );
}
