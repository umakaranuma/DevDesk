"use client";
import { Plus } from "lucide-react";
import { useState } from "react";
import { STATUS_META, STATUSES } from "@/lib/constants";
import type { TaskRow, TaskStatus } from "@/lib/types";
import { Badge, cx } from "../ui/kit";
import { useUI } from "../workspace-ui";
import { PriorityBadge, STATUS_ICON, StatusMenu, TaskMeta } from "./task-bits";

const TOP: Record<string, string> = {
  neutral: "border-t-slate-400", primary: "border-t-indigo-500", success: "border-t-emerald-500",
  warning: "border-t-amber-500", danger: "border-t-red-500", info: "border-t-blue-500",
};

/** Kanban over the same records as the list. Cards can be dragged, or moved with their status menu. */
export function TaskBoard({ tasks, projectId }: { tasks: TaskRow[]; projectId?: string }) {
  const { openTask, openQuickAdd, changeStatus } = useUI();
  const [dragging, setDragging] = useState<string | null>(null);
  const [over, setOver] = useState<TaskStatus | null>(null);

  const drop = (status: TaskStatus) => {
    const task = tasks.find((t) => t.id === dragging);
    setOver(null);
    setDragging(null);
    if (task) changeStatus(task, status);
  };

  return (
    <div className="scrollbar-thin -mx-3 flex gap-3 overflow-x-auto px-3 pb-4 sm:-mx-6 sm:px-6">
      {STATUSES.map((status) => {
        const column = tasks.filter((t) => t.status === status);
        const Icon = STATUS_ICON[status];
        return (
          <section
            key={status}
            aria-label={STATUS_META[status].label}
            onDragOver={(e) => { e.preventDefault(); setOver(status); }}
            onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setOver(null)}
            onDrop={() => drop(status)}
            className={cx(
              "flex w-72 shrink-0 flex-col rounded-xl border-t-[3px] bg-surface-2/70 p-2 transition",
              TOP[STATUS_META[status].tone],
              over === status && "ring-2 ring-primary",
            )}
          >
            <header className="flex items-center gap-2 px-1.5 py-1.5">
              <Icon className="size-4 text-subtle" />
              <h2 className="text-sm font-bold">{STATUS_META[status].label}</h2>
              <Badge className="ml-auto !bg-surface">{column.length}</Badge>
            </header>
            <ul className="scrollbar-thin max-h-[62vh] space-y-2 overflow-y-auto p-0.5">
              {column.map((task) => (
                <li
                  key={task.id}
                  draggable
                  onDragStart={() => setDragging(task.id)}
                  onDragEnd={() => { setDragging(null); setOver(null); }}
                  className={cx(
                    "cursor-grab rounded-xl border border-line bg-surface p-3 shadow-card transition hover:-translate-y-0.5 hover:border-primary/40 active:cursor-grabbing",
                    dragging === task.id && "opacity-40",
                  )}
                >
                  <button type="button" onClick={() => openTask(task.id)} className="block w-full text-left">
                    <span className="line-clamp-2 text-sm font-semibold">{task.title}</span>
                    <TaskMeta task={task} showSchedule />
                  </button>
                  <div className="mt-2.5 flex items-center justify-between gap-2">
                    <PriorityBadge priority={task.priority} />
                    <StatusMenu task={task}>
                      <span className="rounded-md px-2 py-1 text-xs font-semibold text-subtle hover:bg-surface-2">Move</span>
                    </StatusMenu>
                  </div>
                </li>
              ))}
            </ul>
            {status !== "completed" && status !== "cancelled" && status !== "blocked" && (
              <button
                type="button"
                onClick={() => openQuickAdd({ status, projectId })}
                className="mt-1 flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm font-medium text-subtle hover:bg-surface hover:text-primary"
              >
                <Plus className="size-4" /> Add task
              </button>
            )}
          </section>
        );
      })}
    </div>
  );
}
