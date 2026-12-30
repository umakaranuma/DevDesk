"use client";
import {
  Ban, CalendarClock, CalendarDays, Check, Circle, CircleDashed, CircleDot, CirclePause, CircleX,
  Clock3, FlaskConical, ListChecks, OctagonAlert, Play, Signal, Star, Users,
} from "lucide-react";
import type { ReactNode } from "react";
import { PRIORITY_META, STATUS_META, STATUSES } from "@/lib/constants";
import { isOverdue, relativeDate } from "@/lib/dates";
import type { Priority, TaskRow, TaskStatus } from "@/lib/types";
import { useSession } from "../session";
import { Badge, cx } from "../ui/kit";
import { Menu, MenuItem, MenuLabel } from "../ui/overlay";
import { useUI } from "../workspace-ui";

export const STATUS_ICON = {
  inbox: CircleDashed,
  backlog: CircleDashed,
  planned: Circle,
  in_progress: CircleDot,
  testing: FlaskConical,
  blocked: OctagonAlert,
  on_hold: CirclePause,
  completed: Check,
  cancelled: CircleX,
} as const;

export function StatusBadge({ status }: { status: TaskStatus }) {
  const meta = STATUS_META[status];
  return <Badge tone={meta.tone} icon={STATUS_ICON[status]}>{meta.label}</Badge>;
}

export function PriorityBadge({ priority }: { priority: Priority }) {
  const meta = PRIORITY_META[priority];
  return <Badge tone={meta.tone} icon={Signal}>{meta.label}</Badge>;
}

export function StatusMenu({ task, children }: { task: TaskRow; children?: ReactNode }) {
  const { changeStatus } = useUI();
  return (
    <Menu
      trigger={
        <button type="button" className="rounded-full" aria-label={`Status: ${STATUS_META[task.status].label}. Change status`}>
          {children ?? <StatusBadge status={task.status} />}
        </button>
      }
    >
      <MenuLabel>Move to</MenuLabel>
      {STATUSES.map((status) => {
        const Icon = STATUS_ICON[status];
        return (
          <MenuItem key={status} onSelect={() => changeStatus(task, status)}>
            <Icon className="size-4 text-subtle" /> {STATUS_META[status].label}
            {status === task.status && <Check className="ml-auto size-4 text-primary" />}
          </MenuItem>
        );
      })}
    </Menu>
  );
}

export function CompleteToggle({ task }: { task: TaskRow }) {
  const { changeStatus } = useUI();
  const done = task.status === "completed";
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={done}
      aria-label={done ? `Reopen ${task.ref}` : `Complete ${task.ref}`}
      onClick={() => changeStatus(task, done ? "planned" : "completed")}
      className={cx(
        "group/check grid size-5 shrink-0 place-items-center rounded-md border-2 transition",
        done ? "border-success bg-success-soft text-success" : "border-line hover:border-primary hover:bg-primary-soft",
      )}
    >
      <Check className={cx("size-3.5 transition", done ? "opacity-100" : "opacity-0 group-hover/check:opacity-50")} strokeWidth={3} />
    </button>
  );
}

function Meta({ icon: Icon, children, danger }: { icon: typeof Clock3; children: ReactNode; danger?: boolean }) {
  return (
    <span className={cx("inline-flex items-center gap-1", danger && "font-semibold text-danger")}>
      <Icon className="size-3.5" aria-hidden />
      {children}
    </span>
  );
}

export function TaskMeta({ task, showSchedule }: { task: TaskRow; showSchedule?: boolean }) {
  const { today } = useSession();
  const done = task.subtasks.filter((s) => s.is_done).length;
  return (
    <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-subtle">
      <span className="font-mono font-semibold">{task.ref}</span>
      {task.project && (
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2 rounded-full" style={{ background: task.project.color }} />
          {task.project.name}
          {task.module && ` / ${task.module.name}`}
        </span>
      )}
      {task.visibility === "project" && <Meta icon={Users}>Shared</Meta>}
      {showSchedule && task.schedule_date && <Meta icon={CalendarDays}>{relativeDate(task.schedule_date, today)}</Meta>}
      {task.due_date && (
        <Meta icon={CalendarClock} danger={isOverdue(task.due_date, task.status, today)}>
          Due {relativeDate(task.due_date, today)}
        </Meta>
      )}
      {task.subtasks.length > 0 && <Meta icon={ListChecks}>{done}/{task.subtasks.length}</Meta>}
      {task.estimate_min ? <Meta icon={Clock3}>{Math.round((task.estimate_min / 60) * 10) / 10}h</Meta> : null}
      {task.status === "blocked" && task.blocked_reason && <Meta icon={Ban}><span className="max-w-64 truncate">{task.blocked_reason}</span></Meta>}
    </div>
  );
}

export function TaskRowItem({ task, showSchedule, leading, actions, isFocus, onToggleFocus }: {
  task: TaskRow;
  showSchedule?: boolean;
  leading?: ReactNode;
  actions?: ReactNode;
  isFocus?: boolean;
  onToggleFocus?: () => void;
}) {
  const { openTask, changeStatus } = useUI();
  const open = task.status !== "completed" && task.status !== "cancelled";
  return (
    <li className="group flex items-center gap-3 rounded-lg px-3 py-2.5 transition hover:bg-surface-2/70">
      {leading ?? <CompleteToggle task={task} />}
      <button type="button" className="min-w-0 flex-1 text-left" onClick={() => openTask(task.id)}>
        <span className={cx("line-clamp-2 text-sm font-semibold sm:line-clamp-1", task.status === "completed" && "text-subtle line-through")}>
          {task.title}
        </span>
        <TaskMeta task={task} showSchedule={showSchedule} />
      </button>
      <div className="flex shrink-0 items-center gap-1.5">
        {actions}
        {open && task.status !== "in_progress" && (
          <button
            type="button"
            onClick={() => changeStatus(task, "in_progress")}
            className="hidden rounded-md p-1.5 text-subtle opacity-0 transition hover:bg-primary-soft hover:text-primary focus-visible:opacity-100 group-hover:opacity-100 sm:block"
            aria-label={`Start ${task.ref}`}
            title="Start"
          >
            <Play className="size-4" />
          </button>
        )}
        {onToggleFocus && (
          <button
            type="button"
            onClick={onToggleFocus}
            aria-pressed={isFocus}
            aria-label={isFocus ? "Remove from focus" : "Add to focus"}
            title={isFocus ? "Remove from focus" : "Focus on this"}
            className={cx(
              "rounded-md p-1.5 transition hover:bg-warning-soft",
              isFocus ? "text-warning" : "text-subtle opacity-0 focus-visible:opacity-100 group-hover:opacity-100 max-sm:opacity-100",
            )}
          >
            <Star className={cx("size-4", isFocus && "fill-current")} />
          </button>
        )}
        {(task.priority === "urgent" || task.priority === "high") && (
          <span className="hidden md:block"><PriorityBadge priority={task.priority} /></span>
        )}
        <StatusMenu task={task} />
      </div>
    </li>
  );
}

export function sortByPriority<T extends { priority: Priority; due_date: string | null }>(tasks: T[]): T[] {
  return [...tasks].sort(
    (a, b) => PRIORITY_META[a.priority].rank - PRIORITY_META[b.priority].rank || (a.due_date ?? "9999").localeCompare(b.due_date ?? "9999"),
  );
}
