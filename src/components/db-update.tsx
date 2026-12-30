import { DatabaseZap } from "lucide-react";

/** Shown until the owner has run the newest migration in Supabase. */
export function DbUpdateNotice() {
  return (
    <div className="mb-5 flex gap-3 rounded-xl border border-warning/30 bg-warning-soft px-4 py-3 text-sm text-warning" role="status">
      <DatabaseZap className="mt-0.5 size-5 shrink-0" aria-hidden />
      <div>
        <p className="font-semibold">One database update is needed</p>
        <p>
          Run <code className="font-mono text-xs">supabase/migrations/0006_work_dates_and_day_notes.sql</code> once in the Supabase SQL Editor,
          then reload. Until then, past completion dates and day notes are not saved.
        </p>
      </div>
    </div>
  );
}
