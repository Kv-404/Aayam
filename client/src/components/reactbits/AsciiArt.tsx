import { useReducedMotion } from "motion/react";
import { useState } from "react";

export interface AsciiArtProps {
  className?: string;
  compact?: boolean;
}

const HERO_LINES = [
  "┌───────────────────────────────┐",
  "│       /\\        DEC '26       │",
  "│      /  \\     ┌───┬───┐       │",
  "│     / /\\ \\    │ V │ T │       │",
  "│    / ____ \\   ├───┼───┤       │",
  "│   /_/    \\_\\  │ P │ R │       │",
  "│  ═══════════════════════════  │",
  "│   AAYAM · EXAM PORTAL · IST   │",
  "└───────────────────────────────┘",
];

const COMPACT_LINES = [
  "┌─── /\\ ── AAYAM EXAMS ──┐",
  "│  VIVA · IOT · THEORY   │",
  "└────────────────────────┘",
];

/**
 * Interactive pointer-reactive ASCII crest styled with Aayam's theme tokens (respects reduced motion).
 */
export function AsciiArt({ className = "", compact = false }: AsciiArtProps) {
  const reduce = useReducedMotion();
  const [hoveredRow, setHoveredRow] = useState<number | null>(null);
  const lines = compact ? COMPACT_LINES : HERO_LINES;

  return (
    <div
      aria-hidden="true"
      className={`exam-no-print select-none font-mono leading-[1.35] tracking-wider ${className}`}
    >
      <pre className="m-0 overflow-hidden text-[11px] sm:text-[12px]">
        {lines.map((line, idx) => {
          const isBorder = idx === 0 || idx === lines.length - 1;
          const isAccentRow = !compact && (idx === 1 || idx === 3 || idx === 5);
          const isLit = !reduce && hoveredRow === idx;
          return (
            <span
              key={idx}
              onMouseEnter={() => !reduce && setHoveredRow(idx)}
              onMouseLeave={() => !reduce && setHoveredRow(null)}
              className="block transition-colors duration-200"
              style={{
                color: isLit
                  ? "var(--tone-peacock)"
                  : isAccentRow
                    ? "var(--foreground)"
                    : isBorder
                      ? "color-mix(in oklab, var(--muted-foreground) 70%, transparent)"
                      : "var(--muted-foreground)",
              }}
            >
              {line}
            </span>
          );
        })}
      </pre>
    </div>
  );
}

export default AsciiArt;
