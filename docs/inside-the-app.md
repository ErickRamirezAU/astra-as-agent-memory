# Inside the app

The [reference app](../app/) is a thin web layer around the tutorial's script. This page shows how the pieces connect, what happens on each chat message, and where the retrieval trace in the memory console comes from.

## How it fits together

| Part | Folder | Role |
| --- | --- | --- |
| Front end | `app/frontend/` | Next.js with Tailwind CSS and shadcn/ui. `/chat` is the chat page and `/admin` is the memory console. It calls the backend from the browser. |
| Backend | `app/backend/` | FastAPI. [`server.py`](../app/backend/server.py) exposes HTTP endpoints. [`agent_memory.py`](../app/backend/agent_memory.py) is an identical copy of the [tutorial script](../tutorial/agent_memory.py). |
| Database | Astra DB | The `agent_memory` collection, with embeddings from vectorize |
| LLM | Groq | `openai/gpt-oss-120b` writes replies, extracts facts and decides on updates |

Keeping `agent_memory.py` identical means the tutorial stays the source of truth. `server.py` imports it as `am` and calls its functions, so a change to the memory logic happens in one place.

## What happens on each message

When you send a message on `/chat`, the front end calls `POST /api/chat` with the user ID and the message. The `chat` handler in `server.py` then runs the same read, reply and write steps as the tutorial's chat loop:

1. **Read.** `recall_with_scores` runs the vector search and re-ranking from `am.recall_memories`, but it keeps the similarity and combined score for each memory so the trace can show them.
2. **Reply.** `am.build_instructions` puts the recalled memories in the system prompt, and the handler sends it to Groq with the session history.
3. **Write.** `am.extract_memories` pulls facts out of the message, and `am.save_memory` saves or replaces each one.
4. **Trace.** The handler records what it recalled, extracted and saved, plus the exact system prompt, and returns the trace with the reply.

The chat page shows the reply and a one-line summary from the trace, such as "0 memories saved or updated · 2 recalled".

Note that `recall_with_scores` repeats the ranking formula from `am.recall_memories` instead of calling it, because the tutorial function returns text only. If you change the weights in one, change them in the other too.

## Sessions and short-term memory

The backend keeps each user's session history in a dictionary in memory, just like the `history` list in the tutorial. When you switch user or reload `/chat`, the front end calls `POST /api/session/{user_id}/reset`, which clears that history. That's how the demo starts a new session while long-term memories stay in Astra DB.

Because the history and the last trace live in the server process, both reset when the backend restarts. That's fine for a demo. A production app would keep sessions in a store such as Redis or a database table.

## The memory console

`/admin` reads and changes memories through these endpoints:

| Endpoint | What it does |
| --- | --- |
| `GET /api/users` | Lists the user IDs in the collection, with a memory count for each |
| `GET /api/memories?user_id=` | Lists a user's memories, newest first |
| `PATCH /api/memories/{id}` | Edits a memory's text and importance, and re-embeds the text |
| `DELETE /api/memories/{id}` | Deletes one memory |
| `POST /api/prune/{user_id}` | Runs `am.forget_old_memories` for the user |
| `GET /api/trace/{user_id}` | Returns the trace of the user's last message |

The retrieval trace panel draws from `GET /api/trace`. For each recalled memory, the bar shows the raw similarity, and the order shows the combined score of similarity, recency and importance. That makes the panel a handy place to tune the ranking: change the weights, send the same message again and compare. The collapsed **Instructions sent to Groq** section shows the full system prompt, so you can see exactly what the LLM saw.

## Before you deploy anything like this

The app has no sign-in, so anyone who can open it can read and edit every user's memories. The user ID also comes from a drop-down menu in the browser. In a real app, take the user ID from your authentication layer on the server, never from the request body, and protect the console with an admin role.

To run the app, see the [app README](../app/README.md).
