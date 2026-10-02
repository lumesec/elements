"use client";

import { useLumesecElement, type LumesecElementProps } from "@/lib/lumesec/react";
import "@/components/lumesec/ln-wan.element";
import type * as ElementModule from "@/components/lumesec/ln-wan.element";

/** The `<ln-wan>` element, with its properties and methods. */
export type LnWanElement = ElementModule.LnWan;

export interface LnWanProps extends Omit<LumesecElementProps<LnWanElement>, "onFailover"> {
  /** Fires when traffic has moved: to `wan2` 2.4 s after an outage is simulated, back to `wan1` 1.8 s after Restore WAN 1 is pressed. */
  onFailover?: (event: ElementModule.LnWanEventMap["failover"]) => void;
}

/**
 * WAN failover · `<ln-wan>` · LumeSec Elements, Network.
 * Two WAN uplinks and the failover between them: the active link carries traffic pixels, the standby waits on a dashed line.
 *
 * Demo data: The two uplinks, their rates, latency and the failover are invented and simulated; nothing can be set. It cannot show your own data yet; use it as a template.
 * @see https://elements.lumesec.ai/components/network/wan
 */
export function LnWan({ onFailover, ...props }: LnWanProps) {
  return useLumesecElement(
    "ln-wan",
    props,
    {},
    { "failover": onFailover },
  );
}
