import { View } from "react-native";
import type { BootstrapResponse } from "@shared/types.ts";
import { cohortLabel, cohortsInYear } from "@shared/cohort.ts";
import type { Who } from "../prefs";
import { type as typeScale, useLook } from "../theme";
import { Sheet, T } from "../ui";
import { batchName } from "./model";
import { ScopeRow } from "./ScopeSheet";

/** Student cohort switcher: the cohorts of the same batch. Picking one switches without logging out. */
export function SectionSheet({ open, onClose, data, who, onPick }: { open: boolean; onClose: () => void; data: BootstrapResponse; who: Who; onPick: (division: string) => void }) {
  const { theme } = useLook();
  if (who.role !== "student") return null;
  const { course, batch, division } = who.student;
  const cohorts = cohortsInYear(data.choices ?? [], course, batch);
  return (
    <Sheet open={open} onClose={onClose} title="Switch cohort" header={<T style={[typeScale.meta, { color: theme.mutedFg }]}>{batchName(course, batch)}</T>}>
      <View accessibilityRole="radiogroup" accessibilityLabel="Cohorts">
        {cohorts.length ? (
          cohorts.map((choice) => (
            <ScopeRow
              key={choice.division}
              label={cohortLabel(choice.division)}
              active={choice.division === division}
              theme={theme}
              onPress={() => {
                if (choice.division !== division) onPick(choice.division);
                onClose();
              }}
            />
          ))
        ) : (
          <T style={[typeScale.body, { color: theme.mutedFg }]}>No other cohorts in this batch.</T>
        )}
      </View>
    </Sheet>
  );
}
