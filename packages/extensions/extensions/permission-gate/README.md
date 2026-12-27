# Permission Gate

Prompts for explicit user confirmation before executing potentially dangerous bash commands.

## What It Does

- Intercepts `power---bash` tool calls via `onToolCalled`.
- Checks commands against dangerous patterns:
  - `rm -rf` / `rm --recursive`
  - `sudo`
  - `chmod` / `chown` with `777`
- Prompts the user with a `(Y)es` / `(N)o` confirmation dialog via `taskContext.askQuestion` and blocks execution if denied.
