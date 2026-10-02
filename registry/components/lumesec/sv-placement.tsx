"use client";

import { useLumesecElement, type LumesecElementProps } from "@/lib/lumesec/react";
import "@/components/lumesec/sv-placement.element";
import type * as ElementModule from "@/components/lumesec/sv-placement.element";

/** The `<sv-placement>` element, with its properties and methods. */
export type SvPlacementElement = ElementModule.SvPlacement;

export interface SvPlacementProps extends Omit<LumesecElementProps<SvPlacementElement>, "onChange"> {
  /** Fires when a service moves. `service` is the display name, `from` and `to` are host ids, `port` is the port it uses on the new host. */
  onChange?: (event: ElementModule.SvPlacementEventMap["change"]) => void;
}

/**
 * Placement · `<sv-placement>` · LumeSec Elements, Service Map.
 * Move demo services between three hosts by drag or keyboard and watch the CPU estimates. A port clash asks for another port first.
 *
 * Demo data: The services, hosts, ports and CPU estimates come from the demo inventory; nothing can be set. It cannot show your own data yet; use it as a template.
 * @see https://elements.lumesec.ai/components/service-map/placement
 */
export function SvPlacement({ onChange, ...props }: SvPlacementProps) {
  return useLumesecElement(
    "sv-placement",
    props,
    {},
    { "change": onChange },
  );
}
