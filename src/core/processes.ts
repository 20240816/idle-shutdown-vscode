import { execFile } from 'node:child_process';

export interface ProcessRow {
  pid: number;
  ppid: number;
  command: string;
}

export interface ProcessQuery {
  platform?: NodeJS.Platform;
  timeoutMs?: number;
}

function run(command: string, args: string[], timeoutMs: number): Promise<string> {
  return new Promise((resolve) => {
    execFile(
      command,
      args,
      { timeout: timeoutMs, maxBuffer: 16 * 1024 * 1024, windowsHide: true },
      (error, stdout) => {
        resolve(error && !stdout ? '' : stdout);
      },
    );
  });
}

export function parsePosixPs(output: string): ProcessRow[] {
  const rows: ProcessRow[] = [];
  for (const line of output.split('\n')) {
    const match = /^\s*(\d+)\s+(\d+)\s+(.+)$/.exec(line);
    if (!match) {
      continue;
    }
    rows.push({ pid: Number(match[1]), ppid: Number(match[2]), command: match[3] });
  }
  return rows;
}

export function parseWindowsProcesses(output: string): ProcessRow[] {
  const rows: ProcessRow[] = [];
  for (const line of output.split(/\r?\n/)) {
    if (!line.trim()) {
      continue;
    }
    const first = line.indexOf('\t');
    const second = first < 0 ? -1 : line.indexOf('\t', first + 1);
    if (first < 0 || second < 0) {
      continue;
    }
    const pid = Number(line.slice(0, first).trim());
    const ppid = Number(line.slice(first + 1, second).trim());
    if (!Number.isFinite(pid) || !Number.isFinite(ppid)) {
      continue;
    }
    rows.push({ pid, ppid, command: line.slice(second + 1).trim() });
  }
  return rows;
}

const WINDOWS_QUERY =
  'Get-CimInstance Win32_Process | ForEach-Object { ' +
  '"{0}`t{1}`t{2}" -f $_.ProcessId, $_.ParentProcessId, $_.CommandLine }';

export async function listProcesses(query: ProcessQuery = {}): Promise<ProcessRow[]> {
  const platform = query.platform ?? process.platform;
  const timeoutMs = query.timeoutMs ?? 15_000;
  if (platform === 'win32') {
    const out = await run(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', WINDOWS_QUERY],
      timeoutMs,
    );
    return parseWindowsProcesses(out);
  }
  const out = await run('ps', ['-eo', 'pid=,ppid=,args='], timeoutMs);
  return parsePosixPs(out);
}

export function ancestorPids(rows: ProcessRow[], startPid: number): Set<number> {
  const parentOf = new Map<number, number>();
  for (const row of rows) {
    parentOf.set(row.pid, row.ppid);
  }
  const seen = new Set<number>();
  let pid = startPid;
  while (pid > 1 && !seen.has(pid)) {
    seen.add(pid);
    pid = parentOf.get(pid) ?? 0;
  }
  return seen;
}

const SCRIPT_HOSTS = new Set([
  'node',
  'node.exe',
  'npm',
  'npm.cmd',
  'npx',
  'npx.cmd',
  'pnpm',
  'pnpm.cmd',
  'yarn',
  'yarn.cmd',
  'bun',
  'bun.exe',
  'deno',
  'deno.exe',
]);

/** Executable name of a command line, without directory or quotes. */
export function executableName(command: string): string {
  const trimmed = command.trim();
  if (!trimmed) {
    return '';
  }
  let token = trimmed;
  if (token.startsWith('"') || token.startsWith("'")) {
    const quote = token[0];
    const end = token.indexOf(quote, 1);
    token = end > 0 ? token.slice(1, end) : token.slice(1);
  } else {
    const space = token.search(/\s/);
    if (space > 0) {
      token = token.slice(0, space);
    }
  }
  const base = token.replace(/\\/g, '/').split('/').pop() ?? '';
  return base;
}

function isScriptHost(executable: string): boolean {
  return SCRIPT_HOSTS.has(executable.toLowerCase());
}

/**
 * True when the process looks like an agent runtime. The executable name is
 * matched first so a folder or workspace named "claude" never turns the whole
 * VS Code process tree into agent activity; script-hosted CLIs (node, bun and
 * friends) may also match anywhere in their arguments.
 */
export function matchesAgentProcess(command: string, patterns: string[]): boolean {
  if (!command.trim() || patterns.length === 0) {
    return false;
  }
  const executable = executableName(command).toLowerCase();
  if (!executable) {
    return false;
  }
  const commandLine = command.toLowerCase();
  const scriptHost = isScriptHost(executable);
  for (const raw of patterns) {
    const pattern = raw.trim().toLowerCase();
    if (!pattern) {
      continue;
    }
    if (executable.includes(pattern)) {
      return true;
    }
    if (scriptHost && commandLine.includes(pattern)) {
      return true;
    }
  }
  return false;
}

/**
 * Leaf descendants of matching agent processes: the commands those agents
 * are actually running right now. The agent process itself is never reported,
 * so an idle agent CLI or server does not keep the watchdog awake.
 */
export function watchedDescendants(
  rows: ProcessRow[],
  agentPatterns: string[],
  excludePids: Iterable<number> = [],
): ProcessRow[] {
  const patterns = agentPatterns.filter((pattern) => pattern.trim().length > 0);
  if (patterns.length === 0) {
    return [];
  }
  const excluded = new Set(excludePids);
  const childrenByParent = new Map<number, ProcessRow[]>();
  const roots = new Set<number>();
  for (const row of rows) {
    if (!excluded.has(row.pid) && matchesAgentProcess(row.command, patterns)) {
      roots.add(row.pid);
    }
    const siblings = childrenByParent.get(row.ppid);
    if (siblings) {
      siblings.push(row);
    } else {
      childrenByParent.set(row.ppid, [row]);
    }
  }
  if (roots.size === 0) {
    return [];
  }

  const visited = new Set<number>(roots);
  const descendants = new Set<number>();
  const stack = [...roots];
  while (stack.length > 0) {
    const pid = stack.pop() as number;
    for (const child of childrenByParent.get(pid) ?? []) {
      if (visited.has(child.pid) || excluded.has(child.pid)) {
        continue;
      }
      visited.add(child.pid);
      descendants.add(child.pid);
      stack.push(child.pid);
    }
  }

  const leaves: ProcessRow[] = [];
  for (const row of rows) {
    if (!descendants.has(row.pid)) {
      continue;
    }
    const children = childrenByParent.get(row.pid) ?? [];
    if (children.length === 0) {
      leaves.push(row);
    }
  }
  return leaves;
}
