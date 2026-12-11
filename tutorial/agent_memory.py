"""A command-line chatbot that remembers each user between sessions.

How it works, in plain words:

- A large language model (LLM) writes the chatbot's replies. This script uses
  Groq. An LLM keeps nothing between requests, so on its own it
  forgets everything when the program stops.
- To give the chatbot a memory, the script saves short facts about the user in
  an Astra DB collection. A collection is a group of JSON documents, similar
  to a table.
- Before each reply, the script searches the collection for the facts that
  are closest in meaning to the user's message and adds them to the
  instructions it sends to the LLM.

Run it with:
    python agent_memory.py --user alice
Commands while chatting: /memories, /forget-old, /quit
"""

# tag::imports-and-settings[]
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
# end::imports-and-settings[]


# tag::get-collection[]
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
# end::get-collection[]


# tag::extract[]
# Step 3: Ask the LLM to find facts worth keeping in the user's message.
def extract_memories(llm, message):
    response = llm.chat.completions.create(
        model=CHAT_MODEL,
        messages=[{"role": "user", "content": EXTRACTION_PROMPT + message}],
        response_format={"type": "json_object"},  # Return only JSON.
    )
    try:
        items = json.loads(response.choices[0].message.content)["memories"]
    except (json.JSONDecodeError, KeyError, TypeError):
        return []
    return [item for item in items if isinstance(item, dict) and item.get("text")]
# end::extract[]


# tag::find-replaced[]
# Step 6: Ask the LLM whether the new fact replaces one of the candidates.
def find_replaced_memory(llm, new_text, candidates):
    numbered = "\n".join(f"{i}. {c['text']}" for i, c in enumerate(candidates))
    prompt = (
        "Saved facts about a user:\n"
        f"{numbered}\n\n"
        f"New fact: {new_text}\n\n"
        "Does the new fact repeat, update or contradict one of the saved facts? "
        'Return JSON {"index": N} with the number of that fact, or {"index": -1} if it is a new topic.'
    )
    response = llm.chat.completions.create(
        model=CHAT_MODEL,
        messages=[{"role": "user", "content": prompt}],
        response_format={"type": "json_object"},
    )
    try:
        index = int(json.loads(response.choices[0].message.content)["index"])
    except (json.JSONDecodeError, KeyError, TypeError, ValueError):
        return None
    return candidates[index] if 0 <= index < len(candidates) else None
# end::find-replaced[]


# tag::save[]
# Steps 3 and 6: Save a memory, or replace a memory about the same thing.
def save_memory(collection, llm, user_id, memory):
    text = memory["text"]
    # Vector search finds memories with a similar meaning. Similar is not the
    # same: "The user is vegetarian" and "The user likes hiking" score close,
    # so the search only makes a short list and the LLM makes the decision.
    candidates = [
        doc
        for doc in collection.find(
            {"user_id": user_id},  # Only look at this user's memories.
            sort={"$vectorize": text},
            limit=3,
            projection={"text": 1, "created_at": 1},
            include_similarity=True,
        )
        if doc["$similarity"] >= CANDIDATE_THRESHOLD
    ]
    closest = find_replaced_memory(llm, text, candidates) if candidates else None
    document = {
        "user_id": user_id,
        "memory_type": memory.get("memory_type", "fact"),
        "text": text,
        "$vectorize": text,
        "importance": int(memory.get("importance", 3)),
        "updated_at": now_utc(),
    }
    if closest:
        document["created_at"] = closest["created_at"]
        collection.find_one_and_replace({"_id": closest["_id"]}, document)
        return f"updated: {closest['text']} -> {text}"
    document["created_at"] = now_utc()
    collection.insert_one(document)
    return f"saved: {text}"
# end::save[]


# tag::recall[]
# Steps 4 and 7: Find the memories that best match the message.
def recall_memories(collection, user_id, message):
    results = collection.find(
        {"user_id": user_id},  # Step 8: never search other users' memories.
        sort={"$vectorize": message},
        limit=MEMORIES_PER_TURN * 2,
        projection={"text": 1, "importance": 1, "updated_at": 1},
        include_similarity=True,
    )

    # Re-rank: meaning matters most, but recent and important memories get a boost.
    def score(memory):
        updated = memory["updated_at"].to_datetime(tz=dt.timezone.utc)
        age_days = (now_utc() - updated).total_seconds() / 86400
        recency = math.exp(-age_days / 30)
        importance = memory.get("importance", 3) / 5
        return 0.7 * memory["$similarity"] + 0.2 * recency + 0.1 * importance

    ranked = sorted(results, key=score, reverse=True)
    return [memory["text"] for memory in ranked[:MEMORIES_PER_TURN]]
# end::recall[]


# tag::forget[]
# Step 7: Delete old memories of low importance.
def forget_old_memories(collection, user_id):
    cutoff = now_utc() - dt.timedelta(days=OLD_MEMORY_DAYS)
    result = collection.delete_many(
        {"user_id": user_id, "updated_at": {"$lt": cutoff}, "importance": {"$lte": LOW_IMPORTANCE}}
    )
    return result.deleted_count
# end::forget[]


def build_instructions(memories):
    instructions = "You are a friendly assistant. Keep replies short."
    if memories:
        facts = "\n".join(f"- {text}" for text in memories)
        instructions += f"\n\nWhat you know about this user from earlier conversations:\n{facts}"
    return instructions


def chat(user_id):
    load_dotenv()
    collection = get_memory_collection()
    llm = Groq(api_key=os.environ["GROQ_API_KEY"])
    history = []  # Short-term memory: this session's conversation only.

    print(f"Chatting as '{user_id}'. Type /quit to stop.")
    while True:
        try:
            message = input("You: ").strip()
        except EOFError:
            break
        if not message:
            continue
        if message == "/quit":
            break
        if message == "/memories":
            for doc in collection.find({"user_id": user_id}, projection={"text": 1}):
                print("  -", doc["text"])
            continue
        if message == "/forget-old":
            print(f"  Deleted {forget_old_memories(collection, user_id)} old memories.")
            continue

        memories = recall_memories(collection, user_id, message)
        history.append({"role": "user", "content": message})
        response = llm.chat.completions.create(
            model=CHAT_MODEL,
            messages=[{"role": "system", "content": build_instructions(memories)}] + history,
        )
        reply = response.choices[0].message.content.strip()
        history.append({"role": "assistant", "content": reply})
        print(f"Bot: {reply}")

        for memory in extract_memories(llm, message):
            print(f"  [memory {save_memory(collection, llm, user_id, memory)}]")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="A chatbot with long-term memory.")
    parser.add_argument("--user", required=True, help="An ID for the person chatting.")
    chat(parser.parse_args().user)
