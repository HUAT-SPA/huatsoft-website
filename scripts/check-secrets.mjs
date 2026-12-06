// 提交前 / CI 中检查：仓库里有没有误提交的密钥。
// 运行：npm run check:secrets
// 发现可疑内容会列出文件和行号，并以非 0 退出码结束（CI 会失败）。

import { execSync } from 'node:child_process';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const PATTERNS = [
  { name: 'OpenAI / 兼容格式 API Key', re: /\bsk-[A-Za-z0-9_-]{20,}/ },
  { name: 'Anthropic API Key', re: /\bsk-ant-[A-Za-z0-9_-]{20,}/ },
  { name: 'AWS Access Key', re: /\bAKIA[0-9A-Z]{16}\b/ },
  { name: '阿里云 AccessKey', re: /\bLTAI[0-9A-Za-z]{12,}\b/ },
  { name: '腾讯云 SecretId', re: /\bAKID[0-9A-Za-z]{13,}\b/ },
  { name: 'GitHub Token', re: /\b(ghp|gho|ghs|ghu)_[A-Za-z0-9]{36}\b|\bgithub_pat_[A-Za-z0-9_]{20,}/ },
  { name: '私钥文件内容', re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
];

const SKIP_DIRS = new Set(['node_modules', 'dist', '.astro', '.git']);
const BINARY_EXT = /\.(png|jpe?g|gif|webp|ico|woff2?|ttf|pdf|zip)$/i;

function listFiles() {
  try {
    return execSync('git ls-files', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).split('\n').filter(Boolean);
  } catch {
    // 不在 git 仓库里时，退回到遍历目录
    const out = [];
    const walk = (dir) => {
      for (const name of readdirSync(dir)) {
        if (SKIP_DIRS.has(name)) continue;
        const p = join(dir, name);
        if (statSync(p).isDirectory()) walk(p);
        else out.push(relative(process.cwd(), p));
      }
    };
    walk(process.cwd());
    return out;
  }
}

const problems = [];
for (const file of listFiles()) {
  const base = file.split(/[\\/]/).pop();
  if (/^\.env(\..+)?$/.test(base) && base !== '.env.example') {
    problems.push(`${file}: 不应提交 .env 文件`);
    continue;
  }
  if (BINARY_EXT.test(file)) continue;
  let text;
  try {
    text = readFileSync(file, 'utf8');
  } catch {
    continue;
  }
  text.split('\n').forEach((line, i) => {
    for (const { name, re } of PATTERNS) {
      if (re.test(line)) problems.push(`${file}:${i + 1}: 疑似 ${name}`);
    }
  });
}

if (problems.length) {
  console.error('❌ 发现疑似密钥，请删除后再提交（已经推送过的密钥要立刻作废重建）：');
  for (const p of problems) console.error('  ' + p);
  process.exit(1);
}
console.log('✅ 未发现疑似密钥');
