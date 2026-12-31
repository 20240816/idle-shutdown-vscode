export const DEFAULT_IGNORED_WORKSPACE_FOLDERS = [
  '.git',
  'node_modules',
  'dist',
  'out',
  'build',
  'target',
  'coverage',
  '.next',
  '.cache',
  '__pycache__',
  '.venv',
  '.turbo',
];

/**
 * True when any folder segment of the path is in the ignore list. Matching is
 * case-insensitive so Windows paths behave like Linux and macOS ones.
 */
export function isIgnoredWorkspacePath(fsPath: string, ignoredFolders: Iterable<string>): boolean {
  const ignored = new Set<string>();
  for (const folder of ignoredFolders) {
    const name = folder.trim().toLowerCase();
    if (name) {
      ignored.add(name);
    }
  }
  if (ignored.size === 0) {
    return false;
  }
  return fsPath
    .replace(/\\/g, '/')
    .split('/')
    .some((segment) => ignored.has(segment.toLowerCase()));
}
