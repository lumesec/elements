"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

/** Placeholder props until the component is implemented. */
export type ImgSpectralProps = React.ComponentProps<"div">;

/** Placeholder: Frequency build-up. Being implemented. */
export function ImgSpectral({ className, ...props }: ImgSpectralProps) {
  return (
    <div data-slot="img-spectral" className={cn("rounded-xl border border-dashed border-border p-6 text-[13px] text-muted-foreground", className)} {...props}>
      Frequency build-up
    </div>
  );
}
