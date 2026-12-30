import { CheckCircle2, Clock3, ShieldCheck } from "lucide-react";
import type { ReactNode } from "react";

/** Split screen used by every signed-out page. The sample card is illustrative and labelled as such. */
export function AuthFrame({ title, subtitle, children }: { title: string; subtitle?: ReactNode; children: ReactNode }) {
  return (
    <div className="grid grid-cols-1 min-h-dvh lg:grid-cols-[1.05fr_1fr]">
      <aside className="relative hidden overflow-hidden bg-[#171a3a] p-12 text-white lg:flex lg:flex-col">
        <div aria-hidden className="pointer-events-none absolute -left-32 -top-32 size-[480px] rounded-full bg-indigo-600/40 blur-[120px]" />
        <div aria-hidden className="pointer-events-none absolute -bottom-40 -right-24 size-[440px] rounded-full bg-violet-600/35 blur-[120px]" />
        <div aria-hidden className="absolute inset-0 opacity-[0.07] [background-image:linear-gradient(white_1px,transparent_1px),linear-gradient(90deg,white_1px,transparent_1px)] [background-size:44px_44px]" />
        <div className="relative flex items-center gap-3">
          <span className="grid size-11 place-items-center rounded-2xl bg-gradient-to-br from-indigo-500 to-violet-600 text-lg font-extrabold shadow-lg shadow-indigo-900/50">D</span>
          <span className="text-2xl font-extrabold tracking-tight">DevDesk</span>
        </div>
        <div className="relative my-auto max-w-md py-10">
          <p className="text-4xl font-extrabold leading-tight tracking-tight xl:text-[44px]">
            Plan your work.<br />
            <span className="bg-gradient-to-r from-indigo-300 to-violet-300 bg-clip-text text-transparent">Deliver with clarity.</span>
          </p>
          <p className="mt-4 text-lg text-indigo-100/80">One private engineering workspace.</p>
          <div className="mt-10 rounded-2xl border border-white/15 bg-white/[0.07] p-5 backdrop-blur">
            <div className="flex items-center justify-between">
              <p className="font-bold">A day in DevDesk</p>
              <span className="rounded-full bg-white/10 px-2 py-0.5 text-[11px] font-semibold text-indigo-100">Example</span>
            </div>
            <ul className="mt-3 space-y-2.5 text-sm text-indigo-50/90">
              <li className="flex items-center gap-2.5"><CheckCircle2 className="size-4 text-emerald-300" /> Review API changes</li>
              <li className="flex items-center gap-2.5"><CheckCircle2 className="size-4 text-emerald-300" /> Fix login validation</li>
              <li className="flex items-center gap-2.5"><Clock3 className="size-4 text-amber-300" /> Complete payment tests</li>
            </ul>
            <div className="mt-4 h-2 overflow-hidden rounded-full bg-white/10">
              <div className="h-full w-2/3 rounded-full bg-gradient-to-r from-indigo-400 to-violet-400" />
            </div>
            <p className="mt-2 text-xs text-indigo-100/70">2 of 3 focus tasks complete</p>
          </div>
        </div>
        <p className="relative flex items-center gap-2 text-xs text-indigo-100/60">
          <ShieldCheck className="size-4" /> Invite-only access. Your private work stays private.
        </p>
      </aside>

      <main className="flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-sm animate-rise">
          <div className="mb-8 flex items-center gap-2.5 lg:hidden">
            <span className="grid size-10 place-items-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 font-extrabold text-white">D</span>
            <span className="text-xl font-extrabold">DevDesk</span>
          </div>
          <h1 className="text-3xl font-extrabold tracking-tight">{title}</h1>
          {subtitle && <p className="mt-2 text-sm text-subtle">{subtitle}</p>}
          <div className="mt-7">{children}</div>
        </div>
      </main>
    </div>
  );
}
