import type { BootstrapResponse } from "@shared/types.ts";
import type { Who } from "../prefs";
import type { TimetableModel } from "./model";

/** Props for the Day, Week and Updates tabs (contract with the app shell in App.tsx). */
export interface ScreenProps {
  data: BootstrapResponse;
  who: Who;
  model: TimetableModel;
  refreshing: boolean;
  /** Pull to refresh: asks the job to re-read the sheet. Also the offline banner's Try again. */
  onRefresh: () => void;
  /** The shell's toast. Pass a stable function so cards stay memoised. */
  onNotice: (text: string) => void;
  /** Space to leave free at the bottom (nav bar and hint), safe area included. */
  bottomInset: number;
}
