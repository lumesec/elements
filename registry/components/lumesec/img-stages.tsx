"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

/** Placeholder props until the component is implemented. */
export type ImgStagesProps = React.ComponentProps<"div">;

/** Placeholder: Sketch to colour. Being implemented. */
export function ImgStages({ className, ...props }: ImgStagesProps) {
  return (
    <div data-slot="img-stages" className={cn("rounded-xl border border-dashed border-border p-6 text-[13px] text-muted-foreground", className)} {...props}>
      Sketch to colour
    </div>
  );
}
