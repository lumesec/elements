"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

/** Placeholder props until the component is implemented. */
export type TnAgendaProps = React.ComponentProps<"div">;

/** Placeholder: Day agenda. Being implemented. */
export function TnAgenda({ className, ...props }: TnAgendaProps) {
  return (
    <div data-slot="tn-agenda" className={cn("rounded-xl border border-dashed border-border p-6 text-[13px] text-muted-foreground", className)} {...props}>
      Day agenda
    </div>
  );
}
