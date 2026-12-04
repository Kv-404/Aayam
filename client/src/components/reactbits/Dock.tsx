import {
  AnimatePresence,
  m,
  useMotionValue,
  useReducedMotion,
  useSpring,
  useTransform,
  type MotionValue,
} from "motion/react";
import { useRef, useState, type ReactNode } from "react";

export interface DockItemData {
  id: string;
  icon: ReactNode;
  label: string;
  onClick?: () => void;
  active?: boolean;
  className?: string;
  testId?: string;
}

export interface DockProps {
  items: DockItemData[];
  className?: string;
  magnification?: number;
  distance?: number;
  baseItemSize?: number;
}

function DockDesktopItem({
  item,
  mouseX,
  baseItemSize,
  magnification,
  distance,
}: {
  item: DockItemData;
  mouseX: MotionValue<number>;
  baseItemSize: number;
  magnification: number;
  distance: number;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  const reduce = useReducedMotion();
  const [hovered, setHovered] = useState(false);

  const mouseDistance = useTransform(mouseX, (val) => {
    const rect = ref.current?.getBoundingClientRect();
    if (!rect || !Number.isFinite(val)) return Infinity;
    return val - rect.x - rect.width / 2;
  });

  const targetSize = useTransform(
    mouseDistance,
    [-distance, 0, distance],
    [baseItemSize, reduce ? baseItemSize : magnification, baseItemSize],
  );
  const size = useSpring(targetSize, { mass: 0.12, stiffness: 210, damping: 16 });

  return (
    <m.button
      ref={ref}
      type="button"
      data-testid={item.testId}
      aria-label={item.label}
      style={{ width: size, height: size }}
      onClick={item.onClick}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setHovered(true)}
      onBlur={() => setHovered(false)}
      className={`relative inline-flex shrink-0 cursor-pointer items-center justify-center rounded-xl border border-border/80 bg-card text-foreground shadow-sm transition-colors hover:bg-muted ${
        item.active ? "ring-1 ring-ring" : ""
      } ${item.className ?? ""}`}
    >
      <span className="flex items-center justify-center">{item.icon}</span>
      <AnimatePresence>
        {hovered && (
          <m.span
            role="tooltip"
            initial={reduce ? { opacity: 0 } : { opacity: 0, y: 4, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, y: 2, scale: 0.96 }}
            transition={{ duration: reduce ? 0 : 0.14 }}
            className="pointer-events-none absolute -top-9 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-lg border border-border bg-card px-2.5 py-1 text-meta font-medium text-foreground shadow-md"
          >
            {item.label}
          </m.span>
        )}
      </AnimatePresence>
    </m.button>
  );
}

/**
 * Dock (adapted from React Bits, MIT): desktop magnification action dock + touch-friendly mobile action bar.
 */
export function Dock({
  items,
  className = "",
  magnification = 56,
  distance = 130,
  baseItemSize = 42,
}: DockProps) {
  const mouseX = useMotionValue(Infinity);

  return (
    <nav
      aria-label="Exam portal quick actions"
      className={`exam-no-print fixed inset-x-0 bottom-0 z-30 flex justify-center px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pointer-events-none ${className}`}
    >
      {/* Desktop: magnification dock */}
      <m.div
        onMouseMove={(e) => mouseX.set(e.pageX)}
        onMouseLeave={() => mouseX.set(Infinity)}
        className="pointer-events-auto hidden h-[60px] items-end gap-2 rounded-2xl border border-border/85 bg-background/88 px-2.5 pb-2 shadow-xl backdrop-blur-xl sm:flex"
      >
        {items.map((item) => (
          <DockDesktopItem
            key={item.id}
            item={item}
            mouseX={mouseX}
            baseItemSize={baseItemSize}
            magnification={magnification}
            distance={distance}
          />
        ))}
      </m.div>

      {/* Phone: 44px touch targets with concise labels */}
      <div className="pointer-events-auto flex w-full max-w-md items-center justify-around gap-1 rounded-2xl border border-border/85 bg-background/92 px-2 py-1.5 shadow-xl backdrop-blur-xl sm:hidden">
        {items.map((item) => (
          <button
            key={item.id}
            type="button"
            data-testid={item.testId ? `${item.testId}-mobile` : undefined}
            aria-label={item.label}
            onClick={item.onClick}
            className={`inline-flex min-h-11 min-w-11 flex-1 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-xl px-1.5 text-[11px] font-medium transition-colors ${
              item.active ? "bg-muted text-foreground" : "text-muted-foreground hover:bg-muted/70 hover:text-foreground"
            }`}
          >
            {item.icon}
            <span className="truncate max-w-full">{item.label.split(" ")[0]}</span>
          </button>
        ))}
      </div>
    </nav>
  );
}

export default Dock;
