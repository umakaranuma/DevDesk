"use client";
import { Plus } from "lucide-react";
import { TaskCalendar } from "@/components/tasks/calendar";
import { Button, Loadable, PageHeader } from "@/components/ui/kit";
import { useUI } from "@/components/workspace-ui";
import { useTasks } from "@/lib/data";

export default function CalendarPage() {
  const { openQuickAdd } = useUI();
  const tasks = useTasks();
  return (
    <>
      <PageHeader
        title="Calendar"
        subtitle="Your work by day. Purple days are for rest: Sundays, days off, Poya and mercantile holidays."
        actions={<Button variant="primary" onClick={() => openQuickAdd()}><Plus className="size-4" /> New task</Button>}
      />
      <Loadable queries={[tasks]}>
        <TaskCalendar tasks={tasks.data ?? []} />
      </Loadable>
    </>
  );
}
