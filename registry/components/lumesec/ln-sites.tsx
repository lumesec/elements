"use client";

import { useLumesecElement, type LumesecElementProps } from "@/lib/lumesec/react";
import "@/components/lumesec/ln-sites.element";
import type * as ElementModule from "@/components/lumesec/ln-sites.element";

/** The `<ln-sites>` element, with its properties and methods. */
export type LnSitesElement = ElementModule.LnSites;

export interface LnSitesProps extends Omit<LumesecElementProps<LnSitesElement>, "onOpen"> {
  /** Fires when Open site is pressed for the selected site. Selecting a site does not fire it. */
  onOpen?: (event: ElementModule.LnSitesEventMap["open"]) => void;
}

/**
 * Sites · `<ln-sites>` · LumeSec Elements, Network.
 * Every site around headquarters; each link shows health as solid, dashed or red, and selecting a site shows its rates and state.
 *
 * Demo data: The sites, their link state, rates and latency are invented and simulated; nothing can be set. It cannot show your own data yet; use it as a template.
 * @see https://elements.lumesec.ai/components/network/sites
 */
export function LnSites({ onOpen, ...props }: LnSitesProps) {
  return useLumesecElement(
    "ln-sites",
    props,
    {},
    { "open": onOpen },
  );
}
