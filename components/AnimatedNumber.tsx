import React, { useEffect, useRef, useState } from 'react';
import { motion, useMotionValue, useReducedMotion, useSpring } from 'framer-motion';

export interface AnimatedNumberProps {
  value: number;
  decimals?: number;
  prefix?: string;
  suffix?: string;
  showSign?: boolean;
  useGrouping?: boolean;
  className?: string;
  flashOnChange?: boolean;
  flashColors?: {
    up?: string;
    down?: string;
  };
  springConfig?: {
    stiffness?: number;
    damping?: number;
    mass?: number;
  };
}

const formatNumeric = (
  val: number,
  decimals: number,
  showSign: boolean,
  useGrouping: boolean
): string => {
  const safeVal = Number.isFinite(val) ? val : 0;
  // Avoid displaying "-0.00" during spring crossings near zero
  const threshold = Math.pow(10, -(decimals + 1));
  const normalized = Math.abs(safeVal) < threshold ? 0 : safeVal;
  const sign = showSign ? (normalized > 0 ? '+' : normalized < 0 ? '-' : '') : normalized < 0 ? '-' : '';
  const absVal = Math.abs(normalized);
  const formatted = useGrouping
    ? absVal.toLocaleString('en-US', {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      })
    : absVal.toFixed(decimals);
  return `${sign}${formatted}`;
};

export const AnimatedNumber: React.FC<AnimatedNumberProps> = ({
  value,
  decimals = 2,
  prefix = '',
  suffix = '',
  showSign = false,
  useGrouping = false,
  className = '',
  flashOnChange = false,
  flashColors,
  springConfig,
}) => {
  const shouldReduceMotion = useReducedMotion();
  const safeTarget = Number.isFinite(value) ? value : 0;

  const motionValue = useMotionValue(safeTarget);
  const springValue = useSpring(motionValue, {
    stiffness: springConfig?.stiffness ?? 150,
    damping: springConfig?.damping ?? 24,
    mass: springConfig?.mass ?? 0.6,
  });

  const spanRef = useRef<HTMLSpanElement | null>(null);
  const prevValueRef = useRef<number>(safeTarget);
  const [pulseKey, setPulseKey] = useState(0);
  const [direction, setDirection] = useState<'up' | 'down' | null>(null);
  const resetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const unsubscribe = springValue.on('change', (latest) => {
      if (spanRef.current) {
        spanRef.current.textContent = `${prefix}${formatNumeric(latest, decimals, showSign, useGrouping)}${suffix}`;
      }
    });
    return () => unsubscribe();
  }, [springValue, decimals, prefix, suffix, showSign, useGrouping]);

  useEffect(() => {
    const prev = prevValueRef.current;
    prevValueRef.current = safeTarget;

    if (shouldReduceMotion) {
      motionValue.jump(safeTarget);
      if (spanRef.current) {
        spanRef.current.textContent = `${prefix}${formatNumeric(safeTarget, decimals, showSign, useGrouping)}${suffix}`;
      }
      return;
    }

    motionValue.set(safeTarget);

    if (flashOnChange && Math.abs(safeTarget - prev) > Math.pow(10, -(decimals + 1))) {
      setDirection(safeTarget > prev ? 'up' : 'down');
      setPulseKey((k) => k + 1);
      if (resetTimerRef.current) clearTimeout(resetTimerRef.current);
      resetTimerRef.current = setTimeout(() => {
        setDirection(null);
      }, 600);
    }
  }, [safeTarget, motionValue, shouldReduceMotion, flashOnChange, decimals, prefix, suffix, showSign, useGrouping]);

  useEffect(() => {
    return () => {
      if (resetTimerRef.current) clearTimeout(resetTimerRef.current);
    };
  }, []);

  const flashColor =
    direction === 'up'
      ? flashColors?.up ?? '#22c55e'
      : direction === 'down'
      ? flashColors?.down ?? '#ef4444'
      : undefined;

  return (
    <motion.span
      key={pulseKey}
      initial={direction && !shouldReduceMotion ? { scale: 1.045, color: flashColor } : false}
      animate={
        direction && !shouldReduceMotion
          ? { scale: 1, color: flashColor }
          : { scale: 1 }
      }
      transition={{ duration: 0.45, ease: 'easeOut' }}
      className={`inline-block tabular-nums transition-colors duration-300 ${className}`}
    >
      <span ref={spanRef}>
        {`${prefix}${formatNumeric(safeTarget, decimals, showSign, useGrouping)}${suffix}`}
      </span>
    </motion.span>
  );
};

export default AnimatedNumber;
