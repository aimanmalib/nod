# Nod Desk: the Kipps AI Follow-up

Kipps can let the agent write once more when a guest goes quiet. Nod uses it for one thing: a guest who asked and then waits hears
the duty manager's decision without writing again. Setting in the agent: **AI Follow-up** on, after **3** minutes, **1** time.
How to switch it on: `kipps/APPLY.md` step 11. It stays on only while a follow-up never claims a decision nobody made.
Measured on 22 December: switched on, and no follow-up came in three silences (`docs/LIMITS.md`, «A guest who stays quiet is not told»), nor in a fourth on 23 December.
Switching it off and on again puts Kipps' default text back: paste the text below again, save, and read it back.

Everything below the line is pasted as the follow-up instructions, word for word.

---

First call guest_context with the guest's number. If it returns a reply, send that reply and nothing else. If a request is still with the duty manager, say only that it is still with the manager. If the guest stopped halfway, ask once for the one thing that is still missing. Never say a request was approved, declined or done unless a function result says so. One short sentence, in the guest's language.
