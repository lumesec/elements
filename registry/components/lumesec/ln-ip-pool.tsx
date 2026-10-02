"use client";

import { useLumesecElement, type LumesecElementProps } from "@/lib/lumesec/react";
import "@/components/lumesec/ln-ip-pool.element";
import type * as ElementModule from "@/components/lumesec/ln-ip-pool.element";

/** The `<ln-ip-pool>` element, with its properties and methods. */
export type LnIpPoolElement = ElementModule.LnIpPool;

export interface LnIpPoolProps extends Omit<LumesecElementProps<LnIpPoolElement>, "onChange"> {
  /** Fires after an action on the selected address. `state` is the new state: `res` (reserved), `free` or `static`. */
  onChange?: (event: ElementModule.LnIpPoolEventMap["change"]) => void;
}

/**
 * Address map · `<ln-ip-pool>` · LumeSec Elements, Network.
 * Map of all 256 addresses in a /24 where lease renewals flash live; select or search an address to reserve, release or make it static.
 *
 * Demo data: The three address pools, their leases and the live lease renewals are invented; nothing can be set. It cannot show your own data yet; use it as a template.
 * @see https://elements.lumesec.ai/components/network/ip-pool
 */
export function LnIpPool({ onChange, ...props }: LnIpPoolProps) {
  return useLumesecElement(
    "ln-ip-pool",
    props,
    {},
    { "change": onChange },
  );
}
