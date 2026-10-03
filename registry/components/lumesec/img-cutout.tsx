"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

/** Placeholder props until the component is implemented. */
export type ImgCutoutProps = React.ComponentProps<"div">;

/** Placeholder: Remove background. Being implemented. */
export function ImgCutout({ className, ...props }: ImgCutoutProps) {
  return (
    <div data-slot="img-cutout" className={cn("rounded-xl border border-dashed border-border p-6 text-[13px] text-muted-foreground", className)} {...props}>
      Remove background
    </div>
  );
}
