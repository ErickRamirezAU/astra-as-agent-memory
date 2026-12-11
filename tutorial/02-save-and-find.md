# 2. Save and find memories

On this page, we'll extract facts from each message, save them, recall the related ones before each reply, and test that the chatbot remembers across sessions.

Previous: [1. Set up](01-setup.md) · [Tutorial overview](README.md) · Next: [3. Update and prune memories](03-update-and-prune.md)

## Extract the facts in a message

The script doesn't save whole messages. Messages are full of small talk and questions, and storing them makes recall noisier and the prompt longer. Instead, we ask the LLM to pull out the facts that are worth keeping.

Add this function:

```python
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
```

The `EXTRACTION_PROMPT` from page 1 tells the LLM what counts as a fact, and `response_format` makes it return JSON only. For the message "I'm vegetarian and I live in Sydney", the LLM returns JSON similar to this:

```json
{
  "memories": [
    {"text": "The user is vegetarian", "memory_type": "preference", "importance": 4},
    {"text": "The user lives in Sydney", "memory_type": "fact", "importance": 4}
  ]
}
```

Two rules in the prompt are worth a closer look. The ban on relative times stops facts such as "moved last week" from going stale. The ban on duplicates within one message stops "moved to Melbourne" and "lives in Melbourne" from both being saved. The function also drops anything malformed, because an LLM won't return perfect JSON every time.

## Save a memory

For now, saving is a plain insert. Add this function:

```python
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
```

The `llm` argument isn't used yet. On page 3, we'll replace this function with one that asks the LLM whether a new fact replaces an old one.

## Find related memories

Before each reply, the script finds the memories that are closest in meaning to the new message. Add this function:

```python
# Step 4: Find the memories that best match the message.
def recall_memories(collection, user_id, message):
    results = collection.find(
        {"user_id": user_id},  # Only search this user's memories.
        sort={"$vectorize": message},
        limit=MEMORIES_PER_TURN,
        projection={"text": 1},
    )
    return [memory["text"] for memory in results]
```

This is a single vector search with three parts:

- The filter `{"user_id": user_id}` limits the search to the current user.
- `sort={"$vectorize": message}` has Astra DB embed the message and sort the memories by similarity to it.
- `limit=MEMORIES_PER_TURN` keeps the top 5, so the prompt stays short.

Because the search compares meaning, "What can I cook tonight?" finds "The user is vegetarian", even though the two have no words in common.

## Connect the parts

Now let's wire read, reply and write into a chat loop. Add this code to the end of your file:

```python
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
```

`build_instructions` puts the recalled memories in the system prompt. The loop keeps short-term memory in `history`, exactly like page 1, and adds long-term memory around it: recall before the reply, extract and save after it. The `/memories` command lists everything stored for the current user.

Your script now matches [`stages/agent_memory_after_page_2.py`](stages/agent_memory_after_page_2.py).

## Test memory across sessions

Righto, time to see if it sticks. Run the script as `alice`, tell it a couple of facts, then quit:

```text
$ python agent_memory.py --user alice
Chatting as 'alice'. Type /quit to stop.
You: Hi! I'm vegetarian and I live in Sydney.
Bot: Hey there! Any specific vegetarian tips or restaurant recommendations you're looking for in Sydney?
  [memory saved: The user is vegetarian]
  [memory saved: The user lives in Sydney]
You: I'm learning Python for data analysis.
Bot: That's great! Start with these essentials: ...
  [memory saved: The user is learning Python for data analysis]
You: /quit
```

The `[memory ...]` lines show what the script saved. Start a new session as the same user and ask the dinner question from page 1:

```text
$ python agent_memory.py --user alice
Chatting as 'alice'. Type /quit to stop.
You: What should I cook for dinner tonight?
Bot: ... Toss sweet potato, capsicum, zucchini, and tofu in olive oil and spices ... It's hearty, plant-based, and uses local produce.
```

This time it suggests a plant-based dinner, in a brand new session. That's long-term memory working.

If you'd like to see the stored documents, open the Data Explorer for your database in the Astra Portal and select the `agent_memory` collection.

There's a catch, though. Tell the chatbot that you've moved, and it saves a second city next to the first. On the next page, we'll fix that, and keep the memory from growing forever. On to [3. Update and prune memories](03-update-and-prune.md).
