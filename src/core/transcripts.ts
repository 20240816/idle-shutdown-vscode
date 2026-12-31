import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { t } from '../i18n';

export interface TranscriptHit {
  tool: string;
  ageSeconds: number;
}

export interface TranscriptScanOptions {
  now?: number;
  graceSeconds?: number;
  home?: string;
  env?: NodeJS.ProcessEnv;
  platform?: NodeJS.Platform;
  maxDepth?: number;
  maxFilesPerDirectory?: number;
}

interface PathContext {
  home: string;
  env: NodeJS.ProcessEnv;
  platform: NodeJS.Platform;
}

function envLookup(env: NodeJS.ProcessEnv, name: string, platform: NodeJS.Platform): string | undefined {
  if (platform !== 'win32') {
    return env[name];
  }
  const lower = name.toLowerCase();
  const key = Object.keys(env).find((candidate) => candidate.toLowerCase() === lower);
  return key ? env[key] : undefined;
}

/**
 * Expands `~` and `%VAR%` in a configured directory. Returns null when the
 * path is empty or references an environment variable that is not set on this
 * machine (for example the `%APPDATA%` default when running on Linux).
 */
export function expandConfiguredPath(raw: string, context: Partial<PathContext> = {}): string | null {
  const home = context.home ?? os.homedir();
  const env = context.env ?? process.env;
  const platform = context.platform ?? process.platform;
  let value = raw.trim();
  if (!value) {
    return null;
  }
  if (value === '~') {
    value = home;
  } else if (value.startsWith('~/') || value.startsWith('~\\')) {
    value = path.join(home, value.slice(2));
  }
  let missing = false;
  value = value.replace(/%([^%]+)%/g, (match, name: string) => {
    const replacement = envLookup(env, name, platform);
    if (replacement === undefined) {
      missing = true;
      return match;
    }
    return replacement;
  });
  if (missing) {
    return null;
  }
  return value;
}

export function transcriptToolName(directory: string): string {
  const normalized = directory.replace(/\\/g, '/').toLowerCase();
  if (normalized.includes('/.claude')) {
    return 'Claude Code';
  }
  if (normalized.includes('/.codex')) {
    return 'Codex';
  }
  if (normalized.includes('/.gemini')) {
    return 'Gemini CLI';
  }
  if (normalized.includes('opencode')) {
    return 'OpenCode';
  }
  if (normalized.includes('/.copilot')) {
    return 'Copilot';
  }
  const trimmed = directory.replace(/[\\/]+$/, '');
  const base = trimmed.replace(/\\/g, '/').split('/').pop();
  return base || trimmed || t('activity.chatLogs');
}

function newestFile(
  target: string,
  budget: { left: number },
  depth: number,
  maxDepth: number,
): number | null {
  if (budget.left <= 0) {
    return null;
  }
  let stat: fs.Stats;
  try {
    stat = fs.statSync(target);
  } catch {
    return null;
  }
  if (stat.isFile()) {
    budget.left -= 1;
    return stat.mtimeMs;
  }
  if (!stat.isDirectory() || depth > maxDepth) {
    return null;
  }
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(target, { withFileTypes: true });
  } catch {
    return null;
  }
  let newest: number | null = null;
  for (const entry of entries) {
    if (budget.left <= 0) {
      break;
    }
    if (entry.isSymbolicLink() || (!entry.isFile() && !entry.isDirectory())) {
      continue;
    }
    const found = newestFile(path.join(target, entry.name), budget, depth + 1, maxDepth);
    if (found !== null && (newest === null || found > newest)) {
      newest = found;
    }
  }
  return newest;
}

/**
 * Reports configured agent transcript folders whose newest file was written
 * within the grace window. Tool-agnostic: anything that keeps session files
 * up to date while an agent works can be watched this way.
 */
export function scanTranscriptDirectories(
  directories: string[],
  options: TranscriptScanOptions = {},
): TranscriptHit[] {
  const now = options.now ?? Date.now();
  const graceSeconds = options.graceSeconds ?? 45;
  const maxDepth = options.maxDepth ?? 6;
  const maxFiles = options.maxFilesPerDirectory ?? 5000;
  const hits: TranscriptHit[] = [];
  const seen = new Set<string>();

  for (const raw of directories) {
    const expanded = expandConfiguredPath(raw, options);
    if (!expanded) {
      continue;
    }
    const resolved = path.resolve(expanded);
    if (seen.has(resolved)) {
      continue;
    }
    seen.add(resolved);
    const newest = newestFile(resolved, { left: maxFiles }, 0, maxDepth);
    if (newest === null) {
      continue;
    }
    const ageSeconds = (now - newest) / 1000;
    if (ageSeconds <= graceSeconds) {
      hits.push({ tool: transcriptToolName(resolved), ageSeconds: Math.max(0, ageSeconds) });
    }
  }
  return hits;
}
