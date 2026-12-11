# 4. Isolate users

On this page, we'll check that each user only sees their own memories, clean up, and look at where to go next.

Previous: [3. Update and prune memories](03-update-and-prune.md) · [Tutorial overview](README.md)

## Keep each user's memories separate

All users share one collection, so isolation depends on the filter. Every read, update and delete in the script includes `{"user_id": user_id}`:

| Function | Query |
| --- | --- |
| `recall_memories` | `find` with the filter and a vector sort |
| `save_memory` | `find` for candidates, then `find_one_and_replace` by `_id` on a candidate from that filtered search |
| `forget_old_memories` | `delete_many` with the filter |
| `/memories` command | `find` with the filter |

If you remove the filter from any of these, one user's facts can leak into another user's replies. In my experience, that's the bug that matters most in a memory layer, because it's a privacy problem, not just a wrong answer.

Let's test it. Run the script as a different user and ask about Alice's facts:

```text
$ python agent_memory.py --user bob
Chatting as 'bob'. Type /quit to stop.
You: What city do I live in, and what do I eat?
Bot: I don't have that information. Could you share more details?
```

Bob gets nothing, because none of Alice's memories match his filter.

As a side note, the user ID here is whatever you pass on the command line, and the reference app takes it from a drop-down menu. In a real app, take it from your authentication layer, never from the request body, so a user can't ask for someone else's memories.

For an app with many separate customers, you can also give each customer its own collection. That makes isolation structural rather than a filter you have to remember, but it adds a collection per tenant. For the limits on the number of collections, see the [Astra DB Serverless database limits](https://docs.datastax.com/en/astra-db-serverless/databases/database-limits.html).

## Clean up

When you're done, delete the `agent_memory` collection with [`cleanup.py`](cleanup.py):

```bash
python cleanup.py
```

It drops the collection and all memories in it. If you'd like to keep using the [reference app](../app/), skip this step, because the app uses the same collection.

## Next steps

You now have a working memory layer. Here are some ideas to take it further:

- **Tune the extraction.** Change `EXTRACTION_PROMPT` to save the facts that matter for your app, for example a user's tech stack or their support history.
- **Tune the ranking.** Change the weights in `recall_memories`, then check the effect in the app's retrieval trace.
- **Schedule pruning.** Run `forget_old_memories` as a daily job instead of a chat command.
- **See it in a real app.** [Inside the app](../docs/inside-the-app.md) shows how the FastAPI backend wraps this exact script.

Thanks for following along, and happy building!
