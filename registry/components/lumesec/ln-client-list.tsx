"use client";

import { useLumesecElement, type LumesecElementProps } from "@/lib/lumesec/react";
import "@/components/lumesec/ln-client-list.element";
import type * as ElementModule from "@/components/lumesec/ln-client-list.element";

/** The `<ln-client-list>` element, with its properties and methods. */
export type LnClientListElement = ElementModule.LnClientList;

export interface LnClientListProps extends Omit<LumesecElementProps<LnClientListElement>, "onBlock"> {
  /** Fires when Block or Unblock is pressed. `client` is the client name; `blocked` is the new state. */
  onBlock?: (event: ElementModule.LnClientListEventMap["block"]) => void;
}

/**
 * Clients · `<ln-client-list>` · LumeSec Elements, Network.
 * Connected clients with signal, band, access point and live rates, sorted by usage or name, with Block and Unblock per client.
 *
 * Demo data: The eight clients and their simulated rates are invented; nothing can be set. It cannot show your own data yet; use it as a template.
 * @see https://elements.lumesec.ai/components/network/client-list
 */
export function LnClientList({ onBlock, ...props }: LnClientListProps) {
  return useLumesecElement(
    "ln-client-list",
    props,
    {},
    { "block": onBlock },
  );
}
