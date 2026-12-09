// 任务墙前端：读取 data/tasks.json，渲染看板与详情抽屉。无依赖、无构建步骤。
// 数据由 scripts/board/build-data.mjs 生成；领取动作发生在 GitHub（评论 /claim）。

const STATUSES = [
  { key: 'todo', label: '待领取', color: 'var(--s-todo)', empty: '暂时没有可领取的卡' },
  { key: 'doing', label: '进行中', color: 'var(--s-doing)', empty: '还没有人开工' },
  { key: 'review', label: '待验收', color: 'var(--s-review)', empty: '没有等待验收的 PR' },
  { key: 'done', label: '已完成', color: 'var(--s-done)', empty: '完成的卡会出现在这里' },
];
const STATUS_BY_KEY = Object.fromEntries(STATUSES.map((s) => [s.key, s]));
const GROUP_COLORS = { A组: 'var(--g-a)', B组: 'var(--g-b)', C组: 'var(--g-c)', 全员: 'var(--g-all)' };
const PR_STATE = { MERGED: ['已合并', 'var(--s-done)'], OPEN: ['PR 待验收', 'var(--s-review)'], CLOSED: ['PR 已关闭', 'var(--ink-3)'] };

const $ = (sel) => document.querySelector(sel);
const state = { data: null, milestone: '', group: '全部', onlyOpen: false, search: '', mobileStatus: 'todo' };

// ---------- 工具函数 ----------

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** 行内 Markdown：只处理 `code` 和 **加粗**，其余原样转义 */
const inline = (s) =>
  esc(s)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');

/** 只信任 GitHub 链接 */
const safeUrl = (u) => (typeof u === 'string' && u.startsWith('https://github.com/') ? u : '#');

function avatarColor(login) {
  let h = 0;
  for (const ch of login) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return `hsl(${h} 52% 46%)`;
}
function initials(login) {
  const parts = login.split(/[-_.]+/).filter(Boolean);
  return parts.length > 1 ? parts[0][0] + parts[parts.length - 1][0] : login.slice(0, 2);
}
function avatar(login, pr = null) {
  const st = pr ? PR_STATE[pr.state] : null;
  const tip = st ? `@${login}（#${pr.number} ${st[0]}）` : `@${login}`;
  const badge = pr && (pr.state === 'MERGED' || pr.state === 'OPEN')
    ? `<span class="avatar-dot" style="background:${st[1]}" aria-hidden="true"></span>`
    : '';
  return `<span class="avatar" style="background:${avatarColor(login)}" title="${esc(tip)}">${esc(initials(login))}${badge}</span>`;
}

function multiCounts(t) {
  return {
    claimed: t.assignees.length,
    review: t.prs.filter((p) => p.state === 'OPEN' && !p.isDraft).length,
    merged: t.prs.filter((p) => p.state === 'MERGED').length,
  };
}

const groupColor = (t) => GROUP_COLORS[t.group] || 'var(--g-none)';
const claimable = (t) => t.status !== 'done' && (t.multi || t.assignees.length === 0);
const pad = (n) => String(n).padStart(2, '0');

function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => el.classList.remove('show'), 1800);
}

async function copy(text) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.append(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
  }
  toast(`已复制 ${text}`);
}

function formatTime(iso) {
  return new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false,
  }).format(new Date(iso));
}

// ---------- 数据 ----------

async function loadData() {
  for (const file of ['data/tasks.json', 'data/tasks.sample.json']) {
    try {
      const res = await fetch(file, { cache: 'no-store' });
      if (res.ok) return await res.json();
    } catch {
      /* 试下一个 */
    }
  }
  throw new Error('任务数据加载失败，请稍后刷新。');
}

const milestoneTasks = () => state.data.tasks.filter((t) => t.milestone === state.milestone);

function filteredTasks() {
  const q = state.search.trim().toLowerCase().replace(/^#/, '');
  return milestoneTasks().filter((t) => {
    if (state.group === '其他' ? t.group : state.group !== '全部' && t.group !== state.group) return false;
    if (state.onlyOpen && !claimable(t)) return false;
    if (q && !(`${t.number}`.includes(q) || t.title.toLowerCase().includes(q) || (t.summary || '').toLowerCase().includes(q))) return false;
    return true;
  });
}

// ---------- 渲染：顶部 ----------

function renderMilestones() {
  const ms = [...new Set(state.data.tasks.map((t) => t.milestone))].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  if (!state.milestone) {
    state.milestone = ms.find((m) => state.data.tasks.some((t) => t.milestone === m && t.status !== 'done')) || ms[ms.length - 1] || '';
  }
  $('#milestone').innerHTML = ms.map((m) => `<option ${m === state.milestone ? 'selected' : ''}>${esc(m)}</option>`).join('');
}

function renderProgress() {
  const tasks = milestoneTasks();
  const single = tasks.filter((t) => !t.multi);
  const multi = tasks.filter((t) => t.multi);
  const multiOpen = multi.filter((t) => t.status !== 'done').length;
  const multiActive = multi.filter((t) => t.status !== 'done' && (t.assignees.length > 0 || t.prs.length > 0)).length;
  const counts = {
    todo: single.filter((t) => t.status === 'todo').length,
    doing: single.filter((t) => t.status === 'doing').length,
    review: single.filter((t) => t.status === 'review').length,
    done: tasks.filter((t) => t.status === 'done').length,
  };
  const total = tasks.length || 1;
  $('#done-count').textContent = counts.done;
  $('#total-count').textContent = tasks.length;
  $('#progress-bar').setAttribute('aria-valuenow', Math.round((counts.done / total) * 100));
  const segs = [
    [counts.done, STATUS_BY_KEY.done.color],
    [counts.review, STATUS_BY_KEY.review.color],
    [counts.doing, STATUS_BY_KEY.doing.color],
    [multiActive, 'var(--g-all)'],
  ];
  $('#progress-bar').innerHTML = segs
    .filter(([n]) => n > 0)
    .map(([n, c]) => `<span style="width:${(n / total) * 100}%;background:${c}"></span>`)
    .join('');
  const legend = [
    ...(multiOpen > 0 ? [`<li><span class="dot" style="background:var(--g-all)"></span>全员 ${multiOpen}</li>`] : []),
    ...STATUSES.map((s) => `<li><span class="dot" style="background:${s.color}"></span>${s.label} ${counts[s.key]}</li>`),
  ];
  $('#progress-legend').innerHTML = legend.join('');
}

function renderChips() {
  const tasks = milestoneTasks();
  const groups = ['全部', ...['全员', 'A组', 'B组', 'C组'].filter((g) => tasks.some((t) => t.group === g))];
  if (tasks.some((t) => !t.group)) groups.push('其他');
  $('#group-chips').innerHTML = groups
    .map((g) => {
      const n = g === '全部' ? tasks.length : tasks.filter((t) => (g === '其他' ? !t.group : t.group === g)).length;
      const dot = GROUP_COLORS[g] ? `<span class="dot" style="background:${GROUP_COLORS[g]}"></span>` : '';
      return `<button type="button" class="chip" data-group="${esc(g)}" aria-pressed="${state.group === g}">${dot}${esc(g)}<span class="count">${n}</span></button>`;
    })
    .join('');
}

// ---------- 渲染：看板 ----------

function cardHtml(t) {
  const st = STATUS_BY_KEY[t.status];
  const tags = [t.group ? `<span class="tag tag-group">${esc(t.group)}</span>` : '', ...t.kinds.map((k) => `<span class="tag">${esc(k)}</span>`)].join('');
  const time = t.roles['预计用时'] ? `<span class="card-time">⏱ ${esc(t.roles['预计用时'])}</span>` : '<span></span>';
  const shown = t.assignees.slice(0, 4).map((a) => avatar(a.login, a.pr)).join('');
  const more = t.assignees.length > 4 ? `<span class="avatar avatar-more">+${t.assignees.length - 4}</span>` : '';
  let right = '';
  if (claimable(t)) {
    right = `<button type="button" class="claim-btn ${t.assignees.length ? 'secondary' : ''}" data-claim="${t.number}">${t.multi && t.assignees.length ? '我也领' : '领取'}</button>`;
  } else if (t.status === 'done') {
    right = `<span class="card-status-line">${t.closedAt ? '完成于 ' + esc(formatTime(t.closedAt)) : '已完成'}</span>`;
  }
  const people = t.assignees.length ? `<span class="claimers" aria-label="已领取：${esc(t.assignees.map((a) => a.login).join('、'))}">${shown}${more}</span>` : time;
  return `
    <li class="card ${t.status === 'done' ? 'is-done' : ''}" style="--group-color:${groupColor(t)}">
      <button type="button" class="card-open" data-open="${t.number}" aria-label="查看 #${t.number} ${esc(t.title)}（${st.label}）"></button>
      <div class="card-top"><span class="card-no">#${pad(t.number)}</span>${tags}</div>
      <h3 class="card-title">${esc(t.title)}</h3>
      ${t.summary ? `<p class="card-summary">${inline(t.summary)}</p>` : ''}
      <div class="card-foot">${people}${right}</div>
    </li>`;
}

function multiCardHtml(t) {
  const { claimed, review, merged } = multiCounts(t);
  const tags = [t.group ? `<span class="tag tag-group">${esc(t.group)}</span>` : '', ...t.kinds.map((k) => `<span class="tag">${esc(k)}</span>`)].join('');
  const time = t.roles['预计用时'] ? `<span class="card-time multi-time">⏱ ${esc(t.roles['预计用时'])}</span>` : '';
  const shown = t.assignees.slice(0, 6).map((a) => avatar(a.login, a.pr)).join('');
  const more = t.assignees.length > 6 ? `<span class="avatar avatar-more">+${t.assignees.length - 6}</span>` : '';
  const people = t.assignees.length
    ? `<span class="claimers" aria-label="已领取：${esc(t.assignees.map((a) => a.login).join('、'))}">${shown}${more}</span>`
    : '<span class="card-status-line">暂无人领取</span>';
  let right = '';
  if (claimable(t)) {
    right = `<button type="button" class="claim-btn ${claimed ? 'secondary' : ''}" data-claim="${t.number}">${claimed ? '我也领' : '领取'}</button>`;
  } else if (t.status === 'done') {
    right = `<span class="card-status-line">${t.closedAt ? '完成于 ' + esc(formatTime(t.closedAt)) : '已完成'}</span>`;
  }
  const ariaStatus = t.status === 'done' ? '已完成' : `全员任务，已领 ${claimed} 人，待验收 ${review}，已合并 ${merged}`;
  return `
    <li class="card multi-card ${t.status === 'done' ? 'is-done' : ''}" style="--group-color:${groupColor(t)}">
      <button type="button" class="card-open" data-open="${t.number}" aria-label="查看 #${t.number} ${esc(t.title)}（${ariaStatus}）"></button>
      <div class="card-top"><span class="card-no">#${pad(t.number)}</span>${tags}${time}</div>
      <h3 class="card-title">${esc(t.title)}</h3>
      ${t.summary ? `<p class="card-summary">${inline(t.summary)}</p>` : ''}
      <div class="multi-stats">
        <span>已领 <strong>${claimed}</strong> 人</span>
        <span class="sep" aria-hidden="true">·</span>
        <span class="${review ? 'is-review' : ''}">待验收 <strong>${review}</strong></span>
        <span class="sep" aria-hidden="true">·</span>
        <span class="${merged ? 'is-done' : ''}">已合并 <strong>${merged}</strong></span>
      </div>
      <div class="card-foot">${people}${right}</div>
    </li>`;
}

function renderBoard() {
  const tasks = filteredTasks();
  const multiList = tasks.filter((t) => t.multi);
  const singleList = tasks.filter((t) => !t.multi);

  const multiEl = $('#multi-section');
  multiEl.hidden = multiList.length === 0;
  multiEl.innerHTML = multiList.length
    ? `
      <div class="multi-head">
        <div class="multi-title-wrap">
          <h2 class="column-title" id="multi-title"><span class="dot" style="background:var(--g-all)"></span>全员任务</h2>
          <span class="multi-sub">每人都要完成一次，不占用普通卡名额</span>
        </div>
        <span class="column-count">${multiList.length}</span>
      </div>
      <ul class="multi-cards">${multiList.map(multiCardHtml).join('')}</ul>`
    : '';

  const showSingle = singleList.length > 0 || (tasks.length > 0 && multiList.length === 0);
  $('#board').hidden = !showSingle;
  $('#status-tabs').hidden = !showSingle;

  $('#board').innerHTML = showSingle
    ? STATUSES.map((s) => {
        const list = singleList.filter((t) => t.status === s.key);
        return `
          <section class="column ${state.mobileStatus === s.key ? 'active' : ''}" aria-labelledby="col-${s.key}">
            <div class="column-head">
              <h2 class="column-title" id="col-${s.key}"><span class="dot" style="background:${s.color}"></span>${s.label}</h2>
              <span class="column-count">${list.length}</span>
            </div>
            ${list.length ? `<ul class="cards">${list.map(cardHtml).join('')}</ul>` : `<p class="column-empty">${s.empty}</p>`}
          </section>`;
      }).join('')
    : '';

  $('#status-tabs').innerHTML = showSingle
    ? STATUSES.map((s) => {
        const n = singleList.filter((t) => t.status === s.key).length;
        return `<button type="button" class="status-tab" data-status="${s.key}" aria-selected="${state.mobileStatus === s.key}"><span class="dot" style="background:${s.color}"></span>${s.label} ${n}</button>`;
      }).join('')
    : '';

  $('#empty').hidden = tasks.length > 0;
}

function renderAll() {
  renderMilestones();
  renderProgress();
  renderChips();
  renderBoard();
}

// ---------- 详情抽屉 ----------

function sectionHtml(sec, cls = '', ordered = false, checks = false) {
  if (!sec || (!sec.items.length && !sec.text.length)) return '';
  const text = sec.text.map((p) => `<p>${inline(p)}</p>`).join('');
  const tag = ordered ? 'ol' : 'ul';
  const items = sec.items.length
    ? `<${tag} class="${checks ? 'checks' : ''}">${sec.items.map((i) => `<li class="${i.depth ? 'sub' : ''}">${inline(i.text)}</li>`).join('')}</${tag}>`
    : '';
  return `<section class="sec ${cls}"><h3>${esc(sec.title)}</h3>${text}${items}</section>`;
}

function claimBoxHtml(t) {
  if (!claimable(t)) return '';
  const already = t.assignees.length;
  return `
    <section class="claim-box" id="claim-box">
      <h3>${t.multi ? '领取这张全员卡' : '领取这张卡'}</h3>
      <ol>
        <li>复制下面的指令：
          <div class="cmd"><code>/claim</code><button type="button" class="small-btn" data-copy="/claim">复制</button></div>
        </li>
        <li>打开 GitHub 上的这张 issue，滚到底部评论框，粘贴并点 <strong>Comment</strong>。</li>
        <li>约 1 分钟后刷新本页，卡片会显示你的 GitHub 用户名。</li>
      </ol>
      ${t.multi ? `<p class="sec-tip">全员卡每人都要做${already ? `，已有 ${already} 人领取` : ''}。</p>` : '<p class="sec-tip">一次只能领一张非全员卡；已有进行中的卡时，机器人会提醒你先完成或释放。</p>'}
      <div class="drawer-actions"><a class="primary-btn" href="${safeUrl(t.url)}#new_comment_field" target="_blank" rel="noopener">去 GitHub 评论 ↗</a></div>
    </section>`;
}

function peopleHtml(t) {
  if (!t.assignees.length) return '';
  const rows = t.assignees
    .map((a) => {
      const pr = a.pr ? PR_STATE[a.pr.state] : null;
      const prHtml = pr
        ? `<a class="pr-state" style="color:${pr[1]}" href="${safeUrl(a.pr.url)}" target="_blank" rel="noopener">#${a.pr.number} ${pr[0]}</a>`
        : '<span class="pr-state" style="color:var(--ink-3)">还没有 PR</span>';
      return `<li>${avatar(a.login)}<span>@${esc(a.login)}</span>${prHtml}</li>`;
    })
    .join('');
  return `<section class="sec"><h3>已领取</h3><ul class="people">${rows}</ul></section>`;
}

function openDrawer(number, focusClaim = false) {
  const t = state.data.tasks.find((x) => x.number === number);
  if (!t) return;
  const st = STATUS_BY_KEY[t.status];
  const r = t.roles;
  const facts = [
    ['实施者', r['实施者']],
    ['验收人', r['验收人'] || r['最终确认']],
    ['预计用时', r['预计用时']],
    ['做不完可砍', r['做不完时可以砍掉']],
  ].filter(([, v]) => v);
  const otherPrs = t.prs.filter((p) => !t.assignees.some((a) => a.pr && a.pr.number === p.number));

  $('#drawer-body').innerHTML = `
    <button type="button" class="drawer-close" data-close aria-label="关闭">×</button>
    <header class="drawer-head" style="--group-color:${groupColor(t)}">
      <div class="card-top">
        <span class="card-no">#${pad(t.number)}</span>
        ${t.group ? `<span class="tag tag-group" style="--group-color:${groupColor(t)}">${esc(t.group)}</span>` : ''}
        ${t.kinds.map((k) => `<span class="tag">${esc(k)}</span>`).join('')}
        <span class="tag">${esc(t.milestone)}</span>
      </div>
      <h2 id="drawer-title">${esc(t.title)}</h2>
      ${t.multi && t.status !== 'done'
        ? (() => {
            const mc = multiCounts(t);
            return `<span class="status-pill" style="color:var(--g-all)"><span class="dot" style="background:var(--g-all)"></span>全员任务 · 已领 ${mc.claimed} 人 · 待验收 ${mc.review} · 已合并 ${mc.merged}</span>`;
          })()
        : `<span class="status-pill" style="color:${st.color}"><span class="dot" style="background:${st.color}"></span>${st.label}</span>`}
    </header>
    ${t.note ? `<p class="note">${inline(t.note)}</p>` : ''}
    ${facts.length ? `<dl class="facts">${facts.map(([k, v]) => `<div class="fact"><dt>${k}</dt><dd>${inline(v)}</dd></div>`).join('')}</dl>` : ''}
    ${claimBoxHtml(t)}
    ${peopleHtml(t)}
    ${t.summary ? `<section class="sec"><h3>为谁解决什么</h3><p>${inline(t.summary)}</p></section>` : ''}
    ${sectionHtml(t.todo, '', false, true)}
    ${sectionHtml(t.notDo, 'sec-no')}
    ${sectionHtml(t.acceptance, 'sec-acc', true)}
    ${sectionHtml(t.refs)}
    ${otherPrs.length ? `<section class="sec"><h3>关联 PR</h3><ul>${otherPrs.map((p) => `<li><a href="${safeUrl(p.url)}" target="_blank" rel="noopener">#${p.number}</a> · @${esc(p.author)} · ${esc((PR_STATE[p.state] || [p.state])[0])}</li>`).join('')}</ul></section>` : ''}
    <div class="drawer-actions"><a class="primary-btn" href="${safeUrl(t.url)}" target="_blank" rel="noopener">在 GitHub 查看 issue ↗</a></div>
  `;

  const dlg = $('#drawer');
  if (!dlg.open) dlg.showModal();
  dlg.scrollTop = 0;
  if (location.hash !== `#task-${number}`) history.replaceState(null, '', `#task-${number}`);
  if (focusClaim) {
    const box = $('#claim-box');
    if (box) {
      box.scrollIntoView({ block: 'start' });
      box.querySelector('[data-copy]')?.focus();
    }
  }
}

function closeDrawer() {
  const dlg = $('#drawer');
  if (dlg.open) dlg.close();
}

// ---------- 事件 ----------

function bindEvents() {
  $('#milestone').addEventListener('change', (e) => {
    state.milestone = e.target.value;
    state.group = '全部';
    renderAll();
  });
  $('#group-chips').addEventListener('click', (e) => {
    const b = e.target.closest('[data-group]');
    if (!b) return;
    state.group = b.dataset.group;
    renderChips();
    renderBoard();
  });
  $('#only-open').addEventListener('change', (e) => {
    state.onlyOpen = e.target.checked;
    if (state.onlyOpen) state.mobileStatus = 'todo';
    renderBoard();
  });
  $('#search').addEventListener('input', (e) => {
    state.search = e.target.value;
    renderBoard();
  });
  $('#status-tabs').addEventListener('click', (e) => {
    const b = e.target.closest('[data-status]');
    if (!b) return;
    state.mobileStatus = b.dataset.status;
    renderBoard();
  });
  const onCardClick = (e) => {
    const claim = e.target.closest('[data-claim]');
    if (claim) return openDrawer(Number(claim.dataset.claim), true);
    const open = e.target.closest('[data-open]');
    if (open) openDrawer(Number(open.dataset.open));
  };
  $('#multi-section').addEventListener('click', onCardClick);
  $('#board').addEventListener('click', onCardClick);

  const dlg = $('#drawer');
  // 只有按下和松开都在遮罩上才关闭，避免拖选文字时误关
  let downOnBackdrop = false;
  dlg.addEventListener('pointerdown', (e) => {
    downOnBackdrop = e.target === dlg;
  });
  dlg.addEventListener('click', (e) => {
    if ((e.target === dlg && downOnBackdrop) || e.target.closest('[data-close]')) closeDrawer();
    downOnBackdrop = false;
    const c = e.target.closest('[data-copy]');
    if (c) copy(c.dataset.copy);
  });
  dlg.addEventListener('close', () => {
    if (location.hash.startsWith('#task-')) history.replaceState(null, '', location.pathname + location.search);
  });
  window.addEventListener('hashchange', openFromHash);
}

function openFromHash() {
  const m = location.hash.match(/^#task-(\d+)$/);
  if (m) openDrawer(Number(m[1]));
}

// ---------- 启动 ----------

(async function main() {
  bindEvents();
  try {
    state.data = await loadData();
  } catch (err) {
    $('#error').textContent = err.message;
    $('#error').hidden = false;
    $('#updated').textContent = '数据加载失败';
    return;
  }
  const d = state.data;
  $('#sample-banner').hidden = !d.sample;
  $('#repo-link').href = safeUrl(d.repoUrl);
  $('#updated').textContent = `数据更新于 ${formatTime(d.generatedAt)}（北京时间）`;
  // 新访客默认展开"怎么领取"
  if (!localStorage.getItem('board-visited')) {
    $('#howto').open = true;
    localStorage.setItem('board-visited', '1');
  }
  renderAll();
  openFromHash();
})();
