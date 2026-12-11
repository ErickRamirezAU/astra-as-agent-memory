"use client";

// Adapted from "AI Assistant Interface" by rafa-porto on 21st.dev:
// https://21st.dev/@rafa-porto/components/ai-assistant-interface
// Kept: the input card, the three suggestion categories and their animation.
// Changed: suggestions demonstrate memory, a message list and memory activity
// line were added, and the search, research, mic and upload controls were removed.

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowUp, BrainCircuit, History, MessageSquarePlus, RefreshCw } from "lucide-react";

import { MarkdownReply } from "@/components/markdown-reply";
import { api, type Trace } from "@/lib/api";

type Message = { role: "user" | "assistant"; content: string; trace?: Trace };

const SUGGESTIONS = {
  tell: {
    label: "Tell it a fact",
    icon: MessageSquarePlus,
    items: [
      "I live in Melbourne and I'm vegetarian.",
      "I'm learning Python so I can build AI agents.",
      "My dog is called Max.",
    ],
  },
  recall: {
    label: "Ask it to recall",
    icon: History,
    items: [
      "Where should I eat dinner tonight?",
      "What do you know about me?",
      "Suggest a weekend project for me.",
    ],
  },
  change: {
    label: "Change a fact",
    icon: RefreshCw,
    items: [
      "I've moved to Sydney.",
      "I eat fish now, so I'm pescatarian.",
      "I've switched from Python to TypeScript.",
    ],
  },
} as const;

type Category = keyof typeof SUGGESTIONS;

function activity(trace: Trace) {
  const saved = trace.actions.length;
  const recalled = trace.recalled.length;
  return `${saved} ${saved === 1 ? "memory" : "memories"} saved or updated · ${recalled} recalled`;
}

export function ChatInterface({ user }: { user: string }) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [category, setCategory] = useState<Category | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const endRef = useRef<HTMLDivElement>(null);

  // The chat page remounts this component for each user (key={user}), so a new
  // user starts with an empty session. Clear the server's session history too.
  useEffect(() => {
    api.resetSession(user).catch(() => {});
  }, [user]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, sending]);

  const send = async () => {
    const text = input.trim();
    if (!text || sending) return;
    setInput("");
    setError(null);
    setCategory(null);
    setMessages((prev) => [...prev, { role: "user", content: text }]);
    setSending(true);
    try {
      const { reply, trace } = await api.chat(user, text);
      setMessages((prev) => [...prev, { role: "assistant", content: reply, trace }]);
    } catch {
      setError("Couldn't reach the backend. Check that it's running on port 8000.");
    } finally {
      setSending(false);
      inputRef.current?.focus();
    }
  };

  const pick = (text: string) => {
    setInput(text);
    setCategory(null);
    inputRef.current?.focus();
  };

  const empty = messages.length === 0;

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col px-6 py-8">
      {empty ? (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3 }}
          className="mb-8 mt-12 flex flex-col items-center text-center"
        >
          <span className="mb-6 flex size-16 items-center justify-center rounded-2xl bg-brand-soft text-brand">
            <BrainCircuit className="size-8" aria-hidden />
          </span>
          <h1 className="mb-2 text-3xl font-medium">A chatbot that remembers you</h1>
          <p className="max-w-md text-muted-foreground">
            Tell it something about yourself, then ask about it later, even in a new session.
          </p>
        </motion.div>
      ) : (
        <div className="flex flex-1 flex-col gap-4 pb-6" aria-live="polite">
          {messages.map((message, index) =>
            message.role === "user" ? (
              <div
                key={index}
                className="max-w-[80%] self-end rounded-2xl bg-secondary px-4 py-2.5"
              >
                {message.content}
              </div>
            ) : (
              <div key={index} className="max-w-[85%] self-start">
                <div className="rounded-2xl border px-4 py-2.5">
                  <MarkdownReply content={message.content} />
                </div>
                {message.trace && (
                  <p className="mt-1.5 flex items-center gap-1.5 px-1 text-xs text-muted-foreground">
                    <BrainCircuit className="size-3.5 text-brand" aria-hidden />
                    {activity(message.trace)}
                  </p>
                )}
              </div>
            ),
          )}
          {sending && (
            <div className="self-start rounded-2xl border px-4 py-2.5 text-muted-foreground">
              Thinking…
            </div>
          )}
          <div ref={endRef} />
        </div>
      )}

      <div className="sticky bottom-4 w-full">
        <div className="overflow-hidden rounded-xl border bg-card shadow-sm focus-within:border-brand">
          <textarea
            ref={inputRef}
            rows={2}
            placeholder="Tell me something about yourself"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                send();
              }
            }}
            aria-label="Message"
            className="block w-full resize-none bg-transparent px-4 pt-4 text-base outline-none placeholder:text-muted-foreground"
          />
          <div className="flex items-center justify-between px-4 py-3">
            <span className="text-xs text-muted-foreground">
              Enter to send · Shift+Enter for a new line
            </span>
            <button
              onClick={send}
              aria-label="Send message"
              className={`flex size-8 items-center justify-center rounded-full transition-colors ${
                input.trim() && !sending
                  ? "bg-brand text-white hover:bg-brand-strong"
                  : "bg-secondary text-muted-foreground"
              }`}
            >
              <ArrowUp className="size-4" />
            </button>
          </div>
        </div>
        {error && <p className="mt-2 text-sm text-destructive">{error}</p>}
      </div>

      {empty && (
        <>
          <div className="mt-4 grid w-full grid-cols-1 gap-3 sm:grid-cols-3">
            {(Object.keys(SUGGESTIONS) as Category[]).map((key) => {
              const { label, icon: Icon } = SUGGESTIONS[key];
              const active = category === key;
              return (
                <button
                  key={key}
                  onClick={() => setCategory(active ? null : key)}
                  aria-expanded={active}
                  className={`flex flex-col items-center gap-2 rounded-xl border p-4 transition-colors ${
                    active ? "border-brand bg-brand-soft" : "hover:border-foreground/20"
                  }`}
                >
                  <Icon className={`size-5 ${active ? "text-brand" : "text-muted-foreground"}`} />
                  <span className="text-sm font-medium">{label}</span>
                </button>
              );
            })}
          </div>
          <AnimatePresence>
            {category && (
              <motion.ul
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                className="mt-3 w-full divide-y overflow-hidden rounded-xl border"
              >
                {SUGGESTIONS[category].items.map((item) => (
                  <li key={item}>
                    <button
                      onClick={() => pick(item)}
                      className="w-full px-4 py-3 text-left text-sm hover:bg-secondary"
                    >
                      {item}
                    </button>
                  </li>
                ))}
              </motion.ul>
            )}
          </AnimatePresence>
        </>
      )}
    </div>
  );
}
