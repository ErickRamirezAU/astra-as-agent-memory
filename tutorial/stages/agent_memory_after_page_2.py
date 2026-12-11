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


# tag::save-simple[]
# Step 3: Save a memory as a new document.
def save_memory(collection, llm, user_id, memory):
    text = memory["text"]
    collection.insert_one(
        {
            "user_id": user_id,
            "memory_type": memory.get("memory_type", "fact"),
            "text": text,
            "$vectorize": text,
            "importance": int(memory.get("importance", 3)),
            "created_at": now_utc(),
            "updated_at": now_utc(),
        }
    )
    return f"saved: {text}"
# end::save-simple[]


# tag::recall-simple[]
# Step 4: Find the memories that best match the message.
def recall_memories(collection, user_id, message):
    results = collection.find(
        {"user_id": user_id},  # Only search this user's memories.
        sort={"$vectorize": message},
        limit=MEMORIES_PER_TURN,
        projection={"text": 1},
    )
    return [memory["text"] for memory in results]
# end::recall-simple[]


# tag::chat-loop[]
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
# end::chat-loop[]
