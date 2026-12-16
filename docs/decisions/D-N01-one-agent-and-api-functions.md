# D-N01. One Kipps WhatsApp agent, actions through API functions

Status: accepted, 16 December 2026.

## Context

Guests reach the hotel on WhatsApp. The agent must decide, act, and know when to stop, and every action must be testable outside the chat.

## Decision

One Kipps WhatsApp AI agent, "Nod Desk", talks to guests. Every action (look up a booking, ask for a decision, check status) is an API function that calls our server. A Kipps Flow agent is used only for structured choices, if that gated feature is built.

## Consequences

The rules live on our server and run in tests without the chat. The agent's instructions and function schemas are kept as files in `kipps/`.

## Undo

Remove the function URLs from the agent; it falls back to plain answers from its knowledge base.
