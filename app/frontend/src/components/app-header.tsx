"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { BrainCircuit } from "lucide-react";

const STORAGE_KEY = "agent-memory-user";
export const DEFAULT_USERS = ["alice", "bob", "carol"];

// The current user lives in localStorage so /chat and /admin agree on it.
const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useCurrentUser() {
  const user = useSyncExternalStore(
    subscribe,
    () => window.localStorage.getItem(STORAGE_KEY) ?? "alice",
    () => "alice",
  );
  const setUser = (next: string) => {
    window.localStorage.setItem(STORAGE_KEY, next);
    listeners.forEach((listener) => listener());
  };
  return [user, setUser] as const;
}

export function AppHeader({
  title,
  link,
  children,
}: {
  title: string;
  link: { href: string; label: string };
  children?: React.ReactNode;
}) {
  return (
    <header className="flex items-center justify-between gap-4 border-b px-6 py-3">
      <div className="flex items-center gap-2">
        <span className="flex size-8 items-center justify-center rounded-lg bg-brand-soft text-brand">
          <BrainCircuit className="size-4" aria-hidden />
        </span>
        <span className="font-heading text-base font-medium">{title}</span>
      </div>
      <div className="flex items-center gap-4 text-sm">
        {children}
        <Link href={link.href} className="text-muted-foreground hover:text-foreground">
          {link.label}
        </Link>
      </div>
    </header>
  );
}

export function UserSelect({
  user,
  onChange,
  users,
}: {
  user: string;
  onChange: (user: string) => void;
  users: string[];
}) {
  const options = Array.from(new Set([...DEFAULT_USERS, ...users, user]));
  return (
    <label className="flex items-center gap-2 text-muted-foreground">
      Chatting as
      <select
        value={user}
        onChange={(e) => onChange(e.target.value)}
        className="rounded-md border bg-background px-2 py-1 text-foreground"
      >
        {options.map((id) => (
          <option key={id} value={id}>
            {id}
          </option>
        ))}
      </select>
    </label>
  );
}
