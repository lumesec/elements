"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

/** Placeholder props until the component is implemented. */
export type ImgGlitchProps = React.ComponentProps<"div">;

/** Placeholder: Glitch settle. Being implemented. */
export function ImgGlitch({ className, ...props }: ImgGlitchProps) {
  return (
    <div data-slot="img-glitch" className={cn("rounded-xl border border-dashed border-border p-6 text-[13px] text-muted-foreground", className)} {...props}>
      Glitch settle
    </div>
  );
}
