import fs from 'node:fs';
import path from 'node:path';
import {
  getBasename,
  getExtension,
  hasUtf8BomBuffer,
  isBinaryBuffer,
  isIgnoredPath,
  normalizeLineEndings,
  toPosixPath,
} from './utils.js';

const MAX_FILE_BYTES = 2 * 1024 * 1024;
const CODE_EXTS = new Set(['.js', '.mjs', '.cjs', '.ts', '.tsx', '.jsx', '.py', '.go', '.java', '.kt', '.cs', '.rb', '.php']);
const CONFIG_EXTS = new Set(['.json', '.yaml', '.yml', '.toml', '.tf', '.tfvars']);

export function classifyFile(relPath) {
  const posix = toPosixPath(relPath).toLowerCase();
  const base = getBasename(posix);
  const ext = getExtension(posix);

  if (
    base === '.datadock-policy.json' ||
    base === 'package.json' ||
    base === 'package-lock.json' ||
    base === 'action.yml' ||
    base === 'action.yaml' ||
    posix.startsWith('.github/workflows/')
  ) {
    return 'ignore';
  }

  if (base.startsWith('.env.') || base === '.env.example' || base === '.env.sample') return 'config';
  if (CODE_EXTS.has(ext)) return 'code';
  if (CONFIG_EXTS.has(ext)) return 'config';

  return 'ignore';
}

function readFileEntry(absPath, relPath) {
  let stat;
  try {
    stat = fs.statSync(absPath);
  } catch {
    return null;
  }
  if (!stat.isFile()) return null;

  const kind = classifyFile(relPath);
  if (kind === 'ignore') return null;

  if (stat.size > MAX_FILE_BYTES) {
    return {
      path: toPosixPath(relPath),
      content: '',
      kind: 'ignore',
      isBinary: true,
      hasBom: false,
      size: stat.size,
      skippedLarge: true,
    };
  }

  const buffer = fs.readFileSync(absPath);
  const isBinary = isBinaryBuffer(buffer);
  const hasBom = !isBinary && hasUtf8BomBuffer(buffer);
  const content = isBinary ? '' : normalizeLineEndings(buffer.toString('utf8'));
  return {
    path: toPosixPath(relPath),
    content,
    kind: isBinary ? 'ignore' : kind,
    isBinary,
    hasBom,
    size: buffer.length,
    skippedLarge: false,
  };
}

function walkDirectory(rootDir, currentDir, ignorePaths, files) {
  let entries;
  try {
    entries = fs.readdirSync(currentDir, { withFileTypes: true });
  } catch {
    return;
  }

  entries.sort((a, b) => a.name.localeCompare(b.name));

  for (const entry of entries) {
    const absPath = path.join(currentDir, entry.name);
    const relPath = toPosixPath(path.relative(rootDir, absPath));
    if (!relPath || isIgnoredPath(relPath, ignorePaths)) continue;

    if (entry.isDirectory()) {
      walkDirectory(rootDir, absPath, ignorePaths, files);
    } else if (entry.isFile()) {
      const fileEntry = readFileEntry(absPath, relPath);
      if (fileEntry) files.push(fileEntry);
    }
  }
}

export function scanDirectory(rootDir, config = {}) {
  const resolvedRoot = path.resolve(rootDir);
  if (!fs.existsSync(resolvedRoot) || !fs.statSync(resolvedRoot).isDirectory()) {
    throw new Error(`Scan path does not exist or is not a directory: ${resolvedRoot}`);
  }

  const ignorePaths = config.ignorePaths || [];
  const files = [];
  walkDirectory(resolvedRoot, resolvedRoot, ignorePaths, files);

  return {
    mode: 'directory',
    rootDir: resolvedRoot,
    files,
  };
}
