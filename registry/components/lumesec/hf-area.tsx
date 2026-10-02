"use client";

import { useLumesecElement, type LumesecElementProps } from "@/lib/lumesec/react";
import "@/components/lumesec/hf-area.element";
import type * as ElementModule from "@/components/lumesec/hf-area.element";

/** The `<hf-area>` element, with its properties and methods. */
export type HfAreaElement = ElementModule.HArea;

export interface HfAreaProps extends Omit<LumesecElementProps<HfAreaElement>, "label" | "days"> {
  /** Header label and start of the chart `aria-label`. Also seeds the generated data. Default: `Tokens per day`. */
  label?: string;
  /** Initial range in days. The range buttons offer 7, 30 and 90. Default: `30`. */
  days?: number;
}

/**
 * Area chart · `<hf-area>` · LumeSec Elements, Pixel HD.
 * Area chart with a bright line over a dithered fill; ranges morph into each other and hover adds a crosshair and the value.
 * @see https://elements.lumesec.ai/components/pixel-hd/area
 */
export function HfArea({ label, days, ...props }: HfAreaProps) {
  return useLumesecElement(
    "hf-area",
    props,
    { "label": label, "days": days },
    {  },
  );
}
