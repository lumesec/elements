"use client";

import * as React from "react";

import { HomeButton, type ButtonGesture } from "@/components/lumesec/home-button";

interface LogEntry {
  id: number;
  time: string;
  gesture: ButtonGesture;
}

const LOG_LENGTH = 5;

const pad = (value: number) => String(value).padStart(2, "0");

/** Local wall-clock time, read in the event handler (never during render). */
function clockTime(date: Date) {
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

export default function HomeButtonDemo() {
  const [log, setLog] = React.useState<LogEntry[]>([]);
  const nextId = React.useRef(0);

  function handleGesture(gesture: ButtonGesture) {
    const entry: LogEntry = { id: nextId.current, time: clockTime(new Date()), gesture };
    nextId.current += 1;
    setLog((entries) => [entry, ...entries].slice(0, LOG_LENGTH));
  }

  return (
    <div className="flex w-full max-w-[600px] flex-wrap items-start justify-center gap-4">
      <HomeButton onGesture={handleGesture} />
      <div className="w-full max-w-[340px] rounded-xl border border-border bg-card px-3.5 py-3 sm:w-[220px]">
        <p className="m-0 font-mono text-[11.5px] leading-4 text-muted-foreground">onGesture</p>
        <ol className="m-0 mt-2 grid list-none gap-0.5 p-0 font-mono text-[12px] leading-[18px] tabular-nums">
          {Array.from({ length: LOG_LENGTH }, (_, index) => {
            const entry = log[index];
            return entry ? (
              <li key={entry.id} className="flex gap-3 text-foreground">
                <span className="text-muted-foreground">{entry.time}</span>
                <span>{entry.gesture}</span>
              </li>
            ) : (
              <li key={`empty-${index}`} aria-hidden="true" className="text-muted-foreground/50">
                ·
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}
