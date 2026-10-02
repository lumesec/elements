"use client";

import { useLumesecElement, type LumesecElementProps } from "@/lib/lumesec/react";
import "@/components/lumesec/ln-vlans.element";
import type * as ElementModule from "@/components/lumesec/ln-vlans.element";

/** The `<ln-vlans>` element, with its properties and methods. */
export type LnVlansElement = ElementModule.LnVlans;

export interface LnVlansProps extends Omit<LumesecElementProps<LnVlansElement>, "onChange"> {
  /** Fires when a network is created, saved or deleted. In `network`, `n` is the name, `v` the VLAN ID, `net` the subnet, `lo` and `hi` the DHCP range, `used` the active leases and `iso` client isolation. */
  onChange?: (event: ElementModule.LnVlansEventMap["change"]) => void;
}

/**
 * VLANs and DHCP · `<ln-vlans>` · LumeSec Elements, Network.
 * Networks with VLAN ID, subnet, DHCP range and lease usage; each row opens an inline editor that validates IDs, subnets and ranges.
 *
 * Demo data: The six networks and their changing lease counts are invented; nothing can be set. It cannot show your own data yet; use it as a template.
 * @see https://elements.lumesec.ai/components/network/vlans
 */
export function LnVlans({ onChange, ...props }: LnVlansProps) {
  return useLumesecElement(
    "ln-vlans",
    props,
    {},
    { "change": onChange },
  );
}
