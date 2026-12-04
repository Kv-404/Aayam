import { useRef, useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, TextInput, View, type TextInputInstance } from "react-native";
import { KeyRound } from "lucide-react-native";
import { cohortLabel, cohortPrograms, cohortYears, cohortsInYear, type CohortChoice } from "@shared/cohort.ts";
import { signInFaculty, signInWithCode } from "./api";
import type { FacultyPick, Who } from "./prefs";
import { fonts, radii, TARGET, tabular, type as typeScale, useLook, type Theme } from "./theme";
import { Logo } from "./Logo";
import { BackLink, ChoiceRow, MAX_FONT_SCALE, PrimaryButton, SecondaryButton, T } from "./ui";

// Copy and labels match client/src/components/HomePage.tsx.
const programLabel = (course: string) => (course.trim().toLowerCase() === "btech" ? "B.Tech" : course);
const batchLabel = (batch: string) => batch.replace("-", "–");
const CODE_LENGTH = 6;

type Step = "role" | "program" | "batch" | "cohort" | "faculty" | "code";

/**
 * Who are you? → (student) course, batch, cohort: tapping a cohort finishes |
 * (faculty) Sign in with Google, or "I have a 6-digit code" (the code alone, POST /api/auth/code).
 * There is no theme step: the look lives in Settings and a returning person's theme is never reset.
 */
export function Setup({
  choices,
  onDone,
  resume,
  onExams,
}: {
  choices: CohortChoice[];
  /** Students are saved by the caller; faculty are already saved at sign-in. */
  onDone: (who: Who) => void;
  /** Opened from the logo with a saved timetable: "Continue to …" goes back to it (site's home page). */
  resume?: { label: string; onPress: () => void };
  /** Opens the native Exam Portal from the landing screen before sign-in. */
  onExams?: () => void;
}) {
  const { theme } = useLook();
  const [step, setStep] = useState<Step>("role");
  const [program, setProgram] = useState("");
  const [batch, setBatch] = useState("");
  const [faculty, setFaculty] = useState<FacultyPick | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const heading =
    step === "role"
      ? "Who are you?"
      : step === "program"
        ? "Which course?"
        : step === "batch"
          ? "Which batch?"
          : step === "cohort"
            ? "Which cohort?"
            : step === "faculty"
              ? "Faculty sign-in"
              : "Sign in with a code";
  const note =
    step === "program"
      ? "B.Tech or MCA."
      : step === "batch"
        ? programLabel(program)
        : step === "cohort"
          ? `${programLabel(program)} · ${batchLabel(batch)}`
          : step === "faculty"
            ? "Use your @itm.edu or @isu.ac.in Google account. Sign-in opens in your browser, then comes back here."
            : step === "code"
              ? "Visiting faculty: type the 6-digit code an admin gave you. No name needed."
              : "";

  const go = (next: Step) => {
    setError(null);
    setStep(next);
  };
  const back = () => go(step === "cohort" ? "batch" : step === "batch" ? "program" : step === "code" ? "faculty" : "role");

  const signIn = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await signInFaculty();
      // Already saved: if Android drops the app now, it opens signed in.
      if (result) {
        setFaculty(result.faculty);
        onDone({ role: "faculty", faculty: result.faculty });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign-in failed.");
    } finally {
      setBusy(false);
    }
  };

  const signInCode = async (code: string) => {
    setBusy(true);
    setError(null);
    try {
      const result = await signInWithCode(code);
      setFaculty(result.faculty);
      onDone({ role: "faculty", faculty: result.faculty });
    } catch (err) {
      setError(err instanceof Error ? err.message : "That code is not right.");
      throw err;
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <View style={styles.top}>
        <Logo height={22} color={theme.fg} />
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.body, step === "code" && { justifyContent: "flex-start", paddingTop: 32 }]}>
        <T w="bold" role="header" style={[typeScale.headline, { color: theme.fg, fontSize: 28, lineHeight: 34 }]}>
          {heading}
        </T>
        {note ? <T style={[typeScale.body, { color: theme.mutedFg, marginTop: 6 }]}>{note}</T> : null}
        <View style={styles.list}>
          {step === "role" ? (
            <>
              <ChoiceRow theme={theme} label="Student" onPress={() => go("program")} />
              <ChoiceRow theme={theme} label="Faculty" onPress={() => go("faculty")} />
              {resume || faculty ? (
                // A faculty sign-in here is already saved: Continue opens that timetable, not the old one.
                <TextLink theme={theme} label={`Continue to ${faculty ? faculty.faculty : resume?.label}`} onPress={faculty ? () => onDone({ role: "faculty", faculty }) : resume!.onPress} />
              ) : null}
              {onExams ? (
                <View style={{ marginTop: 12 }}>
                  <TextLink theme={theme} label="Exam Portal" onPress={onExams} />
                </View>
              ) : null}
            </>
          ) : null}
          {step === "program"
            ? cohortPrograms(choices).map((course) => <ChoiceRow key={course} theme={theme} label={programLabel(course)} onPress={() => (setProgram(course), go("batch"))} />)
            : null}
          {step === "batch" ? cohortYears(choices, program).map((year) => <ChoiceRow key={year} theme={theme} label={batchLabel(year)} onPress={() => (setBatch(year), go("cohort"))} />) : null}
          {step === "cohort"
            ? cohortsInYear(choices, program, batch).map((choice) => (
                <ChoiceRow
                  key={choice.division}
                  theme={theme}
                  label={cohortLabel(choice.division)}
                  onPress={() => onDone({ role: "student", student: { division: choice.division, course: choice.course, batch: choice.batch } })}
                />
              ))
            : null}
          {step === "faculty" ? (
            busy ? (
              <View style={styles.busy} accessibilityLiveRegion="polite">
                <ActivityIndicator color={theme.mutedFg} />
                <T style={{ color: theme.mutedFg, fontSize: 15 }}>Waiting for Google sign-in…</T>
              </View>
            ) : (
              <>
                <PrimaryButton theme={theme} full label="Sign in with Google" onPress={() => void signIn()} />
                <SecondaryButton theme={theme} full label="I have a 6-digit code" icon={<KeyRound size={18} color={theme.fg} strokeWidth={1.75} />} onPress={() => go("code")} />
              </>
            )
          ) : null}
          {step === "code" ? <CodeForm theme={theme} busy={busy} onSubmit={signInCode} /> : null}
          {error ? (
            <View accessibilityRole="alert" accessibilityLiveRegion="assertive" style={[styles.error, { borderColor: `${theme.danger}55`, backgroundColor: `${theme.danger}1a` }]}>
              <T style={{ color: theme.danger, fontSize: 14 }}>{error}</T>
            </View>
          ) : null}
        </View>
      </ScrollView>
      {step !== "role" ? (
        <View style={styles.foot}>
          <BackLink theme={theme} onPress={back} />
        </View>
      ) : null}
    </KeyboardAvoidingView>
  );
}

function TextLink({ theme, label, onPress, role = "button" }: { theme: Theme; label: string; onPress: () => void; role?: "button" | "link" }) {
  return (
    <Pressable onPress={onPress} accessibilityRole={role} accessibilityLabel={label} style={({ pressed }) => [styles.textLink, pressed && { backgroundColor: theme.muted }]}>
      <T w="medium" style={{ color: theme.mutedFg, fontSize: 15 }}>
        {label}
      </T>
    </Pressable>
  );
}

/**
 * Six boxes on the number pad; the code alone picks the person, and it signs in as soon as the sixth digit
 * is in. A filled box turns solid, like the site's code page. One hidden field sits under the boxes, so
 * paste and the keyboard's one-time-code suggestion fill all six at once. A wrong code clears the boxes.
 */
function CodeForm({ theme, busy, onSubmit }: { theme: Theme; busy: boolean; onSubmit: (code: string) => Promise<void> }) {
  const [code, setCode] = useState("");
  const [codeFocused, setCodeFocused] = useState(false);
  const [failed, setFailed] = useState(false);
  const codeInput = useRef<TextInputInstance>(null);
  const change = (text: string) => {
    const next = text.replace(/\D/g, "").slice(0, CODE_LENGTH);
    setCode(next);
    if (next) setFailed(false);
    if (next.length === CODE_LENGTH && !busy) {
      onSubmit(next).catch(() => {
        setFailed(true);
        setCode("");
        codeInput.current?.focus();
      });
    }
  };
  return (
    <View style={{ gap: 12 }}>
      <Pressable onPress={() => codeInput.current?.focus()} accessible={false} style={styles.boxes}>
        {Array.from({ length: CODE_LENGTH }, (_, index) => {
          const digit = code[index] ?? "";
          const caret = codeFocused && !busy && index === Math.min(code.length, CODE_LENGTH - 1) && !digit;
          const border = failed ? theme.danger : caret ? theme.fg : theme.input;
          return (
            <View
              key={index}
              importantForAccessibility="no-hide-descendants"
              accessibilityElementsHidden
              style={[styles.box, { borderColor: digit ? theme.fg : border, backgroundColor: digit ? theme.fg : theme.card }]}
            >
              <T w="bold" num hidden style={{ color: theme.bg, fontSize: 24 }}>
                {digit}
              </T>
            </View>
          );
        })}
        <TextInput
          ref={codeInput}
          autoFocus
          value={code}
          editable={!busy}
          onChangeText={change}
          onFocus={() => setCodeFocused(true)}
          onBlur={() => setCodeFocused(false)}
          keyboardType="number-pad"
          inputMode="numeric"
          textContentType="oneTimeCode"
          autoComplete="one-time-code"
          maxLength={CODE_LENGTH}
          accessibilityLabel="6-digit code"
          accessibilityValue={{ text: code ? `${code.length} of 6 digits` : "empty" }}
          caretHidden
          style={styles.hiddenInput}
        />
      </Pressable>
      <T w="medium" style={[typeScale.meta, { color: theme.mutedFg, minHeight: 20 }]}>
        {busy ? "Checking…" : ""}
      </T>
    </View>
  );
}

const styles = StyleSheet.create({
  top: { paddingHorizontal: 20, paddingTop: 14 },
  body: { flexGrow: 1, justifyContent: "center", paddingHorizontal: 24, paddingTop: 48, paddingBottom: 32 },
  list: { marginTop: 32, gap: 12 },
  foot: { flexDirection: "row", alignItems: "center", paddingHorizontal: 24, paddingBottom: 12, paddingTop: 4 },
  busy: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: TARGET, paddingVertical: 12 },
  error: { borderWidth: 1, borderRadius: radii.control, padding: 12 },
  textLink: { alignSelf: "flex-start", minHeight: TARGET, justifyContent: "center", paddingHorizontal: 12, marginLeft: -12, borderRadius: radii.control },
  field: { minHeight: TARGET + 4, borderWidth: 1, borderRadius: radii.control, paddingHorizontal: 14, fontFamily: fonts.regular, fontSize: 16 },
  boxes: { flexDirection: "row", gap: 8 },
  box: { flex: 1, height: 56, borderWidth: 1, borderRadius: radii.control, alignItems: "center", justifyContent: "center" },
  hiddenInput: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0, opacity: 0.011, color: "transparent", ...tabular },
});
