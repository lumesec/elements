"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

/** Placeholder props until the component is implemented. */
export type ImgOutpaintProps = React.ComponentProps<"div">;

/** Placeholder: Extend canvas. Being implemented. */
export function ImgOutpaint({ className, ...props }: ImgOutpaintProps) {
  return (
    <div data-slot="img-outpaint" className={cn("rounded-xl border border-dashed border-border p-6 text-[13px] text-muted-foreground", className)} {...props}>
      Extend canvas
    </div>
  );
}
