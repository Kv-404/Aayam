import { useReducedMotion } from "motion/react";
import { useCallback, useEffect, useRef, type MouseEvent, type ReactNode } from "react";

export interface ClickSparkProps {
  sparkColor?: string;
  sparkSize?: number;
  sparkRadius?: number;
  sparkCount?: number;
  duration?: number;
  children: ReactNode;
  className?: string;
}

interface Spark {
  x: number;
  y: number;
  angle: number;
  startTime: number;
}

/**
 * ClickSpark (adapted from React Bits, MIT): crisp viewport-aligned canvas spark burst on pointer clicks.
 */
export function ClickSpark({
  sparkColor,
  sparkSize = 9,
  sparkRadius = 18,
  sparkCount = 8,
  duration = 380,
  children,
  className = "",
}: ClickSparkProps) {
  const reduce = useReducedMotion();
  const hostRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sparksRef = useRef<Spark[]>([]);
  const rafRef = useRef<number | null>(null);

  const drawFrame = useCallback(() => {
    const canvas = canvasRef.current;
    const host = hostRef.current;
    if (!canvas || !host) {
      rafRef.current = null;
      return;
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      rafRef.current = null;
      return;
    }

    const dpr = window.devicePixelRatio || 1;
    const width = window.innerWidth;
    const height = window.innerHeight;
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    const now = performance.now();
    const stroke = sparkColor ?? (getComputedStyle(host).color || "#ffffff");

    sparksRef.current = sparksRef.current.filter((spark) => {
      const elapsed = now - spark.startTime;
      if (elapsed >= duration) return false;
      const progress = elapsed / duration;
      const eased = progress * (2 - progress);
      const distance = eased * sparkRadius;
      const length = sparkSize * (1 - eased);

      const x1 = spark.x + distance * Math.cos(spark.angle);
      const y1 = spark.y + distance * Math.sin(spark.angle);
      const x2 = spark.x + (distance + length) * Math.cos(spark.angle);
      const y2 = spark.y + (distance + length) * Math.sin(spark.angle);

      ctx.strokeStyle = stroke;
      ctx.globalAlpha = Math.max(0, 1 - eased) * 0.72;
      ctx.lineWidth = 1.6;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      return true;
    });

    if (sparksRef.current.length > 0) {
      rafRef.current = window.requestAnimationFrame(drawFrame);
    } else {
      ctx.clearRect(0, 0, width, height);
      rafRef.current = null;
    }
  }, [duration, sparkColor, sparkRadius, sparkSize]);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const handleClick = (e: MouseEvent<HTMLDivElement>) => {
    if (reduce || e.clientX === 0 && e.clientY === 0) return;
    const now = performance.now();
    for (let i = 0; i < sparkCount; i += 1) {
      sparksRef.current.push({
        x: e.clientX,
        y: e.clientY,
        angle: (2 * Math.PI * i) / sparkCount + (Math.PI / sparkCount) * 0.5,
        startTime: now,
      });
    }
    if (rafRef.current === null) {
      rafRef.current = window.requestAnimationFrame(drawFrame);
    }
  };

  return (
    <div ref={hostRef} onClickCapture={handleClick} className={`relative ${className}`}>
      {!reduce && (
        <canvas
          ref={canvasRef}
          aria-hidden="true"
          className="exam-no-print pointer-events-none fixed inset-0 z-50 h-dvh w-dvw"
        />
      )}
      {children}
    </div>
  );
}

export default ClickSpark;
