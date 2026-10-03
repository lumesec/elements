"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

/** Placeholder props until the component is implemented. */
export type ImgShapesProps = React.ComponentProps<"div">;

/** Placeholder: Shape by shape. Being implemented. */
export function ImgShapes({ className, ...props }: ImgShapesProps) {
  return (
    <div data-slot="img-shapes" className={cn("rounded-xl border border-dashed border-border p-6 text-[13px] text-muted-foreground", className)} {...props}>
      Shape by shape
    </div>
  );
}
