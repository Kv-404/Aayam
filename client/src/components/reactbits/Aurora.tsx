import type { CSSProperties } from "react";

export interface AuroraProps {
  className?: string;
  colorStops?: [string, string, string];
  opacity?: number;
}

/**
 * Ambient multi-stop aurora backdrop (React Bits inspired, CSS-composited against Aayam theme tokens).
 */
export function Aurora({
  className = "",
  colorStops = ["var(--tone-peacock)", "var(--tone-grape)", "var(--tone-sage)"],
  opacity = 0.22,
}: AuroraProps) {
  const [c1, c2, c3] = colorStops;
  return (
    <div
      aria-hidden="true"
      className={`exam-no-print pointer-events-none fixed inset-x-0 top-0 -z-10 h-[520px] overflow-hidden select-none ${className}`}
      style={{ opacity }}
    >
      <div
        className="rb-aurora-blob rb-aurora-1"
        style={{ "--rb-aurora-color": c1 } as CSSProperties}
      />
      <div
        className="rb-aurora-blob rb-aurora-2"
        style={{ "--rb-aurora-color": c2 } as CSSProperties}
      />
      <div
        className="rb-aurora-blob rb-aurora-3"
        style={{ "--rb-aurora-color": c3 } as CSSProperties}
      />
      <div
        className="absolute inset-0"
        style={{
          background:
            "linear-gradient(to bottom, transparent 35%, var(--background) 100%)",
        }}
      />
    </div>
  );
}

export default Aurora;
