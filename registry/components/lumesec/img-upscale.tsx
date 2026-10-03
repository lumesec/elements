"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

/** Placeholder props until the component is implemented. */
export type ImgUpscaleProps = React.ComponentProps<"div">;

/** Placeholder: Upscale compare. Being implemented. */
export function ImgUpscale({ className, ...props }: ImgUpscaleProps) {
  return (
    <div data-slot="img-upscale" className={cn("rounded-xl border border-dashed border-border p-6 text-[13px] text-muted-foreground", className)} {...props}>
      Upscale compare
    </div>
  );
}
