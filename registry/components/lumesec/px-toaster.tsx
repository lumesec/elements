"use client";

import * as React from "react";

import { prefersReducedMotion } from "@/lib/lumesec/motion";
import { usePixelCanvas, type PixelFrame } from "@/lib/lumesec/pixel-canvas";
import { STATUS_COLORS, STATUS_ICONS, type StatusTone } from "@/lib/lumesec/pixel-font";
import { cn } from "@/lib/utils";

/** Toast type: picks the pixel icon, the colour and the ARIA role (`error` toasts are alerts). */
export type PxToastType = StatusTone;

/** Viewport corner the stack is pinned to. */
export type PxToasterPosition = "bottom-right" | "bottom-left" | "top-right";

/** A button on the toast. Clicking it calls `onClick` and dismisses the toast. */
export interface PxToastAction {
  label: string;
  onClick?: () => void;
}

/** What `show()` accepts. */
export interface PxToastOptions {
  /** Bold first line. */
  title?: React.ReactNode;
  /** Muted second line. */
  description?: React.ReactNode;
  /** Default `info`. */
  type?: PxToastType;
  /** Milliseconds before the toast leaves, default 4500. 0 or less keeps it until dismissed. */
  duration?: number;
  /** Optional action button. */
  action?: PxToastAction;
}

/** Imperative handle of `PxToaster`, passed through `ref`. */
export interface PxToasterHandle {
  /** Adds a toast and returns its id. Showing more than `max` dismisses the oldest. */
  show(toast?: PxToastOptions): number;
  /** Starts the exit of the toast with that id. Unknown or leaving ids are ignored. */
  dismiss(id: number): void;
}

export interface PxToasterProps extends Omit<React.ComponentProps<"div">, "ref" | "children"> {
  /** Handle with `show()` and `dismiss()`. */
  ref?: React.Ref<PxToasterHandle>;
  /** Pins the stack to a viewport corner with `position: fixed`, up to 360 px wide. Without it the stack stays in the flow. */
  position?: PxToasterPosition;
  /** Maximum toasts on screen; one more dismisses the oldest. */
  max?: number;
  /** Called when a toast is added. */
  onShow?: (id: number, type: PxToastType) => void;
  /** Called when a toast starts leaving: timer, dismiss button, action button, overflow or `dismiss()`. */
  onDismiss?: (id: number) => void;
}

interface ToastRecord {
  id: number;
  type: PxToastType;
  title?: React.ReactNode;
  description?: React.ReactNode;
  action?: PxToastAction;
  leaving: boolean;
}

/** Remaining time of a toast, counted down by the draw loop so hover can pause it. */
interface ToastTimer {
  life: number;
  left: number;
}

const POSITION_CLASSES: Record<PxToasterPosition, string> = {
  "bottom-right": "right-4 bottom-[calc(16px+env(safe-area-inset-bottom,0px))]",
  "bottom-left": "left-4 bottom-[calc(16px+env(safe-area-inset-bottom,0px))]",
  "top-right": "right-4 top-[calc(16px+env(safe-area-inset-top,0px))]",
};

/**
 * Toast stack. Each toast has a pixel type icon and a timer bar that drains along its bottom edge;
 * hovering or focusing the stack pauses every timer. Toasts are added through the `show()` handle, and
 * the stack can be pinned to a viewport corner.
 *
 * @example
 * const toaster = React.useRef<PxToasterHandle>(null);
 * <PxToaster ref={toaster} position="bottom-right" />
 * toaster.current?.show({ title: "Changes saved", type: "success" });
 */
export function PxToaster({ ref, position, max = 4, onShow, onDismiss, className, ...props }: PxToasterProps) {
  const [toasts, setToasts] = React.useState<ToastRecord[]>([]);
  // the list is also kept in a ref, so several show() calls in one tick see each other
  const list = React.useRef<ToastRecord[]>([]);
  const timers = React.useRef(new Map<number, ToastTimer>());
  const nodes = React.useRef(new Map<number, HTMLDivElement>());
  const sequence = React.useRef(0);
  const paused = React.useRef(false);
  const removals = React.useRef(new Set<number>());

  const settings = React.useRef({ max, onShow, onDismiss });
  React.useEffect(() => {
    settings.current = { max, onShow, onDismiss };
  });

  const commit = React.useCallback((next: ToastRecord[]) => {
    list.current = next;
    setToasts(next);
  }, []);

  const { ref: canvasRef, redraw } = usePixelCanvas(draw);

  const dismiss = React.useCallback(
    (id: number) => {
      const toast = list.current.find((item) => item.id === id);
      if (!toast || toast.leaving) return;
      commit(list.current.map((item) => (item.id === id ? { ...item, leaving: true } : item)));
      const removal = window.setTimeout(
        () => {
          removals.current.delete(removal);
          timers.current.delete(id);
          commit(list.current.filter((item) => item.id !== id));
          redraw();
        },
        prefersReducedMotion() ? 0 : 320,
      );
      removals.current.add(removal);
      settings.current.onDismiss?.(id);
      redraw();
    },
    [commit, redraw],
  );

  // icons and draining timer bars; a timer that runs out dismisses its toast
  function draw({ palette, delta, clear, dot }: PixelFrame) {
    clear();
    for (const toast of list.current) {
      if (toast.leaving) continue;
      const timer = timers.current.get(toast.id);
      if (!timer) continue;
      if (!paused.current && timer.life > 0) {
        timer.left -= delta * 1000;
        if (timer.left <= 0) {
          dismiss(toast.id);
          continue;
        }
      }
      const node = nodes.current.get(toast.id);
      if (!node) continue;
      const x0 = node.offsetLeft;
      const y0 = node.offsetTop;
      const width = node.offsetWidth;
      const height = node.offsetHeight;
      const color = palette[STATUS_COLORS[toast.type]];
      for (const [x, y] of STATUS_ICONS[toast.type]) dot(x0 + 13 + x * 2.4, y0 + 13 + y * 2.4, color, 1, 2.1);
      if (timer.life > 0) {
        const share = timer.left / timer.life;
        for (let x = x0 + 6; x < x0 + 6 + (width - 12) * share; x += 3) dot(x, y0 + height - 5, color, paused.current ? 0.35 : 0.8, 2);
      }
    }
    return list.current.length > 0;
  }

  const show = React.useCallback(
    (options: PxToastOptions = {}) => {
      const type = options.type && options.type in STATUS_ICONS ? options.type : "info";
      const id = ++sequence.current;
      const duration = options.duration ?? 4500;
      timers.current.set(id, { life: duration, left: duration });
      commit([...list.current, { id, type, title: options.title, description: options.description, action: options.action, leaving: false }]);
      const live = list.current.filter((item) => !item.leaving);
      if (live.length > settings.current.max) dismiss(live[0].id);
      settings.current.onShow?.(id, type);
      redraw();
      return id;
    },
    [commit, dismiss, redraw],
  );

  React.useImperativeHandle(ref, () => ({ show, dismiss }), [show, dismiss]);

  React.useEffect(() => {
    const pending = removals.current;
    return () => pending.forEach((removal) => window.clearTimeout(removal));
  }, []);

  const register = React.useCallback((id: number, node: HTMLDivElement | null) => {
    if (node) nodes.current.set(id, node);
    else nodes.current.delete(id);
  }, []);

  const pause = () => {
    paused.current = true;
  };
  const resume = () => {
    paused.current = false;
    redraw();
  };

  return (
    <div
      data-slot="px-toaster"
      data-position={position}
      className={cn(
        "block text-foreground",
        position && "pointer-events-none fixed z-[1000] w-[min(360px,calc(100vw-32px))]",
        position && POSITION_CLASSES[position],
        className,
      )}
      {...props}
    >
      <div
        role="region"
        aria-label="Notifications"
        aria-live="polite"
        className="relative flex flex-col gap-2"
        onPointerEnter={pause}
        onPointerLeave={resume}
        onFocus={pause}
        onBlur={resume}
      >
        <canvas
          ref={canvasRef}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-[2] block h-full w-full [image-rendering:pixelated]"
        />
        {toasts.map((toast) => (
          <Toast key={toast.id} toast={toast} register={register} onDismiss={dismiss} />
        ))}
      </div>
    </div>
  );
}

const ENTER_KEYFRAMES: Keyframe[] = [
  { opacity: 0, transform: "translateY(14px) scale(.96)" },
  { opacity: 1, transform: "none" },
];

function Toast({
  toast,
  register,
  onDismiss,
}: {
  toast: ToastRecord;
  register: (id: number, node: HTMLDivElement | null) => void;
  onDismiss: (id: number) => void;
}) {
  const node = React.useRef<HTMLDivElement>(null);
  const { id, type, title, description, action, leaving } = toast;

  React.useLayoutEffect(() => {
    const element = node.current;
    if (!element) return;
    register(id, element);
    if (!prefersReducedMotion()) element.animate(ENTER_KEYFRAMES, { duration: 320, easing: "cubic-bezier(.2,.9,.3,1.15)" });
    return () => register(id, null);
  }, [id, register]);

  return (
    <div
      ref={node}
      role={type === "error" ? "alert" : "status"}
      data-state={leaving ? "closed" : "open"}
      className={cn(
        "pointer-events-auto grid max-h-[140px] grid-cols-[20px_1fr_auto] items-start gap-2.5 overflow-hidden rounded-xl border border-border bg-card pt-3 pr-2.5 pb-3.5 pl-3 shadow-[0_12px_28px_-16px_rgba(0,0,0,.5)]",
        "[transition:opacity_.25s,transform_.3s,margin_.3s,max-height_.3s,padding_.3s] motion-reduce:transition-none",
        leaving && "-mb-2 max-h-0 pt-0 pb-0 opacity-0 [transform:translateX(24px)]",
      )}
    >
      <span />
      <span className="grid min-w-0 gap-[2px]">
        <b className="text-[13.5px] font-semibold">{title}</b>
        {description ? <span className="text-[12.5px] text-muted-foreground">{description}</span> : null}
      </span>
      <span className="flex items-center gap-1">
        {action ? (
          <button
            type="button"
            onClick={() => {
              action.onClick?.();
              onDismiss(id);
            }}
            className={cn(
              "inline-flex h-[26px] cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-border bg-card px-[9px] font-[inherit] text-[12px] font-medium whitespace-nowrap text-foreground select-none hover:bg-muted",
              "[transition:transform_.15s_cubic-bezier(.2,.8,.2,1),background-color_.2s,border-color_.2s,color_.2s] active:[transform:scale(.95)]",
              "outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-lumesec",
            )}
          >
            {action.label}
          </button>
        ) : null}
        <button
          type="button"
          aria-label="Dismiss"
          onClick={() => onDismiss(id)}
          className="grid size-6 cursor-pointer place-items-center rounded-md border-0 bg-transparent p-0 text-muted-foreground outline-none select-none hover:bg-foreground/8 hover:text-foreground focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-lumesec"
        >
          <svg viewBox="0 0 12 12" aria-hidden="true" className="size-[11px] fill-none stroke-current [stroke-linecap:round] [stroke-width:1.8]">
            <path d="M3 3l6 6M9 3l-6 6" />
          </svg>
        </button>
      </span>
    </div>
  );
}
