"use client";

import { useLumesecElement, type LumesecElementProps } from "@/lib/lumesec/react";
import "@/components/lumesec/ln-rack.element";
import type * as ElementModule from "@/components/lumesec/ln-rack.element";

/** The `<ln-rack>` element, with its properties and methods. */
export type LnRackElement = ElementModule.LnRack;

export interface LnRackProps extends Omit<LumesecElementProps<LnRackElement>, "onLocate"> {
  /** Fires when Locate is pressed for the selected device. `device` is the device id from the demo network. The device LED blinks for 4 s. */
  onLocate?: (event: ElementModule.LnRackEventMap["locate"]) => void;
}

/**
 * Rack · `<ln-rack>` · LumeSec Elements, Network.
 * Rack elevation with each device in its units and its traffic on the faceplate port strip, plus totals for power, space and temperature.
 *
 * Demo data: The rack contents come from the shared demo network, and traffic, power and temperature are simulated; nothing can be set. It cannot show your own data yet; use it as a template.
 * @see https://elements.lumesec.ai/components/network/rack
 */
export function LnRack({ onLocate, ...props }: LnRackProps) {
  return useLumesecElement(
    "ln-rack",
    props,
    {},
    { "locate": onLocate },
  );
}
