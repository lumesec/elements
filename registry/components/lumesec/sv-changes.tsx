"use client";

import { useLumesecElement, type LumesecElementProps } from "@/lib/lumesec/react";
import "@/components/lumesec/sv-changes.element";
import type * as ElementModule from "@/components/lumesec/sv-changes.element";

/** The `<sv-changes>` element, with its properties and methods. */
export type SvChangesElement = ElementModule.SvChanges;

export interface SvChangesProps extends Omit<LumesecElementProps<SvChangesElement>, "onApply"> {
  /** Fires when every pending change has been applied, with their number. */
  onApply?: (event: ElementModule.SvChangesEventMap["apply"]) => void;
}

/**
 * Planned changes · `<sv-changes>` · LumeSec Elements, Service Map.
 * Planned changes as a diff. Apply runs them one at a time with progress, and each one can be discarded before the run.
 *
 * Demo data: The four planned changes are hard-coded and Apply only simulates the run; nothing can be set. It cannot show your own data yet; use it as a template.
 * @see https://elements.lumesec.ai/components/service-map/changes
 */
export function SvChanges({ onApply, ...props }: SvChangesProps) {
  return useLumesecElement(
    "sv-changes",
    props,
    {},
    { "apply": onApply },
  );
}
