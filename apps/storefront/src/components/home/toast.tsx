"use client";
import { AnimateButton } from "@/components/ui/animated";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Toast } from "@animate-ui/react/primitives/base-ui/toast";
import { ShopIcon } from "./icon";

type ToastInput = {
  message: string;
  kind?: "success" | "error" | "info";
  action?: { label: string; href: string };
};
export function notify(input: ToastInput) {
  window.dispatchEvent(new CustomEvent("pine:toast", { detail: input }));
}
function ToastItems() {
  const { toasts, add, close } = Toast.useToastManager<{
    action?: ToastInput["action"];
  }>();
  const [target, setTarget] = useState<HTMLElement | null>(null);
  useEffect(() => {
    const relocate = () =>
      setTarget(
        document.querySelector<HTMLElement>(
          '[data-pine-ui="dialog"][data-state="open"], [data-pine-ui="sheet"][data-open], dialog[open]',
        ) ?? document.body,
      );
    const receive = (event: Event) => {
      const input = (event as CustomEvent<ToastInput>).detail;
      relocate();
      add({
        title:
          input.kind === "success"
            ? "All set!"
            : input.kind === "error"
              ? "Please try again"
              : "A little reminder",
        description: input.message,
        type: input.kind ?? "info",
        priority: input.kind === "error" ? "high" : "low",
        timeout: input.kind === "success" ? 4500 : 8000,
        data: { action: input.action },
      });
    };
    relocate();
    window.addEventListener("pine:toast", receive);
    const observer = new MutationObserver(relocate);
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["data-state", "data-open", "open"],
    });
    return () => {
      window.removeEventListener("pine:toast", receive);
      observer.disconnect();
    };
  }, [add]);
  return target ? (
    <Toast.Portal container={target}>
      <Toast.Viewport className="pine-toast-host" aria-label="Notifications">
        {toasts.map((item) => (
          <Toast.Root
            key={item.id}
            toast={item}
            swipeDirection={["up", "right"]}
            className={`pine-toast pine-toast-${item.type ?? "info"}`}
          >
            <Toast.Content className="pine-toast-content">
              <span className="pine-toast-icon">
                <ShopIcon
                  name={item.type === "success" ? "shield" : "book"}
                  size={20}
                />
              </span>
              <div className="pine-toast-copy">
                <Toast.Title render={<strong />} />
                <Toast.Description />
                {item.data?.action && (
                  <Link
                    href={item.data.action.href}
                    onClick={() => close(item.id)}
                  >
                    {item.data.action.label} <ShopIcon name="arrow" size={13} />
                  </Link>
                )}
              </div>
              <Toast.Close
                aria-hidden={false}
                render={
                  <AnimateButton
                    type="button"
                    aria-label="Dismiss notification"
                  />
                }
              >
                &times;
              </Toast.Close>
            </Toast.Content>
          </Toast.Root>
        ))}
      </Toast.Viewport>
    </Toast.Portal>
  ) : null;
}
export function ToastHost() {
  return (
    <Toast.Provider limit={3}>
      <ToastItems />
    </Toast.Provider>
  );
}
