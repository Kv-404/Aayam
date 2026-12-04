import { useRef, useState, type CSSProperties, type HTMLAttributes, type ReactNode } from "react";

export interface SpotlightCardProps extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode;
  className?: string;
  spotlightColor?: string;
  radius?: number;
}

/**
 * SpotlightCard (adapted from React Bits, MIT): pointer-tracking radial glow layered inside a clean card surface.
 */
export function SpotlightCard({
  children,
  className = "",
  spotlightColor = "var(--foreground)",
  radius = 320,
  style,
  onPointerMove,
  onPointerEnter,
  onPointerLeave,
  ...rest
}: SpotlightCardProps) {
  const cardRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({ x: 0, y: 0 });
  const [opacity, setOpacity] = useState(0);

  return (
    <div
      ref={cardRef}
      onPointerMove={(e) => {
        const el = cardRef.current;
        if (el) {
          const rect = el.getBoundingClientRect();
          setPosition({ x: e.clientX - rect.left, y: e.clientY - rect.top });
        }
        onPointerMove?.(e);
      }}
      onPointerEnter={(e) => {
        setOpacity(1);
        onPointerEnter?.(e);
      }}
      onPointerLeave={(e) => {
        setOpacity(0);
        onPointerLeave?.(e);
      }}
      style={style}
      className={`relative overflow-hidden rounded-2xl border border-border bg-card text-card-foreground transition-colors duration-200 ${className}`}
      {...rest}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 transition-opacity duration-300"
        style={
          {
            opacity,
            background: `radial-gradient(${radius}px circle at ${position.x}px ${position.y}px, color-mix(in oklab, ${spotlightColor} 14%, transparent), transparent 72%)`,
          } as CSSProperties
        }
      />
      <div className="relative z-10">{children}</div>
    </div>
  );
}

export default SpotlightCard;
