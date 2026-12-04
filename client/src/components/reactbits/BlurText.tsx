import { m, useReducedMotion } from "motion/react";
import { useMemo } from "react";

export interface BlurTextProps {
  text: string;
  delay?: number;
  className?: string;
  animateBy?: "words" | "letters";
  direction?: "top" | "bottom";
  stepDelay?: number;
  as?: "h1" | "h2" | "h3" | "p" | "span";
}

/**
 * BlurText (adapted from React Bits, MIT): staggered blur-to-sharp reveal using `m` for LazyMotion strict mode.
 */
export function BlurText({
  text,
  delay = 0,
  className = "",
  animateBy = "words",
  direction = "top",
  stepDelay = 0.045,
  as = "p",
}: BlurTextProps) {
  const reduce = useReducedMotion();
  const segments = useMemo(
    () => (animateBy === "words" ? text.split(" ") : text.split("")),
    [animateBy, text],
  );

  const yOffset = direction === "top" ? -10 : 10;
  const Tag = as;
  const layoutClass = as === "span" ? "inline-flex flex-wrap" : "flex flex-wrap";

  return (
    <Tag className={`${layoutClass} ${className}`} aria-label={text}>
      {segments.map((segment, index) => {
        const key = `${text}-${index}-${segment}`;
        if (reduce) {
          return (
            <span key={key} aria-hidden="true" className="inline-block">
              {segment === " " ? "\u00A0" : segment}
              {animateBy === "words" && index < segments.length - 1 ? "\u00A0" : null}
            </span>
          );
        }

        return (
          <m.span
            key={key}
            aria-hidden="true"
            initial={{ filter: "blur(8px)", opacity: 0, y: yOffset }}
            animate={{ filter: "blur(0px)", opacity: 1, y: 0 }}
            transition={{
              duration: 0.42,
              delay: delay / 1000 + index * stepDelay,
              ease: [0.22, 1, 0.36, 1],
            }}
            className="inline-block will-change-[transform,filter,opacity]"
          >
            {segment === " " ? "\u00A0" : segment}
            {animateBy === "words" && index < segments.length - 1 ? "\u00A0" : null}
          </m.span>
        );
      })}
    </Tag>
  );
}

export default BlurText;
