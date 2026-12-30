"use client";
import { CalendarCheck, CalendarDays, ChevronLeft, ChevronRight, NotebookPen, Search, Star } from "lucide-react";
import { useEffect, useState } from "react";
import { DayPicker, LeaveBadge } from "@/components/day-picker";
import { NoteComposer, NoteItem, sortNotes } from "@/components/notes";
import { useSession } from "@/components/session";
import { Button, Card, CardHeader, cx, EmptyState, Input, Loadable, PageHeader } from "@/components/ui/kit";
import { addDays, formatLongDate, relativeDate } from "@/lib/dates";
import { useDayNotes, useDayPlan, useDbUpdateNeeded } from "@/lib/data";

export default function NotesPage() {
  const { today } = useSession();
  const [date, setDate] = useState(today);
  const [query, setQuery] = useState("");
  const updateNeeded = useDbUpdateNeeded();
  const notes = useDayNotes();
  const plan = useDayPlan(date);

  useEffect(() => {
    const requested = new URLSearchParams(window.location.search).get("date");
    if (requested && /^\d{4}-\d{2}-\d{2}$/.test(requested)) setDate(requested);
  }, []);

  const open = (day: string) => {
    setDate(day);
    setQuery("");
    window.history.replaceState(null, "", day === today ? "/notes" : `/notes?date=${day}`);
  };

  const all = notes.data ?? [];
  const q = query.trim().toLowerCase();
  const matches = q ? all.filter((n) => n.body.toLowerCase().includes(q)) : [];
  const ofDay = sortNotes(all.filter((n) => n.note_date === date));
  const important = all.filter((n) => n.important);
  const days = [...new Set(all.map((n) => n.note_date))].slice(0, 14);

  if (updateNeeded) {
    // The app shell already explains what to run.
    return <PageHeader title="Daily notes" subtitle="Notes and important things, filed by day." />;
  }

  return (
    <>
      <PageHeader
        title="Daily notes"
        subtitle="Notes and important things, filed by day."
        actions={
          <div className="relative w-64 max-w-full">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-subtle" />
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search all notes" aria-label="Search all notes" className="!h-9 pl-9" />
          </div>
        }
      />

      <Loadable queries={[notes, plan]}>
        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
          {q ? (
            <Card>
              <CardHeader title="Search results" icon={Search} count={matches.length} />
              <ul className="space-y-2 p-3">
                {matches.map((n) => <NoteItem key={n.id} note={n} showDate />)}
                {!matches.length && <li className="px-1 py-2 text-sm text-subtle">No note contains “{query.trim()}”.</li>}
              </ul>
            </Card>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <Button size="icon" variant="secondary" aria-label="Previous day" onClick={() => open(addDays(date, -1))}><ChevronLeft className="size-4" /></Button>
                <Button size="icon" variant="secondary" aria-label="Next day" onClick={() => open(addDays(date, 1))}><ChevronRight className="size-4" /></Button>
                <h2 className="mr-auto text-lg font-semibold">
                  {relativeDate(date, today)} <span className="text-sm font-normal text-subtle">{formatLongDate(date)}</span>
                </h2>
                <LeaveBadge date={date} />
                <DayPicker value={date} onChange={open}>
                  <Button size="sm"><CalendarDays className="size-4" /> Pick date</Button>
                </DayPicker>
                {date !== today && <Button size="sm" variant="soft" onClick={() => open(today)}>Today</Button>}
              </div>

              <Card className="p-4">
                <NoteComposer key={date} date={date} rows={4} />
                <p className="mt-2 text-xs text-subtle">Ctrl + Enter saves. Notes are visible only to you.</p>
              </Card>

              {ofDay.length > 0 ? (
                <ul className="space-y-2">{ofDay.map((n) => <NoteItem key={n.id} note={n} />)}</ul>
              ) : (
                !plan.data?.notes && (
                  <Card><EmptyState icon={NotebookPen} title="No notes for this day" description="Anything you save above stays filed under this date." /></Card>
                )
              )}

              {plan.data?.notes && (
                <Card>
                  <CardHeader title="From your day review" icon={CalendarCheck} />
                  <p className="whitespace-pre-wrap px-5 pb-4 text-sm leading-relaxed">{plan.data.notes}</p>
                </Card>
              )}
            </div>
          )}

          <aside className="space-y-5">
            <Card>
              <CardHeader title="Important" icon={Star} count={important.length} />
              <ul className="max-h-80 overflow-y-auto px-2 pb-2">
                {important.map((n) => (
                  <li key={n.id}>
                    <button type="button" onClick={() => open(n.note_date)} className="w-full rounded-lg px-3 py-2 text-left hover:bg-surface-2">
                      <span className="line-clamp-2 text-sm">{n.body}</span>
                      <span className="text-xs text-subtle">{relativeDate(n.note_date, today)}</span>
                    </button>
                  </li>
                ))}
                {!important.length && <li className="px-3 py-2 text-sm text-subtle">Star a note to keep it here.</li>}
              </ul>
            </Card>

            <Card>
              <CardHeader title="Days with notes" icon={NotebookPen} />
              <ul className="px-2 pb-2">
                {days.map((day) => (
                  <li key={day}>
                    <button
                      type="button"
                      onClick={() => open(day)}
                      aria-current={day === date ? "date" : undefined}
                      className={cx("flex w-full items-center justify-between rounded-lg px-3 py-1.5 text-sm", day === date && !q ? "bg-primary-soft font-medium text-primary" : "hover:bg-surface-2")}
                    >
                      {relativeDate(day, today)}
                      <span className="text-xs text-subtle">{all.filter((n) => n.note_date === day).length}</span>
                    </button>
                  </li>
                ))}
                {!days.length && <li className="px-3 py-2 text-sm text-subtle">Nothing saved yet.</li>}
              </ul>
            </Card>
          </aside>
        </div>
      </Loadable>
    </>
  );
}
