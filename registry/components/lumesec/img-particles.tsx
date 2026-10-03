"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

/** Placeholder props until the component is implemented. */
export type ImgParticlesProps = React.ComponentProps<"div">;

/** Placeholder: Particle assembly. Being implemented. */
export function ImgParticles({ className, ...props }: ImgParticlesProps) {
  return (
    <div data-slot="img-particles" className={cn("rounded-xl border border-dashed border-border p-6 text-[13px] text-muted-foreground", className)} {...props}>
      Particle assembly
    </div>
  );
}
