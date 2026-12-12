// 生成任务看板数据 board/data/tasks.json
//
// 线上（GitHub Actions 中自动运行）：
//   GITHUB_TOKEN=... GITHUB_REPOSITORY=owner/repo node scripts/board/build-data.mjs
// 本地用真实仓库数据（需已 gh auth login）：
//   node scripts/board/build-data.mjs --repo owner/repo
// 本地用示例数据开发前端（不联网）：
//   node scripts/board/build-data.mjs --sample
//
// 只输出 GitHub 用户名，不输出邮箱、真实姓名等任何其他个人信息。

import { readFileSync, readdirSync, writeFileSync, mkdirSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { stripFrontMatter, parseCard, classifyLabels } from './parse-card.mjs';

const args = process.argv.slice(2);
const argVal = (name) => {
  const i = args.indexOf(name);
  return i === -1 ? undefined : args[i + 1];
};
const SAMPLE = args.includes('--sample');
const OUT = argVal('--out') || (SAMPLE ? 'board/data/tasks.sample.json' : 'board/data/tasks.json');

/** 由 issue 状态、负责人、关联 PR 推导看板状态 */
function deriveStatus({ state, labels, assignees, prs }) {
  if (state === 'CLOSED') return 'done';
  if (prs.some((p) => p.state === 'OPEN' && !p.isDraft) || labels.includes('待验收')) return 'review';
  if (assignees.length) return 'doing';
  return 'todo';
}

function toTask(raw) {
  const { body } = stripFrontMatter(raw.body || '');
  const card = parseCard(body);
  const cls = classifyLabels(raw.labels);
  const prs = raw.prs;
  const assignees = raw.assignees.map((login) => {
    const mine = prs.filter((p) => p.author === login);
    const pr = mine.find((p) => p.state === 'MERGED') || mine.find((p) => p.state === 'OPEN') || null;
    return { login, pr: pr ? { number: pr.number, url: pr.url, state: pr.state } : null };
  });
  return {
    number: raw.number,
    title: raw.title,
    url: raw.url,
    milestone: raw.milestone,
    status: deriveStatus({ ...raw, prs }),
    closedAt: raw.closedAt || null,
    labels: raw.labels,
    ...cls,
    assignees,
    prs: prs.map(({ number, url, state, isDraft, author }) => ({ number, url, state, isDraft, author })),
    ...card,
  };
}

// ---------- 示例数据 ----------

function loadSample() {
  const dir = 'issues/v0.1';
  const files = readdirSync(dir).filter((f) => f.endsWith('.md')).sort();
  const base = 'https://github.com/OWNER/huatsoft-website';
  // 示例状态：让四个看板列都有内容
  const mock = {
    0: { assignees: ['member-a', 'member-b', 'member-c', 'member-d'], prs: [['member-a', 'MERGED'], ['member-b', 'OPEN']] },
    1: { assignees: ['member-a'], prs: [] },
    2: { assignees: ['member-e'], prs: [] },
    4: { assignees: ['member-f'], prs: [['member-f', 'OPEN']] },
    10: { assignees: ['member-c'], prs: [['member-c', 'MERGED']], closed: true },
  };
  let prNo = 20;
  return files.map((f, i) => {
    const text = readFileSync(join(dir, f), 'utf8');
    const { meta } = stripFrontMatter(text);
    const m = mock[i] || { assignees: [], prs: [] };
    const number = i + 1;
    return {
      number,
      title: meta.title || f,
      body: text,
      url: `${base}/issues/${number}`,
      state: m.closed ? 'CLOSED' : 'OPEN',
      closedAt: m.closed ? '2026-12-06T10:00:00Z' : null,
      milestone: 'v0.1',
      labels: (meta.labels || '').split(',').map((s) => s.trim()).filter(Boolean),
      assignees: m.assignees,
      prs: m.prs.map(([author, state]) => {
        prNo += 1;
        return { number: prNo, url: `${base}/pull/${prNo}`, state, isDraft: false, author };
      }),
    };
  });
}

// ---------- PR 关联校验 ----------

const REF_ITEM_SRC =
  '(?:https?:\\/\\/github\\.com\\/[A-Za-z0-9_.-]+\\/[A-Za-z0-9_.-]+\\/issues\\/\\d+\\b|[A-Za-z0-9_.-]+\\/[A-Za-z0-9_.-]+#\\d+\\b|(?<![/A-Za-z0-9_.-])#\\d+\\b)';
const LINK_KEYWORD_RE = new RegExp(
  `(?:\\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?|refs?|references|relat(?:es|ed)\\s+to)|关联)[ \\t]*[:：]?[ \\t]*(${REF_ITEM_SRC}(?:(?:[ \\t]*(?:,|，|、|&|\\band\\b)[ \\t]*|[ \\t]+)${REF_ITEM_SRC})*)`,
  'gi',
);
const REF_TOKEN_RE =
  /https?:\/\/github\.com\/([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)\/issues\/(\d+)\b|([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)#(\d+)\b|(?<![/A-Za-z0-9_.-])#(\d+)\b/gi;

function collectRefs(text, repoLower, out) {
  REF_TOKEN_RE.lastIndex = 0;
  let m;
  while ((m = REF_TOKEN_RE.exec(text)) !== null) {
    if (m[1]) {
      if (!repoLower || m[1].toLowerCase() === repoLower) out.add(Number(m[2]));
    } else if (m[3]) {
      if (!repoLower || m[3].toLowerCase() === repoLower) out.add(Number(m[4]));
    } else if (m[5]) {
      out.add(Number(m[5]));
    }
  }
}

/** 从 PR 当前正文提取明确关联的 issue 编号集合，避免 CrossReferencedEvent 历史残留 */
export function extractLinkedIssues(body, repo = '') {
  const linked = new Set();
  if (!body) return linked;
  const repoLower = repo ? repo.toLowerCase() : '';
  const cleaned = String(body)
    .replace(/\r\n/g, '\n')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/```[\s\S]*?```/g, '');

  LINK_KEYWORD_RE.lastIndex = 0;
  let m;
  while ((m = LINK_KEYWORD_RE.exec(cleaned)) !== null) {
    collectRefs(m[1], repoLower, linked);
  }

  let inIssueSection = false;
  for (const line of cleaned.split('\n')) {
    if (/^#{1,6}\s*关联\s*issue\b/i.test(line)) {
      inIssueSection = true;
      continue;
    }
    if (/^#{1,6}\s+/.test(line)) {
      inIssueSection = false;
      continue;
    }
    if (inIssueSection) collectRefs(line, repoLower, linked);
  }

  return linked;
}

// ---------- GitHub 数据 ----------

const QUERY = `
query($owner: String!, $name: String!, $cursor: String) {
  repository(owner: $owner, name: $name) {
    issues(first: 50, after: $cursor, states: [OPEN, CLOSED], orderBy: {field: CREATED_AT, direction: ASC}) {
      pageInfo { hasNextPage endCursor }
      nodes {
        number title body url state closedAt
        milestone { title }
        labels(first: 20) { nodes { name } }
        assignees(first: 10) { nodes { login } }
        closedByPullRequestsReferences(first: 20, includeClosedPrs: true) {
          nodes { number url state isDraft author { login } }
        }
        timelineItems(itemTypes: [CROSS_REFERENCED_EVENT], first: 100) {
          nodes {
            ... on CrossReferencedEvent {
              source { ... on PullRequest { number url state isDraft body author { login } } }
            }
          }
        }
      }
    }
  }
}`;

async function loadGitHub() {
  const repo = argVal('--repo') || process.env.GITHUB_REPOSITORY;
  if (!repo) throw new Error('缺少仓库：设置 GITHUB_REPOSITORY 或传 --repo owner/repo');
  let token = process.env.GITHUB_TOKEN;
  if (!token) {
    try {
      token = execSync('gh auth token', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    } catch {
      throw new Error('缺少 GITHUB_TOKEN，且无法通过 gh auth token 获取');
    }
  }
  const [owner, name] = repo.split('/');
  const out = [];
  let cursor = null;
  do {
    const res = await fetch('https://api.github.com/graphql', {
      method: 'POST',
      headers: { Authorization: `bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: QUERY, variables: { owner, name, cursor } }),
    });
    const json = await res.json();
    if (!res.ok || json.errors) throw new Error('GitHub API 错误：' + JSON.stringify(json.errors || json));
    const page = json.data.repository.issues;
    for (const n of page.nodes) {
      if (!n.milestone) continue; // 只收进了版本里程碑的任务卡
      const prMap = new Map();
      const addPr = (p) => {
        if (p && p.number && !prMap.has(p.number)) {
          prMap.set(p.number, { number: p.number, url: p.url, state: p.state, isDraft: p.isDraft, author: p.author?.login || '' });
        }
      };
      n.closedByPullRequestsReferences.nodes.forEach(addPr);
      n.timelineItems.nodes.forEach((t) => {
        // CrossReferencedEvent 不会因 PR 正文修改而移除，需校验 PR 当前正文仍关联本 issue
        if (t.source && extractLinkedIssues(t.source.body, repo).has(n.number)) {
          addPr(t.source);
        }
      });
      out.push({
        number: n.number,
        title: n.title,
        body: n.body,
        url: n.url,
        state: n.state,
        closedAt: n.closedAt,
        milestone: n.milestone.title,
        labels: n.labels.nodes.map((l) => l.name),
        assignees: n.assignees.nodes.map((a) => a.login),
        prs: [...prMap.values()],
      });
    }
    cursor = page.pageInfo.hasNextPage ? page.pageInfo.endCursor : null;
  } while (cursor);
  return { repo, raws: out };
}

// ---------- 主流程 ----------

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const { repo, raws } = SAMPLE ? { repo: 'OWNER/huatsoft-website', raws: loadSample() } : await loadGitHub();
  const data = {
    generatedAt: new Date().toISOString(),
    sample: SAMPLE,
    repo,
    repoUrl: `https://github.com/${repo}`,
    tasks: raws.map(toTask),
  };
  mkdirSync(OUT.replace(/[\\/][^\\/]+$/, ''), { recursive: true });
  writeFileSync(OUT, JSON.stringify(data, null, 2) + '\n');
  console.log(`✓ ${data.tasks.length} 个任务 → ${OUT}`);
}
