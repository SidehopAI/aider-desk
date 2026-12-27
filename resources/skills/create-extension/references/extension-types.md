# Extension Types

AiderDesk supports two types of extensions: single-file and folder extensions.

## Single-File Extensions

**When to use:** Simple extensions with no npm dependencies

**Location:** `packages/extensions/extensions/my-extension.ts`

**Structure:**
```typescript
import type { Extension, ExtensionContext } from '@aiderdesk/extensions';

export default class MyExtension implements Extension {
  static metadata = {
    name: 'My Extension',
    version: '1.0.0',
    description: 'What this extension does',
    author: 'Author Name',
    capabilities: ['events', 'commands'],
  };

  async onLoad(context: ExtensionContext): Promise<void> {
    context.log('Extension loaded', 'info');
  }
}
```

**Advantages:**
- Simple structure
- Easy to maintain
- No build step required

**Limitations:**
- Cannot use npm dependencies
- All code in one file
- No separate config or logger files

## Folder Extensions

**When to use:** Complex extensions with npm dependencies or multiple files

**Location:** `packages/extensions/extensions/my-extension/`

**Structure:**
```
packages/extensions/extensions/my-extension/
├── index.ts           # Main extension file (implements Extension)
├── package.json       # npm dependencies
├── tsconfig.json      # TypeScript config (module: ES2020+)
├── README.md          # Documentation
├── config.ts          # Optional: persistent config storage
├── logger.ts          # Optional: local logger
├── constants.ts       # Optional: extension constants
└── resources/         # Optional: WASM, queries, assets
```

**package.json:**
```json
{
  "name": "my-extension",
  "version": "1.0.0",
  "main": "index.ts",
  "dependencies": {
    // Required packages
  }
}
```

**tsconfig.json:**
```json
{
  "compilerOptions": {
    "target": "ES2020",
    "module": "ES2020",
    "moduleResolution": "node",
    "esModuleInterop": true,
    "strict": true
  }
}
```

**Advantages:**
- Can use npm dependencies
- Modular structure
- Separate config and logger files
- Can include resources (WASM, queries, assets)

**Requirements:**
- Must have package.json
- Must have tsconfig.json with ES2020+ module
- `hasDependencies` is detected automatically from `package.json` when running `npm run extensions:manifest`

## Choosing Extension Type

**When:** Extension needs npm packages

**Then:** Use folder extension

**When:** Extension is simple with no dependencies

**Then:** Use single-file extension

**When:** Extension needs multiple files

**Then:** Use folder extension

**When:** Extension needs resources (WASM, queries)

**Then:** Use folder extension

## Common Patterns by Type

### Single-File: Simple Event Handler

```typescript
import type { Extension, ExtensionContext, AgentStartedEvent } from '@aiderdesk/extensions';

export default class SimpleExtension implements Extension {
  static metadata = {
    name: 'Simple Extension',
    version: '1.0.0',
    description: 'Simple event handler',
    author: 'Author Name',
    capabilities: ['events'],
  };

  async onLoad(context: ExtensionContext): Promise<void> {
    context.log('Simple extension loaded', 'info');
  }

  async onAgentStarted(
    event: AgentStartedEvent,
    context: ExtensionContext
  ): Promise<void | Partial<AgentStartedEvent>> {
    context.log('Agent started', 'info');
    return { contextMessages: [...event.contextMessages] };
  }
}
```

### Folder: Extension with Config and Dependencies

```
tree-sitter-repo-map/
├── index.ts           # Main extension with getTools()
├── package.json       # tree-sitter dependencies
├── tsconfig.json      # ES2020 module
├── config.ts          # Config storage
├── logger.ts          # Extension logger
├── constants.ts       # Extension constants
└── resources/
    └── queries/       # Language queries
```

## Updating extensions.json

For in-repo extensions, regenerate `packages/extensions/extensions.json` from static source metadata rather than editing it manually:

```bash
npm run extensions:manifest
npm run extensions:manifest:check
```

The generator writes `schemaVersion: 2`, reads `static metadata` without executing extension code, detects folder/single-file layouts, `package.json` (`hasDependencies`), and `README.md` (`readme`), and preserves existing `installCount` values by `id`.
