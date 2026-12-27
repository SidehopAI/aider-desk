# External Rules

Discovers and includes rule files from external AI coding assistant configurations (Cursor, Claude Code, Roo Code, etc.) into AiderDesk's rule context.

## What It Does

- **Automatic rule discovery**: Hooks into `onRuleFilesRetrieved` and scans configured paths for `.md` and `.mdc` rule files (directories are scanned, individual files are added directly).
- **Settings UI**: Provides an extension settings panel to configure comma-separated rule folder or file paths (relative to the project directory or absolute).

## Configuration

1. Open **Settings → Extensions → External Rules**.
2. Enter comma-separated paths to external rule folders or files (for example, `.cursor/rules, .roo/rules, CLAUDE.md`).
