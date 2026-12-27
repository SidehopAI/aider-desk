# WakaTime

Tracks coding activity in AiderDesk by sending heartbeats to WakaTime via `wakatime-cli`.

## What It Does

- Listens to `onPromptStarted`, `onPromptFinished`, `onToolFinished`, and `onFilesAdded` events.
- Sends throttled heartbeats (1-minute interval for reads, immediate with `--write` for file edits/writes) tagged with the project name and `--plugin aider-desk-extension/1.0.0`.

## Prerequisites

- `wakatime-cli` installed and available on your `PATH`.
- Configured `~/.wakatime.cfg` with your WakaTime API key.
