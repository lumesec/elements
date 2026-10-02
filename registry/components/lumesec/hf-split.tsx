"use client";

import { useLumesecElement, type LumesecElementProps } from "@/lib/lumesec/react";
import "@/components/lumesec/hf-split.element";
import type * as ElementModule from "@/components/lumesec/hf-split.element";

/** The `<hf-split>` element, with its properties and methods. */
export type HfSplitElement = ElementModule.HSplit;

export interface HfSplitProps extends Omit<LumesecElementProps<HfSplitElement>, "items" | "onAction" | "onSelect"> {
  /** Menu entries separated by `;`, each `Label|Description` with an optional description. The first entry starts selected. The menu is built once on connect. Default: `Deploy to production|Ships to everyone after checks;Deploy to staging|Internal testers only;Create preview|A unique URL for this branch;Schedule deploy…|Pick a time tonight`. */
  items?: string;
  /** Fires when the main button is clicked. `value` is the selected item's label. */
  onAction?: (event: ElementModule.HSplitEventMap["action"]) => void;
  /** Fires when an item is chosen from the menu. `value` is its label. */
  onSelect?: (event: ElementModule.HSplitEventMap["select"]) => void;
}

/**
 * Split button · `<hf-split>` · LumeSec Elements, Pixel HD.
 * Split button with a primary action and a menu of alternatives; choosing an item rolls its label into the main button.
 * @see https://elements.lumesec.ai/components/pixel-hd/split
 */
export function HfSplit({ items, onAction, onSelect, ...props }: HfSplitProps) {
  return useLumesecElement(
    "hf-split",
    props,
    { "items": items },
    { "action": onAction, "select": onSelect },
  );
}
