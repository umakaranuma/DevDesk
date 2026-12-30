import {
  BarChart3, BookOpen, CalendarDays, CalendarRange, CircleAlert, ClipboardList, FileText, FolderKanban, Inbox, LayoutDashboard,
  ListTodo, Rocket, Settings, ShieldCheck, StickyNote, Sun, type LucideIcon,
} from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  adminOnly?: boolean;
}

export const NAV_GROUPS: { label: string; items: NavItem[] }[] = [
  {
    label: "Daily",
    items: [
      { href: "/today", label: "My Day", icon: Sun },
      { href: "/notes", label: "Daily notes", icon: StickyNote },
      { href: "/calendar", label: "Calendar", icon: CalendarDays },
      { href: "/upcoming", label: "Upcoming", icon: CalendarRange },
      { href: "/inbox", label: "Inbox", icon: Inbox },
      { href: "/tasks", label: "All tasks", icon: ListTodo },
      { href: "/issues", label: "Issues", icon: CircleAlert },
    ],
  },
  // The sidebar lists each project under this group.
  { label: "Projects", items: [{ href: "/projects", label: "All projects", icon: FolderKanban }] },
  {
    label: "Product",
    items: [
      { href: "/overview", label: "Overview", icon: LayoutDashboard },
      { href: "/requirements", label: "Requirements", icon: ClipboardList },
      { href: "/documents", label: "Documents", icon: FileText },
      { href: "/releases", label: "Releases", icon: Rocket },
    ],
  },
  {
    label: "Review",
    items: [
      { href: "/journal", label: "Journal", icon: BookOpen },
      { href: "/reports", label: "Reports", icon: BarChart3 },
    ],
  },
  {
    label: "Workspace",
    items: [
      { href: "/settings", label: "Settings", icon: Settings },
      { href: "/admin/users", label: "Administration", icon: ShieldCheck, adminOnly: true },
    ],
  },
];

export const NAV_ITEMS = NAV_GROUPS.flatMap((g) => g.items);
