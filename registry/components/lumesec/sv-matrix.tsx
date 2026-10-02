"use client";

import { useLumesecElement, type LumesecElementProps } from "@/lib/lumesec/react";
import "@/components/lumesec/sv-matrix.element";
import type * as ElementModule from "@/components/lumesec/sv-matrix.element";

/** The `<sv-matrix>` element, with its properties and methods. */
export type SvMatrixElement = ElementModule.SvMatrix;

export interface SvMatrixProps extends Omit<LumesecElementProps<SvMatrixElement>, "onSelect"> {
  /** Fires when a non-empty cell is chosen, with the consumer and provider service ids. */
  onSelect?: (event: ElementModule.SvMatrixEventMap["select"]) => void;
}

/**
 * Consumer × provider · `<sv-matrix>` · LumeSec Elements, Service Map.
 * Consumer-by-provider grid of every direct demo connection, shaded by request rate, with arrow-key movement between cells.
 * @see https://elements.lumesec.ai/components/service-map/matrix
 */
export function SvMatrix({ onSelect, ...props }: SvMatrixProps) {
  return useLumesecElement(
    "sv-matrix",
    props,
    {  },
    { "select": onSelect },
  );
}
