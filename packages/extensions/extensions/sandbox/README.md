# Sandbox

OS-level sandboxing for agent bash commands using `@anthropic-ai/sandbox-runtime` (`sandbox-exec` on macOS, `bubblewrap` on Linux).

## What It Does

- Intercepts `power---bash` tool calls via `onToolCalled` and wraps command execution inside an OS-level sandbox restricting filesystem writes/reads and outbound network domains.
- Merges global and project-local configuration files (project-local takes precedence).

## Prerequisites

- **Linux**: `bubblewrap`, `socat`, and `ripgrep` must be installed.
- **macOS**: Uses built-in `sandbox-exec`.

## Configuration

Create `~/.aider-desk/sandbox.json` (global) and/or `<project>/.aider-desk/sandbox.json` (project-local):

```json
{
  "enabled": true,
  "network": {
    "allowedDomains": ["github.com", "*.github.com", "registry.npmjs.org"],
    "deniedDomains": []
  },
  "filesystem": {
    "denyRead": ["~/.ssh", "~/.aws", "~/.gnupg"],
    "allowWrite": [".", "/tmp"],
    "denyWrite": [".env", ".env.*", "*.pem", "*.key"]
  }
}
```
