"use client";

import { useLumesecElement, type LumesecElementProps } from "@/lib/lumesec/react";
import "@/components/lumesec/hf-candles.element";
import type * as ElementModule from "@/components/lumesec/hf-candles.element";

/** The `<hf-candles>` element, with its properties and methods. */
export type HfCandlesElement = ElementModule.HCandles;

export interface HfCandlesProps extends Omit<LumesecElementProps<HfCandlesElement>, "ticker"> {
  /** Symbol shown in the header and used in the chart's `aria-label`. Read once on connect. Default: `GPU·H`. */
  ticker?: string;
}

/**
 * Candlesticks · `<hf-candles>` · LumeSec Elements, Pixel HD.
 * Live candlestick chart with dithered bodies, wicks, volume and a last-price line; the last candle ticks and a new one opens every 5.6 s.
 * @see https://elements.lumesec.ai/components/pixel-hd/candles
 */
export function HfCandles({ ticker, ...props }: HfCandlesProps) {
  return useLumesecElement(
    "hf-candles",
    props,
    { "ticker": ticker },
    {  },
  );
}
