# Client

Vite + React + Tailwind. Entry `client/src/main.tsx` → `App.tsx` → `Dashboard.tsx` (the shell in `client/src/components/dashboard/`). Dev server proxies `/api` to port 8787 (`client/vite.config.ts`). Path alias `@` is `client/src`, `@shared` is `../shared`.

## Boot

`App.tsx` loads `GET /api/bootstrap` with React Query and refetches every `max(sync.intervalSeconds, 300)` seconds while the tab is visible (never while hidden), and on focus at most once a minute. While `sync.refreshing` is true it checks every 20 s for up to 3 minutes after the user taps Refresh, otherwise every 90 s. Do not add cache-busting params or `no-store`: the Worker answers 304 to the browser's ETag revalidation, and the free plan allows 100k API requests a day. Bootstrap carries the current published week only, and the app always shows that week. There is no past-week view; `Dashboard` keeps only the latest week of `data.lectures` (`splitByLatestWeek`). `useNow` ticks every 15s. Theme, class colours, and bold colours apply on `documentElement` from `client/src/lib/prefs.ts`. While the first bootstrap of a set-up visit loads, `App` shows `DashboardSkeleton` (header and four card outlines, `dashboard/Skeleton.tsx`), not a spinner; the lazy Dashboard chunk uses the same fallback. A failed first load with nothing cached is `DashboardError`: "Couldn't load the timetable. Check your connection." and a full-width Try again. `LoadingScreen` stays for the faculty shortcut check.

A saved faculty sign-in opens that faculty's timetable when the address is `/` or `/?faculty=`, including a phone home-screen icon. The public home page stays for a visit with no faculty token. That page is a short gate: "I am", then Student or Faculty. A student then picks B.Tech or MCA, a batch such as 2025–29, then a cohort; tapping the cohort finishes. There is no theme step: the theme lives in Settings and a returning user's theme is never reset. Faculty get a full-width "Sign in with Google" and a full-width secondary "I have a 6-digit code" (also in `FacultyLoginModal` and `AppAuthPage`). Google's button goes through `renderGoogleButton` (`lib/auth.ts`): `filled_black` on dark themes, `outline` on light, pill shape, and `color-scheme: light` on its holder so Google's frame is not a white box on dark pages. "I have a 6-digit code" opens a full-screen code page (`FacultyCodeForm.tsx`, its own history entry so Back closes it) with `CodeSlots.tsx` (React Bits, MIT; theme colours, lucide Check, no new dependency): the code only, no name; it signs in when the sixth digit lands, a ✓ wash on success, a red drain on a wrong code. A multi-digit paste or autofill fills from the first box. The phone app's code step matches: six boxes, solid when filled, signs in on the sixth digit. Tapping the batch starts that batch’s sheet only. Faculty sign-in reads every sheet. A student request does not download the other batches. Faculty sign in with Google. There is no `/admin` page (an old link goes to `/`). A Google faculty with `canManageFaculty` (`isAdmin` in `useDashboardState`, from `/api/auth/me`) gets a shield Admin button in the header (`admin-button`) that opens the Admin sheet (`admin-sheet`, lazy `AdminTools.tsx`): exam time, visiting-faculty codes, sheet links, notices. No password. Motion on the gate is a short fade between steps and is off when the user prefers reduced motion. The icon is a standalone web app (`manifest.webmanifest`). Install icons are PNG (`apple-touch-icon.png`, `icon-192.png`, `icon-512.png`) because a phone home screen ignores an SVG. An icon added before those files existed must be removed and added again, or the phone keeps the old empty icon.

`Dashboard.tsx` composes the shell. State, derived lectures and every handler are `dashboard/useDashboardState.tsx` (one hook, no store); the pieces are `dashboard/Header.tsx`, `NavBar.tsx` (phone), `SettingsSheet.tsx`, `About.tsx`, `StudentSectionMenu.tsx`, `HeaderStatus.tsx`, `Sheet.tsx` (modal sheet: phone full height from the bottom with a grabber, wide screen a right panel or centred card; Escape, scrim, Tab trap, focus returns), and `Skeleton.tsx`. A phone opens on Day. A wider screen opens on Week. Faculty open on Week. The day control stays in the header line that is already there. Do not split that state into a new store.

Setup shows when `readSetup()` is false or `hasChosenRole()` is false, or the saved cohort/faculty is no longer on the sheet.

1. Who are you? Student or Teacher (`Setup.tsx`).
2. Student: pick a batch, then a section. Teacher: Google OAuth sign-in restricted to `@itm.edu` and `@isu.ac.in`.
3. Student: only the authenticated batch's cohorts (e.g., BTech 2025-29 lists its divisions). Teacher: Google sign-in. A coordinator opens on their cohorts. Everyone else opens on their own classes.
There is no theme step; look and Meet choice are in Settings.

The header cohort menu for students lists cohorts restricted to their authenticated batch.

`saveSetup` writes `timetable-role`, and the cohort or faculty name, then `timetable-setup=1`. It does not clear the theme, colours, or Meet choice. Student "Change batch" in Settings clears `timetable-student-batch`, `timetable-unlocked-batches` (legacy, still cleared), `timetable-cohort`, `timetable-role`, `timetable-setup`, and cleans the URL to `/`.

## Page transitions

`renderPage` in `App.tsx` names each screen (home, loading, timetable, privacy, terms, access-denied, not-found, unavailable). `AnimatePresence` fades between names and returns to the top of the page. Use opacity only here: a transform on the wrapper breaks the fixed bottom bar and sticky header. A scope change keeps the name `timetable`, so `Dashboard` keeps its state. Finishing setup fades in with `page-fade`.

## localStorage

| Key | Values |
| --- | --- |
| `timetable-setup` | `"1"` after setup |
| `timetable-role` | `student` or `faculty`. Absent means ask again |
| `timetable-student-batch` | JSON `{ course, batch }` for the batch the student picked |
| `timetable-push-synced` | Last day a push subscription and cohort were sent to `/api/push/subscribe`, so it is re-sent at most daily. Students and teachers both sync once opted in; a teacher sends no course, batch or cohort |
| `timetable-changes-seen` | Highest change id the Updates tab has shown. The unread badge on Updates counts visible changes above it. A first visit stores the newest id silently. Entries new since the last visit get a dot while the tab is open. (The phone app uses the same key name with an ISO `detectedAt`.) |
| `timetable-can-see-all-faculty` | `"1"` or `"0"`, the session's `can_see_all_faculty`. No longer changes the view |
| `timetable-faculty-email` | Signed-in faculty email, shown under the name in Settings, You. Empty for a code sign-in ("Signed in with a code") |
| `timetable-faculty-lens` | JSON view: `self`, `all`, `cohorts`, one `batch` (`course` + `batch`), one `cohort`, or one `faculty` |
| `timetable-cohort` | division string, year included (`Sam Altman 2025`) |
| `timetable-faculty` | display name from `listFacultyNames` |
| `timetable-faculty-session` | Signed faculty session token. Kept so a home-screen shortcut stays signed in when the cookie is dropped. A second copy is in the `timetable_faculty_device` cookie and in IndexedDB. Cleared on faculty sign-out |
| `timetable-theme` | theme id. Old value `calendar` migrates to `light` |
| `timetable-colors` | `"0"` off, anything else on |
| `timetable-bold` | `"1"` on. Default off |
| `timetable-meet` | `copy` or anything else, including absent, which means open. Do not clear it when saving setup |
| `timetable-notify` | `"1"` after opt-in. Removed when the Settings switch turns alerts off |
| `timetable-notify-hint` | `"1"` after the phone hint is closed or used |
| `timetable-exam-notice` | `"1"` after the AT/KT exam banner is closed. Reset to `"0"` once `examMode` is off, so the banner returns next exam time. The banner shows only while `examMode` is on; the Exam button is red then and plain otherwise |
| `timetable-app-prompt` | Time (ms) until which the phone "Get the Aayam app" hint (`app-prompt`) stays hidden. Download or Dismiss sets it 14 days ahead. The hint shows only in an Android phone browser (not standalone, not a webview), after setup, ahead of `notify-hint`. Link: `ANDROID_APP_URL` in `client/src/lib/appPrompt.ts` (GitHub Releases); no iOS link yet |
| `timetable-notified-ids` | JSON array of change ids already alerted |
| `timetable-search-history` | JSON array, newest first, at most 8 searches |

`timetable-layout` is removed on theme apply. Do not reintroduce it.

## Who sees what

Student scope is one division, plus the default course and semester from `defaultFilters`. Every signed-in teacher (regular, coordinator, `can_see_all_faculty`, code sign-in) gets the same `FacultyScopeMenu` (`resolveFacultyView` in `client/src/lib/facultyView.ts`): My classes (`lectureMatchesFaculty` across every division, `kind !== "break"`), All classes, every batch (a "Whole batch" row heads each batch), every cohort, and every faculty. A coordinator (`shared/coordinators.ts`, matched by name only; the repo holds no staff emails) also gets "Your cohorts" (My cohorts) and opens on it; everyone else opens on My classes. The badge says Coordinator or Faculty. The menu is a switcher dialog (`role="dialog"`): a search field (`role="combobox"`, `aria-activedescendant`) over two listboxes, Batches on the left and Faculty on the right, each scrolling on its own; sections are `role="group"` and rows `role="option"`. Arrows, Page Up/Down, Home/End move through the visible rows (Batches then Faculty), Enter opens, Escape closes and returns focus to the trigger. A phone shows one list at a time behind Batches and Faculty tabs; arrows stay in that list. Sign out moved to Settings. Every teacher's bootstrap is unscoped (`scope.all`) and the grid filters on the client: `Dashboard` restores `scope.all` if anything narrows the download, and `App` keeps a teacher's scope on Back or Forward. Course and semester filters are hidden. A cohort filter is optional. A teacher opens on Week, because one day can hide their other batches, and students open on Day. One person's schedule shows the batch on each card and a per-batch class count above the grid (`batch-summary`). `showDivision` is true for a faculty schedule and for more than one cohort: the card foot shows the cohort and the room. One cohort shows the faculty name and the room, same as a student. All classes and My cohorts (`showFaculty`) also name the teacher, on the same line as the cohort. A phone week card truncates that line. Phone cards stay one line.

`compactRoom` (unchanged) turns `Classroom - N`, `Classroom No. - N`, and `Room N` into `Cr N`. A `meet.google.com` room is a solid `Google Meet` pill with a video icon (`LectureRoom` in `MeetLink.tsx`, `.class-meet`), not a text line; it stays solid in bold colours and on the live card. The setting `timetable-meet` chooses open (new tab) or copy. The full URL stays on the tooltip. The Now line uses the same control so it does not print the raw URL.

Week grid: `WeeklyView.tsx`. From `sm` up it is a calendar time grid (`TimeGrid.tsx`): hour gutter, one column per date, lectures placed by start and end time, overlaps side by side (3 lanes, then a `+N` that widens the column), and a red now line on today. Cards use the same `classNameFor` card as the phone list. Back-to-back periods of one class (same cohort, subject, teacher, room, status, at most 15 min apart) stay two cards with their own name, joined by a strip that reads `10 min break`. Breaks are `BreakBand`: a dashed band with an icon and the time; the same break on neighbouring days is one band across them. The wide Day view uses the same grid with one column. All classes, Whole batch and My cohorts (`board.byCohort`, no cohort chip picked) are a cohort board instead: day tabs (`board-days`), then one column per cohort for that day (`cohortColumns`, sorted by course, batch, name), headed by the cohort and its batch. Cards drop the cohort, keep the teacher and room, and clamp the subject to two lines (`.wk-board`); hover shows the rest. The wide Day view of those scopes uses the same board. A phone shows only the picked day's list. Phone (`sm` and below) is a day-grouped list, not stacked `TodayView` cards. Day view: `TodayView.tsx`. Updates: `RecentChanges.tsx`.

Now/next line is one truncated line in `dashboard/HeaderStatus.tsx` (`nextClass` is in `useDashboardState`), in the middle of the header from `lg` and on its own line below that. Faculty includes the cohort. The week grid uses the window width.

Empty faculty on OFF and breaks means those rows do not appear on a faculty timetable. Lunch is not their lecture.

## Look (tokens)

`client/src/index.css` is the source; `node scripts/gen-mobile-themes.mjs` (Node, no dependencies) reads it and `client/src/lib/prefs.ts` and writes `mobile/src/themes.ts`. Run it after any token change.

- Type scale utilities: `text-badge` 11/14 bold, `text-meta` 13/18 medium (time, room, cohort, faculty, pills), `text-body` 15/22, `text-title` 17/24 bold (section and sheet headings), `text-headline` 22/28 bold. Nothing interactive or informative below 13. `tabular-nums` on times, rooms and counts.
- `--input` (`border-input`) for field, switch-off and checkbox borders; `--border` stays for dividers.
- Soft subject tint: `.cal-chip` background is `color-mix(--cal 16%, transparent)` with normal foreground text (`--cal-container`, `--cal-on-container`). No tonal oklch containers: owner found them too loud. The left bar stays the full fill. Bold mode and `is-now` unchanged. The phone (`chipStyle`) matches: `tint(fill)` and `theme.fg`.
- Dark themes use 72% `--muted-foreground`, light 64%. Danger is `#f0a3aa` on nord, `#ff8080` on dracula, `#c10007` on light.
- Targets are 44px on a phone. Motion respects `prefers-reduced-motion`.

## Lecture cards

- Class name comes from `useColors` / `calendarTone.ts`. `toneFor` returns graphite only for OFF.
- Live lecture: `is-now`, a Now mark, and a glow. All classes shows none of this unless one cohort is filtered, because many run at once. The same rule turns off its lecture reminders and the Now or Next pill, which is just the clock there. Change alerts still run. `slotPhase` in `client/src/lib/view.ts`.
- Cancelled, and not OFF: subject colour, strikethrough, Cancelled label. No solid danger chip.
- Full-day OFF: phone week is one red line, `Monday Off` or `Saturday Off`, with no per-slot list. Desktop week says Off in red on each row, weekday and date in `text-danger`. `TodayView` hides the clock when the id ends with `-off`.
- `collapseFullOffDays` folds a day that is entirely OFF into one row. It runs before the filters, so a filter that leaves one OFF slot cannot make a day look off. Use `isFoldedOff` to recognise that row. Do not paint that as a cancelled strikethrough of every slot.
- Bold colours: `documentElement.dataset.bold`. On is solid `var(--cal)` / `var(--cal-ink)`. Off is the soft tint. The switch is `bold-toggle`, shown only when class colours are on.
- Colour changes fade. `index.css` registers `--cal`, `--cal-ink`, `--tone-*`, `--ink-*` and transitions them over 240ms.

## Header, nav bar, Settings

Sticky and left-aligned (`dashboard/Header.tsx`). There is no "Timetable" title and no max-width column. Left: logo (back to the gate, nothing cleared) and the cohort menu (student, `StudentSectionMenu`, a `role="listbox"` of the cohorts in their batch plus "I'm a teacher") or the scope switcher (teacher, `FacultyScopeMenu`). From `lg` the bar is one line: menu, Now or Next line (or the weekday segment in Day view) in the middle, then the Day / Week / Updates segment, an always-visible `Exams` button (`exam-chip`; red when `examMode`, neutral pill otherwise), Search and Settings. From `sm` to `lg` the Now line or weekday segment drops to a slim second row. Add to calendar, Open the sheet and Refresh are not in the header: they are in Settings, Timetable. The Updates segment shows the unread count.

Phone (under `sm`): the header is the menu, the always-visible `Exams` chip, and Search; under it the Now line, or the weekday segment in Day view. The fixed bottom bar is `dashboard/NavBar.tsx`: Day, Week, Updates (unread badge), Settings, 64px tall plus the safe area, icon over label, a pill behind the active icon. Settings opens the sheet; it is not a route, so the timetable keeps its state. There is no page footer on a phone: its contents are in Settings, About. Every control on a phone is at least 44px (no `size-8` icon buttons). Floating notes (`notify-notice`, `app-prompt`, `notify-hint`) sit above the bar. On a screen under 500px tall (`short:`) the header scrolls away and the hints hide. Fields are 16px on a phone so iPhone Safari does not zoom in. The current weekday is bold with an indicator dot. There is no week picker. Updates always show `data.changes`. The tabs root stays, without a tabs list.

Settings (`dashboard/SettingsSheet.tsx`, `data-testid="settings-sheet"`): full-height sheet on a phone, right panel on a wide screen. Sections:
1. **You.** Student: cohort and batch, "Change batch" (the student logout above). Teacher: name, email or "Signed in with a code", Sign out.
2. **Appearance.** Theme cards in two columns (`role="radiogroup"`), Class colours (`colors-toggle`), Bold colours (`bold-toggle`, only with class colours), the colour editor.
3. **Notifications.** One switch (`notify-toggle`) with "Changes to your classes, and a reminder 10 and 5 minutes before each class."
4. **Timetable.** Add to calendar (expands in place, `calendar-week`), Open the sheet (picked cohort's or batch's workbook, `sheetUrlFor`; hidden when that batch has no link), Refresh now (`refresh-button`, with "Timetable synced N min ago"), Exam timetable (`exam-schedule`, red in exam season), Google Meet links Open or Copy (`meet-open`, `meet-copy`).
5. **About** (`dashboard/About.tsx`). Made by Kv (thanks Neel & Somyajeet), Android app, Terms, Privacy, Source code (AGPL), "Timetable synced N min ago", the sync error if any, and the database line only when the database is unreachable.

Wide screens keep a slim `SiteFooter`: credits and Android app, Terms, Privacy. "Database connected" is gone; `DatabaseStatus errorOnly` renders only when the database cannot be reached.

Open menus blur the page through `useMenuBackdrop` (`lib/menuBackdrop.ts`) and one backdrop in `Dashboard.tsx`, under the header. Sheets use their own 50% black scrim. The search panel lifts the blur once a search or filter is active, so results stay readable. `Dashboard` owns which of Settings, Search, the switcher and the shortcut sheet is open; opening one closes the others.

Search is an icon button (`search-button`). It slides open a panel from that button: the field (aria-label "Search the timetable"), past searches, and `TimetableFilters`. History is `timetable-search-history` (most recent 8). Each entry can be removed. Clear all empties the list. The panel's Clear still resets filters.

Keyboard (`client/src/hooks/useShortcuts.ts`; nothing fires while typing in a field, while a sheet or menu is open, or for a key a focused control handled): `⌘K` / `Ctrl+K` (also from a field) or `/` opens the switcher; `S` Search; `D` Day; `W` Week; `U` Updates; `T` today; `←` / `→` previous or next day in Day view (not inside a tablist, radiogroup or listbox); `?` the shortcut sheet (`ShortcutsSheet.tsx`); Escape closes. The list in the sheet is `shortcutList`.

Updates (`RecentChanges.tsx`): heading stays "Updates", change-type labels unchanged. Groups are the lecture date, named Today, Yesterday or Tomorrow when near, else weekday and date.

Add to calendar uses `client/src/lib/calendar.ts`. Student feed is `/api/calendar.ics?division=`. Faculty feed is `?faculty=`. Outlook, Google, Apple, Proton, and a downloaded `.ics`. Proton copies the feed URL and opens Proton Calendar.

Notifications: `useChangeNotifications` + `notifyChanges.ts`, and `useLectureReminders` + `shared/reminders.ts`. Opt-in is the Notifications switch in Settings (`notify-toggle`), plus a dismissible "Turn on" hint on phones (`notify-hint`, closed state in `timetable-notify-hint`) while opted out. Either click writes `timetable-notify` and runs `Notification.requestPermission` from that click. Do not ask on load. Turning the switch off removes the key. The browser permission stays as it is. The first opt-in baselines existing changes and alerts nothing. Later change alerts are the types listed in `notifyChanges.ts`. Unknown types are ignored.

Lecture reminders run only while opted in, for today's lectures in the current scope (one cohort, or every lecture of that faculty). A lecture is told three times, once each: 10 minutes before, 5 minutes before, and when it has just started (the first two minutes). Opening the page inside a window sends only the tighter one. Sent keys live in `sessionStorage` (`timetable-reminded`) so a refresh does not repeat them. The in-app `notify-notice` prefers a reminder over a change notice. System alerts go through `/sw.js`, then a page `Notification`, then that notice. iPhone system alerts need the site on the Home Screen. Web push (`syncPushSubscription`, admin notices only; the job sends no change pushes to browsers) registers students with their course, batch and cohort, and teachers with none, so a teacher gets notices sent to everyone. `POST /api/push/subscribe` takes no session and has no faculty column; per-teacher web push would need a server change. Faculty alerts are changes whose lecture id is still theirs, or whose previous/next faculty matches (`changeMatchesFaculty`). A faculty reminder names the cohort. A student reminder does not name the faculty.

Theme cards (swatch, name, blurb) are in Settings, two columns.

## Files worth opening

| Change | File |
| --- | --- |
| Public gate | `client/src/components/HomePage.tsx` |
| Admin sheet links, notices (edit, push again, delete, expiry), exam toggle | `client/src/components/AdminTools.tsx` (Admin sheet in `Dashboard.tsx`) |
| Setup steps | `client/src/components/Setup.tsx` |
| Dashboard state, filtering, handlers | `client/src/components/dashboard/useDashboardState.tsx` |
| Header, now line, phone nav, Settings, About | `client/src/components/dashboard/` (`Header`, `HeaderStatus`, `NavBar`, `SettingsSheet`, `About`, `Sheet`) |
| Student cohort menu, teacher switcher | `dashboard/StudentSectionMenu.tsx`, `client/src/components/FacultyScopeMenu.tsx` |
| Keyboard shortcuts | `client/src/hooks/useShortcuts.ts`, `client/src/components/ShortcutsSheet.tsx` |
| Loading and error states | `client/src/components/dashboard/Skeleton.tsx` |
| Week grid and phone list | `client/src/components/WeeklyView.tsx` |
| One day | `client/src/components/TodayView.tsx` |
| Filter controls | `client/src/components/TimetableFilters.tsx` |
| Card foot on the day view | `client/src/components/ClassMeta.tsx` |
| Meet button and open or copy setting | `client/src/components/MeetLink.tsx` |
| Prefs | `client/src/lib/prefs.ts` |
| Filter logic | `client/src/lib/view.ts` |
| Subject colour | `client/src/lib/calendarTone.ts`, `client/src/lib/palettes.ts`, `client/src/lib/colorState.tsx` |
| Clock and room text | `client/src/lib/time.ts` |
| Day, Week, Updates | `client/src/components/RubberSegment.tsx` |
| Notification opt-in | `client/src/hooks/useNotifications.ts`, `dashboard/SettingsSheet.tsx` (`notify-toggle`), `Dashboard.tsx` (`notify-hint`) |
| Lecture start reminders | `client/src/hooks/useLectureReminders.ts`, `shared/reminders.ts` |

Cohort display names drop a trailing year in `shared/cohort.ts` (`Sam Altman 2025` → `Sam Altman`). Stored division strings keep the year.

## Exam portal (`/exams`)

`ExamPortal.tsx` (`client/src/components/exams/`) serves the integrated exam schedule at `/exams` (and `/exam` alias), lazy-loaded as its own chunk so `/` stays light. Data loads live from `GET /api/exams` (directory + batch stats) and `GET /api/exams?batch=<batch>` via `client/src/lib/examApi.ts` with localStorage caching (`aayam-exam-index-v1`, `aayam-exam-batch-v1:*`) and fallback to the bundled `client/src/data/exams.json` snapshot (which can also be regenerated offline via `npm run exams:parse`). The header includes a live Refresh button (`POST /api/sync` + refetch) and an Open live Google Sheet link when configured. Students search by name or roll number (with batch filter pills and `aayam-exam-recent` history in `prefs.ts`), copy their roll number with one click, switch between four schedule views in `StudentSchedule.tsx` + `ExamViews.tsx` (`Timeline`, `Calendar`, `Table`, `Subjects`, saved in `aayam-exam-view`), view Viva/Practical/IOT/Theory dates, panels, rooms, seating groups, and teammates, and export individual exams (Google Calendar, Outlook, `.ics`) or their full schedule (`.ics` with 30m and 10m alarms). The `/exams` UI uses React Bits components adapted for `<LazyMotion strict>` (`m` from `motion/react`) in `client/src/components/reactbits/` (`Aurora`, `AsciiArt`, `BlurText`, `ShinyText`, `DecryptedText`, `CountUp`, `SpotlightCard`, `AnimatedList`, `StarBorder`, `ClickSpark`, `Magnet`, `Dock`).

## Phone app sign-in (`/app-auth`)

`AppAuthPage.tsx` is faculty sign-in for the Expo app in `mobile/`. The app opens `/app-auth?state=<random>` in the system browser. After Google sign-in the page calls `/api/auth/google` with `credentials: "omit"` (the browser is not signed in), then goes to the fixed `aayam://auth#state=…&token=…`. The redirect is hard-coded so the page cannot send a token anywhere else; the app drops a reply whose `state` does not match. `syncUrl` in `App.tsx` keeps the query on this route.

## Phone app (`mobile/`)

Expo + React Native, its own `package.json` (not a workspace). It calls the same `/api/*` and imports `shared/*` and the pure helpers in `client/src/lib` (`calendarTone.ts`, `time.ts`) through `@shared` and `@web`. `mobile/src/themes.ts` is generated from this file's theme tokens; regenerate it when a theme changes. Storage keys match the table above. Faculty sign-in needs a development or store build: Expo Go cannot receive `aayam://`.

Shell (`mobile/src/shell/`): `Shell.tsx` loads data and holds the tab, `NavBar.tsx` (Day, Week, Exams, Updates with the unread badge, Settings), `Header.tsx` (cohort or scope with a chevron, always-visible `Exams` chip — red during `examMode`, neutral otherwise — and Search), `Search.tsx`, `Banners.tsx` (in-app update banner "New version. Tap Update, then Install.", exam, notices). Settings is a tab (`src/settings/SettingsScreen.tsx`, `About.tsx`, `CalendarSheet.tsx`, `parts.tsx`; opens in-app `ExamsScreen`), and `Setup.tsx` opens `ExamsScreen` directly before sign-in via `App.tsx`. Native Exam Portal (`mobile/src/exams/`): `ExamsScreen.tsx` (search, batch filter, recents, ASCII crest, copy roll, Share, switchable `Timeline` / `Compact` / `Subjects` views, date/subject-grouped exam cards, pull-to-refresh sync), `api.ts` (live `/api/exams` + ETag + AsyncStorage cache), `calendar.ts` (Google & Outlook calendar links). `src/update.ts` `checkNow()` drives Check for updates in About. Prefs: `timetable-app-view` (`day`, `week`, `exams`, `updates`, `settings`), `timetable-faculty-lens` (same JSON as the site), `timetable-changes-seen` (ISO `detectedAt` of the newest change seen), `timetable-exam-recent`, `timetable-exam-selected`, `timetable-exam-view`.

Screen content lives in `mobile/src/timetable/`: `model.ts` (`useTimetableModel(data, who, lens)`: lens lectures, Updates, own lectures, card lens, title; an unknown saved lens falls back to My classes or My cohorts), `DayPager.tsx` (`DayScreen`: weekday strip and swipe pager, one page per published day, a free day shows "Free day" and the next class), `WeekPager.tsx`, `UpdatesList.tsx` (title and change labels unchanged), `ScopeSheet.tsx` (teacher: search, Batches and Faculty tabs), `SectionSheet.tsx` (student: cohorts of the same batch, switches without logout), `States.tsx` (skeleton cards, error with full-width Try again, offline banner "Offline. Showing the timetable from {time}." when `sync.lastError === OFFLINE_ERROR`, empty day). `src/Timetable.tsx` only re-exports them.

App setup: no theme step; a student finishes on the cohort tap. Teacher: full-width "Sign in with Google" and a full-width secondary "I have a 6-digit code", a native form (name as on the timetable plus six number boxes) calling `POST /api/auth/code` (`credentials: "omit"`), checked with `/api/auth/me`, then saved like the Google path.

App look: `src/theme.ts` has the type scale, spacing, radii, `TARGET` 48, motion values and `tabular`. `src/ui.tsx` has `Sheet` (50% scrim, spring, 36×4 grabber, drag down to close), `useReducedMotion()`, `tick()` (`expo-haptics` selection on segment, day and pager changes), 48dp buttons, `Pill`, `Shimmer`; text caps at `maxFontSizeMultiplier` 1.6. Cards (`src/cards.tsx`) are memoised with one spoken summary each ("DBMS, 9:00 to 9:50, Room 4, Dr. Aarti, cancelled"; the visible room stays "Cr 4"), use the generated `container` and `onContainer`, and show Cancelled as a pill the size of NOW. `expo-haptics` needs a new native build.

Phone notifications (`mobile/src/notify.ts`): the first open after setup asks Android once for permission (`askNotificationsOnce`, key `timetable-notify-asked`) and turns alerts on if allowed; after that only the Settings switch or the notify hint asks (`timetable-notify`, `timetable-notify-hint`). The site still never asks on load. On opt-in the phone registers its Expo push token with `/api/push/app-register`; the job pushes changes and notices. Lecture reminders are local scheduled notifications (10 min, 5 min, start; `shared/reminders.ts` wording), re-planned after every refresh so a cancelled class drops its reminders, at most 60 ahead (iOS keeps 64). Sign-out unregisters the token and clears reminders. Android channels: `changes`, `notices`, `reminders`. Push on Android needs Firebase (FCM V1) credentials on EAS and `google-services.json`; without them reminders still work.

The app matches the site's views: every teacher gets My classes, All classes, each batch (Whole batch and its cohorts) and every faculty in the scope panel (Batches and Faculty tabs); a coordinator also gets My cohorts and opens on it. Every teacher downloads `?all=1` and filters on the phone. One cohort names the teacher on cards, one person names the cohort. Students see the newest admin notice until "Got it" (`timetable-notice-ids`, an edited notice shows again). Exam season shows a red Exam button and a closable banner (`timetable-exam-notice`, reset when exam time ends). A Meet room is a solid "Google Meet" pill. Settings opens only the student's own batch sheet. The last bootstrap is kept on the phone (`timetable-app-last-bootstrap`) and shown, marked offline, when the network is gone.

Android home-screen widgets (`mobile/src/widgets/`, `react-native-android-widget`; `expo-widgets` has no background refresh on Android): Next class (2×2: the class on now or next today, or "No more classes today") and Today (4×3 list). Both show the person's own classes only (cohort, or the teacher's own lectures, never All classes), cohort for faculty and faculty for students, and the app theme. Cancelled keeps the subject colour with a Cancelled label (widget text has no strikethrough). The headless handler (registered in `index.ts`) redraws from `timetable-app-last-bootstrap`, and every 30 min (`updatePeriodMillis` in `app.json`) fetches `/api/bootstrap`. `Timetable.tsx` redraws them on each new timetable or look. A tap opens the app. Needs a new build.

App look and update (`mobile/`): `src/ui.tsx` `Switch` and `Segment` copy the site's `ColorSwitch` and `RubberSegment`. The logo opens the "I am" screen without clearing anything, like the site's `onReset`, with "Continue to …". Day view is a swipe pager over the current week (`onViewableItemsChanged`, since momentum end never fires on web); Week view is swipeable day columns; the pick is `timetable-app-view`. `src/update.ts` checks GitHub `releases/latest` (`app-v*`) and downloads the APK in the app, then opens Android's Install screen. JS-only changes ship silently through `expo-updates` (see `docs/agent/deploy.md`, Silent updates); About shows "Updated <date>" while one is in use.
