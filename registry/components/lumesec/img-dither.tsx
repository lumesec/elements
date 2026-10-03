"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

/** Placeholder props until the component is implemented. */
export type ImgDitherProps = React.ComponentProps<"div">;

/** Placeholder: Dither ramp. Being implemented. */
export function ImgDither({ className, ...props }: ImgDitherProps) {
  return (
    <div data-slot="img-dither" className={cn("rounded-xl border border-dashed border-border p-6 text-[13px] text-muted-foreground", className)} {...props}>
      Dither ramp
    </div>
  );
}
