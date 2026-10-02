"use client";

import { useLumesecElement, type LumesecElementProps } from "@/lib/lumesec/react";
import "@/components/lumesec/ln-vpn.element";
import type * as ElementModule from "@/components/lumesec/ln-vpn.element";

/** The `<ln-vpn>` element, with its properties and methods. */
export type LnVpnElement = ElementModule.LnVpn;

export interface LnVpnProps extends Omit<LumesecElementProps<LnVpnElement>, "onTunnel"> {
  /** Fires with `up: false` as soon as a tunnel is switched off, and with `up: true` when a tunnel switched on has finished key negotiation (1.8 s). */
  onTunnel?: (event: ElementModule.LnVpnEventMap["tunnel"]) => void;
}

/**
 * VPN tunnels · `<ln-vpn>` · LumeSec Elements, Network.
 * Site-to-site VPN tunnels with protocol, rates, latency and uptime; switching a tunnel off drains its traffic at once.
 *
 * Demo data: The tunnels, their rates, latency and uptime are invented and simulated; nothing can be set. It cannot show your own data yet; use it as a template.
 * @see https://elements.lumesec.ai/components/network/vpn
 */
export function LnVpn({ onTunnel, ...props }: LnVpnProps) {
  return useLumesecElement(
    "ln-vpn",
    props,
    {},
    { "tunnel": onTunnel },
  );
}
