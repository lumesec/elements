"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

/** Placeholder props until the component is implemented. */
export type ImgContoursProps = React.ComponentProps<"div">;

/** Placeholder: Contour trace. Being implemented. */
export function ImgContours({ className, ...props }: ImgContoursProps) {
  return (
    <div data-slot="img-contours" className={cn("rounded-xl border border-dashed border-border p-6 text-[13px] text-muted-foreground", className)} {...props}>
      Contour trace
    </div>
  );
}
