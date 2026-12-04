import { useReducedMotion } from "motion/react";
import { useEffect, useRef, useState, type ReactNode } from "react";

export interface MagnetProps {
  children: ReactNode;
  padding?: number;
  disabled?: boolean;
  magnetStrength?: number;
  wrapperClassName?: string;
  innerClassName?: string;
}

/**
 * Magnet (adapted from React Bits, MIT): subtle magnetic attraction on fine-pointer hover.
 */
export function Magnet({
  children,
  padding = 28,
  disabled = false,
  magnetStrength = 6,
  wrapperClassName = "",
  innerClassName = "",
}: MagnetProps) {
  const reduce = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(false);
  const [offset, setOffset] = useState({ x: 0, y: 0 });

  useEffect(() => {
    if (disabled || reduce) {
      setOffset({ x: 0, y: 0 });
      setActive(false);
      return;
    }

    const canHover = typeof window !== "undefined" && window.matchMedia?.("(pointer: fine)").matches;
    if (!canHover) return;

    const handleMouseMove = (e: MouseEvent) => {
      const el = ref.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const centerX = rect.left + rect.width / 2;
      const centerY = rect.top + rect.height / 2;
      const distX = Math.abs(centerX - e.clientX);
      const distY = Math.abs(centerY - e.clientY);

      if (distX < rect.width / 2 + padding && distY < rect.height / 2 + padding) {
        setActive(true);
        setOffset({
          x: (e.clientX - centerX) / magnetStrength,
          y: (e.clientY - centerY) / magnetStrength,
        });
      } else if (active) {
        setActive(false);
        setOffset({ x: 0, y: 0 });
      }
    };

    window.addEventListener("mousemove", handleMouseMove, { passive: true });
    return () => window.removeEventListener("mousemove", handleMouseMove);
  }, [active, disabled, magnetStrength, padding, reduce]);

  return (
    <div ref={ref} className={`relative inline-block ${wrapperClassName}`}>
      <div
        className={innerClassName}
        style={{
          transform: `translate3d(${offset.x}px, ${offset.y}px, 0)`,
          transition: active ? "transform 0.25s cubic-bezier(0.22, 1, 0.36, 1)" : "transform 0.45s cubic-bezier(0.22, 1, 0.36, 1)",
          willChange: active ? "transform" : undefined,
        }}
      >
        {children}
      </div>
    </div>
  );
}

export default Magnet;
