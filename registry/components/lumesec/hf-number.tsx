"use client";

import { useLumesecElement, type LumesecElementProps } from "@/lib/lumesec/react";
import "@/components/lumesec/hf-number.element";
import type * as ElementModule from "@/components/lumesec/hf-number.element";

/** The `<hf-number>` element, with its properties and methods. */
export type HfNumberElement = ElementModule.HNumber;

export interface HfNumberProps extends Omit<LumesecElementProps<HfNumberElement>, "value" | "min" | "max" | "label" | "price" | "currency" | "unit" | "name" | "onInput" | "onChange"> {
  /** Current value, rounded and clamped to `min`–`max`. Observed: a change rolls to the new number. Reflects the current value. Default: `5`. */
  value?: number;
  /** Lowest allowed value. Default: `1`. */
  min?: number;
  /** Highest allowed value. Default: `50`. */
  max?: number;
  /** Label text, also used as the field's `aria-label`. Default: `Seats`. */
  label?: string;
  /** Unit price. When set, the line below reads `<value> × <currency><price> = <currency><total> / month`. */
  price?: number;
  /** Currency symbol used with `price`. Default: `€`. */
  currency?: string;
  /** Text shown below the stepper when `price` is not set. */
  unit?: string;
  /** Form field name used when the element is inside a form. */
  name?: string;
  /** Fires on each change from the buttons, keys, typed entry or the `value` attribute. */
  onInput?: (event: ElementModule.HNumberEventMap["input"]) => void;
  /** Fires 300 ms after the last `input`, so holding a button produces one `change`. */
  onChange?: (event: ElementModule.HNumberEventMap["change"]) => void;
}

/**
 * Number stepper · `<hf-number>` · LumeSec Elements, Pixel HD.
 * Integer stepper whose number rolls over a dotted wash; holding a button repeats faster, and stepping past a limit shakes and flashes red.
 * @see https://elements.lumesec.ai/components/pixel-hd/number
 */
export function HfNumber({ value, min, max, label, price, currency, unit, name, onInput, onChange, ...props }: HfNumberProps) {
  return useLumesecElement(
    "hf-number",
    props,
    { "value": value, "min": min, "max": max, "label": label, "price": price, "currency": currency, "unit": unit, "name": name },
    { "input": onInput, "change": onChange },
  );
}
