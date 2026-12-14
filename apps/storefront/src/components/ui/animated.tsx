"use client";

import { type ComponentProps, type ReactNode } from "react";
import Link from "next/link";
import { motion, useReducedMotion, type HTMLMotionProps } from "motion/react";
import { AnimateUIProvider } from "@animate-ui/react/provider";
import { Button } from "@animate-ui/react/primitives/buttons/button";
import * as Checkbox from "@animate-ui/react/primitives/radix-ui/checkbox";
import * as Tooltip from "@animate-ui/react/primitives/radix-ui/tooltip";
import { spring, useTempoTransition } from "@animate-ui/react/utils/motion";

export function WebsiteMotion({ children }: { children: ReactNode }) {
  return (
    <AnimateUIProvider tempo={0.85} checkAnimation="draw" reducedMotion="user">
      <Tooltip.Provider delayDuration={300}>{children}</Tooltip.Provider>
    </AnimateUIProvider>
  );
}
export function AnimateButton(props: ComponentProps<typeof Button>) {
  const button = <Button data-pine-ui="button" {...props} />;
  return props["aria-label"] &&
    !props["aria-haspopup"] &&
    !/^(Close|Dismiss)\b/i.test(props["aria-label"]) ? (
    <AnimateTooltip text={props["aria-label"]}>{button}</AnimateTooltip>
  ) : (
    button
  );
}
export function AnimateLink(props: ComponentProps<typeof Link>) {
  return (
    <Button asChild>
      <Link {...props} />
    </Button>
  );
}
// Animate UI has no text-input primitive. Native fields use its shared motion
// tokens so validation, autofill, refs and FormData keep their browser behavior.
export function AnimateInput(props: HTMLMotionProps<"input">) {
  const reduce = useReducedMotion();
  const transition = useTempoTransition(spring.pop);
  return (
    <motion.input
      data-pine-ui="input"
      whileFocus={
        reduce ? undefined : { boxShadow: "0 0 0 3px rgba(19,124,109,0.15)" }
      }
      transition={transition}
      {...props}
    />
  );
}
export function AnimateTextarea(props: HTMLMotionProps<"textarea">) {
  const reduce = useReducedMotion();
  const transition = useTempoTransition(spring.pop);
  return (
    <motion.textarea
      data-pine-ui="textarea"
      whileFocus={
        reduce ? undefined : { boxShadow: "0 0 0 3px rgba(19,124,109,0.15)" }
      }
      transition={transition}
      {...props}
    />
  );
}
export function AnimateSelect(props: HTMLMotionProps<"select">) {
  const reduce = useReducedMotion();
  const transition = useTempoTransition(spring.pop);
  return (
    <motion.select
      data-pine-ui="select"
      whileFocus={
        reduce ? undefined : { boxShadow: "0 0 0 3px rgba(19,124,109,0.15)" }
      }
      transition={transition}
      {...props}
    />
  );
}
export function AnimateCheckbox({
  className = "",
  ...props
}: ComponentProps<typeof Checkbox.Root>) {
  return (
    <Checkbox.Root
      data-pine-ui="checkbox"
      className={`pine-motion-checkbox ${className}`}
      {...props}
    >
      <Checkbox.Indicator className="pine-motion-check">
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="m5 12 4 4L19 6" />
        </svg>
      </Checkbox.Indicator>
    </Checkbox.Root>
  );
}
export function AnimateTooltip({
  text,
  children,
}: {
  text: string;
  children: ReactNode;
}) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger asChild>{children}</Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content className="pine-motion-tooltip" sideOffset={8}>
          {text}
          <Tooltip.Arrow className="pine-motion-tooltip-arrow" />
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}
