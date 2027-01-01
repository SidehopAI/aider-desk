# Plan Mode

Adds a `Plan` mode to AiderDesk that enforces planning and analysis before making any code changes.

## What It Does

- Registers the `plan` mode in the mode selector.
- Hooks into `onAgentStarted` when `mode === 'plan'` and prepends planning instructions to `contextMessages`, directing the agent to create or update `plan.md` (Goal, Analysis, Files to Modify, Dependencies, Implementation Steps, Risks & Considerations) and wait for confirmation before editing code.

## Usage

1. Select **Plan** from the mode selector in AiderDesk.
2. Enter your request — the agent will draft `plan.md` and ask for approval before proceeding.
