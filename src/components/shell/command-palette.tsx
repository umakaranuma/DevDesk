"use client";
import { CheckSquare, ClipboardList, FileText, FolderKanban, NotebookPen, Plus, Search, type LucideIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { Dialog } from "radix-ui";
import { useEffect, useState } from "react";
import { useDocumentSearch, useProjects, useRequirements, useTasks } from "@/lib/data";
import { cx } from "../ui/kit";
import { useUI } from "../workspace-ui";
import { NAV_ITEMS } from "./nav";

interface Result {
  key: string;
  label: string;
  hint: string;
  icon: LucideIcon;
  run: () => void;
}

export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Dialog.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 animate-fade-in bg-slate-950/45 backdrop-blur-[2px]" />
        <Dialog.Content aria-describedby={undefined} className="fixed inset-x-3 top-[10vh] z-50 mx-auto max-w-xl animate-rise overflow-hidden rounded-2xl border border-line bg-surface shadow-pop">
          <Dialog.Title className="sr-only">Search and commands</Dialog.Title>
          {open && <Palette onClose={onClose} />}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function Palette({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const { openTask, openQuickAdd, openActivity } = useUI();
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const tasks = useTasks();
  const projects = useProjects();
  const requirements = useRequirements();
  const documents = useDocumentSearch(query);
  const q = query.trim().toLowerCase();
  const match = (text: string) => text.toLowerCase().includes(q);
  const go = (href: string) => () => router.push(href);

  const actions: Result[] = [
    { key: "new-task", label: "New task", hint: "Action", icon: Plus, run: () => openQuickAdd({ title: query.trim() || undefined }) },
    { key: "log", label: "Log activity", hint: "Action", icon: NotebookPen, run: () => openActivity({ title: query.trim() || undefined }) },
  ];
  const pages: Result[] = NAV_ITEMS.map((n) => ({ key: n.href, label: n.label, hint: "Go to", icon: n.icon, run: go(n.href) }));

  const results: Result[] = !q
    ? [...actions, ...pages]
    : [
        ...(tasks.data ?? []).filter((t) => match(`${t.ref} ${t.title}`)).slice(0, 8).map((t) => ({
          key: t.id, label: t.title, hint: t.ref, icon: CheckSquare, run: () => openTask(t.id),
        })),
        ...(projects.data ?? []).filter((p) => match(`${p.code} ${p.name}`)).slice(0, 4).map((p) => ({
          key: p.id, label: p.name, hint: "Project", icon: FolderKanban, run: go(`/projects/${p.id}`),
        })),
        ...(requirements.data ?? []).filter((r) => match(`${r.ref} ${r.title}`)).slice(0, 4).map((r) => ({
          key: r.id, label: r.title, hint: r.ref, icon: ClipboardList, run: go(`/requirements?id=${r.id}`),
        })),
        ...(documents.data ?? []).slice(0, 6).map((d) => ({
          key: d.id, label: d.title, hint: "Document", icon: FileText, run: go(`/documents/${d.id}`),
        })),
        ...pages.filter((p) => match(p.label)),
        ...actions,
      ];

  useEffect(() => setIndex(0), [query]);

  const run = (result: Result) => {
    onClose();
    // Let the palette finish closing before another dialog opens.
    setTimeout(result.run, 10);
  };

  return (
    <>
      <div className="flex items-center gap-3 border-b border-line px-4">
        <Search className="size-5 text-subtle" />
        <input
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") { e.preventDefault(); setIndex((i) => Math.min(i + 1, results.length - 1)); }
            if (e.key === "ArrowUp") { e.preventDefault(); setIndex((i) => Math.max(i - 1, 0)); }
            if (e.key === "Enter" && results[index]) run(results[index]);
          }}
          placeholder="Search tasks, documents and projects…"
          aria-label="Search"
          className="h-14 flex-1 bg-transparent text-base outline-none"
        />
        <kbd className="rounded-md border border-line px-1.5 py-0.5 text-[11px] font-semibold text-subtle">Esc</kbd>
      </div>
      <ul className="scrollbar-thin max-h-[55vh] overflow-y-auto p-2" role="listbox">
        {results.map((r, i) => (
          <li key={r.key} role="option" aria-selected={i === index}>
            <button
              type="button"
              ref={(el) => { if (i === index) el?.scrollIntoView({ block: "nearest" }); }}
              onClick={() => run(r)}
              onMouseMove={() => setIndex(i)}
              className={cx("flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm", i === index && "bg-primary-soft")}
            >
              <r.icon className={cx("size-4", i === index ? "text-primary" : "text-subtle")} />
              <span className="min-w-0 flex-1 truncate font-medium">{r.label}</span>
              <span className="text-xs text-subtle">{r.hint}</span>
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}
