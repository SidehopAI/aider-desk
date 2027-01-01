import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import * as ts from 'typescript';

import { parseStaticMetadata } from '../src/main/extensions/static-metadata.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const SCHEMA_VERSION = 2;
const EXTENSION_ID_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9._-]*$/;

const parseArgs = (argv) => {
  const options = {
    dir: path.join(ROOT_DIR, 'packages/extensions/extensions'),
    output: path.join(ROOT_DIR, 'packages/extensions/extensions.json'),
    check: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--check') {
      options.check = true;
    } else if (arg === '--dir' && argv[i + 1]) {
      options.dir = path.resolve(argv[++i]);
    } else if (arg === '--output' && argv[i + 1]) {
      options.output = path.resolve(argv[++i]);
    } else {
      throw new Error(`Unknown or incomplete argument: ${arg}`);
    }
  }

  return options;
};

const isFile = (filePath) => {
  try {
    return fs.statSync(filePath).isFile();
  } catch {
    return false;
  }
};

const hasNonEmptyFile = (filePath) => {
  if (!isFile(filePath)) {
    return false;
  }
  return fs.readFileSync(filePath, 'utf-8').trim().length > 0;
};

const loadExistingInstallCounts = (outputPath) => {
  const counts = new Map();
  if (!isFile(outputPath)) {
    return counts;
  }

  try {
    const existing = JSON.parse(fs.readFileSync(outputPath, 'utf-8'));
    for (const entry of existing.extensions ?? []) {
      if (entry && typeof entry.id === 'string' && typeof entry.installCount === 'number' && Number.isSafeInteger(entry.installCount) && entry.installCount >= 0) {
        counts.set(entry.id, entry.installCount);
      }
    }
  } catch (error) {
    console.warn(`Warning: could not read existing install counts from ${outputPath}:`, error instanceof Error ? error.message : String(error));
  }

  return counts;
};

const filterStrings = (value) => (Array.isArray(value) ? value.filter((item) => typeof item === 'string' && item.length > 0) : undefined);

const buildEntry = ({ id, type, file, folder, hasDependencies, readme, metadata, installCount }) => {
  if (!EXTENSION_ID_PATTERN.test(id)) {
    throw new Error(`Invalid extension id: ${id}`);
  }

  const entry = {
    id,
    name: metadata.name,
  };

  if (typeof metadata.description === 'string') {
    entry.description = metadata.description;
  }

  entry.version = metadata.version;

  if (typeof metadata.author === 'string' && metadata.author.length > 0) {
    entry.author = metadata.author;
  }

  entry.type = type;

  if (type === 'single') {
    entry.file = file;
  } else {
    entry.folder = folder;
    entry.hasDependencies = Boolean(hasDependencies);
  }

  const capabilities = filterStrings(metadata.capabilities);
  if (capabilities !== undefined) {
    entry.capabilities = capabilities;
  }

  if (typeof metadata.iconUrl === 'string' && (metadata.iconUrl.startsWith('https://') || metadata.iconUrl.startsWith('http://'))) {
    entry.iconUrl = metadata.iconUrl;
  }

  const supportedOS = filterStrings(metadata.supportedOS);
  if (supportedOS !== undefined && supportedOS.length > 0) {
    entry.supportedOS = supportedOS;
  }

  if (readme) {
    entry.readme = readme;
  }

  entry.installCount = installCount;

  return entry;
};

export const generateManifest = (extensionsDir, outputPath) => {
  const existingCounts = loadExistingInstallCounts(outputPath);
  const dirEntries = fs.readdirSync(extensionsDir, { withFileTypes: true });
  const extensions = [];
  const seenIds = new Set();

  for (const dirEntry of dirEntries) {
    if (dirEntry.isDirectory()) {
      const folderName = dirEntry.name;
      const folderPath = path.join(extensionsDir, folderName);
      const indexTs = path.join(folderPath, 'index.ts');
      const indexJs = path.join(folderPath, 'index.js');
      const entryFile = isFile(indexTs) ? indexTs : isFile(indexJs) ? indexJs : null;

      if (!entryFile) {
        continue;
      }

      const content = fs.readFileSync(entryFile, 'utf-8');
      const metadata = parseStaticMetadata(ts, entryFile, content);
      if (!metadata) {
        console.warn(`Skipping ${entryFile}: no static metadata found`);
        continue;
      }

      if (seenIds.has(folderName)) {
        throw new Error(`Duplicate extension id: ${folderName}`);
      }
      seenIds.add(folderName);

      const hasDependencies = isFile(path.join(folderPath, 'package.json'));
      const readmePath = path.join(folderPath, 'README.md');
      const readme = hasNonEmptyFile(readmePath) ? `${folderName}/README.md` : undefined;

      extensions.push(
        buildEntry({
          id: folderName,
          type: 'folder',
          folder: folderName,
          hasDependencies,
          readme,
          metadata,
          installCount: existingCounts.get(folderName) ?? 0,
        }),
      );
    } else if (dirEntry.isFile() && (dirEntry.name.endsWith('.ts') || dirEntry.name.endsWith('.js'))) {
      const fileName = dirEntry.name;
      const id = fileName.replace(/\.(ts|js)$/, '');
      const entryFile = path.join(extensionsDir, fileName);
      const content = fs.readFileSync(entryFile, 'utf-8');
      const metadata = parseStaticMetadata(ts, entryFile, content);

      if (!metadata) {
        console.warn(`Skipping ${entryFile}: no static metadata found`);
        continue;
      }

      if (seenIds.has(id)) {
        throw new Error(`Duplicate extension id: ${id}`);
      }
      seenIds.add(id);

      const sidecarReadme = `${id}.README.md`;
      const readme = hasNonEmptyFile(path.join(extensionsDir, sidecarReadme)) ? sidecarReadme : undefined;

      extensions.push(
        buildEntry({
          id,
          type: 'single',
          file: fileName,
          readme,
          metadata,
          installCount: existingCounts.get(id) ?? 0,
        }),
      );
    }
  }

  extensions.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

  return {
    schemaVersion: SCHEMA_VERSION,
    extensions,
  };
};

const run = () => {
  const options = parseArgs(process.argv.slice(2));
  const manifest = generateManifest(options.dir, options.output);
  const serialized = `${JSON.stringify(manifest, null, 2)}\n`;

  if (options.check) {
    const existing = isFile(options.output) ? fs.readFileSync(options.output, 'utf-8') : null;
    if (existing !== serialized) {
      console.error(
        `Extension manifest drift detected at ${path.relative(ROOT_DIR, options.output)}. Run "npm run extensions:manifest" to regenerate it.`,
      );
      process.exit(1);
    }
    console.log(`Extension manifest is up to date (${manifest.extensions.length} extensions).`);
    return;
  }

  fs.mkdirSync(path.dirname(options.output), { recursive: true });
  fs.writeFileSync(options.output, serialized, 'utf-8');
  console.log(`Generated ${path.relative(ROOT_DIR, options.output)} with ${manifest.extensions.length} extensions.`);
};

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  run();
}
