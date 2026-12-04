import { useReducedMotion } from "motion/react";
import { useEffect, useState } from "react";

export interface DecryptedTextProps {
  text: string;
  speed?: number;
  characters?: string;
  className?: string;
  encryptedClassName?: string;
}

const DEFAULT_CHARS = "0123456789ABCDEFGHJKLMNPQRSTUVWXYZ";

/**
 * DecryptedText (adapted from React Bits, MIT): scrambles and sequentially resolves characters cleanly.
 */
export function DecryptedText({
  text,
  speed = 28,
  characters = DEFAULT_CHARS,
  className = "",
  encryptedClassName = "opacity-65",
}: DecryptedTextProps) {
  const reduce = useReducedMotion();
  const [revealedCount, setRevealedCount] = useState<number>(() => (reduce ? text.length : 0));
  const [scrambleTick, setScrambleTick] = useState(0);

  useEffect(() => {
    if (reduce) {
      setRevealedCount(text.length);
      return;
    }

    setRevealedCount(0);
    setScrambleTick(0);

    let step = 0;
    const totalSteps = text.length * 2;
    const timer = window.setInterval(() => {
      step += 1;
      setScrambleTick(step);
      if (step % 2 === 0) {
        setRevealedCount((prev) => Math.min(text.length, prev + 1));
      }
      if (step >= totalSteps) {
        setRevealedCount(text.length);
        window.clearInterval(timer);
      }
    }, speed);

    return () => window.clearInterval(timer);
  }, [text, speed, reduce]);

  if (reduce || revealedCount >= text.length) {
    return <span className={className}>{text}</span>;
  }

  return (
    <span className={className} aria-label={text}>
      {text.split("").map((char, index) => {
        if (index < revealedCount || char === " " || char === "-") {
          return <span key={index}>{char}</span>;
        }
        const glyphIndex = (index * 7 + scrambleTick * 5) % characters.length;
        return (
          <span key={index} className={encryptedClassName} aria-hidden="true">
            {characters[glyphIndex]}
          </span>
        );
      })}
    </span>
  );
}

export default DecryptedText;
