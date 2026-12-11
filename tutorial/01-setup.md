# 1. Set up

On this page, we'll set up the project, see what a chatbot without long-term memory forgets, and create the collection that will hold the memories.

[Tutorial overview](README.md) · Next: [2. Save and find memories](02-save-and-find.md)

## Set up the project

1. Clone the repository and go to this folder:

   ```bash
   git clone https://github.com/ErickRamirezAU/astra-as-agent-memory.git
   cd astra-as-agent-memory/tutorial
   ```

2. Create a virtual environment and install the packages:

   ```bash
   python3 -m venv .venv
   source .venv/bin/activate
   pip install -r requirements.txt
   ```

   The script needs three packages. `astrapy` is the Python client for the Astra DB Data API, `groq` calls the LLM, and `python-dotenv` loads your credentials from a file.

3. Copy the credentials template:

   ```bash
   cp .env.example .env
   ```

4. In `.env`, set `ASTRA_DB_API_ENDPOINT`, `ASTRA_DB_APPLICATION_TOKEN` and `GROQ_API_KEY`.

   > **Warning:** `.env` holds secrets. The repository's `.gitignore` already excludes it, so keep it that way.

The folder already contains the finished scripts. I recommend that you follow along in a new file, for example `my_agent_memory.py`, so you build the script one function at a time. If you'd rather read than type, each snippet on these pages matches the finished [`agent_memory.py`](agent_memory.py).

## See the problem: a chatbot without memory

Let's start with the problem that we're solving. [`chatbot_no_memory.py`](chatbot_no_memory.py) is a minimal chatbot. It keeps the conversation in a `history` list and sends the whole list with each message:

```python
"""A command-line chatbot with no long-term memory."""

import os

from dotenv import load_dotenv
from groq import Groq

load_dotenv()
llm = Groq(api_key=os.environ["GROQ_API_KEY"])
history = []  # Short-term memory: this conversation only.

print("Type /quit to stop.")
while True:
    try:
        message = input("You: ").strip()
    except EOFError:
        break
    if message == "/quit":
        break
    if not message:
        continue
    history.append({"role": "user", "content": message})
    response = llm.chat.completions.create(
        model="openai/gpt-oss-120b",
        messages=[{"role": "system", "content": "You are a friendly assistant. Keep replies short."}]
        + history,
    )
    reply = response.choices[0].message.content.strip()
    history.append({"role": "assistant", "content": reply})
    print(f"Bot: {reply}")
```

The `history` list is short-term memory. It works for one session, and it disappears when the program stops.

Run it, tell it a fact about yourself, then quit:

```text
$ python chatbot_no_memory.py
Type /quit to stop.
You: Hi! I'm vegetarian and I live in Sydney.
Bot: Hi there! As a vegetarian in Sydney, you've got plenty of great options. ...
You: /quit
```

Now run it again and ask a question that needs that fact:

```text
$ python chatbot_no_memory.py
Type /quit to stop.
You: What should I cook for dinner tonight?
Bot: How about a quick stir-fry? Toss sliced chicken (or tofu), colorful veggies, and garlic-ginger sauce over rice or noodles. ...
```

It suggests chicken, because the new session starts with an empty `history`. You could save the history to disk and send it all back, but the prompt grows with every session, and most of it is small talk. What we want is a short list of facts about the user, stored somewhere we can search. That's the job of the memory collection.

## Create the memory collection

The memories live in an Astra DB collection, which stores JSON documents. Each memory is one document, for example `{"user_id": "alice", "text": "The user is vegetarian"}`.

We'll start the script with its imports and settings. Add this to your file:

```python
import argparse
import datetime as dt
import json
import math
import os

from astrapy import DataAPIClient
from astrapy.info import CollectionDefinition, VectorServiceOptions
from dotenv import load_dotenv
from groq import Groq

# Settings. The candidate threshold is a starting point. Tune it for your data.
COLLECTION_NAME = "agent_memory"
CHAT_MODEL = "openai/gpt-oss-120b"
EMBEDDING_PROVIDER = "nvidia"
EMBEDDING_MODEL = "nvidia/nv-embedqa-e5-v5"
MEMORIES_PER_TURN = 5
CANDIDATE_THRESHOLD = 0.70
OLD_MEMORY_DAYS = 30
LOW_IMPORTANCE = 2

EXTRACTION_PROMPT = """You read one message that a user sent to a chatbot.
Find facts about the user that will still be useful in future conversations,
such as preferences, personal details, or goals.

Rules:
- Write each fact as one short sentence in the third person, for example
  "The user is vegetarian".
- Don't save small talk, questions, or facts about other topics.
- Don't use relative times such as "last week", "yesterday" or "recently",
  because they become wrong later. Write "The user lives in Melbourne", not
  "The user moved to Melbourne last week".
- Don't save two facts that say the same thing. "The user moved to Melbourne"
  and "The user lives in Melbourne" are the same fact; keep only one.
- Return a JSON object with one key, "memories", that holds a list. Each
  item in the list has "text", "memory_type" ("fact", "preference" or
  "event") and "importance" (1 = minor, 5 = very important).
- If there are no useful facts, return {"memories": []}.

Message:
"""

def now_utc():
    return dt.datetime.now(dt.timezone.utc)
```

We'll use each setting on a later page. The `EXTRACTION_PROMPT` comes into play on page 2.

Next, add the function that connects to the database and creates the collection the first time it runs:

```python
# Step 2: Connect to Astra DB and get the memory collection.
def get_memory_collection():
    client = DataAPIClient()
    database = client.get_database(
        os.environ["ASTRA_DB_API_ENDPOINT"],
        token=os.environ["ASTRA_DB_APPLICATION_TOKEN"],
    )
    if COLLECTION_NAME in database.list_collection_names():
        return database.get_collection(COLLECTION_NAME)

    # $vectorize tells Astra DB to create the embedding (a list of numbers that
    # represents the meaning of the text) for you, with the NVIDIA model.
    definition = (
        CollectionDefinition.builder()
        .with_vector_service(
            VectorServiceOptions(provider=EMBEDDING_PROVIDER, model_name=EMBEDDING_MODEL)
        )
        .build()
    )
    return database.create_collection(COLLECTION_NAME, definition=definition)
```

The collection uses [vectorize](https://docs.datastax.com/en/astra-db-serverless/databases/embedding-generation.html), so Astra DB creates the embeddings on the server. That's why the script never calls an embedding API. It writes text to a `$vectorize` field and sorts by text in queries, and Astra DB handles the vectors.

Each memory document has these fields:

| Field | Type | Description |
| --- | --- | --- |
| `user_id` | String | The user that the memory belongs to |
| `memory_type` | String | `fact`, `preference` or `event` |
| `text` | String | The memory, as one short sentence |
| `$vectorize` | String | The same text, which Astra DB embeds |
| `importance` | Number | From 1 (minor) to 5 (very important) |
| `created_at` | Date | When the memory was first saved |
| `updated_at` | Date | When the memory last changed |

The `user_id` field matters more than it looks. Every query on the next pages filters on it, and page 4 shows why.

With the collection ready, let's give the chatbot something to remember. On to [2. Save and find memories](02-save-and-find.md).
