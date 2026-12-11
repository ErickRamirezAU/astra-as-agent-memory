# Tutorial: build a memory layer for a chatbot

In this tutorial, we'll build a command-line chatbot that remembers each user between sessions. It's the same memory layer that runs inside the [reference app](../app/), without the web front end, so you can see every moving part.

By the end, you'll have one Python script, [`agent_memory.py`](agent_memory.py), that does five things for each message:

1. **Reads** the memories that are related to the message, with a vector search in Astra DB.
2. **Replies** with an LLM on Groq, with those memories in the system prompt.
3. **Writes** the new facts that the LLM extracts from the message.
4. **Updates** a memory when a fact changes, instead of saving a duplicate.
5. **Prunes** old memories of low importance.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/agent-memory-flow-dark.svg">
  <img alt="For each message, the backend reads related memories from Astra DB, gets a reply from the LLM, and writes new facts to the collection." src="../images/agent-memory-flow-light.svg">
</picture>

The tutorial assumes you've built an LLM app before, so it doesn't explain prompts, API keys or embeddings. If you'd like a refresher on the ideas behind agent memory, read [Concepts](../docs/concepts.md) first.

## Pages

| Page | What you'll do | Time |
| --- | --- | --- |
| [1. Set up](01-setup.md) | Run a chatbot without memory to see the problem, then create the memory collection | 10 min |
| [2. Save and find memories](02-save-and-find.md) | Extract facts, save them, recall them and test memory across sessions | 15 min |
| [3. Update and prune memories](03-update-and-prune.md) | Replace facts that change, rank memories by recency and importance, and delete stale ones | 15 min |
| [4. Isolate users](04-isolate-users.md) | Check that each user only sees their own memories, then clean up | 5 min |

The times are my estimates for a reader who has Python set up already.

## Files in this folder

| File | What it is |
| --- | --- |
| [`chatbot_no_memory.py`](chatbot_no_memory.py) | The chatbot from page 1, with short-term memory only |
| [`agent_memory.py`](agent_memory.py) | The finished script, as it stands at the end of page 4. The app's backend uses an identical copy. |
| [`stages/agent_memory_after_page_2.py`](stages/agent_memory_after_page_2.py) | The script as it stands at the end of page 2, before updates and pruning |
| [`cleanup.py`](cleanup.py) | Deletes the `agent_memory` collection |
| [`requirements.txt`](requirements.txt) | The Python packages |
| [`.env.example`](.env.example) | A template for your credentials |

As a side note, the scripts contain comment lines such as `# tag::save[]`. They mark the snippets that the pages quote, and Python ignores them.

## Before you begin

You will need:

- An [Astra DB Serverless](https://astra.datastax.com) database, its API endpoint and an application token with the **Database Administrator** role
- A [Groq](https://console.groq.com/keys) API key. The free tier is enough and doesn't need a payment method.
- Python 3.10 or later

You don't need an embedding API key. Astra DB creates the embeddings for you with its built-in NVIDIA model.

When you're ready, start with [page 1](01-setup.md).
