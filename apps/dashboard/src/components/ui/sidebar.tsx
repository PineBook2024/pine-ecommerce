"use client";

import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { AdminIcon } from "../admin/icon";

const SidebarContext = createContext<{
  open: boolean;
  setOpen: (value: boolean) => void;
  toggleSidebar: () => void;
} | null>(null);

export function SidebarProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(true);
  const toggleSidebar = () => setOpen((value) => !value);
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() === "b" && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        setOpen((value) => !value);
      }
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, []);
  return (
    <SidebarContext.Provider value={{ open, setOpen, toggleSidebar }}>
      {children}
    </SidebarContext.Provider>
  );
}

export function useSidebar() {
  const context = useContext(SidebarContext);
  if (!context) throw new Error("useSidebar requires SidebarProvider");
  return context;
}

export function SidebarTrigger() {
  const { open, toggleSidebar } = useSidebar();
  return (
    <button
      type="button"
      className="admin-icon-button admin-sidebar-trigger"
      data-sidebar="trigger"
      aria-label={open ? "Collapse sidebar" : "Expand sidebar"}
      aria-expanded={open}
      aria-controls="admin-sidebar"
      title={`${open ? "Collapse" : "Expand"} sidebar (Ctrl+B)`}
      onClick={toggleSidebar}
    >
      <AdminIcon name="panel" size={21} />
    </button>
  );
}
