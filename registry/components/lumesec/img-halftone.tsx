"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

/** Placeholder props until the component is implemented. */
export type ImgHalftoneProps = React.ComponentProps<"div">;

/** Placeholder: Halftone. Being implemented. */
export function ImgHalftone({ className, ...props }: ImgHalftoneProps) {
  return (
    <div data-slot="img-halftone" className={cn("rounded-xl border border-dashed border-border p-6 text-[13px] text-muted-foreground", className)} {...props}>
      Halftone
    </div>
  );
}
