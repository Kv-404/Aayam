import type { ReactNode } from "react";
import { View } from "react-native";
import { type, useLook } from "../theme";
import { T } from "../ui";

/** "just now", "4 min ago", "2 h ago", "3 days ago". */
export function ago(at: number, now = Date.now()) {
  const minutes = Math.max(0, Math.round((now - at) / 60_000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  return `${days} day${days === 1 ? "" : "s"} ago`;
}

/** One Settings section: a sentence-case title, then its rows. */
export function Group({ title, children }: { title: string; children: ReactNode }) {
  const { theme } = useLook();
  return (
    <View style={{ gap: 8, marginTop: 24 }}>
      <T w="bold" role="header" style={[type.title, { color: theme.fg, paddingHorizontal: 4 }]}>
        {title}
      </T>
      {children}
    </View>
  );
}
