"use client";

import { useLumesecElement, type LumesecElementProps } from "@/lib/lumesec/react";
import "@/components/lumesec/hf-segmented.element";
import type * as ElementModule from "@/components/lumesec/hf-segmented.element";

/** The `<hf-segmented>` element, with its properties and methods. */
export type HfSegmentedElement = ElementModule.HSegmented;

export interface HfSegmentedProps extends Omit<LumesecElementProps<HfSegmentedElement>, "options" | "value" | "label" | "name" | "onChange"> {
  /** Comma-separated option labels. Read once on first connect to build the buttons. Default: `Chat,Code,Ultracode`. */
  options?: string;
  /** Initially selected option; must match a label exactly. Falls back to the first option. Read once on first connect. */
  value?: string;
  /** Accessible name of the radio group. Default: `Mode`. */
  label?: string;
  /** Form field name. */
  name?: string;
  /** Fires when the user selects a different option. `value` is the option label. */
  onChange?: (event: ElementModule.HSegmentedEventMap["change"]) => void;
}

/**
 * Segmented control · `<hf-segmented>` · LumeSec Elements, Pixel HD.
 * Segmented radio group whose selected slab stretches toward the new option on a spring. Form-associated; arrow keys move it.
 * @see https://elements.lumesec.ai/components/pixel-hd/segmented
 */
export function HfSegmented({ options, value, label, name, onChange, ...props }: HfSegmentedProps) {
  return useLumesecElement(
    "hf-segmented",
    props,
    { "options": options, "value": value, "label": label, "name": name },
    { "change": onChange },
  );
}
