"use client";
import { Archive, BookmarkPlus, CalendarDays, Columns3, List, ListTodo, Plus, Search, X } from "lucide-react";
import { useEffect, useState } from "react";
import { useSession } from "@/components/session";
import { TaskBoard } from "@/components/tasks/board";
import { TaskCalendar } from "@/components/tasks/calendar";
import { TaskRowItem } from "@/components/tasks/task-bits";
import { Button, Card, CardHeader, cx, EmptyState, Input, Loadable, PageHeader, Segmented, Select } from "@/components/ui/kit";
import { useAsk } from "@/components/ui/overlay";
import { useUI } from "@/components/workspace-ui";
import { isOpen, PRIORITIES, PRIORITY_META, projectColor, STATUS_META, STATUSES, TYPE_LABEL, TYPES } from "@/lib/constants";
import { addDays, weekRange } from "@/lib/dates";
import { useModules, useMyProjects, useTasks } from "@/lib/data";
import type { TaskRow, TaskStatus } from "@/lib/types";

const EMPTY = { q: "", project: "", module: "", type: "", status: "", priority: "", scheduled: "", due: "", group: "status" };
type Filters = typeof EMPTY;
const VIEWS_KEY = "devdesk-task-views";
/** What is being worked on comes first; finished work last. */
const LIST_ORDER: TaskStatus[] = ["in_progress", "testing", "blocked", "planned", "inbox", "backlog", "on_hold", "completed", "cancelled"];

export default function TasksPage() {
  const { today, workspace, userId } = useSession();
  const { openQuickAdd } = useUI();
  const ask = useAsk();
  const { visible } = useMyProjects();
  const modules = useModules();
  const [view, setView] = useState<"list" | "board" | "calendar" | "archived">("list");
  const [filters, setFilters] = useState<Filters>(EMPTY);
  const [saved, setSaved] = useState<{ name: string; filters: Filters; view: typeof view }[]>([]);
  const tasks = useTasks({ archived: view === "archived" });
  const [unfolded, setUnfolded] = useState<string[]>([]);
  const storageKey = `${VIEWS_KEY}:${userId}`;

  useEffect(() => {
    try {
      setSaved(JSON.parse(localStorage.getItem(storageKey) ?? "[]"));
    } catch {
      setSaved([]);
    }
    const params = new URLSearchParams(window.location.search);
    setFilters((f) => ({ ...f, project: params.get("project") ?? "", status: params.get("status") ?? "" }));
  }, [storageKey]);

  const persist = (next: typeof saved) => {
    setSaved(next);
    localStorage.setItem(storageKey, JSON.stringify(next));
  };

  const set = (key: keyof Filters) => (e: { target: { value: string } }) =>
    setFilters((f) => ({ ...f, [key]: e.target.value, ...(key === "project" ? { module: "" } : {}) }));

  const week = weekRange(today, workspace.week_start);
  const inDate = (value: string | null, mode: string, task: TaskRow) => {
    if (!mode) return true;
    if (mode === "none") return !value;
    if (!value) return false;
    if (mode === "today") return value === today;
    if (mode === "tomorrow") return value === addDays(today, 1);
    if (mode === "week") return value >= week.start && value <= week.end;
    return value < today && isOpen(task.status);
  };

  const q = filters.q.trim().toLowerCase();
  const list = (tasks.data ?? []).filter(
    (t) =>
      (!q || `${t.ref} ${t.title} ${t.description}`.toLowerCase().includes(q)) &&
      (!filters.project || (filters.project === "none" ? !t.project_id : t.project_id === filters.project)) &&
      (!filters.module || t.module_id === filters.module) &&
      (!filters.type || t.type === filters.type) &&
      (!filters.status || (filters.status === "open" ? isOpen(t.status) : t.status === filters.status)) &&
      (!filters.priority || t.priority === filters.priority) &&
      inDate(t.schedule_date, filters.scheduled, t) &&
      inDate(t.due_date, filters.due, t),
  );

  const groups: { key: string; label: string; items: TaskRow[] }[] =
    filters.group === "status"
      ? LIST_ORDER.map((s) => ({ key: s, label: STATUS_META[s].label, items: list.filter((t) => t.status === s) }))
      : filters.group === "priority"
        ? PRIORITIES.map((p) => ({ key: p, label: PRIORITY_META[p].label, items: list.filter((t) => t.priority === p) }))
        : filters.group === "project"
          ? [...visible.map((p) => ({ key: p.id, label: p.name, items: list.filter((t) => t.project_id === p.id) })),
             { key: "none", label: "No project", items: list.filter((t) => !visible.some((p) => p.id === t.project_id)) }]
          : [{ key: "all", label: "All tasks", items: list }];
  const shown = groups.filter((g) => g.items.length);
  const filtered = Object.entries(filters).some(([k, v]) => k !== "group" && v);

  const saveView = async () => {
    const answer = await ask({ title: "Save this view", confirmLabel: "Save", fields: [{ name: "name", label: "Name", required: true }] });
    if (answer) persist([...saved.filter((s) => s.name !== answer.name), { name: answer.name, filters, view }]);
  };

  return (
    <>
      <PageHeader
        title="Tasks"
        subtitle={`${list.length} ${view === "archived" ? "archived" : "task"}${list.length === 1 ? "" : "s"}${filtered ? " match your filters" : ""}`}
        actions={<>
          <Segmented
            label="View"
            value={view}
            onChange={setView}
            options={[
              { value: "list", label: "List", icon: List }, { value: "board", label: "Board", icon: Columns3 },
              { value: "calendar", label: "Calendar", icon: CalendarDays }, { value: "archived", label: "Archived", icon: Archive },
            ]}
          />
          <Button variant="primary" onClick={() => openQuickAdd({ projectId: filters.project && filters.project !== "none" ? filters.project : undefined })}><Plus className="size-4" /> New task</Button>
        </>}
      />

      {visible.length > 0 && (
        <div className="mb-4 flex gap-2 overflow-x-auto [scrollbar-width:none]" role="group" aria-label="Project">
          {[
            { id: "", name: "Everything", color: "" },
            ...visible.map((p) => ({ id: p.id, name: p.name, color: projectColor(p.color) })),
            { id: "none", name: "No project", color: "" },
          ].map((p) => {
            const count = (tasks.data ?? []).filter((t) => isOpen(t.status) && (!p.id || (p.id === "none" ? !t.project_id : t.project_id === p.id))).length;
            return (
              <button
                key={p.id}
                type="button"
                aria-pressed={filters.project === p.id}
                onClick={() => setFilters((f) => ({ ...f, project: p.id, module: "" }))}
                className={cx(
                  "inline-flex shrink-0 items-center gap-2 rounded-full border px-3.5 py-1.5 text-sm transition",
                  filters.project === p.id ? "border-primary bg-primary-soft font-medium text-primary" : "border-line bg-surface text-muted hover:text-ink",
                )}
              >
                {p.color && <span className="size-2 rounded-[3px]" style={{ background: p.color }} />}
                {p.name}
                {view !== "archived" && <span className="text-xs tabular-nums text-subtle">{count}</span>}
              </button>
            );
          })}
        </div>
      )}

      <Card className="mb-4 space-y-2 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-52 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-subtle" />
            <Input value={filters.q} onChange={set("q")} placeholder="Filter by text or reference" className="!h-9 pl-9" aria-label="Filter by text" />
          </div>
          {saved.map((s) => (
            <span key={s.name} className="inline-flex h-9 items-center gap-1 rounded-lg bg-primary-soft pl-3 pr-1 text-[13px] font-medium text-primary">
              <button type="button" onClick={() => { setFilters(s.filters); setView(s.view); }}>{s.name}</button>
              <button type="button" aria-label={`Delete view ${s.name}`} onClick={() => persist(saved.filter((x) => x.name !== s.name))} className="grid size-7 place-items-center rounded-md hover:bg-surface"><X className="size-3.5" /></button>
            </span>
          ))}
          {filtered && <Button size="sm" variant="ghost" onClick={() => setFilters({ ...EMPTY, group: filters.group })}><X className="size-4" /> Clear</Button>}
          <Button size="sm" variant="ghost" onClick={saveView}><BookmarkPlus className="size-4" /> Save view</Button>
        </div>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(8.75rem,1fr))] gap-2">
          {filters.project && filters.project !== "none" && (
            <FilterSelect label="Module" value={filters.module} onChange={set("module")} options={(modules.data ?? []).filter((m) => m.project_id === filters.project).map((m) => [m.id, m.name])} />
          )}
          <FilterSelect label="Type" value={filters.type} onChange={set("type")} options={TYPES.map((t) => [t, TYPE_LABEL[t]])} />
          <FilterSelect label="Status" value={filters.status} onChange={set("status")} options={[["open", "All open"], ...STATUSES.map((s) => [s, STATUS_META[s].label])]} />
          <FilterSelect label="Priority" value={filters.priority} onChange={set("priority")} options={PRIORITIES.map((p) => [p, PRIORITY_META[p].label])} />
          <FilterSelect label="Scheduled" value={filters.scheduled} onChange={set("scheduled")} options={[["today", "Today"], ["tomorrow", "Tomorrow"], ["week", "This week"], ["past", "Past"], ["none", "Unscheduled"]]} />
          <FilterSelect label="Due" value={filters.due} onChange={set("due")} options={[["today", "Today"], ["week", "This week"], ["past", "Overdue"], ["none", "No due date"]]} />
          {view === "list" && (
            <Select value={filters.group} onChange={set("group")} aria-label="Group by" className="!h-9 !text-[13px]">
              <option value="status">Group: Status</option>
              <option value="priority">Group: Priority</option>
              <option value="project">Group: Project</option>
              <option value="none">No grouping</option>
            </Select>
          )}
        </div>
      </Card>

      <Loadable queries={[tasks]}>
        {view === "board" ? (
          <TaskBoard tasks={list} projectId={filters.project && filters.project !== "none" ? filters.project : undefined} />
        ) : view === "calendar" ? (
          <TaskCalendar tasks={list} />
        ) : shown.length ? (
          <div className="space-y-4">
            {shown.map((group) => {
              // Finished work stays folded away until asked for.
              const foldable = filters.group === "status" && (group.key === "completed" || group.key === "cancelled") && !filters.status && !q;
              const folded = foldable && !unfolded.includes(group.key);
              return (
                <Card key={group.key}>
                  <CardHeader
                    title={group.label}
                    count={group.items.length}
                    action={foldable && (
                      <Button size="sm" variant="ghost" aria-expanded={!folded} onClick={() => setUnfolded((u) => (folded ? [...u, group.key] : u.filter((k) => k !== group.key)))}>
                        {folded ? "Show" : "Hide"}
                      </Button>
                    )}
                  />
                  {folded ? <div className="pb-2" /> : <ul className="p-2">{group.items.map((t) => <TaskRowItem key={t.id} task={t} showSchedule />)}</ul>}
                </Card>
              );
            })}
          </div>
        ) : (
          <Card>
            <EmptyState
              icon={ListTodo}
              title={filtered ? "No tasks match" : view === "archived" ? "Nothing archived" : "No tasks yet"}
              description={filtered ? "Try removing a filter." : undefined}
              action={!filtered && view !== "archived" ? <Button variant="primary" onClick={() => openQuickAdd()}>Add your first task</Button> : undefined}
            />
          </Card>
        )}
      </Loadable>
    </>
  );
}

function FilterSelect({ label, value, onChange, options }: {
  label: string; value: string; onChange: (e: { target: { value: string } }) => void; options: string[][];
}) {
  return (
    <Select value={value} onChange={onChange} aria-label={label} className={`!h-9 !text-[13px] ${value ? "!border-primary !text-primary" : ""}`}>
      <option value="">{label}: All</option>
      {options.map(([v, text]) => <option key={v} value={v}>{text}</option>)}
    </Select>
  );
}
