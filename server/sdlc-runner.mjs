import { execFile, spawn } from 'node:child_process';
import { constants } from 'node:fs';
import { access, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import { uuid } from './interaction-protocol.mjs';

async function commandFor(workspace, configDir) {
  const windows = process.platform === 'win32';
  const wsl = windows && /^\\\\(?:wsl\.localhost|wsl\$)\\([^\\]+)(.*)$/i.exec(workspace.root);
  if (wsl) {
    const directory = wsl[2].replaceAll('\\', '/') || '/';
    const source = /^\\\\(?:wsl\.localhost|wsl\$)\\([^\\]+)(.*)$/i.exec(configDir || '');
    const base = ['--distribution', wsl[1], '--cd', directory, '--exec'];
    if (source?.[1].toLowerCase() === wsl[1].toLowerCase()) base.push('env', 'CLAUDE_CONFIG_DIR=' + source[2].replaceAll('\\', '/'));
    return { executable: path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'wsl.exe'), base: [...base, 'claude'], cwd: undefined, config: '' };
  }
  const exe = windows ? 'claude.exe' : 'claude';
  let executable;
  const folders = [path.join(homedir(), '.local', 'bin'), path.join(homedir(), '.claude', 'bin'),
    ...(windows && process.env.LOCALAPPDATA ? [path.join(process.env.LOCALAPPDATA, 'Programs', 'claude')] : []),
    ...(process.env.PATH || '').split(path.delimiter).filter((folder) => path.isAbsolute(folder))];
  for (const folder of folders) {
    const candidate = path.join(folder, exe);
    try {
      await access(candidate, constants.X_OK);
      if ((await stat(candidate)).isFile()) { executable = candidate; break; }
    } catch { /* Try the next native installation. */ }
  }
  if (!executable) throw new Error('Không tìm thấy Claude Code CLI.');
  return { executable, base: [], cwd: workspace.root, config: windows && typeof configDir === 'string' && /^\\\\wsl/i.test(configDir) ? '' : configDir };
}

function environment(config) {
  const env = { ...process.env };
  if (config) env.CLAUDE_CONFIG_DIR = config;
  else delete env.CLAUDE_CONFIG_DIR;
  return env;
}

// Ask the CLI for local login status only. Never persist stdout, stderr,
// account identifiers, credentials or the contents of a prompt.
export async function probeClaude(workspace, configDir, signal) {
  const missing = { key: 'cli', label: 'Claude Code CLI', status: 'block', detail: 'Không mở được Claude Code.',
    fix: 'Cài Claude Code gốc hoặc kiểm tra PATH trong môi trường của checkout rồi mở lại Orbit.' };
  let command;
  try { command = await commandFor(workspace, configDir); } catch { return missing; }
  const { executable, base, cwd, config } = command;
  const scope = base.length ? 'WSL · ' + base[1] : 'Máy cục bộ';
  return new Promise((resolve) => {
    const child = execFile(executable, [...base, 'auth', 'status'], {
      cwd, env: environment(config), windowsHide: true, timeout: 6500, maxBuffer: 64000, signal, killSignal: 'SIGKILL',
    }, (error, stdout) => {
      if (error && (typeof error.code === 'string' || error.code === 127)) return resolve(missing);
      let loggedIn;
      try { loggedIn = JSON.parse(stdout).loggedIn; } catch { /* Older versions may not support JSON. */ }
      const result = { key: 'cli', label: 'Claude Code CLI' };
      if (loggedIn === false && !process.env.ANTHROPIC_API_KEY && !process.env.ANTHROPIC_AUTH_TOKEN) resolve({ ...result, status: 'block', detail: scope + ' · Chưa đăng nhập.',
        fix: 'Chạy claude auth login trong đúng môi trường và thư mục cấu hình của Orbit.' });
      else if (!error && loggedIn === true) resolve({ ...result, status: 'pass', detail: scope + ' · Đã đăng nhập.' });
      else resolve({ ...result, status: 'warn', detail: scope + ' · Chưa xác minh được đăng nhập.',
        fix: 'Kiểm tra claude auth status trong đúng môi trường hoặc cập nhật CLI.' });
    });
    child.stdin?.end();
  });
}

export async function runClaude({ workspace, configDir, prompt, skill, agent, sessionId, resume, forkFrom, signal }) {
  const { executable, base, cwd, config } = await commandFor(workspace, configDir);
  const env = environment(config);
  const args = [...base, '--print', '--output-format', 'json', '--permission-mode', 'default',
    resume ? '--resume' : '--session-id', sessionId];
  if (agent) args.push('--agent', agent);
  if (forkFrom) args.push('--resume', forkFrom, '--fork-session');
  return new Promise((resolve, reject) => {
    const child = spawn(executable, args, { cwd, env, signal, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    let output = '';
    let errors = '';
    child.stdin.on('error', (error) => { if (error.code !== 'EPIPE') reject(error); });
    child.stdout.on('data', (chunk) => { output = (output + chunk).slice(-2_500_000); });
    child.stderr.on('data', (chunk) => { errors = (errors + chunk).slice(-12_000); });
    child.once('error', (error) => {
      reject(error.code === 'ENOENT' ? new Error('Không tìm thấy Claude Code. Cài CLI gốc hoặc thêm claude vào PATH rồi mở lại Orbit.') : error);
    });
    child.once('close', (code) => {
      let result;
      try { result = JSON.parse(output.trim()); } catch { /* Claude may report startup errors in stderr. */ }
      const error = typeof result?.result === 'string' ? result.result : '';
      if (code !== 0 || !result || result.is_error || (Array.isArray(result.permission_denials) && result.permission_denials.length)) {
        reject(new Error((error || errors.trim() || output.trim() || 'Claude Code kết thúc với mã ' + code).slice(0, 100_000)));
      } else resolve({ text: error.slice(0, 150_000), usage: result.usage, sessionId: uuid.test(result.session_id || '') ? result.session_id : sessionId });
    });
    child.stdin.end(skill ? '/' + skill + ' ' + prompt : prompt);
  });
}
