"use client";

import { useLumesecElement, type LumesecElementProps } from "@/lib/lumesec/react";
import "@/components/lumesec/ln-device-list.element";
import type * as ElementModule from "@/components/lumesec/ln-device-list.element";

/** The `<ln-device-list>` element, with its properties and methods. */
export type LnDeviceListElement = ElementModule.LnDeviceList;

export interface LnDeviceListProps extends Omit<LumesecElementProps<LnDeviceListElement>, "onSelect"> {
  /** Fires when a row is clicked or Enter is pressed on a focused row. `device` is the device id. */
  onSelect?: (event: ElementModule.LnDeviceListEventMap["select"]) => void;
}

/**
 * Device list · `<ln-device-list>` · LumeSec Elements, Network.
 * Sortable, searchable table of every device at the demo site, with a status filter and a live throughput sparkline on each row.
 *
 * Demo data: The devices come from the shared demo network and their throughput is simulated; nothing can be set. It cannot show your own data yet; use it as a template.
 * @see https://elements.lumesec.ai/components/network/device-list
 */
export function LnDeviceList({ onSelect, ...props }: LnDeviceListProps) {
  return useLumesecElement(
    "ln-device-list",
    props,
    {},
    { "select": onSelect },
  );
}
