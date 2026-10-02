"use client";

import { useLumesecElement, type LumesecElementProps } from "@/lib/lumesec/react";
import "@/components/lumesec/sv-port-scan.element";
import type * as ElementModule from "@/components/lumesec/sv-port-scan.element";

/** The `<sv-port-scan>` element, with its properties and methods. */
export type SvPortScanElement = ElementModule.SvPortScan;

export interface SvPortScanProps extends Omit<LumesecElementProps<SvPortScanElement>, "onScan" | "onChange"> {
  /** Fires when a scan finishes, with the host id and the unexpected port numbers. */
  onScan?: (event: ElementModule.SvPortScanEventMap["scan"]) => void;
  /** Fires when Register or Close is pressed for an unexpected port. */
  onChange?: (event: ElementModule.SvPortScanEventMap["change"]) => void;
}

/**
 * Listening ports scan · `<sv-port-scan>` · LumeSec Elements, Service Map.
 * Scans a demo host and compares its listening ports with the inventory; unexpected ports can be registered or closed.
 *
 * Demo data: The scan results are invented (inventory ports plus hard-coded unexpected and missing ports); nothing can be set. It cannot show your own data yet; use it as a template.
 * @see https://elements.lumesec.ai/components/service-map/port-scan
 */
export function SvPortScan({ onScan, onChange, ...props }: SvPortScanProps) {
  return useLumesecElement(
    "sv-port-scan",
    props,
    {},
    { "scan": onScan, "change": onChange },
  );
}
