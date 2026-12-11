// Calls to the FastAPI backend in app/backend. See server.py for each endpoint.
export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

export type RecalledMemory = { text: string; similarity: number; score: number };
export type ExtractedMemory = { text: string; memory_type?: string; importance?: number };
export type Trace = {
  message: string;
  recalled: RecalledMemory[];
  extracted: ExtractedMemory[];
  actions: string[];
  prompt: string;
  at: string;
};
export type Memory = {
  id: string;
  text: string;
  memory_type: string;
  importance: number;
  created_at: string | null;
  updated_at: string | null;
};
export type UserSummary = { user_id: string; count: number };

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", ...init?.headers },
  });
  if (!response.ok) {
    const detail = await response.text();
    throw new Error(detail || `Request failed with status ${response.status}`);
  }
  return response.json() as Promise<T>;
}

export const api = {
  chat: (user_id: string, message: string) =>
    call<{ reply: string; trace: Trace }>("/api/chat", {
      method: "POST",
      body: JSON.stringify({ user_id, message }),
    }),
  resetSession: (user_id: string) =>
    call(`/api/session/${encodeURIComponent(user_id)}/reset`, { method: "POST" }),
  users: () => call<UserSummary[]>("/api/users"),
  memories: (user_id: string) =>
    call<Memory[]>(`/api/memories?user_id=${encodeURIComponent(user_id)}`),
  updateMemory: (id: string, text: string, importance: number) =>
    call<Memory>(`/api/memories/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ text, importance }),
    }),
  deleteMemory: (id: string) => call(`/api/memories/${id}`, { method: "DELETE" }),
  prune: (user_id: string) =>
    call<{ deleted: number }>(`/api/prune/${encodeURIComponent(user_id)}`, { method: "POST" }),
  trace: (user_id: string) => call<Trace | null>(`/api/trace/${encodeURIComponent(user_id)}`),
};
