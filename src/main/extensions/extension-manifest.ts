import { z } from 'zod';
import { AvailableExtension, OS } from '@common/types';

export const EXTENSION_MANIFEST_SCHEMA_VERSION = 2;

const EXTENSION_ID_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9._-]*$/;
const URL_SCHEME_PATTERN = /^[a-zA-Z][a-zA-Z0-9+.-]*:/;

export const isSafeRelativePath = (value: string): boolean => {
  if (!value || value.trim() !== value) {
    return false;
  }
  if (value.includes('\0') || value.includes('\\') || value.includes('?') || value.includes('#')) {
    return false;
  }
  if (value.startsWith('/') || value.endsWith('/') || URL_SCHEME_PATTERN.test(value)) {
    return false;
  }
  const segments = value.split('/');
  if (segments.some((segment) => segment === '' || segment === '.' || segment === '..')) {
    return false;
  }
  return true;
};

export const isSafeExtensionId = (value: string): boolean => EXTENSION_ID_PATTERN.test(value);

const SafeRelativePathSchema = z.string().min(1).refine(isSafeRelativePath, {
  message: 'Path must be a safe repository-relative path',
});

const ValidIconUrlSchema = z
  .string()
  .url()
  .refine((url) => url.startsWith('https://') || url.startsWith('http://'), {
    message: 'iconUrl must use http or https protocol',
  });

const ExtensionManifestEntrySchema = z
  .object({
    id: z.string().min(1).refine(isSafeExtensionId, {
      message: 'Extension id contains invalid characters',
    }),
    name: z.string().min(1),
    description: z.string().optional(),
    version: z.string().min(1),
    author: z.string().min(1).optional(),
    capabilities: z.array(z.string().min(1)).optional(),
    iconUrl: ValidIconUrlSchema.optional(),
    supportedOS: z.array(z.nativeEnum(OS)).optional(),
    type: z.enum(['single', 'folder']),
    file: SafeRelativePathSchema.optional(),
    folder: SafeRelativePathSchema.optional(),
    hasDependencies: z.boolean().optional(),
    readme: SafeRelativePathSchema.optional(),
    installCount: z.number().int().nonnegative().optional(),
  })
  .superRefine((entry, ctx) => {
    if (entry.type === 'single' && !entry.file) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['file'],
        message: 'Single-file extensions require a safe file path',
      });
    }
    if (entry.type === 'folder' && !entry.folder) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['folder'],
        message: 'Folder extensions require a safe folder path',
      });
    }
  });

export const ExtensionManifestSchema = z.object({
  schemaVersion: z.literal(EXTENSION_MANIFEST_SCHEMA_VERSION),
  extensions: z.array(ExtensionManifestEntrySchema),
});

export type ExtensionManifestEntry = z.infer<typeof ExtensionManifestEntrySchema>;
export type ExtensionManifest = z.infer<typeof ExtensionManifestSchema>;

export const parseExtensionManifest = (data: unknown, repositoryUrl: string): AvailableExtension[] | null => {
  const parsed = ExtensionManifestSchema.safeParse(data);
  if (!parsed.success) {
    return null;
  }

  const seenIds = new Set<string>();
  const extensions: AvailableExtension[] = [];

  for (const entry of parsed.data.extensions) {
    if (seenIds.has(entry.id)) {
      return null;
    }
    seenIds.add(entry.id);

    const extension: AvailableExtension = {
      id: entry.id,
      name: entry.name,
      version: entry.version,
      type: entry.type,
      repositoryUrl,
    };

    if (entry.description !== undefined) {
      extension.description = entry.description;
    }
    if (entry.author !== undefined) {
      extension.author = entry.author;
    }
    if (entry.capabilities !== undefined) {
      extension.capabilities = entry.capabilities;
    }
    if (entry.iconUrl !== undefined) {
      extension.iconUrl = entry.iconUrl;
    }
    if (entry.supportedOS !== undefined) {
      extension.supportedOS = entry.supportedOS;
    }
    if (entry.type === 'single' && entry.file !== undefined) {
      extension.file = entry.file;
    }
    if (entry.type === 'folder' && entry.folder !== undefined) {
      extension.folder = entry.folder;
    }
    if (entry.hasDependencies !== undefined) {
      extension.hasDependencies = entry.hasDependencies;
    }
    if (entry.readme !== undefined) {
      extension.readme = entry.readme;
    }
    if (entry.installCount !== undefined) {
      extension.installCount = entry.installCount;
    }

    extensions.push(extension);
  }

  return extensions;
};

export const parseInstallCounts = (data: unknown): Map<string, number> => {
  const counts = new Map<string, number>();
  if (!data || typeof data !== 'object') {
    return counts;
  }

  const extensions = (data as { extensions?: unknown }).extensions;
  if (!Array.isArray(extensions)) {
    return counts;
  }

  for (const entry of extensions) {
    if (
      entry &&
      typeof entry === 'object' &&
      typeof (entry as { id?: unknown }).id === 'string' &&
      typeof (entry as { installCount?: unknown }).installCount === 'number' &&
      Number.isSafeInteger((entry as { installCount: number }).installCount) &&
      (entry as { installCount: number }).installCount >= 0
    ) {
      counts.set((entry as { id: string }).id, (entry as { installCount: number }).installCount);
    }
  }

  return counts;
};
