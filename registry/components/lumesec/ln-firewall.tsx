"use client";

import { useLumesecElement, type LumesecElementProps } from "@/lib/lumesec/react";
import "@/components/lumesec/ln-firewall.element";
import type * as ElementModule from "@/components/lumesec/ln-firewall.element";

/** The `<ln-firewall>` element, with its properties and methods. */
export type LnFirewallElement = ElementModule.LnFirewall;

export interface LnFirewallProps extends Omit<LumesecElementProps<LnFirewallElement>, "onChange" | "onReorder"> {
  /** Fires when a rule's switch is toggled. `rule` is the rule name. */
  onChange?: (event: ElementModule.LnFirewallEventMap["change"]) => void;
  /** Fires after a rule moves, by drag or keyboard. `position` is its new 1-based position. */
  onReorder?: (event: ElementModule.LnFirewallEventMap["reorder"]) => void;
}

/**
 * Firewall rules · `<ln-firewall>` · LumeSec Elements, Network.
 * Ordered firewall rules with live hit counters; the first match wins, and rows reorder by dragging or with Alt and the arrow keys.
 * @see https://elements.lumesec.ai/components/network/firewall
 */
export function LnFirewall({ onChange, onReorder, ...props }: LnFirewallProps) {
  return useLumesecElement(
    "ln-firewall",
    props,
    {  },
    { "change": onChange, "reorder": onReorder },
  );
}
