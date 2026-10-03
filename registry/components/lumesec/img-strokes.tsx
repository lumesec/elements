"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

/** Placeholder props until the component is implemented. */
export type ImgStrokesProps = React.ComponentProps<"div">;

/** Placeholder: Painted in. Being implemented. */
export function ImgStrokes({ className, ...props }: ImgStrokesProps) {
  return (
    <div data-slot="img-strokes" className={cn("rounded-xl border border-dashed border-border p-6 text-[13px] text-muted-foreground", className)} {...props}>
      Painted in
    </div>
  );
}
