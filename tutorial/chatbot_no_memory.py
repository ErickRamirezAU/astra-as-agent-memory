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
