# TPS Counter

Displays real-time and completed-response tokens per second (TPS) metrics in AiderDesk, including subagent throughput.

## What It Does

- **Real-time streaming TPS**: Tracks token generation speed and peak TPS while a response is streaming.
- **Completed-response stats**: Shows tokens, duration, and TPS on individual assistant messages.
- **Subagent tracking**: Aggregates active subagent TPS and peak TPS alongside the main agent.
- **Cumulative task metrics**: Tracks average TPS, peak TPS, total tokens, and total duration across responses.

## UI Placements

- `task-usage-info-bottom`: Overall task TPS summary (current, average, peak, and subagent TPS).
- `task-message-bar`: Per-message TPS badge on completed and streaming assistant responses.

## Commands

- `/tps-usage-info` — Toggle TPS display in the task usage info area.
- `/tps-message-bar` — Toggle TPS display in the message bar.
