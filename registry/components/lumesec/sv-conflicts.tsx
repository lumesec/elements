"use client";

import { useLumesecElement, type LumesecElementProps } from "@/lib/lumesec/react";
import "@/components/lumesec/sv-conflicts.element";
import type * as ElementModule from "@/components/lumesec/sv-conflicts.element";

/** The `<sv-conflicts>` element, with its properties and methods. */
export type SvConflictsElement = ElementModule.SvConflicts;

export interface SvConflictsProps extends Omit<LumesecElementProps<SvConflictsElement>, "onChange"> {
  /** Fires when a fix is applied, with the change it plans: `move-port` (`service`, `port`), `bind` (`service`, `port`, `bind`), `add-route` (`host`) or `add-dependency` (`from`, `to`, `port`). */
  onChange?: (event: ElementModule.SvConflictsEventMap["change"]) => void;
}

/**
 * Conflicts before apply · `<sv-conflicts>` · LumeSec Elements, Service Map.
 * Conflicts in a planned change set, such as taken ports, shadowed routes and public listeners, each with a one-click fix.
 *
 * Demo data: The four conflicts and their fixes are hard-coded; nothing can be set. It cannot show your own data yet; use it as a template.
 * @see https://elements.lumesec.ai/components/service-map/conflicts
 */
export function SvConflicts({ onChange, ...props }: SvConflictsProps) {
  return useLumesecElement(
    "sv-conflicts",
    props,
    {},
    { "change": onChange },
  );
}
