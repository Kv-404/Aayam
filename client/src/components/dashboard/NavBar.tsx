import { CalendarDays, CalendarRange, History, Settings, type LucideIcon } from "lucide-react";
import type { DashboardView } from "@/components/dashboard/useDashboardState";

const tabs: { value: DashboardView | "settings"; label: string; icon: LucideIcon }[] = [
  { value: "today", label: "Day", icon: CalendarDays },
  { value: "week", label: "Week", icon: CalendarRange },
  { value: "updates", label: "Updates", icon: History },
  { value: "settings", label: "Settings", icon: Settings },
];

/** The phone's bottom bar: Day, Week, Updates (with the unread count) and Settings. Hidden from `sm` up. */
export function NavBar({
  view,
  settingsOpen,
  unread,
  onView,
  onSettings,
}: {
  view: DashboardView;
  settingsOpen: boolean;
  unread: number;
  onView: (view: DashboardView) => void;
  onSettings: () => void;
}) {
  return (
    <nav
      aria-label="Timetable"
      data-testid="phone-nav"
      className="fixed inset-x-0 bottom-0 z-20 border-t border-border bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md sm:hidden"
    >
      <ul className="grid h-16 grid-cols-4">
        {tabs.map((tab) => {
          const active = tab.value === "settings" ? settingsOpen : !settingsOpen && view === tab.value;
          const Icon = tab.icon;
          const badge = tab.value === "updates" && unread > 0 ? (unread > 99 ? "99+" : String(unread)) : "";
          return (
            <li key={tab.value} className="flex">
              <button
                type="button"
                data-testid={`nav-${tab.value}`}
                aria-current={active && tab.value !== "settings" ? "page" : undefined}
                aria-expanded={tab.value === "settings" ? settingsOpen : undefined}
                aria-label={badge ? `${tab.label}, ${unread} new` : undefined}
                onClick={() => (tab.value === "settings" ? onSettings() : onView(tab.value))}
                className="group flex flex-1 flex-col items-center justify-center gap-1 text-meta font-medium"
              >
                <span
                  className={`relative inline-flex h-8 w-16 items-center justify-center rounded-2xl transition-colors duration-200 motion-reduce:transition-none ${
                    active ? "bg-foreground/10 text-foreground" : "text-muted-foreground group-hover:text-foreground"
                  }`}
                >
                  <Icon className="size-5" strokeWidth={active ? 2.4 : 2} aria-hidden="true" />
                  {badge && (
                    <span
                      data-testid="updates-badge"
                      aria-hidden="true"
                      className="absolute -top-1 left-[calc(50%+4px)] inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-danger px-1 text-badge text-danger-foreground tabular-nums"
                    >
                      {badge}
                    </span>
                  )}
                </span>
                <span className={active ? "font-bold text-foreground" : "text-muted-foreground"}>{tab.label}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
