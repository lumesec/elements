"use client";

import { useLumesecElement, type LumesecElementProps } from "@/lib/lumesec/react";
import "@/components/lumesec/ln-topology.element";
import type * as ElementModule from "@/components/lumesec/ln-topology.element";

/** The `<ln-topology>` element, with its properties and methods. */
export type LnTopologyElement = ElementModule.LnTopology;

export interface LnTopologyProps extends Omit<LumesecElementProps<LnTopologyElement>, "label" | "height" | "onSelect" | "onRestart" | "onChange" | "onMove"> {
  /** Title shown in the toolbar. Read once when the element connects; later changes are ignored. Default: `Main site`. */
  label?: string;
  /** Stage height in pixels. Read once when the element connects. When it is not set, stages narrower than 640px size their height to fit the graph. Default: `560`. */
  height?: number;
  /** Fires when a device or a link is selected by pointer, keyboard or the inspector's connection list, and after a device or link is added. `link` holds the ids of both ends. Not fired when the selection is cleared. */
  onSelect?: (event: ElementModule.LnTopologyEventMap["select"]) => void;
  /** Fires when Restart is pressed in the inspector. The device shows Restarting for about 2.6 s. */
  onRestart?: (event: ElementModule.LnTopologyEventMap["restart"]) => void;
  /** Fires when the graph changes: a device is added or removed, or a link is drawn or removed. Removing a device drops its links without separate `unlinked` events. */
  onChange?: (event: ElementModule.LnTopologyEventMap["change"]) => void;
  /** Fires when a pointer drag of a device card ends. `x` and `y` are rounded graph coordinates. Arrow-key moves do not fire it. */
  onMove?: (event: ElementModule.LnTopologyEventMap["move"]) => void;
}

/**
 * Topology editor · `<ln-topology>` · LumeSec Elements, Network.
 * Editable site topology graph: traffic pixels on each link follow its measured rate, and devices or links open an inspector when selected.
 *
 * Demo data: The devices come from the shared demo network and the link rates are simulated; only `label` and `height` can be set. It cannot show your own data yet; use it as a template.
 * @see https://elements.lumesec.ai/components/network/topology
 */
export function LnTopology({ label, height, onSelect, onRestart, onChange, onMove, ...props }: LnTopologyProps) {
  return useLumesecElement(
    "ln-topology",
    props,
    { "label": label, "height": height },
    { "select": onSelect, "restart": onRestart, "change": onChange, "move": onMove },
  );
}
