# D-N07. The board polls every 2 seconds instead of streaming

Status: accepted, 16 December 2026.

## Context

The site sits behind a proxy with compression, which can buffer server-sent events.

## Decision

`/board` asks `/api/board` every 2 seconds (`config/nod.json` `board.poll_ms`).

## Consequences

Simple, cache-safe and fast enough for a board people watch.

## Undo

Change the interval in config.
