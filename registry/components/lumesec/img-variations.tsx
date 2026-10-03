"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

/** Placeholder props until the component is implemented. */
export type ImgVariationsProps = React.ComponentProps<"div">;

/** Placeholder: Variations grid. Being implemented. */
export function ImgVariations({ className, ...props }: ImgVariationsProps) {
  return (
    <div data-slot="img-variations" className={cn("rounded-xl border border-dashed border-border p-6 text-[13px] text-muted-foreground", className)} {...props}>
      Variations grid
    </div>
  );
}
