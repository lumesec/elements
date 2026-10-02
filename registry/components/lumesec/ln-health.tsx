"use client";

import { useLumesecElement, type LumesecElementProps } from "@/lib/lumesec/react";
import "@/components/lumesec/ln-health.element";
import type * as ElementModule from "@/components/lumesec/ln-health.element";

/** The `<ln-health>` element, with its properties and methods. */
export type LnHealthElement = ElementModule.LnHealth;

export interface LnHealthProps extends Omit<LumesecElementProps<LnHealthElement>, "onResolve"> {
  /** Fires when an issue is resolved, about 1.7 s after its action is pressed. `score` is the new overall score. */
  onResolve?: (event: ElementModule.LnHealthEventMap["resolve"]) => void;
}

/**
 * Network health · `<ln-health>` · LumeSec Elements, Network.
 * One health score for the site from five areas, with the issues that cost the most points; resolving an issue raises the score.
 *
 * Demo data: The area scores, open issues and the simulated WAN rates are invented; nothing can be set. It cannot show your own data yet; use it as a template.
 * @see https://elements.lumesec.ai/components/network/health
 */
export function LnHealth({ onResolve, ...props }: LnHealthProps) {
  return useLumesecElement(
    "ln-health",
    props,
    {},
    { "resolve": onResolve },
  );
}
