import type { CSSProperties } from "react";

export interface ShinyTextProps {
  text: string;
  disabled?: boolean;
  speed?: number;
  className?: string;
}

/**
 * ShinyText (adapted from React Bits, MIT): sweeps a specular sheen across text using CSS tokens.
 */
export function ShinyText({
  text,
  disabled = false,
  speed = 4,
  className = "",
}: ShinyTextProps) {
  return (
    <span
      className={`rb-shiny-text ${disabled ? "is-disabled" : ""} ${className}`}
      style={{ "--rb-shiny-duration": `${speed}s` } as CSSProperties}
    >
      {text}
    </span>
  );
}

export default ShinyText;
