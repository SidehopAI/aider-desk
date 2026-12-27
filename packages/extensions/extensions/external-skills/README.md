# External Skills

Discovers and loads skill files from external AI coding assistants (Cursor, Claude Code, etc.) into AiderDesk.

## What It Does

- **Automatic skill discovery**: Scans configured directories for subdirectories containing `SKILL.md` files (with `name` and `description` YAML frontmatter), or individual `.md` files.
- **Settings UI**: Provides an extension settings panel to configure comma-separated skill folder or file paths (relative to the project directory or absolute).

## Configuration

1. Open **Settings → Extensions → External Skills**.
2. Enter comma-separated paths to external skill folders or `.md` files (for example, `.claude/skills, .cursor/skills`).
