"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

/** Placeholder props until the component is implemented. */
export type HomeRulesProps = React.ComponentProps<"div">;

/** Placeholder: Automation rule. Being implemented. */
export function HomeRules({ className, ...props }: HomeRulesProps) {
  return (
    <div data-slot="home-rules" className={cn("rounded-xl border border-dashed border-border p-6 text-[13px] text-muted-foreground", className)} {...props}>
      Automation rule
    </div>
  );
}
