"use client";

import { useLumesecElement, type LumesecElementProps } from "@/lib/lumesec/react";
import "@/components/lumesec/sv-host-list.element";
import type * as ElementModule from "@/components/lumesec/sv-host-list.element";

/** The `<sv-host-list>` element, with its properties and methods. */
export type SvHostListElement = ElementModule.SvHostList;

export interface SvHostListProps extends Omit<LumesecElementProps<SvHostListElement>, "onSelect"> {
  /** Fires when a row is chosen by click, Enter or Space, with the host id. */
  onSelect?: (event: ElementModule.SvHostListEventMap["select"]) => void;
}

/**
 * Host list · `<sv-host-list>` · LumeSec Elements, Service Map.
 * Sortable table of the demo hosts with kind, address, occupied ports and live CPU, filtered by kind or by name, address or port.
 *
 * Demo data: Hosts, addresses and ports are the demo inventory and CPU is simulated; nothing can be set. It cannot show your own data yet; use it as a template.
 * @see https://elements.lumesec.ai/components/service-map/host-list
 */
export function SvHostList({ onSelect, ...props }: SvHostListProps) {
  return useLumesecElement(
    "sv-host-list",
    props,
    {},
    { "select": onSelect },
  );
}
