# Generate Tests

Adds a `/generate-tests` command that asks the agent to write comprehensive unit tests for a specified file.

## Usage

```
/generate-tests <file-path>
```

Example:
```
/generate-tests src/utils/helpers.ts
```

The command runs an agent prompt instructing it to analyze the target file's exports and logic, follow existing project test conventions (Vitest, Jest, React Testing Library, etc.), and cover happy paths, edge cases, error handling, and type boundaries.
