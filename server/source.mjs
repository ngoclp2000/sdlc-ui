import { opendir } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';

function sourceAt(configDir, origin, paths = path, platform = process.platform) {
  return { configDir, projectsDir: paths.join(configDir, 'projects'), origin, platform };
}

function expandHome(value, home, paths) {
  if (value === '~') return home;
  if (value.startsWith('~/') || (paths.sep === '\\' && value.startsWith('~\\'))) {
    return paths.join(home, value.slice(2));
  }
  return value;
}

export function defaultClaudeSource(configDir) {
  const home = homedir();
  const configured = configDir ?? process.env.CLAUDE_CONFIG_DIR?.trim();
  return configured
    ? sourceAt(path.resolve(expandHome(configured, home, path)), 'environment')
    : sourceAt(path.join(home, '.claude'), 'home');
}

export function customClaudeSource(value, { paths = path, home = homedir(), platform = process.platform, configRoot = false } = {}) {
  if (typeof value !== 'string' || !value.trim() || value.includes('\0')) {
    throw new Error('Nhập đường dẫn tới thư mục Claude Code.');
  }
  const entered = expandHome(value.trim(), home, paths);
  if (!paths.isAbsolute(entered)) throw new Error('Nhập đường dẫn tuyệt đối hoặc đường dẫn bắt đầu bằng ~/.');
  if (paths.sep === '\\' && /^[\\/](?![\\/])/.test(entered)) {
    throw new Error('Trên Windows, dùng đường dẫn có ổ đĩa hoặc đường dẫn UNC của WSL.');
  }
  const folder = paths.resolve(entered);
  const leaf = paths.basename(folder);
  const selectedProjects = !configRoot && (paths.sep === '\\' ? leaf.toLowerCase() : leaf) === 'projects';
  return sourceAt(selectedProjects ? paths.dirname(folder) : folder, 'custom', paths, platform);
}

async function openProjects(source) {
  let directory;
  try {
    directory = await opendir(source.projectsDir);
  } catch (error) {
    if (['ENOENT', 'ENOTDIR'].includes(error.code)) {
      throw new Error('Không tìm thấy thư mục projects. Hãy chọn thư mục cấu hình Claude Code hoặc chọn trực tiếp thư mục projects.');
    }
    if (['EACCES', 'EPERM'].includes(error.code)) throw new Error('Orbit chưa có quyền đọc thư mục projects đã chọn.');
    throw new Error('Không thể mở thư mục projects. Kiểm tra đường dẫn và kết nối tới thư mục đó.');
  }
  await directory.close();
}

export async function verifyClaudeSource(source) {
  let timer;
  try {
    const deadline = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('Thư mục phản hồi quá chậm. Với WSL, hãy kiểm tra distro đang chạy rồi thử lại.')), 10_000);
    });
    await Promise.race([openProjects(source), deadline]);
  } finally {
    clearTimeout(timer);
  }
}

export function configFolderMessage(source, error) {
  if (!source) return 'Không đọc được log Claude Code.';
  if (['EACCES', 'EPERM'].includes(error.code)) return 'Orbit chưa có quyền đọc log tại thư mục đang quét.';
  return 'Không đọc được log tại thư mục đang quét. Kiểm tra đường dẫn và quyền truy cập.';
}
