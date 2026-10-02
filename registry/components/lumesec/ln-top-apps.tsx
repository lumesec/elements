"use client";

import { useLumesecElement, type LumesecElementProps } from "@/lib/lumesec/react";
import "@/components/lumesec/ln-top-apps.element";
import type * as ElementModule from "@/components/lumesec/ln-top-apps.element";

/** The `<ln-top-apps>` element, with its properties and methods. */
export type LnTopAppsElement = ElementModule.LnTopApps;

export interface LnTopAppsProps extends Omit<LumesecElementProps<LnTopAppsElement>, "onSelect"> {
  /** Fires when a row is clicked. `app` is the application name. */
  onSelect?: (event: ElementModule.LnTopAppsEventMap["select"]) => void;
}

/**
 * Top applications · `<ln-top-apps>` · LumeSec Elements, Network.
 * Applications ranked by traffic and re-sorted as rates change, with traffic pixels on each bar; select a row for its top sources.
 * @see https://elements.lumesec.ai/components/network/top-apps
 */
export function LnTopApps({ onSelect, ...props }: LnTopAppsProps) {
  return useLumesecElement(
    "ln-top-apps",
    props,
    {  },
    { "select": onSelect },
  );
}
