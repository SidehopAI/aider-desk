import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ExtensionFetcher } from '../extension-fetcher';

import { execWithShellPath } from '@/utils/shell';

vi.mock('@/utils/shell', () => ({
  execWithShellPath: vi.fn(),
}));

vi.mock('@/logger', () => ({
  default: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

const OFFICIAL_REPO = 'https://github.com/magiksoft/aider-desk/tree/main/packages/extensions/extensions/';
const COMMUNITY_REPO = 'https://github.com/magiksoft/aiderdesk-community-extensions';

const createManifest = (id: string, version = '1.0.0', extra: Record<string, unknown> = {}) => ({
  schemaVersion: 2,
  extensions: [
    {
      id,
      name: id.toUpperCase(),
      version,
      type: 'folder',
      folder: id,
      hasDependencies: false,
      readme: `${id}/README.md`,
      ...extra,
    },
  ],
});

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const textResponse = (body: string, status = 200) => new Response(body, { status });

describe('ExtensionFetcher manifest-first discovery', () => {
  let fetcher: ExtensionFetcher;
  let fetchSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.clearAllMocks();
    fetcher = new ExtensionFetcher();
    fetchSpy = vi.spyOn(globalThis, 'fetch');
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('loads official manifest from parent directory over HTTP without invoking git', async () => {
    fetchSpy.mockImplementation(async (input) => {
      const url = String(input);
      if (url === 'https://raw.githubusercontent.com/magiksoft/aider-desk/main/packages/extensions/extensions/extensions.json') {
        return jsonResponse({}, 404);
      }
      if (url === 'https://raw.githubusercontent.com/magiksoft/aider-desk/main/packages/extensions/extensions.json') {
        return jsonResponse(createManifest('a2ui', '0.2.0', { installCount: 12 }));
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    const extensions = await fetcher.fetchExtensionsFromRepo(OFFICIAL_REPO, false);

    expect(extensions).toHaveLength(1);
    expect(extensions[0]).toMatchObject({
      id: 'a2ui',
      version: '0.2.0',
      repositoryUrl: OFFICIAL_REPO,
      readme: 'a2ui/README.md',
      installCount: 12,
    });
    expect(execWithShellPath).not.toHaveBeenCalled();
  });

  it('loads community manifest from repository root over HTTP without invoking git', async () => {
    fetchSpy.mockImplementation(async (input) => {
      const url = String(input);
      if (url === 'https://raw.githubusercontent.com/magiksoft/aiderdesk-community-extensions/main/extensions.json') {
        return jsonResponse(createManifest('community-ext', '2.0.0'));
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    const extensions = await fetcher.preloadManifests([COMMUNITY_REPO]);

    expect(extensions).toHaveLength(1);
    expect(extensions[0]).toMatchObject({
      id: 'community-ext',
      version: '2.0.0',
      repositoryUrl: COMMUNITY_REPO,
    });
    expect(execWithShellPath).not.toHaveBeenCalled();
  });

  it('does not invoke git or poison cache when preload misses a manifest, allowing later fallback', async () => {
    fetchSpy.mockResolvedValue(jsonResponse({ extensions: [{ id: 'legacy', installCount: 3 }] }));

    await expect(fetcher.preloadManifests([COMMUNITY_REPO])).rejects.toThrow('Failed to preload all extension manifests');
    expect(execWithShellPath).not.toHaveBeenCalled();

    const cloneSpy = vi.spyOn(fetcher, 'ensureRepoCloned').mockResolvedValue('/tmp/nonexistent-test-repo');
    vi.spyOn(fetcher as unknown as { scanForExtensions: () => Promise<unknown[]> }, 'scanForExtensions').mockResolvedValue([
      { id: 'legacy', name: 'Legacy', version: '1.0.0', type: 'single', file: 'legacy.ts', repositoryUrl: COMMUNITY_REPO },
    ]);

    const result = await fetcher.fetchExtensionsFromRepo(COMMUNITY_REPO, false, true);
    expect(cloneSpy).toHaveBeenCalledWith(COMMUNITY_REPO);
    expect(result).toHaveLength(1);
    expect(result[0].id).toBe('legacy');
  });

  it('deduplicates concurrent requests for the same repository', async () => {
    let resolveFetch: ((value: Response) => void) | undefined;
    const pending = new Promise<Response>((resolve) => {
      resolveFetch = resolve;
    });

    fetchSpy.mockImplementation(async () => pending);

    const p1 = fetcher.fetchExtensionsFromRepo(COMMUNITY_REPO, false, false);
    const p2 = fetcher.fetchExtensionsFromRepo(COMMUNITY_REPO, false, false);

    resolveFetch?.(jsonResponse(createManifest('shared', '1.0.0')));

    const [r1, r2] = await Promise.all([p1, p2]);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(r1).toEqual(r2);
  });

  it('returns stale cached manifest on transient network failure during refresh', async () => {
    fetchSpy.mockResolvedValueOnce(jsonResponse(createManifest('stable', '1.0.0')));
    const first = await fetcher.fetchExtensionsFromRepo(COMMUNITY_REPO, false, false);
    expect(first[0].version).toBe('1.0.0');

    fetchSpy.mockRejectedValueOnce(new Error('network down'));
    const refreshed = await fetcher.fetchExtensionsFromRepo(COMMUNITY_REPO, true, false);
    expect(refreshed).toEqual(first);
  });

  it('fetches, caches, and deduplicates README content lazily and rejects unsafe paths', async () => {
    fetchSpy.mockResolvedValueOnce(jsonResponse(createManifest('docs-ext', '1.2.3')));
    await fetcher.fetchExtensionsFromRepo(COMMUNITY_REPO, false, false);

    let readmeCalls = 0;
    fetchSpy.mockImplementation(async (input) => {
      const url = String(input);
      if (url === 'https://raw.githubusercontent.com/magiksoft/aiderdesk-community-extensions/main/docs-ext/README.md') {
        readmeCalls++;
        return textResponse('# Docs Ext');
      }
      return textResponse('', 404);
    });

    const [first, second] = await Promise.all([
      fetcher.getExtensionReadme('docs-ext', COMMUNITY_REPO, '1.2.3'),
      fetcher.getExtensionReadme('docs-ext', COMMUNITY_REPO, '1.2.3'),
    ]);
    const third = await fetcher.getExtensionReadme('docs-ext', COMMUNITY_REPO, '1.2.3');

    expect(first).toBe('# Docs Ext');
    expect(second).toBe('# Docs Ext');
    expect(third).toBe('# Docs Ext');
    expect(readmeCalls).toBe(1);

    const unsafe = await fetcher.getExtensionReadme('docs-ext', COMMUNITY_REPO, '1.2.3', '../secret.md');
    expect(unsafe).toBeNull();
    expect(readmeCalls).toBe(1);
  });
});
