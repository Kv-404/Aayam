import { cohortLabel } from "@shared/cohort";
import { Bell, GraduationCap, Smartphone, X } from "lucide-react";
import { lazy, Suspense, useLayoutEffect, useRef, useState } from "react";
import { FacultyScopeMenu } from "@/components/FacultyScopeMenu";
import RubberSegment from "@/components/RubberSegment";
import { RecentChanges } from "@/components/RecentChanges";
import { SearchPanel } from "@/components/SearchPanel";
import { Setup } from "@/components/Setup";
import { ShortcutsSheet } from "@/components/ShortcutsSheet";
import { SiteFooter } from "@/components/SiteFooter";
import { StudentNoticeBar } from "@/components/StudentNotice";
import { TodayView } from "@/components/TodayView";
import { WeeklyView } from "@/components/WeeklyView";
import { Sheet } from "@/components/dashboard/Sheet";
import { Header } from "@/components/dashboard/Header";
import { HeaderStatus } from "@/components/dashboard/HeaderStatus";
import { NavBar } from "@/components/dashboard/NavBar";
import { EXAM_URL, SettingsSheet } from "@/components/dashboard/SettingsSheet";
import { StudentSectionMenu } from "@/components/dashboard/StudentSectionMenu";
import { syncedLabel, useDashboardState, type DashboardProps, type DashboardView } from "@/components/dashboard/useDashboardState";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { useShortcuts } from "@/hooks/useShortcuts";
import { ANDROID_APP_URL } from "@/lib/appPrompt";
import { useAnyMenuOpen } from "@/lib/menuBackdrop";
import { closeExamNotice, closeNotifyHint, snoozeAppPrompt } from "@/lib/prefs";
import { formatClockTime } from "@/lib/time";
import { unique } from "@/lib/view";

const AdminTools = lazy(() => import("@/components/AdminTools").then((m) => ({ default: m.AdminTools })));

const FacultyLoginModal = lazy(() => import("@/components/FacultyLoginModal").then((m) => ({ default: m.FacultyLoginModal })));

export function Dashboard(props: DashboardProps) {
  const { data, now, pending, onRefresh, theme, colors, bold, meet, onTheme, onColors, onBold, onMeet, onReset, onScopeChange } = props;
  const state = useDashboardState(props);
  const {
    role,
    board,
    filters,
    view,
    setView,
    zone,
    days,
    activeDay,
    patch,
    navigateDay,
    showDay,
    selected,
    selectedFaculty,
    notifications,
    reminders,
  } = state;
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);
  const menuOpen = useAnyMenuOpen();

  function openOnly(which: "settings" | "search" | "switcher" | "shortcuts" | "admin") {
    setAdminOpen(which === "admin");
    setSettingsOpen(which === "settings");
    setSearchOpen(which === "search");
    setSwitcherOpen((current) => (which === "switcher" ? !current : false));
    setShortcutsOpen(which === "shortcuts");
  }

  const showing = state.ready && !state.missingIdentity;
  useShortcuts(
    {
      switcher: () => showing && openOnly("switcher"),
      search: () => showing && openOnly("search"),
      day: () => showing && showDay(),
      week: () => showing && setView("week"),
      updates: () => showing && setView("updates"),
      today: () => showing && showDay(true),
      previousDay: () => showing && view === "today" && navigateDay(-1),
      nextDay: () => showing && view === "today" && navigateDay(1),
      help: () => showing && openOnly("shortcuts"),
    },
    settingsOpen || shortcutsOpen || searchOpen || switcherOpen || adminOpen || state.loginModalOpen,
  );

  // A new view or day starts at its top. Runs before the phone week view scrolls itself to today.
  const shownOnce = useRef(false);
  useLayoutEffect(() => {
    if (shownOnce.current) window.scrollTo({ top: 0, behavior: "instant" });
    shownOnce.current = true;
  }, [view, filters.day]);

  const drag = useRef<{ x: number; y: number; id: number } | null>(null);
  const wheelLock = useRef(0);

  function swipeDay(deltaX: number, deltaY: number) {
    if (Math.abs(deltaX) > 48 && Math.abs(deltaX) > Math.abs(deltaY) * 1.4) navigateDay(deltaX < 0 ? 1 : -1);
  }

  function handlePointerDown(event: React.PointerEvent) {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest("a, button, input, textarea, select")) return;
    drag.current = { x: event.clientX, y: event.clientY, id: event.pointerId };
  }

  function handlePointerUp(event: React.PointerEvent) {
    const start = drag.current;
    if (!start || start.id !== event.pointerId) return;
    drag.current = null;
    swipeDay(event.clientX - start.x, event.clientY - start.y);
  }

  function handleWheel(event: React.WheelEvent) {
    if (Date.now() < wheelLock.current) return;
    if (Math.abs(event.deltaX) < 24 || Math.abs(event.deltaX) < Math.abs(event.deltaY)) return;
    wheelLock.current = Date.now() + 450;
    navigateDay(event.deltaX > 0 ? 1 : -1);
  }

  if (!showing) {
    return (
      <Setup
        key={state.setupSeed}
        choices={state.choices}
        faculties={state.facultyNames}
        cohort={selected}
        faculty={selectedFaculty || state.faculty}
        initialRole={!state.ready ? state.seedRole : role}
        theme={theme}
        colors={colors}
        bold={bold}
        meet={meet}
        onTheme={onTheme}
        onColors={onColors}
        onBold={onBold}
        onMeet={onMeet}
        onPickCohort={(c) => onScopeChange?.({ division: c })}
        onPickFaculty={(f) => onScopeChange?.({ all: true, faculty: f })}
        onDone={state.applyIdentity}
      />
    );
  }

  const changeView = (next: DashboardView) => {
    setSettingsOpen(false);
    if (next === "today") showDay();
    else setView(next);
  };
  const segmentProps = {
    trackColor: "var(--muted)",
    thumbColor: "var(--foreground)",
    textColor: "var(--foreground)",
    activeTextColor: "var(--background)",
    size: "sm" as const,
    radius: 8,
  };
  const unreadLabel = state.unread > 99 ? "99+" : String(state.unread);
  const viewControl = (
    <RubberSegment
      items={[
        { value: "today", label: "Day" },
        { value: "week", label: "Week" },
        {
          value: "updates",
          label: state.unread > 0 ? (
            <span className="inline-flex items-center gap-1">
              Updates
              <span data-testid="updates-badge-wide" aria-label={`${state.unread} new`} className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-danger px-1 text-badge text-danger-foreground tabular-nums">
                {unreadLabel}
              </span>
            </span>
          ) : "Updates",
        },
      ]}
      value={view}
      onChange={(next) => changeView(next as DashboardView)}
      aria-label="Timetable views"
      className="shrink-0"
      {...segmentProps}
    />
  );
  const dayControl = (className: string) => days.length > 0 && activeDay ? (
    <RubberSegment
      items={days.map((day) => {
        const isToday = day === zone.weekday;
        return {
          value: day,
          label: (
            <span className="relative inline-flex items-center justify-center gap-1">
              <span className={isToday ? "font-bold tracking-tight" : undefined}>{day.slice(0, 3)}</span>
              {isToday && (
                <span
                  className="size-1.5 rounded-full bg-current opacity-90"
                  aria-label="Today"
                  title="Today"
                />
              )}
            </span>
          ),
        };
      })}
      value={activeDay}
      onChange={(day) => {
        patch({ day });
        setView("today");
      }}
      aria-label="Days"
      equalSlots
      className={className}
      {...segmentProps}
    />
  ) : null;
  const notice = reminders.notice ?? notifications.notice;
  const dismissNotice = () => {
    if (reminders.notice) reminders.dismiss();
    else notifications.dismiss();
  };
  // Floating notes sit above the phone's bottom bar (4rem) and in the corner on a wide screen.
  const floatBottom = "bottom-[calc(4.5rem+env(safe-area-inset-bottom))]";
  const dismissNotifyHint = () => {
    closeNotifyHint();
    state.setNotifyHintClosed(true);
  };
  const snoozeAppOffer = () => {
    snoozeAppPrompt();
    state.setAppPromptOpen(false);
  };
  // One floating hint at a time, above the bottom bar: the app offer first, then the alerts hint.
  const showAppPrompt = state.appPromptOpen && !notice;
  const showNotifyHint = !notifications.optedIn && !state.notifyHintClosed && !notice && !showAppPrompt;
  const searchPlaceholder = role === "faculty" ? "Subject, cohort, or room" : "Subject, faculty, or room";
  const statusLine = (
    <HeaderStatus
      lecture={state.upcoming}
      today={zone.iso}
      minutes={zone.minutes}
      showCohort={role === "faculty" && board.showDivision}
      meet={meet}
      clockLabel={formatClockTime(now, data.timezone)}
      emptyNote={state.liveMarks ? "No upcoming classes" : ""}
    />
  );
  const days_ = view === "today" ? dayControl("w-full lg:max-w-xl") : null;
  const synced = syncedLabel(data.sync.lastSuccessAt, now);
  const syncError = state.failing ? data.sync.lastError || "Could not refresh. The last timetable is still shown." : undefined;
  const scopeName = role === "faculty" ? board.label : cohortLabel(selected);
  const studentChoice = state.availableChoices.find((item) => item.division === selected);

  const scopeMenu = role === "faculty" ? (
    <FacultyScopeMenu
      label={board.label}
      badge={board.badge}
      sections={board.sections}
      activeId={board.activeId}
      open={switcherOpen}
      onOpenChange={(open) => (open ? openOnly("switcher") : setSwitcherOpen(false))}
      onPick={state.chooseLens}
      onSwitchToStudent={state.handleSwitchToStudent}
    />
  ) : (
    <StudentSectionMenu
      choices={state.availableChoices}
      value={selected}
      open={switcherOpen}
      onOpenChange={(open) => (open ? openOnly("switcher") : setSwitcherOpen(false))}
      onChange={state.choose}
      onSwitch={state.handleSwitchToFaculty}
    />
  );

  const search = (
    <SearchPanel
      query={filters.query}
      placeholder={searchPlaceholder}
      filters={{ ...state.effective, division: role === "faculty" ? filters.division : "" }}
      filtersOn={state.filtersOn}
      courses={role === "student" ? [] : state.courses}
      batches={role === "student" ? [] : state.batches}
      semesters={role === "student" ? [] : state.semesters}
      days={days}
      subjects={state.subjects}
      faculties={state.faculties}
      rooms={state.rooms}
      cohorts={role === "faculty" ? unique(state.facultyPool.map((lecture) => lecture.division)) : undefined}
      cohortFormat={(division: string) => {
        const item = state.choices.find((entry) => entry.division === division);
        const name = cohortLabel(division);
        return item ? `${name} · ${item.course} ${item.batch}` : name;
      }}
      open={searchOpen}
      onOpenChange={(open) => (open ? openOnly("search") : setSearchOpen(false))}
      onQuery={(query: string) => patch({ query })}
      onChange={(partial) => {
        patch(partial);
        if (partial.day) setView("today");
      }}
      onClear={() => patch({ division: "", day: "", subject: "", faculty: "", room: "", status: "all", query: "" })}
    />
  );

  return (
    <Tabs value={view} onValueChange={(next) => setView(next as DashboardView)} className={`min-h-dvh flex flex-col ${state.fadeIn ? "page-fade" : ""}`}>
      {/* Under the header, whose menus stay sharp. A click here closes them through their outside-click listeners. */}
      <div
        aria-hidden="true"
        data-testid="menu-backdrop"
        data-open={menuOpen ? "true" : undefined}
        className={`fixed inset-0 z-25 bg-background/40 backdrop-blur-sm transition-[opacity,visibility] duration-200 motion-reduce:transition-none ${menuOpen ? "visible opacity-100" : "invisible opacity-0"}`}
      />
      <Header
        scopeMenu={scopeMenu}
        status={days_ ?? statusLine}
        segment={viewControl}
        search={search}
        examMode={state.examMode}
        settingsOpen={settingsOpen}
        onSettings={() => openOnly("settings")}
        onHome={() => onReset?.()}
        onAdmin={role === "faculty" && state.isAdmin ? () => openOnly("admin") : undefined}
        adminOpen={adminOpen}
        onOpenExams={props.onOpenExams}
      />
      {role === "student" ? <StudentNoticeBar notices={data.notices ?? []} optedIn={notifications.optedIn} /> : null}
      {state.examMode && !state.examNoticeClosed && (
        <div
          role="status"
          data-testid="exam-notice"
          className="flex items-center gap-2 border-b border-danger/30 bg-danger-soft px-4 py-1.5 text-body text-danger sm:px-6"
        >
          <GraduationCap className="size-4 shrink-0" aria-hidden="true" />
          <p className="min-w-0 flex-1 leading-snug">
            AT/KT and every exam schedule are on the exam portal.
          </p>
          <a
            href={EXAM_URL}
            onClick={(event) => {
              if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey && props.onOpenExams) {
                event.preventDefault();
                props.onOpenExams();
              }
            }}
            className="inline-flex min-h-11 shrink-0 items-center rounded-lg bg-danger px-3 text-meta font-semibold text-danger-foreground hover:opacity-90 sm:min-h-8"
          >
            Open
          </a>
          <button
            type="button"
            aria-label="Dismiss exam notice"
            className="inline-flex size-11 shrink-0 items-center justify-center rounded-lg text-danger hover:bg-danger/10 sm:size-8"
            onClick={() => {
              closeExamNotice();
              state.setExamNoticeClosed(true);
            }}
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
      )}

      <main id="timetable" className={`flex flex-1 flex-col px-4 py-4 ${showNotifyHint || showAppPrompt ? "pb-[calc(8.5rem+env(safe-area-inset-bottom))]" : "pb-[calc(5rem+env(safe-area-inset-bottom))]"} sm:px-6 sm:py-5 sm:pb-5`}>
        <h1 className="sr-only">{scopeName} timetable</h1>
        <p data-testid="sync-status" role={state.failing ? "alert" : "status"} className={`text-body ${state.failing ? "mb-3 text-warning" : "sr-only"}`}>
          {syncError ?? synced}
        </p>

        {view !== "updates" && state.batchCounts.length > 0 && (
          <div data-testid="batch-summary" className="mb-3 flex flex-wrap items-center gap-1.5 text-meta text-muted-foreground">
            <span>This week:</span>
            {state.batchCounts.map(([batch, count]) => (
              <span key={batch} className="rounded-full bg-muted px-2 py-0.5 font-medium text-foreground tabular-nums">
                {batch} · {count} {count === 1 ? "class" : "classes"}
              </span>
            ))}
          </div>
        )}
        {role === "faculty" && !board.facultyFilter && (
          <div role="group" aria-label="Cohort" className="-mx-1 mb-3 flex items-center gap-1.5 overflow-x-auto px-1 pb-1 text-meta no-scrollbar">
            <span className="mr-1 shrink-0 font-medium text-muted-foreground">Cohort</span>
            {[{ division: "", label: "All cohorts" }, ...unique(state.facultyPool.map((l) => l.division)).map((division) => ({ division, label: cohortLabel(division) }))].map((item) => (
              <button
                key={item.division || "all"}
                type="button"
                aria-pressed={filters.division === item.division}
                onClick={() => patch({ division: item.division })}
                className={`inline-flex min-h-11 shrink-0 items-center rounded-full px-3 font-medium transition-colors sm:min-h-8 ${
                  filters.division === item.division
                    ? "bg-foreground text-background"
                    : "bg-muted text-muted-foreground hover:bg-muted/80 hover:text-foreground"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        )}
        <div className="flex-1">
          <TabsContent value="today" className="rise mt-0">
            <div onPointerDown={handlePointerDown} onPointerUp={handlePointerUp} onPointerCancel={() => { drag.current = null; }} onWheel={handleWheel} className="min-h-[40vh] touch-pan-y">
              <TodayView
                key={activeDay}
                lectures={state.todayPack.lectures}
                today={zone.iso}
                minutes={zone.minutes}
                showDivision={role === "faculty" && board.showDivision}
                showFaculty={role === "faculty" && board.showFaculty}
                showLive={state.liveMarks}
                note={state.todayPack.note}
                meet={meet}
                onPrevDay={() => navigateDay(-1)}
                onNextDay={() => navigateDay(1)}
                byCohort={state.byCohortBoard}
              />
            </div>
          </TabsContent>
          <TabsContent value="week" className="rise mt-0">
            <WeeklyView lectures={state.weekLectures} showDivision={role === "faculty" && board.showDivision} showFaculty={role === "faculty" && board.showFaculty} showLive={state.liveMarks} today={zone.iso} minutes={zone.minutes} meet={meet} byCohort={state.byCohortBoard} />
          </TabsContent>
          <TabsContent value="updates" className="rise mt-0">
            <RecentChanges changes={state.changes} timeZone={data.timezone} today={zone.iso} seenId={state.seenAtOpen} />
          </TabsContent>
        </div>
        {/* A phone has these in Settings, About. */}
        <SiteFooter className="-mx-4 mt-10 hidden px-4 sm:-mx-6 sm:mt-12 sm:flex sm:px-6" />
      </main>
      <NavBar
        view={view}
        settingsOpen={settingsOpen}
        unread={state.unread}
        onView={changeView}
        onSettings={() => (settingsOpen ? setSettingsOpen(false) : openOnly("settings"))}
      />
      {role === "faculty" && state.isAdmin && (
        <Sheet open={adminOpen} onClose={() => setAdminOpen(false)} title="Admin" testId="admin-sheet">
          {adminOpen && (
            <Suspense fallback={<p className="px-3 text-sm text-muted-foreground">Loading…</p>}>
              <AdminTools />
            </Suspense>
          )}
        </Sheet>
      )}
      <SettingsSheet
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        role={role}
        who={
          role === "faculty"
            ? { name: selectedFaculty, detail: state.authEmail?.trim() || "Signed in with a code" }
            : { name: cohortLabel(selected), detail: studentChoice ? `${studentChoice.course} ${studentChoice.batch}` : state.studentBatch ? `${state.studentBatch.course} ${state.studentBatch.batch}` : "" }
        }
        theme={theme}
        colors={colors}
        bold={bold}
        meet={meet}
        subjects={state.subjects}
        notifications={notifications.optedIn}
        sheetUrl={state.sheetUrl}
        pending={pending}
        updated={synced}
        syncError={syncError}
        examMode={state.examMode}
        calendarScope={role === "faculty" ? board.calendar ?? { faculty: selectedFaculty } : { division: selected }}
        calendarLabel={scopeName}
        onTheme={onTheme}
        onColors={onColors}
        onBold={onBold}
        onMeet={onMeet}
        onNotifications={(on) => (on ? void notifications.enable() : notifications.disable())}
        onRefresh={onRefresh}
        onStudentLogout={state.handleStudentLogout}
        onFacultyLogout={() => void state.handleFacultyLogout()}
        onOpenExams={props.onOpenExams}
      />
      <ShortcutsSheet open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
      {notice && (
        <div
          role="status"
          data-testid="notify-notice"
          className={`fixed inset-x-3 ${floatBottom} z-40 flex items-start gap-3 rounded-xl border border-border bg-background px-3 py-2 text-body shadow-lg sm:inset-x-auto sm:right-6 sm:bottom-6 sm:max-w-sm`}
        >
          <p className="min-w-0 flex-1 py-1.5 leading-snug">{notice}</p>
          <button type="button" className="min-h-11 shrink-0 rounded-lg px-2 text-meta font-semibold text-muted-foreground hover:bg-muted hover:text-foreground sm:min-h-8" onClick={dismissNotice}>
            Close
          </button>
        </div>
      )}
      {showAppPrompt && (
        <div
          role="region"
          aria-label="Get the Aayam app"
          data-testid="app-prompt"
          className={`menu-pop-up fixed inset-x-3 ${floatBottom} z-40 flex items-center gap-2 rounded-xl border border-border bg-background py-0.5 pr-0.5 pl-3 text-meta shadow-lg short:hidden sm:hidden`}
        >
          <Smartphone className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <p className="min-w-0 flex-1 truncate text-muted-foreground">Get the Aayam app</p>
          <a
            href={ANDROID_APP_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 shrink-0 items-center rounded-lg px-3 font-semibold text-foreground hover:bg-muted"
            onClick={snoozeAppOffer}
          >
            Download
          </a>
          <button type="button" aria-label="Dismiss" className="inline-flex size-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground" onClick={snoozeAppOffer}>
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
      )}
      {showNotifyHint && (
        <div
          role="status"
          data-testid="notify-hint"
          className={`menu-pop-up fixed inset-x-3 ${floatBottom} z-40 flex items-center gap-2 rounded-xl border border-border bg-background py-0.5 pr-0.5 pl-3 text-meta shadow-lg short:hidden sm:hidden`}
        >
          <Bell className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <p className="min-w-0 flex-1 truncate text-muted-foreground">Get class change alerts</p>
          <button
            type="button"
            className="inline-flex min-h-11 shrink-0 items-center rounded-lg px-3 font-semibold text-foreground hover:bg-muted"
            onClick={() => {
              dismissNotifyHint();
              void notifications.enable();
            }}
          >
            Turn on
          </button>
          <button type="button" aria-label="Dismiss" className="inline-flex size-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground" onClick={dismissNotifyHint}>
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
      )}
      {state.loginModalOpen ? (
        <Suspense fallback={null}>
          <FacultyLoginModal
            open={state.loginModalOpen}
            onClose={() => state.setLoginModalOpen(false)}
            onSuccess={state.handleFacultyLoginSuccess}
          />
        </Suspense>
      ) : null}
    </Tabs>
  );
}
