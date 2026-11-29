import { Linking } from "react-native";
import * as Clipboard from "expo-clipboard";
import * as WebBrowser from "expo-web-browser";
import { CalendarDays, Copy, Download } from "lucide-react-native";
import { calendarLinks } from "../api";
import { useLook } from "../theme";
import { MenuRow, Sheet, T } from "../ui";

/** Calendar subscription for the scope on screen: Google, Apple, Outlook, Proton, .ics, or the feed link. */
export function CalendarSheet({ open, onClose, scope, label, onNotice }: { open: boolean; onClose: () => void; scope: { division?: string; faculty?: string }; label: string; onNotice: (text: string) => void }) {
  const { theme } = useLook();
  const links = calendarLinks(scope, label);
  const icon = (Icon: typeof CalendarDays) => <Icon size={18} color={theme.fg} strokeWidth={1.75} />;
  const copyFeed = async (note: string) => {
    await Clipboard.setStringAsync(links.feed);
    onNotice(note);
  };
  return (
    <Sheet open={open} onClose={onClose} title="Add week to calendar">
      <T style={{ color: theme.mutedFg, fontSize: 13 }}>Subscribe once. Your calendar keeps the classes up to date.</T>
      <MenuRow theme={theme} icon={icon(CalendarDays)} label="Google Calendar" onPress={() => void Linking.openURL(links.google)} />
      <MenuRow theme={theme} icon={icon(CalendarDays)} label="Apple Calendar" onPress={() => void Linking.openURL(links.apple)} />
      <MenuRow theme={theme} icon={icon(CalendarDays)} label="Outlook" onPress={() => void Linking.openURL(links.outlook)} />
      <MenuRow
        theme={theme}
        icon={icon(CalendarDays)}
        label="Proton Calendar"
        note="Copies the feed link, then opens Proton"
        onPress={async () => {
          await copyFeed("Feed link copied. Paste it in Proton: Add calendar → From URL.");
          await Linking.openURL(links.proton);
        }}
      />
      <MenuRow theme={theme} icon={icon(Download)} label="Download .ics" onPress={() => void WebBrowser.openBrowserAsync(links.download)} />
      <MenuRow theme={theme} icon={icon(Copy)} label="Copy feed link" onPress={() => void copyFeed("Feed link copied")} />
    </Sheet>
  );
}
