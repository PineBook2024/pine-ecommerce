"use client";
import { type ReactNode } from "react";
import { useReducedMotion } from "motion/react";
import { Fade } from "@animate-ui/react/primitives/effects/fade";
import { SplittingText } from "@animate-ui/react/primitives/texts/splitting";
export function Reveal({
  children,
  className = "",
  image = false,
}: {
  children: ReactNode;
  className?: string;
  image?: boolean;
}) {
  return (
    <Fade
      className={`pine-reveal ${className}`}
      transition={{ duration: image ? 0.6 : 0.45 }}
      inView
      inViewOnce
      initialOpacity={0.3}
      style={{ visibility: "visible" }}
    >
      {children}
    </Fade>
  );
}
export function AnimatedHeading({
  text,
  className = "",
}: {
  text: string;
  className?: string;
}) {
  const reduce = useReducedMotion();
  return (
    <div className={className} aria-hidden="true">
      {reduce ? (
        <p className="pine-animated-text">{text}</p>
      ) : (
        <SplittingText
          text={text}
          className="pine-animated-text"
          type="words"
          inView
          inViewOnce
          stagger={0.06}
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4 }}
        />
      )}
    </div>
  );
}
