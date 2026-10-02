"use client";

import * as React from "react";

import { useCopy } from "@/components/code/copy-button";
import { CheckIcon, ChevronDownIcon, CopyIcon, FileIcon } from "@/components/icons";
import type { RegistryFile } from "@/lib/registry-files";
import { track } from "@/lib/track";
import { cn } from "@/lib/utils";

type Loaded = { code: string; html: string; lines: number };
const cache = new Map<string, Promise<Loaded>>();
const load = (src: string) => {
  if (!cache.has(src)) cache.set(src, fetch(`/source/${src}`).then((r) => r.json()));
  return cache.get(src)!;
};

/** Numbered steps; each file loads its highlighted source when opened. */
export function SourceFiles({ files, tag }: { files: RegistryFile[]; tag: string }) {
  return (
    <ol className="divide-y divide-border">
      {files.map((f, i) => (
        <SourceFile key={f.source} file={f} index={i + 1} tag={tag} defaultOpen={i === files.length - 1} />
      ))}
      <li className="flex gap-3 px-3.5 py-3 text-[13px] text-muted-foreground">
        <span className="tabular flex size-5 shrink-0 items-center justify-center rounded border border-border font-mono text-[10.5px]">{files.length + 1}</span>
        <span>
          Adjust the <code className="font-mono text-[12px] text-foreground">@/lib</code> and <code className="font-mono text-[12px] text-foreground">@/components</code> imports if your aliases differ.
        </span>
      </li>
    </ol>
  );
}

function SourceFile({ file, index, tag, defaultOpen }: { file: RegistryFile; index: number; tag: string; defaultOpen?: boolean }) {
  const [open, setOpen] = React.useState(Boolean(defaultOpen));
  const [data, setData] = React.useState<Loaded | null>(null);
  const [expanded, setExpanded] = React.useState(false);
  const { copied, copy } = useCopy();

  React.useEffect(() => {
    if (open && !data) load(file.source).then(setData);
  }, [open, data, file.source]);

  return (
    <li>
      <div className="flex items-center gap-3 px-3.5 py-2.5">
        <span className="tabular flex size-5 shrink-0 items-center justify-center rounded border border-border font-mono text-[10.5px] text-muted-foreground">{index}</span>
        <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="flex min-w-0 flex-1 items-center gap-2 text-left">
          <span className="min-w-0">
            <span className="block text-[13.5px] font-medium">{file.title}</span>
            <span className="flex items-center gap-1.5 truncate font-mono text-[11.5px] text-muted-foreground">
              <FileIcon size={12} className="shrink-0" />
              {file.target}
              {data && <span className="text-caption">· {data.lines} lines</span>}
            </span>
          </span>
          <ChevronDownIcon size={14} className={cn("ml-auto shrink-0 text-muted-foreground transition-transform duration-300", open && "rotate-180")} />
        </button>
        {file.types && <TypesButton src={file.types} target={file.target.replace(/.js$/, ".d.ts")} tag={tag} />}
        <button
          type="button"
          aria-label={`Copy ${file.target}`}
          title="Copy file"
          onClick={async () => {
            const d = data ?? (await load(file.source));
            setData(d);
            copy(d.code);
            track("copy_code", tag, { file: file.target });
          }}
          className="relative inline-flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          {copied ? <CheckIcon size={14} className="text-success" /> : <CopyIcon size={14} />}
        </button>
      </div>
      {open && (
        <div className="border-t border-border bg-[var(--code-bg)]">
          <p className="px-3.5 pt-2.5 text-[12.5px] text-muted-foreground">{file.note}</p>
          {data ? (
            <div className={cn("relative", !expanded && data.lines > 24 && "max-h-[360px] overflow-hidden")}>
              <div className="code-scroll" dangerouslySetInnerHTML={{ __html: data.html }} />
              {!expanded && data.lines > 24 && (
                <div className="absolute inset-x-0 bottom-0 flex h-28 items-end justify-center bg-gradient-to-t from-[var(--code-bg)] to-transparent pb-3">
                  <button type="button" onClick={() => setExpanded(true)} className="rounded-full border border-border bg-background px-3 py-1 text-[12px] font-medium shadow-[var(--shadow-drop-sm)] hover:border-input">
                    Show all {data.lines} lines
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="px-3.5 py-6 font-mono text-[11px] text-muted-foreground">Loading source…</div>
          )}
        </div>
      )}
    </li>
  );
}

/** Copies the .d.ts that sits next to a JavaScript file. */
function TypesButton({ src, target, tag }: { src: string; target: string; tag: string }) {
  const { copied, copy } = useCopy();
  return (
    <button
      type="button"
      title={`Copy ${target}`}
      aria-label={`Copy ${target}`}
      onClick={async () => {
        const d = await load(src);
        copy(d.code);
        track("copy_code", tag, { file: target });
      }}
      className="hidden h-7 shrink-0 items-center gap-1 rounded-md px-2 font-mono text-[11px] text-muted-foreground hover:bg-muted hover:text-foreground sm:inline-flex"
    >
      {copied ? <CheckIcon size={12} className="text-success" /> : null}
      .d.ts
    </button>
  );
}
