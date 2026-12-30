"use client";
import { ChevronDown, LogOut, Menu as MenuIcon, Monitor, Moon, Pause, Plus, Search, Settings, Sun } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import { isOpen, projectColor } from "@/lib/constants";
import { formatDate } from "@/lib/dates";
import { useDbUpdateNeeded, useMyProjects, useRunningTimer, useTasks, useWrite } from "@/lib/data";
import { supabase } from "@/lib/supabase/client";
import { ActivityModal } from "../activity-modal";
import { DbUpdateNotice } from "../db-update";
import { QuickAdd } from "../quick-add";
import { useSession } from "../session";
import { TaskDrawer } from "../tasks/task-drawer";
import { useTheme, type Theme } from "../theme";
import { Avatar, Button, cx } from "../ui/kit";
import { Drawer, Menu, MenuItem, MenuLabel, MenuSeparator } from "../ui/overlay";
import { useUI } from "../workspace-ui";
import { CommandPalette } from "./command-palette";
import { NAV_GROUPS } from "./nav";

export function Logo() {
  return (
    <Link href="/today" className="flex items-center gap-2.5">
      <span className="grid size-9 place-items-center rounded-xl bg-primary text-base font-bold text-on-primary">D</span>
      <span className="text-lg font-bold tracking-tight">DevDesk</span>
    </Link>
  );
}

function NavList({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const { isAdmin } = useSession();
  const tasks = useTasks();
  const inbox = tasks.data?.filter((t) => t.status === "inbox").length ?? 0;
  const projects = useMyProjects().visible.filter((p) => p.status !== "archived");
  const [closed, setClosed] = useState<string[]>([]);

  return (
    <nav className="space-y-4" aria-label="Main">
      {NAV_GROUPS.map((group) => (
        <div key={group.label}>
          <button
            type="button"
            onClick={() => setClosed((c) => (c.includes(group.label) ? c.filter((g) => g !== group.label) : [...c, group.label]))}
            aria-expanded={!closed.includes(group.label)}
            className="flex w-full items-center justify-between px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-subtle hover:text-ink"
          >
            {group.label}
            <ChevronDown className={cx("size-3 transition", closed.includes(group.label) && "-rotate-90")} />
          </button>
          {!closed.includes(group.label) && (
            <ul className="mt-1 space-y-0.5">
              {group.items.filter((i) => !i.adminOnly || isAdmin).map((item) => {
                const active =
                  item.href === "/projects" ? pathname === "/projects" : pathname.startsWith(item.href === "/admin/users" ? "/admin" : item.href);
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      onClick={onNavigate}
                      aria-current={active ? "page" : undefined}
                      className={cx(
                        "relative flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition",
                        active ? "bg-primary-soft font-semibold text-primary" : "text-muted hover:bg-surface-2 hover:text-ink",
                      )}
                    >
                      {active && <span className="absolute inset-y-2 left-0 w-[3px] rounded-full bg-primary" />}
                      <item.icon className="size-[18px]" aria-hidden />
                      {item.label}
                      {item.href === "/inbox" && inbox > 0 && (
                        <span className="ml-auto rounded-full bg-primary px-1.5 text-[11px] font-semibold text-on-primary">{inbox}</span>
                      )}
                    </Link>
                  </li>
                );
              })}
              {group.label === "Projects" &&
                projects.map((p) => {
                  const active = pathname === `/projects/${p.id}`;
                  const open = tasks.data?.filter((t) => t.project_id === p.id && isOpen(t.status)).length ?? 0;
                  return (
                    <li key={p.id}>
                      <Link
                        href={`/projects/${p.id}`}
                        onClick={onNavigate}
                        aria-current={active ? "page" : undefined}
                        className={cx(
                          "flex items-center gap-3 rounded-lg px-3 py-1.5 text-sm transition",
                          active ? "bg-primary-soft font-medium text-primary" : "text-muted hover:bg-surface-2 hover:text-ink",
                        )}
                      >
                        <span className="mx-1 size-2.5 shrink-0 rounded-[4px]" style={{ background: projectColor(p.color) }} aria-hidden />
                        <span className="min-w-0 flex-1 truncate">{p.name}</span>
                        {open > 0 && <span className="text-xs tabular-nums text-subtle" aria-label={`${open} open tasks`}>{open}</span>}
                      </Link>
                    </li>
                  );
                })}
            </ul>
          )}
        </div>
      ))}
    </nav>
  );
}

function UserCard() {
  const { profile, workspace, role } = useSession();
  return (
    <Link href="/settings" className="flex items-center gap-3 rounded-xl border border-line p-2.5 transition hover:bg-surface-2">
      <Avatar name={profile.display_name} size={36} />
      <span className="min-w-0">
        <span className="block truncate text-sm font-semibold">{profile.display_name}</span>
        <span className="block truncate text-xs capitalize text-subtle">{role} · {workspace.name}</span>
      </span>
    </Link>
  );
}

function TimerChip() {
  const running = useRunningTimer();
  const write = useWrite();
  const { openTask } = useUI();
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!running.data) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [running.data]);
  if (!running.data) return null;
  const seconds = Math.max(0, Math.floor((now - Date.parse(running.data.start_at)) / 1000));
  const clock = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60].map((n) => String(n).padStart(2, "0")).join(":");
  return (
    <div className="flex items-center gap-1 rounded-full bg-success-soft py-1 pl-3 pr-1 text-success">
      <button type="button" onClick={() => running.data?.task_id && openTask(running.data.task_id)} className="flex items-center gap-2 text-xs font-semibold tabular-nums">
        <span className="size-2 animate-pulse rounded-full bg-success" />
        <span className="hidden md:inline">{running.data.task?.ref}</span>
        {clock}
      </button>
      <button
        type="button"
        aria-label="Stop timer"
        onClick={() => write(supabase().from("time_entries").update({ end_at: new Date().toISOString() }).eq("id", running.data!.id), "Timer stopped")}
        className="rounded-full p-1 hover:bg-success/15"
      >
        <Pause className="size-3.5" />
      </button>
    </div>
  );
}

const THEMES: { value: Theme; label: string; icon: typeof Sun }[] = [
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
  { value: "system", label: "System", icon: Monitor },
];

function AccountMenu() {
  const { profile } = useSession();
  const { theme, setTheme } = useTheme();
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  return (
    <>
      <form ref={form} action="/auth/signout" method="post" className="hidden" />
      <Menu
        trigger={
          <button type="button" aria-label="Account menu" className="rounded-full">
            <Avatar name={profile.display_name} size={36} />
          </button>
        }
      >
        <MenuLabel>{profile.email}</MenuLabel>
        <MenuItem onSelect={() => router.push("/settings")}><Settings className="size-4 text-subtle" /> Settings</MenuItem>
        <MenuSeparator />
        <MenuLabel>Theme</MenuLabel>
        {THEMES.map((t) => (
          <MenuItem key={t.value} onSelect={() => setTheme(t.value)}>
            <t.icon className="size-4 text-subtle" /> {t.label}
            {theme === t.value && <span className="ml-auto size-2 rounded-full bg-primary" />}
          </MenuItem>
        ))}
        <MenuSeparator />
        <MenuItem danger onSelect={() => form.current?.requestSubmit()}><LogOut className="size-4" /> Sign out</MenuItem>
      </Menu>
    </>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const { today, profile } = useSession();
  const { openQuickAdd } = useUI();
  const pathname = usePathname();
  const updateNeeded = useDbUpdateNeeded();
  const [mobileNav, setMobileNav] = useState(false);
  const [palette, setPalette] = useState(false);

  useEffect(() => {
    // Record activity for the administrator's "last active" column.
    supabase().from("profiles").update({ last_active_at: new Date().toISOString() }).eq("id", profile.id).then(() => {});
  }, [profile.id]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPalette((p) => !p);
        return;
      }
      const target = e.target as HTMLElement;
      if (e.ctrlKey || e.metaKey || e.altKey || target.closest("input, textarea, select, [contenteditable], [role=dialog], [role=menu]")) return;
      if (e.key === "n") {
        e.preventDefault();
        openQuickAdd(pathname === "/today" ? { scheduleDate: today } : {});
      }
      if (e.key === "/") {
        e.preventDefault();
        setPalette(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openQuickAdd, pathname, today]);

  const quickAdd = () => openQuickAdd(pathname === "/today" ? { scheduleDate: today } : {});

  return (
    <div className="min-h-dvh lg:pl-[248px]">
      <a href="#main" className="sr-only z-50 rounded-lg bg-primary px-3 py-2 text-on-primary focus:not-sr-only focus:fixed focus:left-3 focus:top-3">Skip to content</a>
      <aside className="no-print fixed inset-y-0 left-0 hidden w-[248px] flex-col border-r border-line bg-surface lg:flex">
        <div className="px-4 py-4"><Logo /></div>
        <div className="scrollbar-thin flex-1 overflow-y-auto px-3 pb-4"><NavList /></div>
        <div className="p-3"><UserCard /></div>
      </aside>

      <header className="no-print sticky top-0 z-30 flex h-16 items-center gap-2 border-b border-line bg-surface/80 px-3 backdrop-blur-xl sm:px-6">
        <Button variant="ghost" size="icon" className="lg:hidden" onClick={() => setMobileNav(true)} aria-label="Open navigation">
          <MenuIcon className="size-5" />
        </Button>
        <button
          type="button"
          onClick={() => setPalette(true)}
          className="flex h-10 min-w-0 max-w-md flex-1 items-center gap-2 rounded-lg border border-line bg-canvas px-3 text-sm text-subtle transition hover:border-primary/40"
        >
          <Search className="size-4 shrink-0" />
          <span className="truncate">Search tasks, documents and projects</span>
          <kbd className="ml-auto hidden rounded-md border border-line bg-surface px-1.5 py-0.5 text-[11px] font-semibold sm:block">Ctrl K</kbd>
        </button>
        <div className="ml-auto flex items-center gap-2 sm:gap-3">
          <TimerChip />
          <span className="hidden text-sm font-medium text-subtle xl:block">{formatDate(today, { weekday: "short", day: "numeric", month: "short" })}</span>
          <Button variant="primary" onClick={quickAdd} className="hidden sm:inline-flex"><Plus className="size-4" /> Quick add</Button>
          <AccountMenu />
        </div>
      </header>

      <main id="main" className="mx-auto w-full max-w-[1400px] px-3 py-5 pb-24 sm:px-6 sm:py-7">
        {updateNeeded && <DbUpdateNotice />}
        {children}
      </main>

      <button
        type="button"
        onClick={quickAdd}
        aria-label="Quick add"
        className="no-print fixed bottom-5 right-5 z-30 grid size-14 place-items-center rounded-2xl bg-primary text-on-primary shadow-pop sm:hidden"
      >
        <Plus className="size-7" />
      </button>

      <Drawer open={mobileNav} onClose={() => setMobileNav(false)} title="Menu" side="left" header={<Logo />}>
        <div className="space-y-4 p-3">
          <NavList onNavigate={() => setMobileNav(false)} />
          <UserCard />
        </div>
      </Drawer>
      <Suspense>
        <TaskDrawer />
      </Suspense>
      <QuickAdd />
      <ActivityModal />
      <CommandPalette open={palette} onClose={() => setPalette(false)} />
    </div>
  );
}
