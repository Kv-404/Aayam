import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Linking,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import * as Clipboard from "expo-clipboard";
import * as WebBrowser from "expo-web-browser";
import {
  ArrowLeft,
  Calendar,
  CalendarPlus,
  Check,
  Clock,
  Copy,
  ExternalLink,
  GraduationCap,
  Layers3,
  List,
  MapPin,
  RefreshCw,
  Search,
  Share2,
  Table2,
  UserCheck,
  Users,
  X,
} from "lucide-react-native";
import {
  searchExamStudents,
  type ExamBatchId,
  type ExamBatchResponse,
  type ExamEntry,
  type ExamIndexResponse,
  type ExamMode,
  type ExamStudent,
  type ExamStudentSummary,
} from "@shared/exams.ts";
import { autoTone } from "@web/calendarTone.ts";
import { Logo } from "../Logo";
import {
  readExamRecent,
  readExamSelected,
  readExamView,
  rememberExamStudent,
  saveExamSelected,
  saveExamView,
  type ExamViewId,
} from "../prefs";
import { radii, space, TARGET, tint, type, useLook, type Theme } from "../theme";
import { MAX_FONT_SCALE, T, tick } from "../ui";
import {
  fetchExamBatch,
  fetchExamIndex,
  formatExamSyncedAgo,
  readCachedExamBatch,
  readCachedExamIndex,
  syncExamSchedule,
} from "./api";
import {
  examGoogleCalendarUrl,
  examOutlookCalendarUrl,
  examShareText,
} from "./calendar";

const ASCII_CREST = [
  "┌───────────────────────────┐",
  "│     /\\      DEC '26       │",
  "│    /  \\   VIVA·IOT·THEORY │",
  "│   /____\\   AAYAM EXAMS    │",
  "└───────────────────────────┘",
].join("\n");

const BATCH_TONES: Record<ExamBatchId, "peacock" | "sage" | "grape" | "tangerine"> = {
  "2026-30": "peacock",
  "2025-29": "sage",
  "2024-28": "grape",
  "2023-27": "tangerine",
};

const MODE_LABELS: Record<ExamMode, string> = {
  viva: "Viva",
  theory: "Theory",
  theory_mcq: "MCQ",
  iot: "IOT",
};

function formatRangeShort(start: string, end: string): string {
  if (!start || !end) return "";
  const fmt = (iso: string) => {
    const [, m, d] = iso.split("-").map(Number);
    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    return `${d} ${months[(m ?? 1) - 1]}`;
  };
  return `${fmt(start)} – ${fmt(end)}`;
}

function formatDateHeading(iso: string, fallbackDayLabel: string): string {
  const parsed = Date.parse(`${iso}T00:00:00Z`);
  if (Number.isNaN(parsed)) return fallbackDayLabel || iso;
  return new Date(parsed).toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
}

export interface ExamsScreenProps {
  bottomInset?: number;
  onNotice?: (text: string) => void;
  /** Provided when launched directly from the Setup screen before sign-in. */
  onClose?: () => void;
}

/**
 * Native Exam Portal screen: search students by name/roll, copy roll number,
 * view live panels/rooms/teammates synced from the Google Sheet, and export to Calendar.
 */
export function ExamsScreen({ bottomInset = 24, onNotice, onClose }: ExamsScreenProps) {
  const { theme } = useLook();
  const inputRef = useRef<TextInput>(null);
  const pollTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [indexData, setIndexData] = useState<ExamIndexResponse | null>(null);
  const [batchData, setBatchData] = useState<ExamBatchResponse | null>(null);
  const [loadingIndex, setLoadingIndex] = useState(true);
  const [loadingBatch, setLoadingBatch] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [query, setQuery] = useState("");
  const [searchFocused, setSearchFocused] = useState(false);
  const [batchFilter, setBatchFilter] = useState<"all" | ExamBatchId>("all");
  const [selectedId, setSelectedId] = useState("");
  const [recentIds, setRecentIds] = useState<string[]>([]);
  const [modeFilter, setModeFilter] = useState<"all" | ExamMode>("all");
  const [view, setView] = useState<ExamViewId>("timeline");
  const [copiedRoll, setCopiedRoll] = useState(false);

  const notify = useCallback(
    (msg: string) => {
      if (onNotice) onNotice(msg);
    },
    [onNotice],
  );

  // Initial hydrate from local cache + live fetch
  useEffect(() => {
    let active = true;
    void (async () => {
      const [cachedIdx, recent, savedSelected, savedView] = await Promise.all([
        readCachedExamIndex(),
        readExamRecent(),
        readExamSelected(),
        readExamView(),
      ]);
      if (!active) return;
      if (cachedIdx) {
        setIndexData(cachedIdx);
        setLoadingIndex(false);
      }
      setRecentIds(recent);
      setView(savedView);
      if (savedSelected) setSelectedId(savedSelected);

      try {
        const live = await fetchExamIndex();
        if (!active) return;
        setIndexData(live);
        setError(null);
      } catch (err) {
        if (!active) return;
        if (!cachedIdx) {
          setError(err instanceof Error ? err.message : "Could not load exams.");
        }
      } finally {
        if (active) setLoadingIndex(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  // Poll briefly while server reports an active background sync
  useEffect(() => {
    if (!indexData?.refreshing) return;
    pollTimer.current = setTimeout(() => {
      void fetchExamIndex()
        .then((next) => setIndexData(next))
        .catch(() => undefined);
    }, 20_000);
    return () => {
      if (pollTimer.current) clearTimeout(pollTimer.current);
    };
  }, [indexData?.refreshing, indexData?.syncedAt]);

  const summaryMap = useMemo(() => {
    if (!indexData) return new Map<string, ExamStudentSummary>();
    return new Map(indexData.directory.map((s) => [s.id, s]));
  }, [indexData]);

  const activeBatch = useMemo<ExamBatchId | null>(() => {
    if (!selectedId) return null;
    const summary = summaryMap.get(selectedId);
    if (summary) return summary.batch;
    const match = selectedId.match(/^(20\d{2}-\d{2})-/);
    return (match?.[1] as ExamBatchId | undefined) ?? null;
  }, [selectedId, summaryMap]);

  // Fetch batch details whenever the selected student's batch changes or live index syncedAt updates
  useEffect(() => {
    if (!activeBatch) {
      setBatchData(null);
      setLoadingBatch(false);
      return;
    }
    let active = true;
    setLoadingBatch(true);
    void (async () => {
      const cached = await readCachedExamBatch(activeBatch);
      if (!active) return;
      if (cached && cached.batch === activeBatch) {
        setBatchData(cached);
        setLoadingBatch(false);
      }
      try {
        const live = await fetchExamBatch(activeBatch);
        if (active) setBatchData(live);
      } catch {
        // Offline fallback handled cleanly by cache above
      } finally {
        if (active) setLoadingBatch(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [activeBatch, indexData?.syncedAt]);

  const selectedStudent = useMemo<ExamStudent | null>(() => {
    if (!selectedId || !batchData) return null;
    return batchData.students.find((s) => s.id === selectedId) ?? null;
  }, [selectedId, batchData]);

  useEffect(() => {
    setModeFilter("all");
    setCopiedRoll(false);
  }, [selectedId]);

  const selectStudent = useCallback(async (id: string) => {
    tick();
    setSelectedId(id);
    setSearchFocused(false);
    setQuery("");
    inputRef.current?.blur();
    void saveExamSelected(id);
    const updated = await rememberExamStudent(id);
    setRecentIds(updated);
  }, []);

  const clearStudent = useCallback(() => {
    tick();
    setSelectedId("");
    setQuery("");
    void saveExamSelected("");
  }, []);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      const nextIndex = await syncExamSchedule();
      setIndexData(nextIndex);
      setError(null);
      if (activeBatch) {
        const nextBatch = await fetchExamBatch(activeBatch);
        setBatchData(nextBatch);
      }
      notify("Exam schedule synced");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not sync exams");
    } finally {
      setRefreshing(false);
    }
  }, [activeBatch, notify]);

  const copyRoll = useCallback(
    async (roll: string) => {
      tick();
      await Clipboard.setStringAsync(roll);
      setCopiedRoll(true);
      notify(`Copied roll ${roll}`);
      setTimeout(() => setCopiedRoll(false), 1800);
    },
    [notify],
  );

  const shareStudent = useCallback(
    async (student: ExamStudent) => {
      tick();
      await Share.share({
        title: `${student.name} – Exam Schedule`,
        message: examShareText(student),
      }).catch(() => undefined);
    },
    [],
  );

  const recentStudents = useMemo(
    () => recentIds.map((id) => summaryMap.get(id)).filter((s): s is ExamStudentSummary => Boolean(s)),
    [recentIds, summaryMap],
  );

  const searchResults = useMemo(() => {
    if (!indexData) return [];
    const showList = query.trim().length > 0 || searchFocused || !selectedId;
    if (!showList) return [];
    return searchExamStudents(indexData.directory, query, batchFilter).slice(0, 30);
  }, [indexData, query, batchFilter, searchFocused, selectedId]);

  const availableModes = useMemo(() => {
    if (!selectedStudent) return [];
    const order: ExamMode[] = ["viva", "iot", "theory", "theory_mcq"];
    const present = new Set(selectedStudent.exams.map((e) => e.mode));
    return order.filter((m) => present.has(m));
  }, [selectedStudent]);

  const filteredExams = useMemo(() => {
    if (!selectedStudent) return [];
    return modeFilter === "all"
      ? selectedStudent.exams
      : selectedStudent.exams.filter((e) => e.mode === modeFilter);
  }, [selectedStudent, modeFilter]);

  const groupedExams = useMemo(() => {
    const groups: Array<{ date: string; dayLabel: string; entries: ExamEntry[] }> = [];
    for (const entry of filteredExams) {
      const last = groups[groups.length - 1];
      if (last && last.date === entry.date) last.entries.push(entry);
      else groups.push({ date: entry.date, dayLabel: entry.dayLabel, entries: [entry] });
    }
    return groups;
  }, [filteredExams]);

  const subjectGroupedExams = useMemo(() => {
    const map = new Map<string, { subject: string; courseCode?: string; entries: ExamEntry[] }>();
    for (const entry of filteredExams) {
      const key = entry.subject.trim().toLowerCase();
      const group = map.get(key) ?? { subject: entry.subject, courseCode: entry.courseCode, entries: [] };
      if (!group.courseCode && entry.courseCode) group.courseCode = entry.courseCode;
      group.entries.push(entry);
      map.set(key, group);
    }
    return [...map.values()].sort((a, b) => {
      const fa = a.entries[0];
      const fb = b.entries[0];
      if (!fa || !fb) return 0;
      return fa.date.localeCompare(fb.date) || fa.startMinutes - fb.startMinutes;
    });
  }, [filteredExams]);

  const changeView = useCallback((next: ExamViewId) => {
    tick();
    setView(next);
    void saveExamView(next);
  }, []);

  const showResultsPanel = Boolean(indexData && (query.trim().length > 0 || searchFocused));
  const monoFont = Platform.OS === "ios" ? "Menlo" : "monospace";

  return (
    <View style={[styles.root, { backgroundColor: theme.bg }]}>
      {onClose ? (
        <View style={[styles.modalBar, { borderColor: theme.border, backgroundColor: theme.bg }]}>
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Back to setup"
            style={({ pressed }) => [styles.backBtn, pressed && { backgroundColor: theme.muted }]}
          >
            <ArrowLeft size={18} color={theme.fg} strokeWidth={2} />
            <T w="medium" style={[type.body, { color: theme.fg }]}>
              Back
            </T>
          </Pressable>
          <View style={styles.logoWrap}>
            <Logo height={15} color={theme.fg} />
            <View style={[styles.badgeChip, { backgroundColor: theme.muted, borderColor: theme.border }]}>
              <T w="bold" style={[type.badge, { color: theme.fg }]}>
                EXAMS
              </T>
            </View>
          </View>
          <View style={{ width: 64 }} />
        </View>
      ) : null}

      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingHorizontal: space.gutter, paddingTop: space.md, paddingBottom: bottomInset + 28, gap: space.md }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void handleRefresh()}
            tintColor={theme.fg}
            colors={[theme.fg]}
            progressBackgroundColor={theme.card}
          />
        }
      >
        {/* Status & Quick Actions Bar */}
        <View style={styles.topMetaRow}>
          <View style={styles.syncPill}>
            <GraduationCap size={14} color={theme.mutedFg} strokeWidth={2} />
            <T style={[type.meta, { color: theme.mutedFg }]} lines={1}>
              {refreshing || indexData?.refreshing ? "Syncing live sheet…" : formatExamSyncedAgo(indexData?.syncedAt)}
            </T>
          </View>

          <View style={styles.topActions}>
            <Pressable
              onPress={() => void handleRefresh()}
              accessibilityRole="button"
              accessibilityLabel="Sync live exam sheet"
              style={({ pressed }) => [
                styles.smallBtn,
                { borderColor: theme.border, backgroundColor: pressed ? theme.muted : theme.card },
              ]}
            >
              <RefreshCw size={13} color={theme.fg} strokeWidth={2} />
              <T w="medium" style={[type.meta, { color: theme.fg }]}>
                Sync
              </T>
            </Pressable>

            {indexData?.spreadsheetUrl ? (
              <Pressable
                onPress={() => void WebBrowser.openBrowserAsync(indexData.spreadsheetUrl!)}
                accessibilityRole="link"
                accessibilityLabel="Open live Google Sheet"
                style={({ pressed }) => [
                  styles.smallBtn,
                  { borderColor: theme.border, backgroundColor: pressed ? theme.muted : theme.card },
                ]}
              >
                <ExternalLink size={13} color={theme.fg} strokeWidth={2} />
                <T w="medium" style={[type.meta, { color: theme.fg }]}>
                  Sheet
                </T>
              </Pressable>
            ) : null}
          </View>
        </View>

        {/* Landing Hero + Subtle ASCII Crest when no student is picked */}
        {!selectedId && !showResultsPanel ? (
          <View style={[styles.heroCard, { backgroundColor: theme.card, borderColor: theme.border }]}>
            <View style={{ flex: 1, gap: 4 }}>
              <T w="bold" style={[type.headline, { color: theme.fg }]}>
                Find your exam schedule
              </T>
              <T style={[type.meta, { color: theme.mutedFg }]}>
                Search by name or roll number for live panels, rooms, teammates & calendar export.
              </T>
            </View>
            <View style={[styles.asciiBox, { backgroundColor: theme.bg, borderColor: theme.border }]}>
              <Text
                selectable={false}
                maxFontSizeMultiplier={MAX_FONT_SCALE}
                style={{
                  fontFamily: monoFont,
                  fontSize: 10.5,
                  lineHeight: 14,
                  color: theme.mutedFg,
                }}
              >
                {ASCII_CREST}
              </Text>
            </View>
          </View>
        ) : null}

        {/* Search & Batch Filter Card */}
        <View style={[styles.searchCard, { backgroundColor: theme.card, borderColor: theme.border }]}>
          <View style={[styles.inputBox, { backgroundColor: theme.bg, borderColor: theme.input }]}>
            <Search size={17} color={theme.mutedFg} strokeWidth={2} />
            <TextInput
              ref={inputRef}
              value={query}
              onFocus={() => setSearchFocused(true)}
              onChangeText={(text) => {
                setQuery(text);
                if (!searchFocused) setSearchFocused(true);
              }}
              placeholder="Search name or roll number…"
              placeholderTextColor={theme.mutedFg}
              autoCapitalize="words"
              autoCorrect={false}
              returnKeyType="search"
              maxFontSizeMultiplier={MAX_FONT_SCALE}
              accessibilityLabel="Search student name or roll number"
              style={[styles.input, { color: theme.fg }]}
            />
            {query ? (
              <Pressable
                onPress={() => setQuery("")}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="Clear search"
              >
                <X size={17} color={theme.mutedFg} strokeWidth={2} />
              </Pressable>
            ) : searchFocused ? (
              <Pressable
                onPress={() => {
                  setSearchFocused(false);
                  inputRef.current?.blur();
                }}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="Close search list"
              >
                <T w="medium" style={[type.meta, { color: theme.mutedFg }]}>
                  Done
                </T>
              </Pressable>
            ) : null}
          </View>

          {/* Batch Filter Pills */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pillRow}>
            <FilterPill
              theme={theme}
              active={batchFilter === "all"}
              label="All"
              count={indexData?.stats.students}
              onPress={() => {
                setBatchFilter("all");
                setSearchFocused(true);
              }}
            />
            {indexData?.batches.map((b) => (
              <FilterPill
                key={b.batch}
                theme={theme}
                active={batchFilter === b.batch}
                label={b.batch.replace("-", "–")}
                count={b.studentCount}
                onPress={() => {
                  setBatchFilter(b.batch);
                  setSearchFocused(true);
                }}
              />
            ))}
          </ScrollView>

          {/* Recent Students */}
          {recentStudents.length > 0 ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pillRow}>
              <T style={[type.meta, { color: theme.mutedFg, alignSelf: "center", marginRight: 2 }]}>Recent:</T>
              {recentStudents.map((r) => {
                const active = r.id === selectedId;
                return (
                  <Pressable
                    key={r.id}
                    onPress={() => void selectStudent(r.id)}
                    accessibilityRole="button"
                    accessibilityLabel={`View ${r.name}`}
                    style={({ pressed }) => [
                      styles.recentChip,
                      {
                        borderColor: active ? theme.fg : theme.border,
                        backgroundColor: active ? theme.muted : pressed ? theme.muted : theme.bg,
                      },
                    ]}
                  >
                    <T w={active ? "bold" : "medium"} style={[type.meta, { color: theme.fg }]} lines={1}>
                      {r.name}
                    </T>
                  </Pressable>
                );
              })}
            </ScrollView>
          ) : null}
        </View>

        {/* Directory Search Results */}
        {showResultsPanel && indexData ? (
          <View style={[styles.resultsCard, { backgroundColor: theme.card, borderColor: theme.border }]}>
            {searchResults.length === 0 ? (
              <View style={{ padding: 20, alignItems: "center" }}>
                <T style={[type.body, { color: theme.mutedFg, textAlign: "center" }]}>
                  No matching students found{batchFilter !== "all" ? ` in ${batchFilter}` : ""}.
                </T>
              </View>
            ) : (
              searchResults.map((student, idx) => (
                <Pressable
                  key={student.id}
                  onPress={() => void selectStudent(student.id)}
                  accessibilityRole="button"
                  accessibilityLabel={`${student.name}, ${student.batch}, ${student.examCount} exams`}
                  style={({ pressed }) => [
                    styles.resultRow,
                    idx > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.border },
                    pressed && { backgroundColor: theme.muted },
                  ]}
                >
                  <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                    <T w="bold" style={[type.cardTitle, { color: theme.fg }]} lines={1}>
                      {student.name}
                    </T>
                    <T style={[type.meta, { color: theme.mutedFg }]} lines={1}>
                      {student.batch.replace("-", "–")} · {student.semester}
                      {student.track ? ` · ${student.track}` : ""}
                      {student.rollNumber ? ` · ${student.rollNumber}` : ""}
                    </T>
                  </View>
                  <View style={[styles.countChip, { backgroundColor: theme.bg, borderColor: theme.border }]}>
                    <T w="bold" num style={[type.meta, { color: theme.fg }]}>
                      {student.examCount}
                    </T>
                  </View>
                </Pressable>
              ))
            )}
          </View>
        ) : null}

        {/* Main Content: Error / Loading / Student Schedule / Batch Overview */}
        {error && !indexData ? (
          <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border, alignItems: "center", gap: 10 }]}>
            <T w="medium" style={[type.body, { color: theme.danger, textAlign: "center" }]}>
              {error}
            </T>
            <Pressable
              onPress={() => void handleRefresh()}
              accessibilityRole="button"
              style={[styles.primaryPill, { backgroundColor: theme.fg }]}
            >
              <T w="bold" style={[type.meta, { color: theme.bg }]}>
                Retry
              </T>
            </Pressable>
          </View>
        ) : loadingIndex && !indexData ? (
          <View style={{ paddingVertical: 40, alignItems: "center", gap: 10 }}>
            <ActivityIndicator color={theme.fg} />
            <T style={[type.meta, { color: theme.mutedFg }]}>Loading live exam schedule…</T>
          </View>
        ) : selectedId && !selectedStudent ? (
          loadingBatch ? (
            <View style={{ paddingVertical: 36, alignItems: "center", gap: 10 }}>
              <ActivityIndicator color={theme.fg} />
              <T style={[type.meta, { color: theme.mutedFg }]}>Loading student schedule…</T>
            </View>
          ) : (
            <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border, alignItems: "center", gap: 10 }]}>
              <T style={[type.body, { color: theme.fg, textAlign: "center" }]}>
                Student not found in current live sheet.
              </T>
              <Pressable
                onPress={clearStudent}
                accessibilityRole="button"
                style={[styles.smallBtn, { borderColor: theme.border, backgroundColor: theme.bg }]}
              >
                <T w="medium" style={[type.meta, { color: theme.fg }]}>
                  Browse batches
                </T>
              </Pressable>
            </View>
          )
        ) : selectedStudent ? (
          <StudentScheduleMobile
            theme={theme}
            student={selectedStudent}
            availableModes={availableModes}
            modeFilter={modeFilter}
            onModeFilter={setModeFilter}
            view={view}
            onChangeView={changeView}
            filteredExams={filteredExams}
            groupedExams={groupedExams}
            subjectGroupedExams={subjectGroupedExams}
            copiedRoll={copiedRoll}
            onCopyRoll={(roll) => void copyRoll(roll)}
            onShare={() => void shareStudent(selectedStudent)}
            onSwitch={clearStudent}
            onSelectStudent={(id) => void selectStudent(id)}
            onNotice={notify}
          />
        ) : indexData ? (
          <View style={{ gap: space.md }}>
            {indexData.batches.map((b) => {
              const accent = theme.tones[BATCH_TONES[b.batch]].fill;
              return (
                <Pressable
                  key={b.batch}
                  onPress={() => {
                    tick();
                    setBatchFilter(b.batch);
                    setSearchFocused(true);
                    inputRef.current?.focus();
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={`${b.label}, ${b.semester}, ${b.studentCount} students`}
                  style={({ pressed }) => [
                    styles.card,
                    {
                      backgroundColor: pressed ? theme.muted : theme.card,
                      borderColor: theme.border,
                      borderLeftWidth: 3,
                      borderLeftColor: accent,
                    },
                  ]}
                >
                  <View style={styles.batchHeader}>
                    <View style={{ flex: 1 }}>
                      <T w="bold" style={[type.badge, { color: accent, textTransform: "uppercase" }]}>
                        {b.semester}
                      </T>
                      <T w="bold" style={[type.title, { color: theme.fg, marginTop: 2 }]}>
                        {b.label}
                      </T>
                    </View>
                    <View style={styles.studentCount}>
                      <Users size={14} color={theme.mutedFg} strokeWidth={2} />
                      <T w="bold" num style={[type.cardTitle, { color: theme.fg }]}>
                        {b.studentCount}
                      </T>
                    </View>
                  </View>

                  <View style={styles.batchMeta}>
                    <Calendar size={13} color={theme.mutedFg} strokeWidth={2} />
                    <T style={[type.meta, { color: theme.mutedFg }]}>
                      {formatRangeShort(b.dateRange.start, b.dateRange.end)} · {b.subjectCount} subjects
                    </T>
                  </View>
                </Pressable>
              );
            })}

            <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
              <T w="medium" style={[type.meta, { color: theme.fg }]}>
                {indexData.stats.students} students · {indexData.stats.exams} scheduled exam slots
              </T>
              <T style={[type.meta, { color: theme.mutedFg, marginTop: 2 }]}>
                {formatRangeShort(indexData.stats.dateRange.start, indexData.stats.dateRange.end)} · Pull down anytime to sync updates
              </T>
            </View>
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}

function FilterPill({
  theme,
  active,
  label,
  count,
  onPress,
}: {
  theme: Theme;
  active: boolean;
  label: string;
  count?: number;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={() => {
        tick();
        onPress();
      }}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      style={({ pressed }) => [
        styles.pill,
        {
          backgroundColor: active ? theme.fg : pressed ? theme.muted : theme.bg,
          borderColor: active ? theme.fg : theme.border,
        },
      ]}
    >
      <T w="medium" style={[type.meta, { color: active ? theme.bg : theme.fg }]}>
        {label}
      </T>
      {count !== undefined ? (
        <T num style={[type.meta, { color: active ? theme.bg : theme.mutedFg, opacity: active ? 0.85 : 1 }]}>
          {count}
        </T>
      ) : null}
    </Pressable>
  );
}

function StudentScheduleMobile({
  theme,
  student,
  availableModes,
  modeFilter,
  onModeFilter,
  view,
  onChangeView,
  filteredExams,
  groupedExams,
  subjectGroupedExams,
  copiedRoll,
  onCopyRoll,
  onShare,
  onSwitch,
  onSelectStudent,
  onNotice,
}: {
  theme: Theme;
  student: ExamStudent;
  availableModes: ExamMode[];
  modeFilter: "all" | ExamMode;
  onModeFilter: (m: "all" | ExamMode) => void;
  view: ExamViewId;
  onChangeView: (v: ExamViewId) => void;
  filteredExams: ExamEntry[];
  groupedExams: Array<{ date: string; dayLabel: string; entries: ExamEntry[] }>;
  subjectGroupedExams: Array<{ subject: string; courseCode?: string; entries: ExamEntry[] }>;
  copiedRoll: boolean;
  onCopyRoll: (roll: string) => void;
  onShare: () => void;
  onSwitch: () => void;
  onSelectStudent: (id: string) => void;
  onNotice: (text: string) => void;
}) {
  const firstExam = student.exams[0];
  const lastExam = student.exams[student.exams.length - 1];
  const uniqueSubjects = useMemo(() => new Set(student.exams.map((e) => e.subject)).size, [student.exams]);
  const viewTabs: Array<{ id: ExamViewId; label: string; Icon: typeof List }> = [
    { id: "timeline", label: "Timeline", Icon: List },
    { id: "compact", label: "Compact", Icon: Table2 },
    { id: "subject", label: "Subjects", Icon: Layers3 },
  ];

  return (
    <View style={{ gap: space.md }}>
      {/* Student Overview Header */}
      <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border, gap: 12 }]}>
        <View style={styles.studentTop}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginBottom: 4 }}>
              <View style={[styles.badgeChip, { backgroundColor: theme.bg, borderColor: theme.border }]}>
                <T w="bold" style={[type.badge, { color: theme.fg }]}>
                  {student.batch.replace("-", "–")} · {student.semester}
                </T>
              </View>
              {student.track ? (
                <View style={[styles.badgeChip, { backgroundColor: theme.bg, borderColor: theme.border }]}>
                  <T w="medium" style={[type.badge, { color: theme.mutedFg }]}>
                    {student.track}
                  </T>
                </View>
              ) : null}
            </View>
            <T w="bold" style={[type.headline, { color: theme.fg }]}>
              {student.name}
            </T>
          </View>
        </View>

        {/* Action Strip: Copy Roll / Share / Switch */}
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {student.rollNumber ? (
            <Pressable
              onPress={() => onCopyRoll(student.rollNumber!)}
              accessibilityRole="button"
              accessibilityLabel={`Copy roll number ${student.rollNumber}`}
              style={({ pressed }) => [
                styles.actionBtn,
                {
                  borderColor: copiedRoll ? theme.fg : theme.border,
                  backgroundColor: pressed ? theme.muted : theme.bg,
                },
              ]}
            >
              {copiedRoll ? (
                <Check size={14} color={theme.fg} strokeWidth={2.2} />
              ) : (
                <Copy size={14} color={theme.mutedFg} strokeWidth={2} />
              )}
              <T w="bold" num style={[type.meta, { color: theme.fg }]}>
                {student.rollNumber}
              </T>
            </Pressable>
          ) : null}

          <Pressable
            onPress={onShare}
            accessibilityRole="button"
            accessibilityLabel="Share exam schedule"
            style={({ pressed }) => [
              styles.actionBtn,
              { borderColor: theme.border, backgroundColor: pressed ? theme.muted : theme.bg },
            ]}
          >
            <Share2 size={14} color={theme.mutedFg} strokeWidth={2} />
            <T w="medium" style={[type.meta, { color: theme.fg }]}>
              Share
            </T>
          </Pressable>

          <Pressable
            onPress={onSwitch}
            accessibilityRole="button"
            accessibilityLabel="Switch student"
            style={({ pressed }) => [
              styles.actionBtn,
              { borderColor: theme.border, backgroundColor: pressed ? theme.muted : theme.bg },
            ]}
          >
            <X size={14} color={theme.mutedFg} strokeWidth={2} />
            <T w="medium" style={[type.meta, { color: theme.fg }]}>
              Switch
            </T>
          </Pressable>
        </View>

        {/* Summary Stats */}
        <View style={[styles.statsRow, { borderTopColor: theme.border }]}>
          <StatItem theme={theme} label="Exams" value={String(student.exams.length)} />
          <StatItem theme={theme} label="Subjects" value={String(uniqueSubjects)} />
          <StatItem
            theme={theme}
            label="Window"
            value={
              firstExam && lastExam
                ? formatRangeShort(firstExam.date, lastExam.date)
                : "—"
            }
          />
        </View>

        {/* Mode Filters */}
        {availableModes.length > 1 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pillRow}>
            <FilterPill
              theme={theme}
              active={modeFilter === "all"}
              label="All"
              count={student.exams.length}
              onPress={() => onModeFilter("all")}
            />
            {availableModes.map((m) => (
              <FilterPill
                key={m}
                theme={theme}
                active={modeFilter === m}
                label={MODE_LABELS[m]}
                count={student.exams.filter((e) => e.mode === m).length}
                onPress={() => onModeFilter(m)}
              />
            ))}
          </ScrollView>
        ) : null}

        {/* Schedule View Switcher */}
        <View style={[styles.viewBar, { backgroundColor: theme.bg, borderColor: theme.border }]}>
          {viewTabs.map(({ id, label, Icon }) => {
            const active = view === id;
            return (
              <Pressable
                key={id}
                onPress={() => onChangeView(id)}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                style={[styles.viewTab, active && { backgroundColor: theme.fg }]}
              >
                <Icon size={14} color={active ? theme.bg : theme.mutedFg} strokeWidth={2} />
                <T w={active ? "bold" : "medium"} style={[type.meta, { color: active ? theme.bg : theme.fg }]}>
                  {label}
                </T>
              </Pressable>
            );
          })}
        </View>
      </View>

      {view === "compact" ? (
        <View style={[styles.resultsCard, { backgroundColor: theme.card, borderColor: theme.border }]}>
          {filteredExams.map((entry, idx) => {
            const tone = theme.tones[autoTone(entry.subject)];
            const details = [
              entry.panel ? `Panel ${entry.panel}` : "",
              entry.slotNo ? `Slot #${entry.slotNo}` : "",
              entry.classroom ? `Rm ${entry.classroom}` : "",
            ]
              .filter(Boolean)
              .join(" · ");
            return (
              <View
                key={entry.id}
                style={[
                  styles.compactRow,
                  idx > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.border },
                  { borderLeftColor: tone.fill },
                ]}
              >
                <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                  <T w="bold" num style={[type.badge, { color: theme.mutedFg }]}>
                    {formatDateHeading(entry.date, entry.dayLabel)} · {entry.timeLabel}
                  </T>
                  <T w="bold" style={[type.cardTitle, { color: theme.fg }]} lines={1}>
                    {entry.subject}
                  </T>
                  <T style={[type.meta, { color: theme.mutedFg }]} lines={1}>
                    {entry.modeLabel}
                    {details ? ` · ${details}` : ""}
                  </T>
                </View>
                <Pressable
                  onPress={() =>
                    void Linking.openURL(examGoogleCalendarUrl(entry, student)).catch(() =>
                      onNotice("Could not open Google Calendar"),
                    )
                  }
                  accessibilityRole="link"
                  accessibilityLabel={`Add ${entry.subject} to Google Calendar`}
                  style={({ pressed }) => [
                    styles.smallBtn,
                    { borderColor: theme.border, backgroundColor: pressed ? theme.muted : theme.bg },
                  ]}
                >
                  <CalendarPlus size={13} color={theme.fg} strokeWidth={2} />
                  <T w="medium" style={[type.badge, { color: theme.fg }]}>
                    Cal
                  </T>
                </Pressable>
              </View>
            );
          })}
        </View>
      ) : view === "subject" ? (
        <View style={{ gap: space.md }}>
          {subjectGroupedExams.map((group) => {
            const tone = theme.tones[autoTone(group.subject)];
            return (
              <View
                key={group.subject}
                style={[
                  styles.examCard,
                  {
                    backgroundColor: theme.card,
                    borderColor: theme.border,
                    borderLeftColor: tone.fill,
                  },
                ]}
              >
                <View style={styles.batchHeader}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <T w="bold" style={[type.title, { color: theme.fg }]}>
                      {group.subject}
                    </T>
                    {group.courseCode ? (
                      <T num style={[type.meta, { color: theme.mutedFg }]}>
                        {group.courseCode}
                      </T>
                    ) : null}
                  </View>
                  <View style={[styles.countChip, { backgroundColor: theme.bg, borderColor: theme.border }]}>
                    <T w="bold" num style={[type.badge, { color: theme.fg }]}>
                      {group.entries.length}
                    </T>
                  </View>
                </View>

                {group.entries.map((entry, idx) => (
                  <View
                    key={entry.id}
                    style={[
                      styles.subjectSlot,
                      idx > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.border, paddingTop: 10 },
                    ]}
                  >
                    <View style={styles.examTopRow}>
                      <View style={[styles.modeBadge, { backgroundColor: tint(tone.fill, 0.16) }]}>
                        <T w="bold" style={[type.badge, { color: theme.fg }]}>
                          {entry.modeLabel}
                        </T>
                      </View>
                      <View style={{ flex: 1 }} />
                      <T w="bold" num style={[type.meta, { color: theme.fg }]}>
                        {formatDateHeading(entry.date, entry.dayLabel)}
                      </T>
                    </View>
                    <T num style={[type.meta, { color: theme.mutedFg }]}>
                      {entry.timeLabel}
                      {entry.classroom ? ` · Room ${entry.classroom}` : ""}
                      {entry.panel ? ` · Panel ${entry.panel}` : ""}
                      {entry.slotNo ? ` · Slot #${entry.slotNo}` : ""}
                    </T>
                    <View style={styles.calendarRow}>
                      <Pressable
                        onPress={() =>
                          void Linking.openURL(examGoogleCalendarUrl(entry, student)).catch(() =>
                            onNotice("Could not open Google Calendar"),
                          )
                        }
                        accessibilityRole="link"
                        style={({ pressed }) => [
                          styles.calBtn,
                          { borderColor: theme.border, backgroundColor: pressed ? theme.muted : theme.bg },
                        ]}
                      >
                        <CalendarPlus size={13} color={theme.fg} strokeWidth={2} />
                        <T w="medium" style={[type.meta, { color: theme.fg }]}>
                          Google Cal
                        </T>
                      </Pressable>
                    </View>
                  </View>
                ))}
              </View>
            );
          })}
        </View>
      ) : (
        /* Date-grouped Exam Cards */
        groupedExams.map((group) => (
        <View key={group.date} style={{ gap: 8 }}>
          <View style={styles.dateHeader}>
            <T w="bold" style={[type.cardTitle, { color: theme.fg }]}>
              {formatDateHeading(group.date, group.dayLabel)}
            </T>
            <T num style={[type.meta, { color: theme.mutedFg }]}>
              {group.entries.length} {group.entries.length === 1 ? "exam" : "exams"}
            </T>
          </View>

          {group.entries.map((entry) => {
            const tone = theme.tones[autoTone(entry.subject)];
            return (
              <View
                key={entry.id}
                style={[
                  styles.examCard,
                  {
                    backgroundColor: theme.card,
                    borderColor: theme.border,
                    borderLeftColor: tone.fill,
                  },
                ]}
              >
                <View style={styles.examTopRow}>
                  <View style={[styles.modeBadge, { backgroundColor: tint(tone.fill, 0.16) }]}>
                    <T w="bold" style={[type.badge, { color: theme.fg }]}>
                      {entry.modeLabel}
                    </T>
                  </View>
                  {entry.slotNo ? (
                    <View style={[styles.badgeChip, { backgroundColor: theme.bg, borderColor: theme.border }]}>
                      <T num style={[type.badge, { color: theme.mutedFg }]}>
                        Slot #{entry.slotNo}
                      </T>
                    </View>
                  ) : null}
                  <View style={{ flex: 1 }} />
                  <View style={styles.timeRow}>
                    <Clock size={12} color={theme.mutedFg} strokeWidth={2} />
                    <T w="bold" num style={[type.meta, { color: theme.fg }]}>
                      {entry.timeLabel}
                    </T>
                  </View>
                </View>

                <View style={{ gap: 2 }}>
                  <T w="bold" style={[type.title, { color: theme.fg }]}>
                    {entry.subject}
                  </T>
                  {entry.courseCode ? (
                    <T num style={[type.meta, { color: theme.mutedFg }]}>
                      {entry.courseCode}
                    </T>
                  ) : null}
                </View>

                <View style={styles.metaGrid}>
                  {entry.classroom ? (
                    <View style={styles.metaLine}>
                      <MapPin size={14} color={theme.mutedFg} strokeWidth={2} />
                      <T style={[type.meta, { color: theme.fg }]}>
                        Classroom {entry.classroom}
                        {entry.seatingBatch ? ` · Batch ${entry.seatingBatch}` : ""}
                      </T>
                    </View>
                  ) : null}

                  {entry.panel || entry.examiner ? (
                    <View style={styles.metaLine}>
                      <UserCheck size={14} color={theme.mutedFg} strokeWidth={2} />
                      <T style={[type.meta, { color: theme.fg, flexShrink: 1 }]}>
                        {[entry.panel ? `Panel ${entry.panel}` : "", entry.examiner ?? ""].filter(Boolean).join(" · ")}
                      </T>
                    </View>
                  ) : null}

                  {entry.groupNo || entry.groupName ? (
                    <View style={styles.metaLine}>
                      <Users size={14} color={theme.mutedFg} strokeWidth={2} />
                      <T style={[type.meta, { color: theme.mutedFg, flexShrink: 1 }]}>
                        {[entry.groupNo ? `Group ${entry.groupNo}` : "", entry.groupName ?? ""].filter(Boolean).join(" · ")}
                      </T>
                    </View>
                  ) : null}
                </View>

                {entry.teammates && entry.teammates.length > 0 ? (
                  <View style={styles.teammateRow}>
                    {entry.teammates.map((mate) =>
                      mate.studentId ? (
                        <Pressable
                          key={`${entry.id}-${mate.name}`}
                          onPress={() => onSelectStudent(mate.studentId!)}
                          accessibilityRole="button"
                          accessibilityLabel={`Open schedule for teammate ${mate.name}`}
                          style={({ pressed }) => [
                            styles.mateChip,
                            { borderColor: theme.border, backgroundColor: pressed ? theme.muted : theme.bg },
                          ]}
                        >
                          <T style={[type.meta, { color: theme.fg }]} lines={1}>
                            {mate.name}
                          </T>
                        </Pressable>
                      ) : (
                        <View
                          key={`${entry.id}-${mate.name}`}
                          style={[styles.mateChip, { borderColor: theme.border, backgroundColor: theme.bg }]}
                        >
                          <T style={[type.meta, { color: theme.mutedFg }]} lines={1}>
                            {mate.name}
                          </T>
                        </View>
                      ),
                    )}
                  </View>
                ) : null}

                <View style={styles.calendarRow}>
                  <Pressable
                    onPress={() =>
                      void Linking.openURL(examGoogleCalendarUrl(entry, student)).catch(() =>
                        onNotice("Could not open Google Calendar"),
                      )
                    }
                    accessibilityRole="link"
                    accessibilityLabel={`Add ${entry.subject} to Google Calendar`}
                    style={({ pressed }) => [
                      styles.calBtn,
                      { borderColor: theme.border, backgroundColor: pressed ? theme.muted : theme.bg },
                    ]}
                  >
                    <CalendarPlus size={13} color={theme.fg} strokeWidth={2} />
                    <T w="medium" style={[type.meta, { color: theme.fg }]}>
                      Google Cal
                    </T>
                  </Pressable>

                  <Pressable
                    onPress={() =>
                      void Linking.openURL(examOutlookCalendarUrl(entry, student)).catch(() =>
                        onNotice("Could not open Outlook Calendar"),
                      )
                    }
                    accessibilityRole="link"
                    accessibilityLabel={`Add ${entry.subject} to Outlook Calendar`}
                    style={({ pressed }) => [
                      styles.calBtn,
                      { borderColor: theme.border, backgroundColor: pressed ? theme.muted : theme.bg },
                    ]}
                  >
                    <CalendarPlus size={13} color={theme.mutedFg} strokeWidth={2} />
                    <T w="medium" style={[type.meta, { color: theme.fg }]}>
                      Outlook
                    </T>
                  </Pressable>
                </View>
              </View>
            );
          })}
        </View>
      ))
      )}
    </View>
  );
}

function StatItem({ theme, label, value }: { theme: Theme; label: string; value: string }) {
  return (
    <View style={{ flex: 1 }}>
      <T style={[type.badge, { color: theme.mutedFg, textTransform: "uppercase" }]}>{label}</T>
      <T w="bold" num style={[type.cardTitle, { color: theme.fg, marginTop: 2 }]} lines={1}>
        {value}
      </T>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  modalBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  backBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    minHeight: TARGET,
    paddingHorizontal: 8,
    borderRadius: radii.control,
  },
  logoWrap: { flexDirection: "row", alignItems: "center", gap: 6 },
  badgeChip: {
    borderWidth: 1,
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  topMetaRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  syncPill: { flexDirection: "row", alignItems: "center", gap: 6, flexShrink: 1 },
  topActions: { flexDirection: "row", alignItems: "center", gap: 6 },
  smallBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    borderWidth: 1,
    borderRadius: radii.pill,
    paddingHorizontal: 10,
    minHeight: 32,
  },
  heroCard: {
    borderWidth: 1,
    borderRadius: radii.card,
    padding: 14,
    gap: 10,
  },
  asciiBox: {
    alignSelf: "flex-start",
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  searchCard: {
    borderWidth: 1,
    borderRadius: radii.card,
    padding: 12,
    gap: 10,
  },
  inputBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderWidth: 1,
    borderRadius: radii.control,
    paddingHorizontal: 12,
    minHeight: TARGET,
  },
  input: {
    flex: 1,
    fontSize: 15,
    paddingVertical: 8,
  },
  pillRow: { gap: 6, paddingRight: 4 },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    borderWidth: 1,
    borderRadius: radii.pill,
    paddingHorizontal: 11,
    minHeight: 34,
  },
  recentChip: {
    borderWidth: 1,
    borderRadius: radii.pill,
    paddingHorizontal: 10,
    minHeight: 30,
    justifyContent: "center",
  },
  resultsCard: {
    borderWidth: 1,
    borderRadius: radii.card,
    overflow: "hidden",
  },
  resultRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 11,
    minHeight: TARGET,
  },
  countChip: {
    borderWidth: 1,
    borderRadius: radii.pill,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  card: {
    borderWidth: 1,
    borderRadius: radii.card,
    padding: 14,
  },
  batchHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 8,
  },
  studentCount: { flexDirection: "row", alignItems: "center", gap: 4 },
  batchMeta: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 8 },
  studentTop: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between" },
  actionBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderWidth: 1,
    borderRadius: radii.control,
    paddingHorizontal: 11,
    minHeight: 38,
  },
  statsRow: {
    flexDirection: "row",
    gap: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 10,
  },
  dateHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 2,
  },
  examCard: {
    borderWidth: 1,
    borderLeftWidth: 3.5,
    borderRadius: radii.card,
    padding: 13,
    gap: 10,
  },
  examTopRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  modeBadge: { borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3 },
  timeRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  metaGrid: { gap: 5 },
  metaLine: { flexDirection: "row", alignItems: "center", gap: 7 },
  teammateRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  mateChip: {
    borderWidth: 1,
    borderRadius: radii.pill,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  calendarRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, paddingTop: 2 },
  calBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    borderWidth: 1,
    borderRadius: radii.control,
    paddingHorizontal: 10,
    minHeight: 36,
  },
  primaryPill: {
    borderRadius: radii.pill,
    paddingHorizontal: 16,
    minHeight: 38,
    justifyContent: "center",
    alignItems: "center",
  },
  viewBar: {
    flexDirection: "row",
    borderWidth: 1,
    borderRadius: radii.control,
    padding: 3,
    gap: 4,
  },
  viewTab: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    borderRadius: 9,
    minHeight: 36,
    paddingHorizontal: 6,
  },
  compactRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderLeftWidth: 3.5,
    paddingHorizontal: 12,
    paddingVertical: 11,
  },
  subjectSlot: {
    gap: 6,
  },
});
