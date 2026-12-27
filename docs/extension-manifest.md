# Extension Manifest Format (Schema v2)

AiderDesk discovers available extensions from a repository manifest (`extensions.json`) fetched over HTTP from GitHub raw content (`raw.githubusercontent.com`), avoiding Git clones, TypeScript AST loading, and eager README reads during startup.

If a repository does not have a valid v2 manifest, AiderDesk falls back to shallow Git clone/pull and static metadata scanning when the catalog is explicitly requested.

## Manifest Locations

For a configured GitHub repository URL, AiderDesk checks these raw URLs in order:

1. `<extensions-dir>/extensions.json` (used by root-layout repositories such as the community repository `https://github.com/magiksoft/aiderdesk-community-extensions`)
2. `<parent-of-extensions-dir>/extensions.json` (used by the official monorepo where sources live in `packages/extensions/extensions/` and the manifest lives at `packages/extensions/extensions.json`)

## JSON Schema

```json
{
  "schemaVersion": 2,
  "extensions": [
    {
      "id": "my-extension",
      "name": "My Extension",
      "description": "Short description shown in the catalog",
      "version": "1.0.0",
      "author": "your-name",
      "type": "folder",
      "folder": "my-extension",
      "hasDependencies": true,
      "capabilities": ["tools", "ui"],
      "iconUrl": "https://raw.githubusercontent.com/owner/repo/main/my-extension/icon.png",
      "supportedOS": ["linux", "macos"],
      "readme": "my-extension/README.md",
      "installCount": 0
    }
  ]
}
```

### Field Reference

| Field | Required | Notes |
| --- | --- | --- |
| `schemaVersion` | Yes | Must be `2`. Older count-only registries without `schemaVersion: 2` are treated as legacy registries and still used for install count merging during fallback scans. |
| `extensions` | Yes | Array of extension entries with unique `id` values. |
| `id` | Yes | Safe identifier matching `/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/`. |
| `name` | Yes | Display name. |
| `version` | Yes | Required for update detection. |
| `description` | No | Optional short summary. |
| `author` | No | Optional author name. |
| `type` | Yes | `"single"` or `"folder"`. |
| `file` | When `type === "single"` | Safe path relative to the configured extensions directory (e.g. `my-extension.ts`). |
| `folder` | When `type === "folder"` | Safe path relative to the configured extensions directory (e.g. `my-extension`). |
| `hasDependencies` | No | `true` if the folder contains `package.json`. |
| `capabilities` | No | Array of capability tags. |
| `iconUrl` | No | Optional `http://` or `https://` URL. |
| `supportedOS` | No | Subset of `["windows", "linux", "macos"]`. |
| `readme` | No | Optional safe path relative to the configured extensions directory (e.g. `my-extension/README.md` or `my-extension.README.md`). Never embed README bodies in the manifest. |
| `installCount` | No | Non-negative integer. |

`repositoryUrl` is always derived by AiderDesk from the configured repository source and is ignored if present in the manifest.

All relative paths (`file`, `folder`, `readme`) are validated to reject absolute paths, backslashes, `..`, `.`, empty segments, query strings, fragments, null bytes, and URL schemes.

## Generating the Manifest

### Official Repository (`magiksoft/aider-desk`)

```bash
npm run extensions:manifest
npm run extensions:manifest:check
```

The script `scripts/generate-extensions-manifest.mjs` reuses `src/main/extensions/static-metadata.ts` without executing extension code, preserves existing `installCount` values by `id`, sorts entries deterministically by `id`, and is checked in CI (`.github/workflows/pr-check.yml`).

### Community Repository (`magiksoft/aiderdesk-community-extensions`)

For a repository whose extensions live at the repository root (with `extensions.json` also at the root), the same generator logic applies with `--dir . --output extensions.json`:

```bash
node scripts/generate-extensions-manifest.mjs --dir . --output extensions.json
node scripts/generate-extensions-manifest.mjs --dir . --output extensions.json --check
```

Recommended follow-up for the separate community repository:

1. Add a generator script (or copy/adapt `scripts/generate-extensions-manifest.mjs` and `src/main/extensions/static-metadata.ts`, requiring only `typescript` as a dev dependency).
2. Generate and commit `extensions.json` at the repository root with `"schemaVersion": 2`.
3. Add a CI check running the generator with `--check` on pull requests so metadata stays in sync with extension sources.
4. Keep `readme` values relative to the repo root (e.g. `"my-ext/README.md"`) and preserve any existing `installCount` values by `id`.
