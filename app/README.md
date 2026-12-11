# Agent memory reference app

A web version of the tutorial's chatbot. It has two pages:

| Page | What it shows |
| --- | --- |
| `/chat` | A chatbot that remembers each user between sessions. Each reply says how many memories it saved and recalled. |
| `/admin` | A memory console: the stored memories for each user, with edit, delete and prune, and a retrieval trace that shows which memories the last message found and the instructions sent to the LLM. |

> **Local demo only.** The app has no sign-in. Anyone who can open it can read and change every user's memories. Don't deploy it to the internet as it is.

## How it fits together

| Part | Folder | What it does |
| --- | --- | --- |
| Backend | `backend/` | FastAPI. `agent_memory.py` is the tutorial's script, unchanged. `server.py` wraps its functions in HTTP endpoints. |
| Front end | `frontend/` | Next.js, Tailwind and shadcn/ui. It calls the backend from the browser. |
| Database | Astra DB | The `agent_memory` collection. Astra DB creates the embeddings with its built-in NVIDIA model. |
| LLM | Groq | `openai/gpt-oss-120b` writes replies, finds facts to save and decides when a fact replaces an older one. |

## Before you begin

- An Astra DB Serverless database, its API endpoint and an application token
- A Groq API key
- Python 3.11 or later and Node.js 20 or later, or Docker

Copy `.env.example` to `.env` in this folder and fill in your values.

## Run with Docker

```bash
docker compose up --build
```

Open http://localhost:3000.

## Run without Docker

Start the backend:

```bash
cd backend
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
.venv/bin/uvicorn server:app --reload --port 8000
```

In a second terminal, start the front end:

```bash
cd frontend
npm install
npm run dev
```

Open http://localhost:3000.

## Try it

1. On `/chat`, choose **Tell it a fact** and send one of the suggestions.
2. Choose another user, then switch back. The session history is gone, but the bot still knows the fact.
3. Choose **Change a fact**. The old memory is replaced, not duplicated.
4. Open `/admin` to see the memories, their importance and the retrieval trace for the last message.

## Credits

The chat input and the memory table are adapted from these 21st.dev components:

- [AI Assistant Interface](https://21st.dev/@rafa-porto/components/ai-assistant-interface) by rafa-porto
- [Users List Datatable](https://21st.dev/@shadcnstore/components/datatable-1) by shadcnstore
