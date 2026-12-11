"use client";

import { Card, CardContent, CardHeader } from "@/components/ui/card";
import type { Trace } from "@/lib/api";

// Shows what happened on the user's last message: which memories the vector
// search found, what the LLM extracted, and the instructions sent to Groq.
export function TracePanel({ trace }: { trace: Trace | null }) {
  return (
    <Card className="gap-0">
      <CardHeader className="border-b pb-4">
        <h2 className="text-base font-medium">Retrieval trace</h2>
        <p className="text-sm text-muted-foreground">The last message in this session</p>
      </CardHeader>
      <CardContent className="space-y-5 pt-4 text-sm">
        {!trace ? (
          <p className="text-muted-foreground">
            Send a message on the chat page to see how memories are found and saved.
          </p>
        ) : (
          <>
            <section>
              <h3 className="mb-1 text-xs uppercase tracking-wider text-muted-foreground">Message</h3>
              <p>&ldquo;{trace.message}&rdquo;</p>
            </section>
            <section>
              <h3 className="mb-2 text-xs uppercase tracking-wider text-muted-foreground">
                Recalled ({trace.recalled.length})
              </h3>
              {trace.recalled.length === 0 ? (
                <p className="text-muted-foreground">No memories yet for this user.</p>
              ) : (
                <ul className="space-y-2">
                  {trace.recalled.map((m) => (
                    <li key={m.text}>
                      <div className="flex items-center gap-2">
                        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-secondary">
                          <div
                            className="h-full rounded-full bg-brand"
                            style={{ width: `${Math.round(m.similarity * 100)}%` }}
                          />
                        </div>
                        <span className="w-10 text-right font-mono text-xs">{m.similarity.toFixed(2)}</span>
                      </div>
                      <p className="mt-0.5">{m.text}</p>
                    </li>
                  ))}
                </ul>
              )}
              <p className="mt-2 text-xs text-muted-foreground">
                Bar = similarity. Order = similarity, recency and importance combined.
              </p>
            </section>
            <section>
              <h3 className="mb-1 text-xs uppercase tracking-wider text-muted-foreground">Saved</h3>
              {trace.actions.length === 0 ? (
                <p className="text-muted-foreground">No new facts in this message.</p>
              ) : (
                <ul className="list-disc space-y-1 pl-4">
                  {trace.actions.map((action) => (
                    <li key={action}>{action}</li>
                  ))}
                </ul>
              )}
            </section>
            <details>
              <summary className="cursor-pointer text-xs uppercase tracking-wider text-muted-foreground">
                Instructions sent to Groq
              </summary>
              <pre className="mt-2 overflow-x-auto rounded-md bg-secondary p-3 font-mono text-xs whitespace-pre-wrap">
                {trace.prompt}
              </pre>
            </details>
          </>
        )}
      </CardContent>
    </Card>
  );
}
