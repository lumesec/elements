"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

/** Placeholder props until the component is implemented. */
export type HomeRoomProps = React.ComponentProps<"div">;

/** Placeholder: Room card. Being implemented. */
export function HomeRoom({ className, ...props }: HomeRoomProps) {
  return (
    <div data-slot="home-room" className={cn("rounded-xl border border-dashed border-border p-6 text-[13px] text-muted-foreground", className)} {...props}>
      Room card
    </div>
  );
}
