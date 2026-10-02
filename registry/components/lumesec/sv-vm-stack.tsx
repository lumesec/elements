"use client";

import { useLumesecElement, type LumesecElementProps } from "@/lib/lumesec/react";
import "@/components/lumesec/sv-vm-stack.element";
import type * as ElementModule from "@/components/lumesec/sv-vm-stack.element";

/** The `<sv-vm-stack>` element, with its properties and methods. */
export type SvVmStackElement = ElementModule.SvVmStack;

export interface SvVmStackProps extends Omit<LumesecElementProps<SvVmStackElement>, "onChange"> {
  /** Fires when a migration finishes. `vm` is the VM's host id, `to` the target hypervisor (`hv-01` or `hv-02`). */
  onChange?: (event: ElementModule.SvVmStackEventMap["change"]) => void;
}

/**
 * Hypervisors · `<sv-vm-stack>` · LumeSec Elements, Service Map.
 * Two hypervisors with their VMs and allocated cores and memory. Live migration shows the memory copy as traffic between the hosts.
 *
 * Demo data: The two hypervisors, their VMs and capacities are hard-coded and migration is simulated; nothing can be set. It cannot show your own data yet; use it as a template.
 * @see https://elements.lumesec.ai/components/service-map/vm-stack
 */
export function SvVmStack({ onChange, ...props }: SvVmStackProps) {
  return useLumesecElement(
    "sv-vm-stack",
    props,
    {},
    { "change": onChange },
  );
}
