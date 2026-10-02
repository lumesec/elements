"use client";

import { useLumesecElement, type LumesecElementProps } from "@/lib/lumesec/react";
import "@/components/lumesec/ln-adopt.element";
import type * as ElementModule from "@/components/lumesec/ln-adopt.element";

/** The `<ln-adopt>` element, with its properties and methods. */
export type LnAdoptElement = ElementModule.LnAdopt;

export interface LnAdoptProps extends Omit<LumesecElementProps<LnAdoptElement>, "onAdopt"> {
  /** Fires with `state: "started"` when adoption begins, and with `state: "online"` and the new `name` when it finishes about 4.8 s later. */
  onAdopt?: (event: ElementModule.LnAdoptEventMap["adopt"]) => void;
}

/**
 * Adoption · `<ln-adopt>` · LumeSec Elements, Network.
 * Devices waiting for adoption; each runs identity check, configuration and firmware while its lane shows data flowing to the device.
 *
 * Demo data: The three discovered devices are invented and adoption is simulated; nothing can be set. It cannot show your own data yet; use it as a template.
 * @see https://elements.lumesec.ai/components/network/adopt
 */
export function LnAdopt({ onAdopt, ...props }: LnAdoptProps) {
  return useLumesecElement(
    "ln-adopt",
    props,
    {},
    { "adopt": onAdopt },
  );
}
