"use client";

import { useLumesecElement, type LumesecElementProps } from "@/lib/lumesec/react";
import "@/components/lumesec/hf-knob.element";
import type * as ElementModule from "@/components/lumesec/hf-knob.element";

/** The `<hf-knob>` element, with its properties and methods. */
export type HfKnobElement = ElementModule.HKnob;

export interface HfKnobProps extends Omit<LumesecElementProps<HfKnobElement>, "value" | "min" | "max" | "step" | "unit" | "label" | "name" | "onInput" | "onChange"> {
  /** Initial value, clamped to `min`–`max` and snapped to `step`. Read once on connect. Default: `50`. */
  value?: number;
  /** Lower bound. Default: `0`. */
  min?: number;
  /** Upper bound. Default: `100`. */
  max?: number;
  /** Step size for drag, wheel and keys. Its decimal places also set the displayed precision. Default: `1`. */
  step?: number;
  /** Text after the displayed value, for example ` dB`. */
  unit?: string;
  /** Text under the value; also the slider `aria-label`. Default: `Gain`. */
  label?: string;
  /** Form field name. */
  name?: string;
  /** Fires on every value change from drag, wheel or keys. */
  onInput?: (event: ElementModule.HKnobEventMap["input"]) => void;
  /** Fires on pointer release and on each wheel step or key press. */
  onChange?: (event: ElementModule.HKnobEventMap["change"]) => void;
}

/**
 * Knob · `<hf-knob>` · LumeSec Elements, Pixel HD.
 * Form-associated rotary knob drawn as a dithered sphere with an arc of lit cells; set it by drag, scroll wheel or arrow keys.
 * @see https://elements.lumesec.ai/components/pixel-hd/knob
 */
export function HfKnob({ value, min, max, step, unit, label, name, onInput, onChange, ...props }: HfKnobProps) {
  return useLumesecElement(
    "hf-knob",
    props,
    { "value": value, "min": min, "max": max, "step": step, "unit": unit, "label": label, "name": name },
    { "input": onInput, "change": onChange },
  );
}
