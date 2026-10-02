"use client";

import { useLumesecElement, type LumesecElementProps } from "@/lib/lumesec/react";
import "@/components/lumesec/sv-containers.element";
import type * as ElementModule from "@/components/lumesec/sv-containers.element";

/** The `<sv-containers>` element, with its properties and methods. */
export type SvContainersElement = ElementModule.SvContainers;

export interface SvContainersProps extends Omit<LumesecElementProps<SvContainersElement>, "onChange"> {
  /** Fires when a container is switched on or off, or when a port mapping is added. `port` is the host port. */
  onChange?: (event: ElementModule.SvContainersEventMap["change"]) => void;
}

/**
 * Containers · `<sv-containers>` · LumeSec Elements, Service Map.
 * Containers on the demo container host with images, port mappings and start/stop switches. New host ports are checked for clashes.
 *
 * Demo data: The four containers, their images and port mappings are hard-coded and CPU use is simulated; nothing can be set. It cannot show your own data yet; use it as a template.
 * @see https://elements.lumesec.ai/components/service-map/containers
 */
export function SvContainers({ onChange, ...props }: SvContainersProps) {
  return useLumesecElement(
    "sv-containers",
    props,
    {},
    { "change": onChange },
  );
}
