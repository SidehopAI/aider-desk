import fs from 'fs/promises';
import path from 'path';

import { AvailableExtension } from '@common/types';
import { ExtensionMetadata } from '@common/extensions';

import { parseStaticMetadata } from './static-metadata';
import { isSafeRelativePath, parseExtensionManifest, parseInstallCounts } from './extension-manifest';

import logger from '@/logger';
import { execWithShellPath } from '@/utils/shell';
import { EXTENSIONS_REPOS_CACHE_DIR } from '@/constants';

interface CacheEntry {
  timestamp: number;
  extensions: AvailableExtension[];
}

interface ReadmeCacheEntry {
  timestamp: number;
  content: string;
}

interface GitHubRepoInfo {
  owner: string;
  repo: string;
  branch: string;
  subPath: string[];
}

const CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

export class ExtensionFetcher {
  private static readonly GITHUB_OWNER = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;
  private static readonly GITHUB_REPO = /^[A-Za-z0-9_.-]{1,100}$/;

  private cache = new Map<string, CacheEntry>();
  private readmeCache = new Map<string, ReadmeCacheEntry>();
  private repoRootExtensions = new Map<string, string>();
  private inFlightRepoFetches = new Map<string, Promise<AvailableExtension[]>>();
  private inFlightReadmeFetches = new Map<string, Promise<string | null>>();
  private getAvailableExtensionsPromises = new Map<string, Promise<AvailableExtension[]>>();

  async preloadManifests(repositories: string[]): Promise<AvailableExtension[]> {
    const allExtensions: AvailableExtension[] = [];
    const failures: unknown[] = [];

    for (const repoUrl of repositories) {
      try {
        const extensions = await this.fetchExtensionsFromRepo(repoUrl, false, false);
        allExtensions.push(...extensions);
      } catch (error) {
        failures.push(error);
        logger.debug(`[ExtensionFetcher] Manifest preload skipped for ${repoUrl}:`, error);
      }
    }

    if (repositories.length > 0 && failures.length === repositories.length) {
      throw new AggregateError(failures, 'Failed to preload all extension manifests');
    }

    return allExtensions;
  }

  async getAvailableExtensions(repositories: string[], forceRefresh = false): Promise<AvailableExtension[]> {
    const key = [...repositories].sort().join('\n');
    const cached = this.getAvailableExtensionsPromises.get(key);
    if (!forceRefresh && cached) {
      return await cached;
    }

    const promise = this.getAvailableExtensionsInternal(repositories, forceRefresh);
    this.getAvailableExtensionsPromises.set(key, promise);

    try {
      return await promise;
    } catch (error) {
      this.getAvailableExtensionsPromises.delete(key);
      throw error;
    }
  }

  private async getAvailableExtensionsInternal(repositories: string[], forceRefresh: boolean): Promise<AvailableExtension[]> {
    const allExtensions: AvailableExtension[] = [];
    const failures: unknown[] = [];

    for (const repoUrl of repositories) {
      try {
        const extensions = await this.fetchExtensionsFromRepo(repoUrl, forceRefresh, true);
        allExtensions.push(...extensions);
      } catch (error) {
        failures.push(error);
        logger.error(`[ExtensionFetcher] Failed to fetch extensions from ${repoUrl}:`, error);
      }
    }

    if (failures.length > 0 && failures.length === repositories.length) {
      throw new AggregateError(failures, 'Failed to load all extension repositories');
    }
    return allExtensions;
  }

  async fetchExtensionsFromRepo(repoUrl: string, forceRefresh: boolean, allowFallback = true): Promise<AvailableExtension[]> {
    const cached = this.cache.get(repoUrl);
    const now = Date.now();

    if (!forceRefresh && cached && now - cached.timestamp < CACHE_TTL_MS) {
      logger.debug(`[ExtensionFetcher] Using cached extensions for ${repoUrl}`);
      return cached.extensions;
    }

    const inFlightKey = `${repoUrl}\n${allowFallback ? 'fallback' : 'manifest'}`;
    if (!forceRefresh) {
      const existing = this.inFlightRepoFetches.get(inFlightKey);
      if (existing) {
        return await existing;
      }
      if (!allowFallback) {
        const fallbackInFlight = this.inFlightRepoFetches.get(`${repoUrl}\nfallback`);
        if (fallbackInFlight) {
          return await fallbackInFlight;
        }
      }
    }

    const fetchPromise = this.fetchExtensionsFromRepoInternal(repoUrl, cached, allowFallback);
    this.inFlightRepoFetches.set(inFlightKey, fetchPromise);

    try {
      return await fetchPromise;
    } finally {
      if (this.inFlightRepoFetches.get(inFlightKey) === fetchPromise) {
        this.inFlightRepoFetches.delete(inFlightKey);
      }
    }
  }

  private async fetchExtensionsFromRepoInternal(repoUrl: string, cached: CacheEntry | undefined, allowFallback: boolean): Promise<AvailableExtension[]> {
    const manifestResult = await this.fetchManifestFromRepo(repoUrl);
    if (manifestResult) {
      this.repoRootExtensions.delete(repoUrl);
      this.cache.set(repoUrl, {
        timestamp: Date.now(),
        extensions: manifestResult,
      });
      logger.info(`[ExtensionFetcher] Loaded ${manifestResult.length} extension(s) from manifest for ${repoUrl}`);
      return manifestResult;
    }

    if (!allowFallback) {
      if (cached) {
        logger.warn(`[ExtensionFetcher] Manifest unavailable, returning stale cache for ${repoUrl}`);
        return cached.extensions;
      }
      throw new Error(`No valid extension manifest available for ${repoUrl}`);
    }

    try {
      const repoDir = await this.ensureRepoCloned(repoUrl);
      const extensionsPath = this.getExtensionsPath(repoUrl, repoDir);
      const extensions = await this.scanForExtensions(extensionsPath, repoUrl);
      await this.mergeInstallCounts(extensions, extensionsPath, repoDir);

      this.cache.set(repoUrl, {
        timestamp: Date.now(),
        extensions,
      });

      logger.info(`[ExtensionFetcher] Fetched ${extensions.length} extension(s) from ${repoUrl}`);
      return extensions;
    } catch (error) {
      if (cached) {
        logger.warn(`[ExtensionFetcher] Fetch failed, returning stale cache for ${repoUrl}`);
        return cached.extensions;
      }
      throw error;
    }
  }

  private async fetchManifestFromRepo(repoUrl: string): Promise<AvailableExtension[] | null> {
    const candidateUrls = this.getManifestCandidateUrls(repoUrl);
    if (candidateUrls.length === 0) {
      return null;
    }

    for (const url of candidateUrls) {
      try {
        const response = await fetch(url);
        if (!response.ok) {
          logger.debug(`[ExtensionFetcher] Manifest request returned ${response.status} for ${url}`);
          continue;
        }

        const data: unknown = await response.json();
        const extensions = parseExtensionManifest(data, repoUrl);
        if (extensions) {
          return extensions;
        }

        logger.debug(`[ExtensionFetcher] Manifest at ${url} is not a valid schema v2 manifest; trying fallback`);
      } catch (error) {
        logger.debug(`[ExtensionFetcher] Failed to fetch manifest from ${url}:`, error);
      }
    }

    return null;
  }

  async getExtensionReadme(extensionId: string, repositoryUrl: string, version?: string, readmePath?: string): Promise<string | null> {
    const cachedExtensions = this.cache.get(repositoryUrl)?.extensions;
    const cachedExtension = cachedExtensions?.find((ext) => ext.id === extensionId);

    if (cachedExtension?.readmeContent && cachedExtension.readmeContent.trim().length > 0) {
      return cachedExtension.readmeContent;
    }

    const relativeReadmePath = readmePath ?? cachedExtension?.readme;
    if (!relativeReadmePath || !isSafeRelativePath(relativeReadmePath)) {
      return null;
    }

    const rawBase = this.getRawUrl(repositoryUrl);
    if (!rawBase) {
      return null;
    }

    const cacheKey = `${repositoryUrl}\n${extensionId}\n${version ?? ''}\n${relativeReadmePath}`;
    const cachedReadme = this.readmeCache.get(cacheKey);
    if (cachedReadme && Date.now() - cachedReadme.timestamp < CACHE_TTL_MS) {
      return cachedReadme.content;
    }

    const inFlight = this.inFlightReadmeFetches.get(cacheKey);
    if (inFlight) {
      return await inFlight;
    }

    const fetchPromise = this.fetchReadmeFromRawUrl(`${rawBase}/${relativeReadmePath}`, cacheKey);
    this.inFlightReadmeFetches.set(cacheKey, fetchPromise);

    try {
      return await fetchPromise;
    } finally {
      if (this.inFlightReadmeFetches.get(cacheKey) === fetchPromise) {
        this.inFlightReadmeFetches.delete(cacheKey);
      }
    }
  }

  private async fetchReadmeFromRawUrl(url: string, cacheKey: string): Promise<string | null> {
    try {
      const response = await fetch(url);
      if (!response.ok) {
        logger.debug(`[ExtensionFetcher] README request returned ${response.status} for ${url}`);
        return null;
      }

      const content = await response.text();
      if (!content.trim()) {
        return null;
      }

      this.readmeCache.set(cacheKey, {
        timestamp: Date.now(),
        content,
      });
      return content;
    } catch (error) {
      logger.debug(`[ExtensionFetcher] Failed to fetch README from ${url}:`, error);
      return this.readmeCache.get(cacheKey)?.content ?? null;
    }
  }

  isRepoRootExtension(repoUrl: string, extensionId: string): boolean {
    return this.repoRootExtensions.get(repoUrl) === extensionId;
  }

  private getGitHubRepoInfo(webUrl: string): GitHubRepoInfo | null {
    try {
      const url = new URL(webUrl);
      if (url.protocol !== 'https:' || url.hostname !== 'github.com') {
        return null;
      }

      const pathParts = url.pathname.split('/').filter(Boolean);
      if (pathParts.length < 2) {
        return null;
      }

      const owner = pathParts[0];
      const repo = pathParts[1].replace(/\.git$/, '');

      if (!ExtensionFetcher.GITHUB_OWNER.test(owner)) {
        return null;
      }
      if (repo === '.' || repo === '..' || !ExtensionFetcher.GITHUB_REPO.test(repo)) {
        return null;
      }

      if (pathParts.length >= 4 && pathParts[2] === 'tree') {
        const branch = pathParts[3];
        const subPath = pathParts.slice(4);
        if (subPath.some((segment) => segment === '.' || segment === '..')) {
          return null;
        }
        return { owner, repo, branch, subPath };
      }

      if (pathParts.length === 2) {
        return { owner, repo, branch: 'main', subPath: [] };
      }

      return null;
    } catch {
      return null;
    }
  }

  private getManifestCandidateUrls(repoUrl: string): string[] {
    const info = this.getGitHubRepoInfo(repoUrl);
    if (!info) {
      return [];
    }

    const base = `https://raw.githubusercontent.com/${info.owner}/${info.repo}/${info.branch}`;
    const candidates: string[] = [];

    if (info.subPath.length === 0) {
      candidates.push(`${base}/extensions.json`);
      return candidates;
    }

    candidates.push(`${base}/${info.subPath.join('/')}/extensions.json`);

    const parentPath = info.subPath.slice(0, -1);
    candidates.push(parentPath.length > 0 ? `${base}/${parentPath.join('/')}/extensions.json` : `${base}/extensions.json`);

    return candidates;
  }

  private async ensureReposCacheDir(): Promise<void> {
    await fs.mkdir(EXTENSIONS_REPOS_CACHE_DIR, { recursive: true });
  }

  private getRepoDirName(repoUrl: string): string {
    try {
      const url = new URL(repoUrl);
      const pathParts = url.pathname.split('/').filter(Boolean);
      if (pathParts.length >= 2) {
        return `${pathParts[0]}-${pathParts[1]}`;
      }
    } catch {
      // fall through
    }
    return repoUrl.replace(/[^a-zA-Z0-9]/g, '-');
  }

  async ensureRepoCloned(repoUrl: string): Promise<string> {
    const cloneUrl = this.getCloneUrl(repoUrl);
    if (!cloneUrl) {
      throw new Error(`Invalid repository URL: ${repoUrl}`);
    }

    const dirName = this.getRepoDirName(repoUrl);
    const repoDir = path.join(EXTENSIONS_REPOS_CACHE_DIR, dirName);

    const dirExists = await this.fileExists(path.join(repoDir, '.git'));

    if (dirExists) {
      try {
        logger.debug(`[ExtensionFetcher] Pulling existing repository cache at ${repoDir}`);
        await execWithShellPath(['git', '-C', repoDir, 'pull'], { cwd: repoDir });
        return repoDir;
      } catch (pullError) {
        logger.warn(`[ExtensionFetcher] git pull failed for ${repoDir}, removing and re-cloning:`, pullError);
        await fs.rm(repoDir, { recursive: true, force: true });
      }
    }

    await this.ensureReposCacheDir();

    const subPath = this.getExtensionSubPath(repoUrl);
    if (subPath) {
      // Only the extension subdirectory is needed - a sparse shallow clone avoids
      // downloading the full repository history and tree (200MB+ for the official repo).
      logger.info(`[ExtensionFetcher] Cloning repository (shallow, sparse) to ${repoDir}`);
      await execWithShellPath(['git', 'clone', '--depth', '1', '--filter=blob:none', '--sparse', cloneUrl, repoDir], {
        cwd: EXTENSIONS_REPOS_CACHE_DIR,
      });
      await execWithShellPath(['git', '-C', repoDir, 'sparse-checkout', 'set', subPath], { cwd: EXTENSIONS_REPOS_CACHE_DIR });
    } else {
      logger.info(`[ExtensionFetcher] Cloning repository (shallow) to ${repoDir}`);
      await execWithShellPath(['git', 'clone', '--depth', '1', cloneUrl, repoDir], { cwd: EXTENSIONS_REPOS_CACHE_DIR });
    }

    return repoDir;
  }

  private getCloneUrl(webUrl: string): string | null {
    const info = this.getGitHubRepoInfo(webUrl);
    if (!info) {
      return null;
    }
    return `https://github.com/${info.owner}/${info.repo}.git`;
  }

  private getExtensionSubPath(repoUrl: string): string | null {
    try {
      const url = new URL(repoUrl);
      const pathParts = url.pathname.split('/').filter(Boolean);

      if (pathParts.length > 4 && pathParts[2] === 'tree') {
        return pathParts.slice(4).join('/');
      }

      return null;
    } catch {
      return null;
    }
  }

  getExtensionsPath(repoUrl: string, clonedRepoPath: string): string {
    const subPath = this.getExtensionSubPath(repoUrl);
    if (subPath) {
      return path.join(clonedRepoPath, subPath);
    }
    return clonedRepoPath;
  }

  private async scanForExtensions(extensionsPath: string, repoUrl: string): Promise<AvailableExtension[]> {
    const extensions: AvailableExtension[] = [];

    try {
      const entries = await fs.readdir(extensionsPath, { withFileTypes: true });

      // Check if the repo root itself is a folder-based extension
      const rootIndexTs = path.join(extensionsPath, 'index.ts');
      const rootIndexJs = path.join(extensionsPath, 'index.js');
      const rootPackageJson = path.join(extensionsPath, 'package.json');

      let rootIndexFile: string | null = null;
      if (await this.fileExists(rootIndexTs)) {
        rootIndexFile = rootIndexTs;
      } else if (await this.fileExists(rootIndexJs)) {
        rootIndexFile = rootIndexJs;
      }

      const hasRootPackageJson = await this.fileExists(rootPackageJson);

      if (rootIndexFile && hasRootPackageJson) {
        const metadata = await this.extractMetadataFromLocalFile(rootIndexFile);

        if (metadata) {
          const repoName = this.getRepoName(repoUrl);

          let readmeContent: string | undefined;
          const readmePath = path.join(extensionsPath, 'README.md');
          try {
            const content = await fs.readFile(readmePath, 'utf-8');
            if (content.trim()) {
              readmeContent = content;
            }
          } catch {
            // README.md doesn't exist or can't be read, that's fine
          }

          this.repoRootExtensions.set(repoUrl, repoName);
          extensions.push({
            ...metadata,
            id: repoName,
            type: 'folder',
            folder: repoName,
            repositoryUrl: repoUrl,
            hasDependencies: true,
            readmeContent,
          });

          return extensions;
        }
      }

      this.repoRootExtensions.delete(repoUrl);

      for (const entry of entries) {
        if (entry.isDirectory()) {
          const indexPathTs = path.join(extensionsPath, entry.name, 'index.ts');
          const indexPathJs = path.join(extensionsPath, entry.name, 'index.js');

          let indexFile: string | null = null;
          if (await this.fileExists(indexPathTs)) {
            indexFile = indexPathTs;
          } else if (await this.fileExists(indexPathJs)) {
            indexFile = indexPathJs;
          }

          if (indexFile) {
            const metadata = await this.extractMetadataFromLocalFile(indexFile);
            const hasDeps = await this.fileExists(path.join(extensionsPath, entry.name, 'package.json'));

            // Try to read README.md for folder-based extensions
            let readmeContent: string | undefined;
            const readmePath = path.join(extensionsPath, entry.name, 'README.md');
            try {
              const content = await fs.readFile(readmePath, 'utf-8');
              if (content.trim()) {
                readmeContent = content;
              }
            } catch {
              // README.md doesn't exist or can't be read, that's fine
            }

            if (metadata) {
              extensions.push({
                ...metadata,
                id: entry.name,
                type: 'folder',
                folder: entry.name,
                repositoryUrl: repoUrl,
                hasDependencies: hasDeps,
                readmeContent,
              });
            }
          }
        } else if (entry.isFile() && (entry.name.endsWith('.ts') || entry.name.endsWith('.js'))) {
          const filePath = path.join(extensionsPath, entry.name);
          const metadata = await this.extractMetadataFromLocalFile(filePath);

          if (metadata) {
            extensions.push({
              ...metadata,
              id: entry.name.replace(/\.(ts|js)$/, ''),
              type: 'single',
              file: entry.name,
              repositoryUrl: repoUrl,
            });
          }
        }
      }
    } catch (error) {
      logger.error(`[ExtensionFetcher] Failed to scan directory ${extensionsPath}:`, error);
    }

    return extensions;
  }

  private async mergeInstallCounts(extensions: AvailableExtension[], extensionsPath: string, repoDir: string): Promise<void> {
    const candidates = [path.join(extensionsPath, 'extensions.json'), path.join(extensionsPath, '..', 'extensions.json')];

    for (const candidate of candidates) {
      const relativePath = path.relative(repoDir, candidate);
      if (relativePath.startsWith('..') || path.isAbsolute(relativePath)) {
        continue;
      }

      try {
        const content = await fs.readFile(candidate, 'utf-8');
        const registry: unknown = JSON.parse(content);
        const counts = parseInstallCounts(registry);

        if (counts.size === 0) {
          continue;
        }

        for (const extension of extensions) {
          const installCount = counts.get(extension.id);
          if (installCount !== undefined) {
            extension.installCount = installCount;
          }
        }

        return;
      } catch {
        // Registry file missing or invalid at this location, try the next candidate
      }
    }
  }

  private getRepoName(repoUrl: string): string {
    try {
      const url = new URL(repoUrl);
      const pathParts = url.pathname.split('/').filter(Boolean);
      if (pathParts.length >= 2) {
        return pathParts[1].replace(/\.git$/, '');
      }
    } catch {
      // fall through
    }
    return repoUrl.replace(/[^a-zA-Z0-9]/g, '-');
  }

  private async fileExists(filePath: string): Promise<boolean> {
    try {
      await fs.access(filePath);
      return true;
    } catch {
      return false;
    }
  }

  private async extractMetadataFromLocalFile(filePath: string): Promise<ExtensionMetadata | null> {
    try {
      const metadata = await this.getStaticMetadata(filePath);

      if (!metadata) {
        logger.error(`[ExtensionFetcher] No metadata found in ${filePath}`);
        return null;
      }

      return metadata;
    } catch (error) {
      logger.error(`[ExtensionFetcher] Failed to extract metadata from ${filePath}:`, error);
      return null;
    }
  }

  private async getStaticMetadata(filePath: string): Promise<ExtensionMetadata | null> {
    const fileContent = await fs.readFile(filePath, 'utf-8');
    const ts = await import('typescript');
    return parseStaticMetadata(ts, filePath, fileContent) as ExtensionMetadata | null;
  }

  private convertToGitHubRawUrl(webUrl: string): string | null {
    const info = this.getGitHubRepoInfo(webUrl);
    if (!info) {
      return null;
    }
    const base = `https://raw.githubusercontent.com/${info.owner}/${info.repo}/${info.branch}`;
    return info.subPath.length > 0 ? `${base}/${info.subPath.join('/')}` : base;
  }

  getRawUrl(webUrl: string): string | null {
    return this.convertToGitHubRawUrl(webUrl);
  }
}
