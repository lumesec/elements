"use client";

import { useLumesecElement, type LumesecElementProps } from "@/lib/lumesec/react";
import "@/components/lumesec/hf-barlist.element";
import type * as ElementModule from "@/components/lumesec/hf-barlist.element";

/** The `<hf-barlist>` element, with its properties and methods. */
export type HfBarlistElement = ElementModule.HBarlist;

export interface HfBarlistProps extends Omit<LumesecElementProps<HfBarlistElement>, "data" | "label" | "unit"> {
  /** Comma-separated `label:value` rows, split at the last colon. Rows are sorted by value, highest first. Default: `src/auth/session.ts:184,src/api/client.ts:121,src/ui/composer.tsx:96,tests/auth.spec.ts:58,README.md:21`. */
  data?: string;
  /** Header text on the left. Default: `Most edited files`. */
  label?: string;
  /** Header text on the right, above the values. Default: `Edits`. */
  unit?: string;
}

/**
 * Bar list · `<hf-barlist>` · LumeSec Elements, Pixel HD.
 * Ranked bar list with dithered bars behind the labels that grow in one after another; hover or focus runs a sheen along a bar.
 *
 * Data: Pass your `label:value` rows as `data` (or the `items` property). Without it the list shows demo file names with invented edit counts.
 * @see https://elements.lumesec.ai/components/pixel-hd/barlist
 */
export function HfBarlist({ data, label, unit, ...props }: HfBarlistProps) {
  return useLumesecElement(
    "hf-barlist",
    props,
    { "data": data, "label": label, "unit": unit },
    {},
  );
}
