"""A small web API around agent_memory.py, for the reference app's front end.

The memory logic lives in agent_memory.py, the same file the tutorial builds.
This file only adds HTTP endpoints and records a retrieval trace for each reply
so the admin console can show what happened.

Run it with:
    uvicorn server:app --reload --port 8000
"""

import datetime as dt
import math
import os

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from groq import Groq
from pydantic import BaseModel, Field

import agent_memory as am

load_dotenv()
collection = am.get_memory_collection()
llm = Groq(api_key=os.environ["GROQ_API_KEY"])

# Short-term memory (this session's conversation) and the last trace, per user.
# Both are kept in this process only, so they reset when the server restarts.
histories: dict[str, list[dict]] = {}
traces: dict[str, dict] = {}

app = FastAPI(title="Agent memory API")
app.add_middleware(
    CORSMiddleware,
    allow_origins=os.environ.get("CORS_ORIGINS", "http://localhost:3000").split(","),
    allow_methods=["*"],
    allow_headers=["*"],
)


class ChatRequest(BaseModel):
    user_id: str = Field(min_length=1, max_length=64)
    message: str = Field(min_length=1, max_length=4000)


class MemoryUpdate(BaseModel):
    text: str = Field(min_length=1, max_length=500)
    importance: int = Field(ge=1, le=5)


def to_iso(value):
    if hasattr(value, "to_datetime"):
        value = value.to_datetime(tz=dt.timezone.utc)
    return value.isoformat() if value else None


def serialize(doc):
    return {
        "id": str(doc["_id"]),
        "text": doc.get("text", ""),
        "memory_type": doc.get("memory_type", "fact"),
        "importance": doc.get("importance", 3),
        "created_at": to_iso(doc.get("created_at")),
        "updated_at": to_iso(doc.get("updated_at")),
    }


def recall_with_scores(user_id, message):
    """The same search and ranking as am.recall_memories, but keeps the scores."""
    results = collection.find(
        {"user_id": user_id},
        sort={"$vectorize": message},
        limit=am.MEMORIES_PER_TURN * 2,
        projection={"text": 1, "importance": 1, "updated_at": 1},
        include_similarity=True,
    )
    scored = []
    for memory in results:
        updated = memory["updated_at"].to_datetime(tz=dt.timezone.utc)
        age_days = (am.now_utc() - updated).total_seconds() / 86400
        recency = math.exp(-age_days / 30)
        importance = memory.get("importance", 3) / 5
        score = 0.7 * memory["$similarity"] + 0.2 * recency + 0.1 * importance
        scored.append(
            {"text": memory["text"], "similarity": round(memory["$similarity"], 3), "score": round(score, 3)}
        )
    scored.sort(key=lambda m: m["score"], reverse=True)
    return scored[: am.MEMORIES_PER_TURN]


@app.post("/api/chat")
def chat(request: ChatRequest):
    user_id, message = request.user_id.strip(), request.message.strip()
    recalled = recall_with_scores(user_id, message)
    instructions = am.build_instructions([m["text"] for m in recalled])

    history = histories.setdefault(user_id, [])
    history.append({"role": "user", "content": message})
    response = llm.chat.completions.create(
        model=am.CHAT_MODEL,
        messages=[{"role": "system", "content": instructions}] + history,
    )
    reply = response.choices[0].message.content.strip()
    history.append({"role": "assistant", "content": reply})

    extracted = am.extract_memories(llm, message)
    actions = [am.save_memory(collection, llm, user_id, memory) for memory in extracted]

    trace = {
        "message": message,
        "recalled": recalled,
        "extracted": extracted,
        "actions": actions,
        "prompt": instructions,
        "at": am.now_utc().isoformat(),
    }
    traces[user_id] = trace
    return {"reply": reply, "trace": trace}


@app.post("/api/session/{user_id}/reset")
def reset_session(user_id: str):
    histories.pop(user_id, None)
    return {"ok": True}


@app.get("/api/users")
def users():
    ids = sorted(collection.distinct("user_id"))
    return [
        {"user_id": uid, "count": collection.count_documents({"user_id": uid}, upper_bound=1000)}
        for uid in ids
    ]


@app.get("/api/memories")
def memories(user_id: str):
    docs = collection.find({"user_id": user_id}, projection={"$vector": 0})
    items = [serialize(doc) for doc in docs]
    items.sort(key=lambda m: m["updated_at"] or "", reverse=True)
    return items


@app.patch("/api/memories/{memory_id}")
def update_memory(memory_id: str, update: MemoryUpdate):
    existing = collection.find_one({"_id": memory_id})
    if not existing:
        raise HTTPException(404, "Memory not found")
    collection.update_one(
        {"_id": memory_id},
        {"$set": {"text": update.text, "$vectorize": update.text,
                  "importance": update.importance, "updated_at": am.now_utc()}},
    )
    return serialize(collection.find_one({"_id": memory_id}, projection={"$vector": 0}))


@app.delete("/api/memories/{memory_id}")
def delete_memory(memory_id: str):
    result = collection.delete_one({"_id": memory_id})
    if result.deleted_count == 0:
        raise HTTPException(404, "Memory not found")
    return {"ok": True}


@app.post("/api/prune/{user_id}")
def prune(user_id: str):
    return {"deleted": am.forget_old_memories(collection, user_id)}


@app.get("/api/trace/{user_id}")
def trace(user_id: str):
    return traces.get(user_id)


@app.get("/api/health")
def health():
    return {"ok": True}
