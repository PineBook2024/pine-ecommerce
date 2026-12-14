import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";
const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 rounded-lg text-sm font-semibold transition-colors disabled:pointer-events-none disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-600",
  {
    variants: {
      variant: {
        default: "bg-[#182239] text-white hover:bg-[#293958]",
        outline:
          "border border-[#e4e1da] bg-white text-[#182239] hover:bg-[#faf8f4]",
        ghost: "bg-transparent text-[#182239] hover:bg-[#edeae4]",
      },
      size: { default: "h-11 px-5 py-2", sm: "h-9 px-3", lg: "h-12 px-7" },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);
export function Button({
  className,
  variant,
  size,
  asChild = false,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot : "button";
  return (
    <Comp
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  );
}
