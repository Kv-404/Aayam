import { animate, useMotionValue, useReducedMotion } from "motion/react";
import { useEffect, useState } from "react";

export interface CountUpProps {
  to: number;
  from?: number;
  duration?: number;
  delay?: number;
  className?: string;
  separator?: string;
  suffix?: string;
}

/**
 * CountUp (adapted from React Bits, MIT): smooth spring-eased numeric counter respecting reduced motion.
 */
export function CountUp({
  to,
  from = 0,
  duration = 0.45,
  delay = 0,
  className = "",
  separator = ",",
  suffix = "",
}: CountUpProps) {
  const reduce = useReducedMotion();
  const motionVal = useMotionValue(reduce ? to : from);
  const [display, setDisplay] = useState<number>(reduce ? to : from);

  useEffect(() => {
    if (reduce) {
      motionVal.jump(to);
      setDisplay(to);
      return;
    }

    motionVal.jump(from);
    const controls = animate(motionVal, to, {
      duration,
      delay,
      ease: [0.22, 1, 0.36, 1],
      onUpdate: (latest) => {
        setDisplay(Math.round(latest));
      },
    });

    return () => controls.stop();
  }, [to, from, duration, delay, reduce, motionVal]);

  const formatted = separator
    ? display.toLocaleString("en-US").replace(/,/g, separator)
    : String(display);

  return (
    <span className={`tabular-nums ${className}`}>
      {formatted}
      {suffix}
    </span>
  );
}

export default CountUp;
