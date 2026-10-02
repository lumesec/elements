"use client";

import { useLumesecElement, type LumesecElementProps } from "@/lib/lumesec/react";
import "@/components/lumesec/sv-port-picker.element";
import type * as ElementModule from "@/components/lumesec/sv-port-picker.element";

/** The `<sv-port-picker>` element, with its properties and methods. */
export type SvPortPickerElement = ElementModule.SvPortPicker;

export interface SvPortPickerProps extends Omit<LumesecElementProps<SvPortPickerElement>, "name" | "host" | "value" | "onInput"> {
  /** Field name used when the form is submitted. */
  name?: string;
  /** Host id that preselects the host menu, for example `db-01`. An id that is not in the menu falls back to `app-01`. Read once on first connect. Default: `app-01`. */
  host?: string;
  /** Initial port. Read once on first connect; use the `value` property afterwards. Default: `8080`. */
  value?: string;
  /** Fires on user changes: typing, arrow keys, choosing a host, or clicking a ruler port or suggestion. `port` is `NaN` when the field is not a number; `free` is true only for a port in range that is not taken. */
  onInput?: (event: ElementModule.SvPortPickerEventMap["input"]) => void;
}

/**
 * Port picker · `<sv-port-picker>` · LumeSec Elements, Service Map.
 * Form-associated port field that knows the host: it shows neighbouring ports, rejects taken ones and suggests the nearest free ports.
 *
 * Demo data: The hosts and the ports in use are the demo inventory; only the preselected `host` and the initial `value` can be set. It cannot show your own data yet; use it as a template.
 * @see https://elements.lumesec.ai/components/service-map/port-picker
 */
export function SvPortPicker({ name, host, value, onInput, ...props }: SvPortPickerProps) {
  return useLumesecElement(
    "sv-port-picker",
    props,
    { "name": name, "host": host, "value": value },
    { "input": onInput },
  );
}
