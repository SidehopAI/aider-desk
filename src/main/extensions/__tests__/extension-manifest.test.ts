import { describe, expect, it } from 'vitest';
import { OS } from '@common/types';

import { EXTENSION_MANIFEST_SCHEMA_VERSION, isSafeExtensionId, isSafeRelativePath, parseExtensionManifest, parseInstallCounts } from '../extension-manifest';

const REPO_URL = 'https://github.com/magiksoft/aider-desk/tree/main/packages/extensions/extensions/';

describe('extension-manifest', () => {
  describe('isSafeRelativePath', () => {
    it.each(['a2ui', 'a2ui/README.md', 'wakatime.ts', 'nested/ext/README.md', 'my-ext.README.md'])('accepts safe path %s', (value) => {
      expect(isSafeRelativePath(value)).toBe(true);
    });

    it.each([
      '',
      ' ',
      ' leading',
      'trailing ',
      '/absolute',
      'trailing/',
      '../escape',
      'a/../b',
      './current',
      'a/./b',
      'a//b',
      'a\\b',
      'https://evil.com/ext.ts',
      'file:///etc/passwd',
      'ext.ts?raw=1',
      'ext.ts#hash',
      'ext\0.ts',
    ])('rejects unsafe path %j', (value) => {
      expect(isSafeRelativePath(value)).toBe(false);
    });
  });

  describe('isSafeExtensionId', () => {
    it('accepts valid identifiers and rejects unsafe ones', () => {
      expect(isSafeExtensionId('a2ui')).toBe(true);
      expect(isSafeExtensionId('my_ext.v2-beta')).toBe(true);
      expect(isSafeExtensionId('../bad')).toBe(false);
      expect(isSafeExtensionId('.hidden')).toBe(false);
      expect(isSafeExtensionId('a/b')).toBe(false);
    });
  });

  describe('parseExtensionManifest', () => {
    it('parses a valid schema v2 manifest and derives repositoryUrl from the configured source', () => {
      const manifest = {
        schemaVersion: EXTENSION_MANIFEST_SCHEMA_VERSION,
        extensions: [
          {
            id: 'a2ui',
            name: 'A2UI',
            description: 'Generative UI',
            version: '0.1.0',
            author: 'author-name',
            type: 'folder',
            folder: 'a2ui',
            hasDependencies: true,
            capabilities: ['tools', 'ui'],
            iconUrl: 'https://raw.githubusercontent.com/magiksoft/aider-desk/main/packages/extensions/extensions/a2ui/icon.png',
            supportedOS: [OS.Linux, OS.MacOS],
            readme: 'a2ui/README.md',
            installCount: 14,
            repositoryUrl: 'https://evil.example/repo',
          },
          {
            id: 'plan-mode',
            name: 'Plan Mode',
            version: '1.0.0',
            type: 'single',
            file: 'plan-mode.ts',
          },
        ],
      };

      const result = parseExtensionManifest(manifest, REPO_URL);
      expect(result).toEqual([
        {
          id: 'a2ui',
          name: 'A2UI',
          description: 'Generative UI',
          version: '0.1.0',
          author: 'author-name',
          type: 'folder',
          folder: 'a2ui',
          hasDependencies: true,
          capabilities: ['tools', 'ui'],
          iconUrl: 'https://raw.githubusercontent.com/magiksoft/aider-desk/main/packages/extensions/extensions/a2ui/icon.png',
          supportedOS: [OS.Linux, OS.MacOS],
          readme: 'a2ui/README.md',
          installCount: 14,
          repositoryUrl: REPO_URL,
        },
        {
          id: 'plan-mode',
          name: 'Plan Mode',
          version: '1.0.0',
          type: 'single',
          file: 'plan-mode.ts',
          repositoryUrl: REPO_URL,
        },
      ]);
    });

    it('rejects legacy count-only registries without schemaVersion 2', () => {
      expect(
        parseExtensionManifest(
          {
            extensions: [{ id: 'a2ui', name: 'A2UI', type: 'folder', folder: 'a2ui', installCount: 10 }],
          },
          REPO_URL,
        ),
      ).toBeNull();
    });

    it('rejects entries missing version', () => {
      expect(
        parseExtensionManifest(
          {
            schemaVersion: 2,
            extensions: [{ id: 'a2ui', name: 'A2UI', type: 'folder', folder: 'a2ui' }],
          },
          REPO_URL,
        ),
      ).toBeNull();
    });

    it('rejects duplicate ids', () => {
      expect(
        parseExtensionManifest(
          {
            schemaVersion: 2,
            extensions: [
              { id: 'dup', name: 'One', version: '1.0.0', type: 'single', file: 'one.ts' },
              { id: 'dup', name: 'Two', version: '1.0.0', type: 'single', file: 'two.ts' },
            ],
          },
          REPO_URL,
        ),
      ).toBeNull();
    });

    it('rejects traversal paths in file, folder, and readme', () => {
      const base = { schemaVersion: 2 };
      expect(parseExtensionManifest({ ...base, extensions: [{ id: 'x', name: 'X', version: '1.0.0', type: 'single', file: '../x.ts' }] }, REPO_URL)).toBeNull();
      expect(parseExtensionManifest({ ...base, extensions: [{ id: 'x', name: 'X', version: '1.0.0', type: 'folder', folder: '../x' }] }, REPO_URL)).toBeNull();
      expect(
        parseExtensionManifest(
          { ...base, extensions: [{ id: 'x', name: 'X', version: '1.0.0', type: 'folder', folder: 'x', readme: '../../README.md' }] },
          REPO_URL,
        ),
      ).toBeNull();
    });
  });

  describe('parseInstallCounts', () => {
    it('extracts valid non-negative integer counts and ignores malformed entries', () => {
      const counts = parseInstallCounts({
        extensions: [
          { id: 'a', installCount: 5 },
          { id: 'b', installCount: 0 },
          { id: 'c', installCount: -1 },
          { id: 'd', installCount: 1.5 },
          { id: 'e', installCount: '10' },
          null,
        ],
      });

      expect(counts.get('a')).toBe(5);
      expect(counts.get('b')).toBe(0);
      expect(counts.size).toBe(2);
    });
  });
});
