"use client";

import { useLumesecElement, type LumesecElementProps } from "@/lib/lumesec/react";
import "@/components/lumesec/sv-port-map.element";
import type * as ElementModule from "@/components/lumesec/sv-port-map.element";

/** The `<sv-port-map>` element, with its properties and methods. */
export type SvPortMapElement = ElementModule.SvPortMap;

export interface SvPortMapProps extends Omit<LumesecElementProps<SvPortMapElement>, never> {

}

/**
 * Port space · `<sv-port-map>` · LumeSec Elements, Service Map.
 * All 65,536 ports of a demo host as 1,024 cells of 64, with occupied cells lit and a field that checks whether a port is free.
 * @see https://elements.lumesec.ai/components/service-map/port-map
 */
export function SvPortMap({ ...props }: SvPortMapProps) {
  return useLumesecElement(
    "sv-port-map",
    props,
    {  },
    {  },
  );
}
