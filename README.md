# Astra DB as agent memory

Your chatbot forgets users between sessions. Give it long-term memory with Astra DB.

![A user tells the chatbot a fact in one session. In a new session, the chatbot uses that fact in its reply. The memory console then shows the stored memories and the retrieval trace.](images/demo.gif)

## The problem

An LLM does not remember anything between requests. Your app sends the chat history with each message, and when the session ends, the history is gone. The next time the user comes back, the chatbot does not know their name, their preferences or what they told it last week.

Sending all old chats with each message does not solve the problem. The prompt gets longer and more expensive, and it soon goes past the context window of the model.

This repository shows a different solution. The app extracts the facts in each message and stores them in Astra DB. Before each reply, it finds the facts that are related to the new message and adds them to the prompt. When a fact changes, the app updates the memory. It does not add a duplicate.

For full disclosure, I am an Apache Cassandra® committer and a Developer Advocate at DataStax, now an IBM company.

## What you get

| Part | Description |
| --- | --- |
| [Reference app](app/) | A Next.js and FastAPI app with a chat page and a memory console |
| [Tutorial](tutorial/) | 4 pages that build the memory layer step by step in Python, with the code for each step |
| [Concepts](docs/concepts.md) | The types of agent memory, and how agent memory is different from RAG |
| [Inside the app](docs/inside-the-app.md) | How the app wraps the tutorial code, and how the retrieval trace works |

The chat page remembers each user between sessions. Each reply shows how many memories the app saved and recalled.

![The chat page in a new session. The user asks where to eat dinner, and the chatbot suggests vegetarian restaurants in Melbourne from 2 recalled memories.](images/chat.png)

The memory console shows the stored memories for each user. You can edit, delete and prune them. The retrieval trace shows which memories the last message found, and their scores.

![The memory console. A table shows 2 memories for the demo user, and the retrieval trace shows the 2 recalled memories with their similarity scores.](images/console.png)

## Quickstart

You need:

- An [Astra DB Serverless](https://astra.datastax.com) database, its API endpoint and an application token
- A [Groq](https://console.groq.com) API key. The free tier is sufficient.
- Docker

1. Clone the repository:

   ```bash
   git clone https://github.com/ErickRamirezAU/astra-as-agent-memory.git
   cd astra-as-agent-memory/app
   ```

2. Copy the example environment file:

   ```bash
   cp .env.example .env
   ```

3. In `.env`, set `ASTRA_DB_API_ENDPOINT`, `ASTRA_DB_APPLICATION_TOKEN` and `GROQ_API_KEY`.

4. Start the app:

   ```bash
   docker compose up --build
   ```

5. Open http://localhost:3000/chat.

To run the app without Docker, see the [app README](app/README.md).

> **Important:** The app has no sign-in. All users who can open it can read and change all memories. Do not deploy the app to the internet as it is.

## How it works

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/agent-memory-flow-dark.svg">
  <img alt="For each message, the backend reads related memories from Astra DB, gets a reply from the LLM, and writes new facts to the collection." src="images/agent-memory-flow-light.svg">
</picture>

For each message, the backend does these steps:

1. **Read.** It finds the memories that are related to the message. Astra DB does a vector search on the `agent_memory` collection. Astra DB makes the embeddings with its built-in NVIDIA model, so you do not need an embedding API key.
2. **Reply.** It adds the memories to the prompt and sends the prompt to the LLM on Groq.
3. **Write.** It asks the LLM to extract the facts in the message that are worth keeping. Then it saves each fact.
4. **Update.** Before it saves a fact, it finds similar memories. If the LLM decides that the new fact replaces an old one, the backend updates the old memory.
5. **Prune.** It deletes old memories that have low importance, so the memory stays small.

Each user has their own memories. Each memory has a user ID, and every query filters on it.

## Build it yourself

The tutorial builds the same memory layer as a Python script, without the app.

| Page | What you learn |
| --- | --- |
| [1. Set up](tutorial/01-setup.md) | Make a chatbot without memory, and make the memory collection |
| [2. Save and find memories](tutorial/02-save-and-find.md) | Extract facts, save them, find related memories and test memory across sessions |
| [3. Update and prune memories](tutorial/03-update-and-prune.md) | Replace facts that change, and delete old memories of low importance |
| [4. Isolate users](tutorial/04-isolate-users.md) | Keep the memories of each user separate, and clean up |

## Stack

| Layer | Technology |
| --- | --- |
| Database | Astra DB Serverless, Data API collection, `astrapy` |
| Embeddings | Astra DB vectorize, `nvidia/nv-embedqa-e5-v5` |
| LLM | Groq, `openai/gpt-oss-120b` |
| Backend | Python, FastAPI |
| Front end | Next.js, Tailwind CSS, shadcn/ui |

## Contributing

- To report a security issue, see the [security policy](.github/SECURITY.md).

## Topics

[![astra-db](https://img.shields.io/badge/topic-astra--db-blue)](https://github.com/topics/astra-db)
[![agent-memory](https://img.shields.io/badge/topic-agent--memory-blue)](https://github.com/topics/agent-memory)
[![vector-search](https://img.shields.io/badge/topic-vector--search-blue)](https://github.com/topics/vector-search)
[![python](https://img.shields.io/badge/topic-python-blue)](https://github.com/topics/python)
[![astrapy](https://img.shields.io/badge/topic-astrapy-blue)](https://github.com/topics/astrapy)
[![llm](https://img.shields.io/badge/topic-llm-blue)](https://github.com/topics/llm)

## License

[MIT](LICENSE)

---

*Apache Cassandra, Cassandra, Apache, the Apache logo, and the Apache Cassandra project logo are either registered trademarks or trademarks of The Apache Software Foundation in the United States and other countries.*
