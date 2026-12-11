# 3. Update and prune memories

On this page, we'll make the script replace facts that change instead of piling up contradictions, rank memories by recency and importance, and delete old memories that don't matter.

Previous: [2. Save and find memories](02-save-and-find.md) · [Tutorial overview](README.md) · Next: [4. Isolate users](04-isolate-users.md)

## Why a similarity threshold isn't enough

When a user says "I just moved to Melbourne", the script needs to replace "The user lives in Sydney". With the plain insert from page 2, it saves both, and the chatbot ends up with two cities that contradict each other.

The obvious fix is a vector search for similar memories with a cut-off score. Unfortunately, similarity scores don't separate "same topic" from "different topic" cleanly. These are scores from testing:

| New fact | Saved fact | Score |
| --- | --- | --- |
| The user lives in Melbourne. | The user lives in Sydney. | 0.82 |
| The user is vegan. | The user is vegetarian. | 0.81 |
| The user likes hiking. | The user is vegetarian. | 0.77 |
| The user is allergic to peanuts. | The user is vegetarian. | 0.77 |

The first two pairs are about the same topic, and the last two aren't, but they're all within 0.05 of each other. In my testing, a threshold of 0.75 merged "The user is vegetarian" with "The user lives in Sydney". A threshold alone can't make this call.

So the script uses two stages:

1. A vector search finds up to 3 saved memories that score 0.70 or more (`CANDIDATE_THRESHOLD`). These are the candidates.
2. The LLM decides whether the new fact repeats, updates or contradicts one of them.

The search keeps the LLM call small and cheap, and the LLM makes the decision that the scores can't.

## Ask the LLM which memory a fact replaces

Add this function above `save_memory`:

```python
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
```

The function numbers the candidates and asks for one index back. Any answer it can't parse, or an index out of range, counts as "new topic", so a bad LLM response saves a new memory rather than overwriting the wrong one.

## Save or replace

Replace `save_memory` with this version:

```python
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
```

`include_similarity=True` adds a `$similarity` score to each result, which the list comprehension checks against the threshold. When the LLM picks a candidate, `find_one_and_replace` swaps in the new fact, keeps the original `created_at` and sets a fresh `updated_at`. If there are no candidates, the function skips the LLM call and inserts.

Note that each new fact now costs one more Groq request when it has candidates. On Groq's free tier, a burst of messages can hit the rate limit. If you see a `429` error, wait a moment and send the message again.

Run the script as `alice` and tell it about a move:

```text
$ python agent_memory.py --user alice
Chatting as 'alice'. Type /quit to stop.
You: I just moved to Melbourne last week.
Bot: Congrats on the move! How are you finding Melbourne so far?
  [memory updated: The user lives in Sydney -> The user lives in Melbourne]
You: I really like hiking on weekends.
Bot: Nice! Try the Dandenong Ranges for lush walks, or You Yangs for scenic ridge hikes. ...
  [memory saved: The user likes hiking on weekends]
```

The city was replaced, not duplicated, and the hiking fact was saved as a new topic. Compared to page 2, the stored facts now stay consistent as the user's life changes.

## Rank by recency and importance

Over time, a user collects a lot of memories, and pure similarity isn't always the best order. A fact from yesterday is usually more relevant than a similar one from a year ago. Add a scoring function, and replace `recall_memories` with this version:

```python
# Step 7: Re-rank. Meaning matters most, but recent and important memories get a boost.
def score_memory(memory):
    updated = memory["updated_at"].to_datetime(tz=dt.timezone.utc)
    age_days = (now_utc() - updated).total_seconds() / 86400
    recency = math.exp(-age_days / 30)
    importance = memory.get("importance", 3) / 5
    return 0.7 * memory["$similarity"] + 0.2 * recency + 0.1 * importance

# Steps 4 and 7: Find the memories that best match the message.
def recall_memories(collection, user_id, message):
    results = collection.find(
        {"user_id": user_id},  # Step 8: never search other users' memories.
        sort={"$vectorize": message},
        limit=MEMORIES_PER_TURN * 2,
        projection={"text": 1, "importance": 1, "updated_at": 1},
        include_similarity=True,
    )
    ranked = sorted(results, key=score_memory, reverse=True)
    return [memory["text"] for memory in ranked[:MEMORIES_PER_TURN]]
```

`recall_memories` now fetches 10 results instead of 5, then re-ranks them with `score_memory`:

- 70% of the score is similarity, so meaning still matters most.
- 20% is recency, which decays exponentially with a 30-day time constant.
- 10% is importance, from the 1 to 5 value the LLM assigned at extraction.

It returns the top 5. Scoring lives in its own function so the app's backend can reuse it: the memory console shows these scores in its retrieval trace, which is a handy way to tune the weights.

Note that the Data API returns dates as `DataAPITimestamp` objects, so `score_memory` converts them with `to_datetime(tz=dt.timezone.utc)` before it does any date arithmetic.

## Delete old memories of low importance

Ranking pushes stale memories down, but they still take up space. Add this function:

```python
# Step 7: Delete old memories of low importance.
def forget_old_memories(collection, user_id):
    cutoff = now_utc() - dt.timedelta(days=OLD_MEMORY_DAYS)
    result = collection.delete_many(
        {"user_id": user_id, "updated_at": {"$lt": cutoff}, "importance": {"$lte": LOW_IMPORTANCE}}
    )
    return result.deleted_count
```

It deletes the user's memories that haven't changed in 30 days (`OLD_MEMORY_DAYS`) and have an importance of 2 or less (`LOW_IMPORTANCE`). Important facts, such as a food allergy, survive no matter how old they are.

Then add a command for it in `chat`, after the `/memories` block:

```python
        if message == "/forget-old":
            print(f"  Deleted {forget_old_memories(collection, user_id)} old memories.")
            continue
```

Try it:

```text
You: /forget-old
  Deleted 0 old memories.
```

Nothing was deleted, because all of your memories are brand new. That's expected.

There is no automatic expiry for documents in a collection, so in a production app, run a function like `forget_old_memories` on a schedule, for example once a day.

Your script now matches the finished [`agent_memory.py`](agent_memory.py). There's one more thing to check before we call it done. On to [4. Isolate users](04-isolate-users.md).
