import { DocsFrame } from "@/components/docs/docs-frame";
import { getNav } from "@/lib/nav";

export default function DocsLayout({ children }: { children: React.ReactNode }) {
  return <DocsFrame nav={getNav()}>{children}</DocsFrame>;
}
