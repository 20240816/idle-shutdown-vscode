import { execFile } from 'node:child_process';
import { t } from '../i18n';

export interface PowerCommand {
  file: string;
  args: string[];
  display: string;
}

export interface ExecResult {
  exitCode: number | null;
  stderr: string;
  error?: string;
}

export type ExecFileFn = (file: string, args: string[]) => Promise<ExecResult>;

export interface PoweroffResult {
  ok: boolean;
  detail?: string;
}

export function poweroffCandidates(platform: NodeJS.Platform): PowerCommand[] {
  if (platform === 'win32') {
    return [{ file: 'shutdown', args: ['/s', '/t', '0'], display: 'shutdown /s /t 0' }];
  }
  if (platform === 'darwin') {
    return [
      {
        file: 'osascript',
        args: ['-e', 'tell application "System Events" to shut down'],
        display: 'osascript -e \'tell application "System Events" to shut down\'',
      },
    ];
  }
  return [
    { file: 'systemctl', args: ['poweroff'], display: 'systemctl poweroff' },
    { file: 'shutdown', args: ['-h', 'now'], display: 'shutdown -h now' },
  ];
}

export function platformLabel(platform: NodeJS.Platform): string {
  if (platform === 'win32') {
    return 'Windows';
  }
  if (platform === 'darwin') {
    return 'macOS';
  }
  if (platform === 'linux') {
    return 'Linux';
  }
  return platform;
}

export const execFileResult: ExecFileFn = (file, args) =>
  new Promise((resolve) => {
    execFile(file, args, { timeout: 20_000, windowsHide: true }, (error, _stdout, stderr) => {
      const err = error as NodeJS.ErrnoException | null;
      if (!err) {
        resolve({ exitCode: 0, stderr: stderr ?? '' });
        return;
      }
      const exitCode = typeof err.code === 'number' ? err.code : null;
      resolve({
        exitCode,
        stderr: stderr ?? '',
        error: err.message,
      });
    });
  });

export async function runPoweroff(
  platform: NodeJS.Platform,
  exec: ExecFileFn = execFileResult,
): Promise<PoweroffResult> {
  const candidates = poweroffCandidates(platform);
  let detail = '';
  for (const candidate of candidates) {
    const result = await exec(candidate.file, candidate.args);
    if (result.exitCode === 0) {
      return { ok: true };
    }
    const reason =
      result.stderr.trim() ||
      result.error ||
      (result.exitCode === null
        ? t('power.exitCodeUnknown')
        : t('power.exitCode', { code: result.exitCode }));
    detail = t('power.failed', { command: candidate.display, reason });
  }
  return { ok: false, detail };
}
