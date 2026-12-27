# Ultrathink

Automatically increases reasoning effort when your prompt contains thinking-related trigger phrases.

## What It Does

- Hooks into `onAgentStarted` for `openai` and `openai-compatible` providers.
- Scans the prompt for trigger phrases: `ultrathink`, `think hard`, `think deeply`, `think carefully`, `think thoroughly`, `extra thinking`, `deep think`.
- Sets `reasoningEffort` to `xhigh` for models ending with `-max`, or `high` for other supported models.
