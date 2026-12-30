"use client";
import { KeyRound, LogOut, Monitor, Moon, ShieldCheck, SlidersHorizontal, Sun, UserRound } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { PasswordInput } from "@/components/password-input";
import { useSession } from "@/components/session";
import { useTheme } from "@/components/theme";
import { Badge, Button, Card, CardHeader, cx, Field, Input, PageHeader, Segmented, Select } from "@/components/ui/kit";
import { useWrite } from "@/lib/data";
import { supabase } from "@/lib/supabase/client";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export default function SettingsPage() {
  const { role, isAdmin } = useSession();
  return (
    <>
      <PageHeader title="Settings" subtitle="Your account and how DevDesk works for you." />
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-2">
        <Profile />
        <Preferences />
        <SignIn />
        <div className="space-y-5">
          {isAdmin && <Calendar />}
          <Card>
            <CardHeader title="Account and privacy" icon={ShieldCheck} />
            <div className="space-y-3 px-4 pb-5 text-sm sm:px-5">
              <p className="flex items-center gap-2">Status <Badge tone="success">Active</Badge> <Badge tone="primary">{role}</Badge></p>
              <p className="text-muted">
                Tasks, notes, documents and requirements are <b>private to you</b> unless you choose to share them with a project.
                Owners and admins manage accounts and project access; that does not let them read your private records in DevDesk.
              </p>
              <p className="text-muted">
                Whoever administers the hosting and database can technically reach stored data. Never store passwords, private keys or environment files here.
              </p>
              <form action="/auth/signout" method="post">
                <Button type="submit" variant="danger"><LogOut className="size-4" /> Sign out</Button>
              </form>
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}

function Profile() {
  const { profile } = useSession();
  const router = useRouter();
  const write = useWrite();
  const [name, setName] = useState(profile.display_name);
  const [username, setUsername] = useState(profile.username_normalized);
  const [busy, setBusy] = useState(false);
  const changed = name.trim() !== profile.display_name || username.trim().toLowerCase() !== profile.username_normalized;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    let ok = true;
    if (username.trim().toLowerCase() !== profile.username_normalized) {
      ok = (await write(supabase().rpc("set_username", { p_username: username }))).ok;
    }
    if (ok && name.trim() !== profile.display_name) {
      ok = (await write(supabase().from("profiles").update({ display_name: name.trim() }).eq("id", profile.id))).ok;
    }
    setBusy(false);
    if (ok) {
      toast.success("Profile saved");
      router.refresh();
    }
  };

  return (
    <Card>
      <CardHeader title="Profile" icon={UserRound} />
      <form onSubmit={submit} className="space-y-3 px-4 pb-5 sm:px-5">
        <Field label="Display name"><Input required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="Username" hint="You can sign in with this or your email."><Input required value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" /></Field>
        <div className="flex justify-end"><Button type="submit" variant="primary" busy={busy} disabled={!changed}>Save profile</Button></div>
      </form>
    </Card>
  );
}

function Preferences() {
  const { profile, userId, capacity, tz } = useSession();
  const { theme, setTheme } = useTheme();
  const router = useRouter();
  const write = useWrite();
  const [zone, setZone] = useState(tz);
  const [hours, setHours] = useState(String(capacity / 60));
  const [busy, setBusy] = useState(false);
  // Filled in after loading: the server's time zone list differs from the browser's.
  const [all, setAll] = useState<string[]>([]);
  useEffect(() => setAll(Intl.supportedValuesOf("timeZone")), []);
  const zones = all.includes(zone) ? all : [zone, ...all];

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    const first = await write(supabase().from("profiles").update({ timezone: zone }).eq("id", profile.id));
    const second = first.ok
      ? await write(supabase().from("user_preferences").upsert({ user_id: userId, day_capacity_min: Math.round(Number(hours) * 60), theme }), "Preferences saved")
      : first;
    setBusy(false);
    if (second.ok) router.refresh();
  };

  return (
    <Card>
      <CardHeader title="Preferences" icon={SlidersHorizontal} />
      <form onSubmit={submit} className="space-y-3 px-4 pb-5 sm:px-5">
        <div>
          <span className="mb-1.5 block text-[13px] font-semibold">Theme</span>
          <Segmented
            label="Theme"
            value={theme}
            onChange={setTheme}
            options={[{ value: "light", label: "Light", icon: Sun }, { value: "dark", label: "Dark", icon: Moon }, { value: "system", label: "System", icon: Monitor }]}
          />
        </div>
        <Field label="Time zone" hint="Decides what “today” means and how times are shown.">
          <Select value={zone} onChange={(e) => setZone(e.target.value)}>{zones.map((z) => <option key={z}>{z}</option>)}</Select>
        </Field>
        <Field label="Day capacity (hours)" hint="Used to warn when a day is planned beyond it.">
          <Input type="number" min={0} max={24} step={0.5} required value={hours} onChange={(e) => setHours(e.target.value)} />
        </Field>
        <div className="flex justify-end"><Button type="submit" variant="primary" busy={busy}>Save preferences</Button></div>
      </form>
    </Card>
  );
}

function SignIn() {
  const { profile } = useSession();
  const [email, setEmail] = useState(profile.email);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [busy, setBusy] = useState<"email" | "password" | null>(null);

  const changeEmail = async (event: FormEvent) => {
    event.preventDefault();
    setBusy("email");
    const { error } = await supabase().auth.updateUser(
      { email: email.trim() },
      { emailRedirectTo: `${window.location.origin}/auth/confirm?next=/settings` },
    );
    setBusy(null);
    if (error) toast.error(error.message);
    else toast.success("Check your email to confirm the new address. The old one works until then.");
  };

  const changePassword = async (event: FormEvent) => {
    event.preventDefault();
    setBusy("password");
    const check = await supabase().auth.signInWithPassword({ email: profile.email, password: current });
    if (check.error) {
      toast.error("Your current password is not correct.");
      setBusy(null);
      return;
    }
    const { error } = await supabase().auth.updateUser({ password: next });
    setBusy(null);
    if (error) return void toast.error(error.message);
    await supabase().auth.signOut({ scope: "others" });
    setCurrent("");
    setNext("");
    toast.success("Password changed. Other devices were signed out.");
  };

  return (
    <Card>
      <CardHeader title="Email and password" icon={KeyRound} />
      <div className="space-y-5 px-4 pb-5 sm:px-5">
        <form onSubmit={changeEmail} className="flex items-end gap-2">
          <Field label="Email" className="flex-1"><Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" /></Field>
          <Button type="submit" busy={busy === "email"} disabled={email.trim() === profile.email}>Change</Button>
        </form>
        <form onSubmit={changePassword} className={cx("space-y-3 border-t border-line pt-4")}>
          <Field label="Current password"><PasswordInput required value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" /></Field>
          <Field label="New password" hint="At least 10 characters."><PasswordInput required minLength={10} value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" /></Field>
          <div className="flex justify-end"><Button type="submit" busy={busy === "password"}>Change password</Button></div>
        </form>
      </div>
    </Card>
  );
}

function Calendar() {
  const { workspace, role } = useSession();
  const router = useRouter();
  const write = useWrite();
  const [name, setName] = useState(workspace.name);
  const [days, setDays] = useState(workspace.working_days);
  const [weekStart, setWeekStart] = useState(workspace.week_start);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const result = await write(
      supabase().from("workspaces").update({ name: name.trim(), working_days: [...days].sort(), week_start: weekStart }).eq("id", workspace.id),
      "Workspace calendar saved",
    );
    if (result.ok) router.refresh();
  };

  return (
    <Card>
      <CardHeader title="Workspace" icon={SlidersHorizontal} />
      <form onSubmit={submit} className="space-y-3 px-4 pb-5 sm:px-5">
        <Field label="Workspace name" hint={role === "owner" ? undefined : "Only the owner can rename it."}>
          <Input required maxLength={120} disabled={role !== "owner"} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <div>
          <span className="mb-1.5 block text-[13px] font-semibold">Working days</span>
          <div className="flex flex-wrap gap-1.5">
            {DAYS.map((label, day) => (
              <button
                key={label}
                type="button"
                aria-pressed={days.includes(day)}
                onClick={() => setDays((d) => (d.includes(day) ? d.filter((x) => x !== day) : [...d, day]))}
                className={cx("h-9 w-12 rounded-lg text-[13px] font-semibold transition", days.includes(day) ? "bg-primary text-on-primary" : "bg-surface-2 text-muted")}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <Field label="Week starts on">
          <Select value={weekStart} onChange={(e) => setWeekStart(Number(e.target.value))}>
            <option value={1}>Monday</option><option value={0}>Sunday</option><option value={6}>Saturday</option>
          </Select>
        </Field>
        <div className="flex justify-end"><Button type="submit" variant="primary" disabled={!days.length}>Save workspace</Button></div>
      </form>
    </Card>
  );
}
