"use client";

import { useLumesecElement, type LumesecElementProps } from "@/lib/lumesec/react";
import "@/components/lumesec/px-globe.element";
import type * as ElementModule from "@/components/lumesec/px-globe.element";

/** The `<px-globe>` element, with its properties and methods. */
export type PxGlobeElement = ElementModule.Globe;

export interface PxGlobeProps extends Omit<LumesecElementProps<PxGlobeElement>, never> {

}

/**
 * Request globe · `<px-globe>` · LumeSec Elements, Pixel Lab.
 * Dotted pixel globe with nine regions; requests arc between them as glowing packets, each arrival flashes its node. Drag to spin it.
 * @see https://elements.lumesec.ai/components/pixel-lab/globe
 */
export function PxGlobe({ ...props }: PxGlobeProps) {
  return useLumesecElement(
    "px-globe",
    props,
    {  },
    {  },
  );
}
