"use client";
import { AnimateButton } from "@/components/ui/animated";

import { type ReactNode } from "react";
import * as Dialog from "@animate-ui/react/primitives/radix-ui/dialog";
import { ShopIcon } from "./home/icon";
export function ReviewTrigger({ children }: { children: ReactNode }) {
  return (
    <Dialog.Root>
      <Dialog.Trigger asChild>
        <AnimateButton type="button" className="pine-write-review">
          <ShopIcon name="book" size={15} /> Write a review
        </AnimateButton>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="pine-motion-overlay" />
        <Dialog.Content className="pine-review-modal" data-pine-ui="dialog">
          <Dialog.Title className="pine-sr-only">Write a review</Dialog.Title>
          <Dialog.Description className="pine-sr-only">
            Share your reading experience. Reviews are moderated before
            publication.
          </Dialog.Description>
          <div className="pine-review-modal-content">
            <Dialog.Close asChild>
              <AnimateButton
                type="button"
                className="pine-review-modal-close"
                aria-label="Close review form"
              >
                ×
              </AnimateButton>
            </Dialog.Close>
            {children}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
