"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

/** Placeholder props until the component is implemented. */
export type ImgApertureProps = React.ComponentProps<"div">;

/** Placeholder: Aperture. Being implemented. */
export function ImgAperture({ className, ...props }: ImgApertureProps) {
  return (
    <div data-slot="img-aperture" className={cn("rounded-xl border border-dashed border-border p-6 text-[13px] text-muted-foreground", className)} {...props}>
      Aperture
    </div>
  );
}
