"use client";

import { useLumesecElement, type LumesecElementProps } from "@/lib/lumesec/react";
import "@/components/lumesec/ln-segments.element";
import type * as ElementModule from "@/components/lumesec/ln-segments.element";

/** The `<ln-segments>` element, with its properties and methods. */
export type LnSegmentsElement = ElementModule.LnSegments;

export interface LnSegmentsProps extends Omit<LumesecElementProps<LnSegmentsElement>, "onChange"> {
  /** Fires when a cell's policy changes. `from` is the source network (row) and `to` the destination (column). */
  onChange?: (event: ElementModule.LnSegmentsEventMap["change"]) => void;
}

/**
 * Segmentation · `<ln-segments>` · LumeSec Elements, Network.
 * Inter-VLAN policy matrix: select a cell to see its traffic, select it again to cycle Allow, Limit and Block; blocked traffic stops at the gate.
 *
 * Demo data: The six networks, the default policy and the traffic between them are invented and simulated; nothing can be set. It cannot show your own data yet; use it as a template.
 * @see https://elements.lumesec.ai/components/network/segments
 */
export function LnSegments({ onChange, ...props }: LnSegmentsProps) {
  return useLumesecElement(
    "ln-segments",
    props,
    {},
    { "change": onChange },
  );
}
