"use client";

import { useEffect, useState } from "react";

import { AppHeader, DEFAULT_USERS, useCurrentUser } from "@/components/app-header";
import { MemoryTable } from "@/components/memory-table";
import { TracePanel } from "@/components/trace-panel";
import { api, type Memory, type Trace, type UserSummary } from "@/lib/api";

export default function AdminPage() {
  const [user, setUser] = useCurrentUser();
  const [users, setUsers] = useState<UserSummary[]>([]);
  const [memories, setMemories] = useState<Memory[]>([]);
  const [trace, setTrace] = useState<Trace | null>(null);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Bumping `version` reloads the data; the effect ignores stale responses.
  const [version, setVersion] = useState(0);
  const refresh = () => setVersion((v) => v + 1);

  useEffect(() => {
    let active = true;
    Promise.all([api.users(), api.memories(user), api.trace(user)])
      .then(([userList, memoryList, lastTrace]) => {
        if (!active) return;
        setUsers(userList);
        setMemories(memoryList);
        setTrace(lastTrace);
        setError(null);
      })
      .catch(() => {
        if (active) setError("Couldn't reach the backend. Check that it's running on port 8000.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user, version]);

  const userIds = Array.from(new Set([...DEFAULT_USERS, ...users.map((u) => u.user_id)]));
  const countFor = (id: string) => users.find((u) => u.user_id === id)?.count ?? 0;

  return (
    <div className="flex min-h-screen flex-col">
      <AppHeader title="Memory console" link={{ href: "/chat", label: "← Chat" }}>
        <span className="rounded-md bg-brand-soft px-2 py-0.5 text-xs text-brand-strong">
          Local demo · no sign-in
        </span>
      </AppHeader>

      <main className="grid flex-1 grid-cols-1 gap-6 p-6 xl:grid-cols-[180px_minmax(0,1fr)_320px]">
        <nav aria-label="Users" className="space-y-1">
          <h2 className="mb-2 px-2 text-xs uppercase tracking-wider text-muted-foreground">Users</h2>
          {userIds.map((id) => (
            <button
              key={id}
              onClick={() => setUser(id)}
              aria-current={id === user}
              className={`flex w-full items-center justify-between rounded-md px-2 py-1.5 text-sm ${
                id === user ? "bg-brand-soft text-brand-strong" : "hover:bg-secondary"
              }`}
            >
              {id}
              <span className="text-xs text-muted-foreground">{countFor(id)}</span>
            </button>
          ))}
          <p className="px-2 pt-3 text-xs text-muted-foreground">
            Each user only ever sees their own memories.
          </p>
        </nav>

        <div className="space-y-3">
          {error && <p className="text-sm text-destructive">{error}</p>}
          {notice && <p className="text-sm text-muted-foreground">{notice}</p>}
          <MemoryTable
            user={user}
            memories={memories}
            loading={loading}
            onUpdate={async (id, text, importance) => {
              await api.updateMemory(id, text, importance);
              setNotice("Memory updated");
              refresh();
            }}
            onDelete={async (id) => {
              await api.deleteMemory(id);
              setNotice("Memory deleted");
              refresh();
            }}
            onPrune={async () => {
              const { deleted } = await api.prune(user);
              setNotice(
                `Deleted ${deleted} ${deleted === 1 ? "memory" : "memories"} older than 30 days with importance 2 or less`,
              );
              refresh();
            }}
          />
        </div>

        <TracePanel trace={trace} />
      </main>
    </div>
  );
}
