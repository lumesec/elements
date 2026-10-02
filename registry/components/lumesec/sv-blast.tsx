"use client";

import { useLumesecElement, type LumesecElementProps } from "@/lib/lumesec/react";
import "@/components/lumesec/sv-blast.element";
import type * as ElementModule from "@/components/lumesec/sv-blast.element";

/** The `<sv-blast>` element, with its properties and methods. */
export type SvBlastElement = ElementModule.SvBlast;

export interface SvBlastProps extends Omit<LumesecElementProps<SvBlastElement>, "onSimulate"> {
  /** Fires after each simulation with the stopped service id and the ids of every affected service. */
  onSimulate?: (event: ElementModule.SvBlastEventMap["simulate"]) => void;
}

/**
 * What breaks if… · `<sv-blast>` · LumeSec Elements, Service Map.
 * Simulates stopping one demo service and lists what depends on it hop by hop, plus the proxy routes that go down or lose an upstream.
 *
 * Demo data: The services in the menu and the dependencies and routes the cascade follows are the demo inventory; nothing can be set. It cannot show your own data yet; use it as a template.
 * @see https://elements.lumesec.ai/components/service-map/blast
 */
export function SvBlast({ onSimulate, ...props }: SvBlastProps) {
  return useLumesecElement(
    "sv-blast",
    props,
    {},
    { "simulate": onSimulate },
  );
}
