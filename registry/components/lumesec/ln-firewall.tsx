"use client";

import { useLumesecElement, type LumesecElementProps } from "@/lib/lumesec/react";
import "@/components/lumesec/ln-firewall.element";
import type * as ElementModule from "@/components/lumesec/ln-firewall.element";

/** The `<ln-firewall>` element, with its properties and methods. */
export type LnFirewallElement = ElementModule.LnFirewall;

export interface LnFirewallProps extends Omit<LumesecElementProps<LnFirewallElement>, "data" | "onChange" | "onReorder"> {
  /** Your rules in evaluation order: `{ id?, name, action, source?, destination?, ports?, enabled?, hits? }` records, `action` being `allow` or `block`. Entries without a name or a valid action are dropped. Observed: changing it redraws the list. Without it the list shows demo rules. */
  data?: readonly ElementModule.LnFirewallDatum[];
  /** Fires when a rule's switch is toggled. `rule` is the rule name, `id` its `id` from `data` (`null` without one and for the demo rules). */
  onChange?: (event: ElementModule.LnFirewallEventMap["change"]) => void;
  /** Fires after a rule moves, by drag or keyboard. `position` is its new 1-based position and `from` the previous one; `id` as for `change`. */
  onReorder?: (event: ElementModule.LnFirewallEventMap["reorder"]) => void;
}

/**
 * Firewall rules · `<ln-firewall>` · LumeSec Elements, Network.
 * Ordered firewall rules with hit counters; the first match wins, and rows reorder by dragging or with Alt and the arrow keys.
 *
 * Data: Pass your rules as `data`; without it the list shows invented demo rules with simulated hit counters.
 * @see https://elements.lumesec.ai/components/network/firewall
 */
export function LnFirewall({ data, onChange, onReorder, ...props }: LnFirewallProps) {
  return useLumesecElement(
    "ln-firewall",
    props,
    { "data": data },
    { "change": onChange, "reorder": onReorder },
  );
}
