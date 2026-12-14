"use client";
import { AnimateButton } from "@/components/ui/animated";
export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <div className="container">
      <h1>Unable to load this page</h1>
      <p>Please check your connection and try again.</p>
      <AnimateButton onClick={reset}>Try again</AnimateButton>
    </div>
  );
}
