"use client";
import {
  Ban, CalendarClock, CalendarDays, Check, Circle, CircleDashed, CircleDot, CirclePause, CircleX,
  Clock3, FlaskConical, ListChecks, MoreHorizontal, OctagonAlert, Play, Signal, Star, Users,
} from "lucide-react";
import type { ReactNode } from "react";
import { PRIORITY_META, projectColor, STATUS_META, STATUSES } from "@/lib/constants";
import { isOverdue, localDateOf, relativeDate } from "@/lib/dates";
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

export function StatusBadge({ status, iconOnly }: { status: TaskStatus; iconOnly?: boolean }) {
  const meta = STATUS_META[status];
  return (
    <Badge tone={meta.tone} icon={STATUS_ICON[status]} className={iconOnly ? "!gap-0 !px-1.5 !py-1.5" : undefined}>
      {iconOnly ? null : meta.label}
    </Badge>
  );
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

export function CompleteToggle({ task, completeOn }: { task: TaskRow; completeOn?: string }) {
  const { changeStatus } = useUI();
  const done = task.status === "completed";
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={done}
      aria-label={done ? `Reopen ${task.ref}` : `Complete ${task.ref}`}
      onClick={() => changeStatus(task, done ? "planned" : "completed", completeOn)}
      className={cx(
        "group/check grid size-5 shrink-0 place-items-center rounded-full border-[1.5px] transition",
        done ? "border-success bg-success-soft text-success" : "border-subtle/50 hover:border-primary hover:bg-primary-soft",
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
  const { today, tz } = useSession();
  const done = task.subtasks.filter((s) => s.is_done).length;
  return (
    <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-subtle">
      <span className="font-mono font-semibold">{task.ref}</span>
      {task.project && (
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2 rounded-full" style={{ background: projectColor(task.project.color) }} />
          {task.project.name}
          {task.module && ` / ${task.module.name}`}
        </span>
      )}
      {task.visibility === "project" && <Meta icon={Users}>Shared</Meta>}
      {showSchedule && !task.completed_at && task.schedule_date && <Meta icon={CalendarDays}>{relativeDate(task.schedule_date, today)}</Meta>}
      {showSchedule && task.completed_at && <Meta icon={Check}>Done {relativeDate(localDateOf(task.completed_at, tz), today)}</Meta>}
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

export function TaskRowItem({ task, showSchedule, leading, actions, isFocus, onToggleFocus, completeOn }: {
  task: TaskRow;
  showSchedule?: boolean;
  leading?: ReactNode;
  actions?: ReactNode;
  isFocus?: boolean;
  onToggleFocus?: () => void;
  /** Ticking the task off records it against this day. */
  completeOn?: string;
}) {
  const { openTask, changeStatus } = useUI();
  const open = task.status !== "completed" && task.status !== "cancelled";
  // Only states worth noticing get a label; the rest stay quiet until hovered.
  const notable = ["in_progress", "testing", "blocked", "on_hold", "cancelled"].includes(task.status);
  return (
    <li className="group flex items-center gap-3 rounded-lg px-3 py-2.5 transition hover:bg-surface-2/70">
      {leading ?? <CompleteToggle task={task} completeOn={completeOn} />}
      <button type="button" className="min-w-0 flex-1 text-left" onClick={() => openTask(task.id)}>
        <span className={cx("line-clamp-2 text-sm font-medium sm:line-clamp-1", task.status === "completed" && "text-subtle line-through")}>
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
        {notable ? (
          // On phones the label gives way to its icon so the title keeps its room.
          <StatusMenu task={task}>
            <span className="hidden sm:block"><StatusBadge status={task.status} /></span>
            <span className="sm:hidden"><StatusBadge status={task.status} iconOnly /></span>
          </StatusMenu>
        ) : (
          <StatusMenu task={task}>
            <span className="grid size-7 place-items-center rounded-md text-subtle opacity-0 transition hover:bg-surface-2 hover:text-ink group-hover:opacity-100 max-sm:opacity-100 [button:focus-visible_&]:opacity-100 [button[data-state=open]_&]:opacity-100">
              <MoreHorizontal className="size-4" />
            </span>
          </StatusMenu>
        )}
      </div>
    </li>
  );
}

export function sortByPriority<T extends { priority: Priority; due_date: string | null }>(tasks: T[]): T[] {
  return [...tasks].sort(
    (a, b) => PRIORITY_META[a.priority].rank - PRIORITY_META[b.priority].rank || (a.due_date ?? "9999").localeCompare(b.due_date ?? "9999"),
  );
}
