# Learn

Adds a `/learn` command and `save-skill` tool that distills reusable AiderDesk skills from any source — directories, URLs, conversation history, or pasted notes.

## What It Does

- **Registers `/learn` command**: Starts an agent prompt that researches the provided source or topic and authors a well-structured `SKILL.md` (with optional `references/`, `templates/`, `scripts/`, or `assets/`).
- **Registers `save-skill` tool**: Allows the agent to create, edit, or add supporting files to skills in either global (`~/.aider-desk/skills/`) or project (`.aider-desk/skills/`) locations, and refresh the skill index.

## Usage

```
/learn <what-to-learn>
```

Examples:
- `/learn what we just did`
- `/learn https://docs.example.com/api`
- `/learn src/main/extensions/`
- `/learn` (interactive prompt)
