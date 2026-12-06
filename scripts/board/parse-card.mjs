// 把任务卡 Markdown 正文解析成结构化字段，供看板显示。
// 线上（GitHub issue 正文）和本地示例（issues/v0.1/*.md）共用这一份解析逻辑。

/** 去掉开头的 --- 头部（只有本地文件才有） */
export function stripFrontMatter(md) {
  if (!md.startsWith('---')) return { meta: {}, body: md };
  const end = md.indexOf('\n---', 3);
  if (end === -1) return { meta: {}, body: md };
  const meta = {};
  for (const line of md.slice(3, end).split('\n')) {
    const m = line.match(/^(\w+):\s*(.*)$/);
    if (m) meta[m[1]] = m[2].trim();
  }
  return { meta, body: md.slice(end + 4).replace(/^\r?\n/, '') };
}

/**
 * 解析正文：
 * - 开头的引用块（> ...）→ note
 * - 每个 "## 标题" → 一个 section，内容拆成 items（列表项）和 text（段落）
 * - "## 角色" 里的 "- 键：值" → roles 对象
 */
export function parseCard(body) {
  const lines = body.replace(/\r/g, '').split('\n');
  const noteLines = [];
  const sections = [];
  let cur = null;

  for (const raw of lines) {
    const line = raw.trimEnd();
    const h = line.match(/^##\s+(.+)$/);
    if (h) {
      cur = { title: h[1].trim(), items: [], text: [] };
      sections.push(cur);
      continue;
    }
    if (!cur) {
      if (line.startsWith('>')) noteLines.push(line.replace(/^>\s?/, ''));
      continue;
    }
    if (!line.trim() || line.trim().startsWith('<!--')) continue;

    const item = line.match(/^(\s*)(?:[-*]|\d+\.)\s+(?:\[( |x)\]\s+)?(.*)$/);
    if (item) {
      const depth = item[1].length >= 2 ? 1 : 0;
      cur.items.push({ text: item[3], depth, checkbox: item[2] !== undefined });
    } else {
      cur.text.push(line.trim());
    }
  }

  const roles = {};
  const roleSec = sections.find((s) => s.title === '角色');
  if (roleSec) {
    for (const it of roleSec.items) {
      const m = it.text.match(/^([^：:]+)[：:]\s*(.*)$/);
      if (m) roles[m[1].trim()] = m[2].trim();
    }
  }

  const pick = (name) => sections.find((s) => s.title === name) || null;
  const summarySec = pick('为谁解决什么');

  return {
    note: noteLines.join(' ').trim(),
    summary: summarySec ? summarySec.text.join(' ') : '',
    todo: pick('要做什么'),
    notDo: pick('不做什么'),
    acceptance: pick('验收用例'),
    refs: pick('参考'),
    roles,
  };
}

/** 从标签里提取分组 / 类型 / 是否多人任务 */
export function classifyLabels(labels) {
  const group = labels.find((l) => /^[A-Z]组$/.test(l)) || (labels.includes('全员') ? '全员' : '');
  return {
    group,
    multi: labels.includes('全员'),
    kinds: labels.filter((l) => !/^v\d/.test(l) && !/^[A-Z]组$/.test(l) && !['全员', '进行中', '待验收'].includes(l)),
  };
}
