"use client";

/**
 * LumeSec Elements · React bindings
 * https://elements.lumesec.ai/docs/react
 *
 * Renders a LumeSec custom element from React 19 and wires its custom events.
 */
import * as React from "react";

type ReactEventKeys = "onChange" | "onInput" | "onSelect" | "onToggle" | "onError" | "onCopy" | "onReset" | "onSubmit" | "onClose" | "onLoad";

export type LumesecElementProps<E extends HTMLElement> = Omit<React.HTMLAttributes<E>, ReactEventKeys> & {
  ref?: React.Ref<E>;
  children?: React.ReactNode;
};

/** Arrays and plain objects (data such as rows or series) are written as JSON. */
type AttrValue = string | number | boolean | null | undefined | readonly unknown[] | Readonly<Record<string, unknown>>;
/** Any typed event handler: a handler for a specific `CustomEvent<T>` is assignable to this. */
type Handler = ((event: CustomEvent<never>) => void) | undefined;

/** Hands the element to a caller's ref; returns the cleanup of a callback ref. */
function assignRef<E>(ref: React.Ref<E> | undefined, value: E | null): void | (() => void) {
  if (typeof ref === "function") return ref(value);
  if (ref) ref.current = value;
}

/**
 * Attributes are always written as attributes, never as properties. React 19 assigns a
 * prop to a same-named element property when one exists, which breaks on getter-only
 * properties such as `name` on form-associated elements. HTML attribute names are
 * case-insensitive, so the keys are passed upper-cased: React finds no such property,
 * calls setAttribute, and the browser stores the lower-case name.
 */
export function useLumesecElement<E extends HTMLElement>(
  tag: string,
  props: LumesecElementProps<E>,
  attributes: Record<string, AttrValue>,
  handlers: Record<string, Handler>,
) {
  const { ref, ...rest } = props;
  const node = React.useRef<E | null>(null);
  const latest = React.useRef(handlers);
  React.useInsertionEffect(() => {
    latest.current = handlers;
  });

  const names = Object.keys(handlers).filter((name) => handlers[name]);
  const key = names.join(" ");
  React.useEffect(() => {
    const el = node.current;
    if (!el || !key) return;
    const bound = key.split(" ").map((name) => {
      // the element fires CustomEvents; the wrapper typed each handler with its exact detail
      const fn = (event: Event) => latest.current[name]?.(event as CustomEvent<never>);
      el.addEventListener(name, fn);
      return [name, fn] as const;
    });
    return () => bound.forEach(([name, fn]) => el.removeEventListener(name, fn));
  }, [key]);

  const setRef = React.useCallback(
    (value: E | null) => {
      node.current = value;
      return assignRef(ref, value);
    },
    [ref],
  );

  const attrs: Record<string, string | boolean> = {};
  for (const [name, value] of Object.entries(attributes)) {
    if (value === undefined || value === null || value === false) continue;
    attrs[name.toUpperCase()] = value === true ? true : typeof value === "object" ? JSON.stringify(value) : String(value);
  }

  return React.createElement(tag, { ...rest, ...attrs, ref: setRef, suppressHydrationWarning: true });
}
