"use client";

import { useLumesecElement, type LumesecElementProps } from "@/lib/lumesec/react";
import "@/components/lumesec/ln-floorplan.element";
import type * as ElementModule from "@/components/lumesec/ln-floorplan.element";

/** The `<ln-floorplan>` element, with its properties and methods. */
export type LnFloorplanElement = ElementModule.LnFloorplan;

export interface LnFloorplanProps extends Omit<LumesecElementProps<LnFloorplanElement>, "onMove" | "onRadio"> {
  /** Fires when a pointer drag of an access point ends and its position changed; a press without movement does not fire it. `x` and `y` are plan coordinates (0 to 600 by 0 to 360). Arrow-key moves do not fire it. */
  onMove?: (event: ElementModule.LnFloorplanEventMap["move"]) => void;
  /** Fires when the radio of the selected access point is switched. */
  onRadio?: (event: ElementModule.LnFloorplanEventMap["radio"]) => void;
}

/**
 * Coverage plan · `<ln-floorplan>` · LumeSec Elements, Network.
 * Wi-Fi coverage on a floor plan for the selected band; drag access points and clients join the strongest one in range.
 *
 * Demo data: The floor plan, access points, clients and their rates are invented; nothing can be set. It cannot show your own data yet; use it as a template.
 * @see https://elements.lumesec.ai/components/network/floorplan
 */
export function LnFloorplan({ onMove, onRadio, ...props }: LnFloorplanProps) {
  return useLumesecElement(
    "ln-floorplan",
    props,
    {},
    { "move": onMove, "radio": onRadio },
  );
}
