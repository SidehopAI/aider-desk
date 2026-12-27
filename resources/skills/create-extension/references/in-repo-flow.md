# In-Repo Installation Flow

This flow covers developing extensions **inside the AiderDesk codebase** at `packages/extensions/extensions/`. These extensions ship with the application and are available to all users by default.

## When to Use This Flow

Only when:
1. The current working project **is** the AiderDesk repository itself
2. The user explicitly chooses "In-Repo" as the installation target
3. The extension is meant to be a built-in feature, not a personal or project-specific tool

## Process

1. **Determine extension type** — single-file or folder
2. **Create extension file(s)** in `packages/extensions/extensions/`
3. **Implement Extension interface methods**
4. **Export metadata and default class**
5. **Regenerate `packages/extensions/extensions.json`** — run `npm run extensions:manifest` and verify with `npm run extensions:manifest:check`
6. **Check the generated marketplace listing**
7. **Verify with type checking and code-checker**

## Directory Structure

### Single-File In-Repo Extension

```
packages/extensions/extensions/
└── my-extension.ts                        # Everything in one file
```

### Folder In-Repo Extension

```
packages/extensions/extensions/
└── my-extension/
    ├── index.ts                           # Main extension file
    ├── package.json                       # npm dependencies (must run npm install)
    ├── tsconfig.json                      # TypeScript config (module: ES2020+)
    ├── README.md                          # Documentation
    ├── config.ts                          # Optional: persistent config storage
    ├── logger.ts                          # Optional: local logger
    ├── constants.ts                       # Optional: extension constants
    └── resources/                         # Optional: WASM, queries, assets
```

## Step-by-Step

### Step 1: Determine type

- **Single-file**: No npm dependencies, simple logic
- **Folder**: Needs npm packages, multiple files, resources

### Step 2: Create the extension

Use the templates:
- [single-file.ts.template](../assets/templates/single-file.ts.template)
- [folder-extension/](../assets/templates/folder-extension/)
- [folder-extension-with-config/index.ts.template](../assets/templates/folder-extension-with-config/index.ts.template)

Create files in `packages/extensions/extensions/{name}/` or `packages/extensions/extensions/{name}.ts`.

### Step 3: Implement interface

Same as any extension — implement required methods, export metadata and class.

Reference: [extension-interface.md](extension-interface.md)

### Step 4: Regenerate extensions.json

**This step is unique to In-Repo extensions.**

Run the manifest generator so `packages/extensions/extensions.json` stays in sync with your static metadata (and preserves existing `installCount` values):

```bash
npm run extensions:manifest
```

Verify there is no drift with:

```bash
npm run extensions:manifest:check
```

Do not hand-edit `packages/extensions/extensions.json`.

### Step 5: Check marketplace metadata

The [marketplace](https://aiderdesk.dev/extensions) reads static metadata from the entry file and renders the optional folder README. Check that the name, version, description, capabilities, and supported platforms are accurate. There is no separate gallery table to edit.

### Step 6: Install dependencies (folder extensions only)

If this is a folder extension with npm dependencies:

```bash
cd packages/extensions
npm install
```

### Step 7: Verify

- Run type checking: `npm run typecheck`
- Validate UI/config components (.jsx files) if any (see [ui-components.md](ui-components.md) → Validating components): `node <skill-dir>/assets/scripts/validate-extension-ui.mjs <extension-dir>` — all files must pass
- Run tests if applicable: `npm run test`
- Verify extension loads without errors
- Check that extension appears in extensions list

## What NOT to do (In-Repo)

- Do NOT use `@/` imports in extension files — use relative imports or `@aiderdesk/extensions` package imports only
- Do NOT forget to run `npm run extensions:manifest` — CI checks for drift and discovery/CLI/install counts use this manifest
- Do NOT place files outside `packages/extensions/extensions/` unless there's a specific reason (e.g., shared utilities should go in `packages/extensions/src/`)
