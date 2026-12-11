# Agent memory concepts

Agent memory is the information an LLM app saves outside the model and feeds back into later requests. This page covers why you need it, the types of memory, the loop that keeps it useful, and how it differs from RAG. If you'd rather build first, jump to the [tutorial](../tutorial/).

## Why the chat history isn't enough

LLMs are stateless. Each request starts from nothing, so a chatbot only seems to remember a conversation because it resends the whole history with every message. That approach has three limits:

- **It ends with the session.** When the user closes the app, the history is gone, and the next session starts from scratch.
- **It outgrows the context window.** A long conversation eventually doesn't fit in one request.
- **It gets slower and more expensive.** You pay for every token the model reads, and models can lose track of details buried in a very long prompt.

Agent memory fixes this by keeping a short list of facts in a database. Before each reply, the app finds the few facts that relate to the new message and adds only those to the prompt. The prompt stays small, and the facts survive between sessions.

## Types of memory

Most apps combine more than one type:

| Type | What it holds | Example |
| --- | --- | --- |
| Short-term | The current conversation, kept in the prompt and dropped when the session ends | The last few messages |
| Long-term facts | Facts and preferences about a user or a task | "The user lives in Melbourne." |
| Events | Things that happened in earlier sessions, and their outcomes | "The user asked for help with a Python error on 3 March." |
| Procedures | Instructions on how the agent should do a task | "Always ask for the order number before you look up an order." |

This repository implements short-term memory (the session history) and long-term facts. The extraction prompt also tags each memory as a `fact`, `preference` or `event`.

## The memory loop

An app with agent memory runs three tasks over and over:

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/agent-memory-loop-dark.svg">
  <img alt="Agent memory is a loop: write facts from messages, read related facts into the prompt, and maintain the facts by updating or deleting them." src="../images/agent-memory-loop-light.svg">
</picture>

- **Write.** After each message, an LLM extracts the facts worth keeping, and the app saves them. Saving whole messages instead would fill the memory with small talk.
- **Read.** Before each reply, the app runs a vector search for the facts that relate to the message and puts them in the system prompt.
- **Maintain.** The app replaces facts that change, such as a new city, and deletes facts that are old and unimportant.

Most memory bugs live in the maintain step. Without it, the memory fills up with contradictions and stale facts.

## Finding memories by meaning

A keyword search can't connect "What can I cook tonight?" to "The user is vegetarian", because they share no words. A vector search can, because it compares embeddings, which represent meaning.

Note that similar isn't the same as equal. In testing, "The user lives in Melbourne" scored 0.82 against "The user lives in Sydney", which is the same topic. Meanwhile, "The user likes hiking" scored 0.77 against "The user is vegetarian", which isn't. With scores that close, no single threshold can tell an update from a new fact. This repository uses the similarity score to find a short list of candidates, then asks the LLM to decide. [Page 3 of the tutorial](../tutorial/03-update-and-prune.md) covers this in detail.

## Agent memory and RAG

Agent memory uses the same mechanics as retrieval-augmented generation (RAG): store text, find related text with a vector search, and add it to the prompt. The data behaves very differently, though:

| | RAG | Agent memory |
| --- | --- | --- |
| Where the data comes from | Documents you load ahead of time, such as product manuals | Facts the app extracts from conversations as it runs |
| How often it changes | Rarely | Constantly: inserts, updates and deletes on every message |
| Who can see it | Usually all users share it | Each user must see only their own memories |

That last row is why every query in this repository filters on `user_id`.

## Why Astra DB fits

Agent memory needs a few specific things from its database, and Astra DB Serverless covers them:

- **Vector search with filters.** A filter on `user_id` limits each search to one user's memories.
- **Server-side embeddings.** With vectorize, Astra DB embeds text when you insert or search, so the app doesn't call a separate embedding API.
- **Schemaless documents.** A collection stores JSON, so each memory can carry fields such as `memory_type`, `importance` and `updated_at` without a migration.
- **Targeted updates and deletes.** You can replace one memory by ID, or delete every memory that matches a filter, such as old and unimportant ones.

There is no automatic expiry for documents in a collection, so pruning is up to the app, for example as a scheduled job.

## Next steps

- Build the memory layer step by step in the [tutorial](../tutorial/).
- See how the app wraps it in [Inside the app](inside-the-app.md).
