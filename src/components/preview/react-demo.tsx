"use client";

import * as React from "react";

import { demos } from "@/generated/demos";
import reactTags from "@/generated/react-tags.json";

const reactSet = new Set<string>(reactTags);

/** Whether a tag is a native React component (it has a demo in registry/examples). */
export const isReactTag = (tag: string) => reactSet.has(tag);

type DemoComponent = React.ComponentType;

const cache = new Map<string, DemoComponent>();

/** Load a React demo once `when` is true. Returns the component when ready. */
export function useReactDemo(tag: string, when: boolean) {
  const [demo, setDemo] = React.useState<DemoComponent | null>(() => cache.get(tag) ?? null);
  React.useEffect(() => {
    if (!when || cache.has(tag)) {
      if (cache.has(tag)) setDemo(() => cache.get(tag) ?? null);
      return;
    }
    const load = demos[tag];
    if (!load) return;
    let live = true;
    load()
      .then((module) => {
        cache.set(tag, module.default);
        if (live) setDemo(() => module.default);
      })
      .catch((error: unknown) => console.error("[preview] failed to load demo", tag, error));
    return () => {
      live = false;
    };
  }, [tag, when]);
  return demo;
}

/** Catches a crashing demo so one broken preview never takes the page down. */
export class DemoBoundary extends React.Component<{ tag: string; children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    console.error("[preview] demo crashed", this.props.tag, error);
  }

  render() {
    if (this.state.failed) {
      return <span className="font-mono text-[11px] text-muted-foreground">Preview unavailable</span>;
    }
    return this.props.children;
  }
}
