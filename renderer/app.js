// codeyomi — 画面側のロジック
const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const S = {
  settings: null, root: null, files: {}, fns: [],
  file: null, lines: [], jobs: new Map(), capturing: null,
};

// ------------------------------------------------------------------ ショートカット表記
const KEYMAP = { Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', Backslash: '\\', BracketLeft: '[',
  BracketRight: ']', Minus: '-', Equal: '=', Backquote: '`', Space: 'Space', Enter: 'Enter' };
function keyName(code) {
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (KEYMAP[code]) return KEYMAP[code];
  if (/^F\d{1,2}$/.test(code)) return code;
  return null;
}
function comboOf(e) {
  const k = keyName(e.code || '');
  if (!k) return null;
  const parts = [];
  if (e.metaKey) parts.push('Cmd');
  if (e.ctrlKey) parts.push('Ctrl');
  if (e.altKey) parts.push('Alt');
  if (e.shiftKey) parts.push('Shift');
  parts.push(k);
  return parts.join('+');
}
const SYM = { Cmd: '⌘', Ctrl: '⌃', Alt: '⌥', Shift: '⇧' };
const prettyKey = (c) => (c ? c.split('+').map((p) => SYM[p] || p).join('') : '未設定');
// アプリのメニューや基本操作が使っているキー（割り当て不可）
const RESERVED = new Set(['Cmd+C', 'Cmd+V', 'Cmd+X', 'Cmd+A', 'Cmd+Z', 'Cmd+Shift+Z', 'Cmd+O', 'Cmd+Q', 'Cmd+W', 'Cmd+R',
  'Cmd+,', 'Cmd+H', 'Cmd+M', 'Cmd+Alt+I', 'Cmd+0', 'Cmd+=', 'Cmd+-', 'Cmd+Alt+H']);

function toast(msg, ms = 2600) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(t._h);
  t._h = setTimeout(() => t.classList.remove('show'), ms);
}

// ------------------------------------------------------------------ 起動
async function init() {
  S.settings = await window.api.getSettings();
  $('#provider').value = S.settings.provider;
  refreshKeyHints();
  renderWelcome();
  $('#btnOpen').onclick = $('#btnOpen2').onclick = pickFolder;
  $('#btnSettings').onclick = openSettings;
  $('#btnClear').onclick = () => { for (const id of S.jobs.keys()) window.api.cancelAI(id); S.jobs.clear(); $('#cards').innerHTML = ''; showEmpty(); };
  $('#provider').onchange = async () => { S.settings = await window.api.saveSettings({ provider: $('#provider').value }); };
  $('#filter').oninput = renderTree;
  $('#jump').onchange = () => { const l = +$('#jump').value; if (l) scrollToLine(l, l); };
  window.api.onMenu((cmd) => { if (cmd === 'open') pickFolder(); if (cmd === 'settings') openSettings(); });
  window.api.onAIEvent(onAIEvent);
  document.addEventListener('keydown', onKey, true);
  setupResizer();
  showEmpty();
}

function refreshKeyHints() {
  const p = S.settings.presets;
  $('#keyhint').innerHTML = p.slice(0, 3).map((x) => `<kbd>${esc(prettyKey(x.shortcut))}</kbd> ${esc(x.name)}`).join('　');
}
function showEmpty() {
  if ($('#cards').children.length && $('#cards').firstElementChild.id !== 'aiempty') return;
  $('#cards').innerHTML = `<div id="aiempty" class="mut">コードを選択して、次のキーを押してください：<br>` +
    S.settings.presets.map((p) => `<kbd>${esc(prettyKey(p.shortcut))}</kbd> ${esc(p.name)}`).join('<br>') +
    `<br><br>プロンプトやキーは <b>⚙︎ 設定</b> で変更できます。</div>`;
}

function renderWelcome() {
  const r = S.settings.recent || [];
  $('#recent').innerHTML = r.length ? '<div class="mut" style="margin:6px 0">最近開いたフォルダ</div>' +
    r.map((p) => `<div class="r" data-p="${esc(p)}" title="${esc(p)}">📁 ${esc(p.split('/').pop())} <span class="mut">${esc(p)}</span></div>`).join('') : '';
  $('#recent').querySelectorAll('.r').forEach((el) => { el.onclick = () => openFolder(el.dataset.p); });
  $('#wkeys').innerHTML = S.settings.presets.map((p) => `<kbd>${esc(prettyKey(p.shortcut))}</kbd> 選択範囲を「${esc(p.name)}」`).join('<br>');
}

// ------------------------------------------------------------------ フォルダ
async function pickFolder() {
  showLoading('フォルダを解析しています…');
  try {
    const r = await window.api.pickFolder();
    if (r) applyFolder(r);
  } finally { hideLoading(); }
}
async function openFolder(p) {
  showLoading('フォルダを解析しています…');
  try { applyFolder(await window.api.openFolder(p)); } finally { hideLoading(); }
}
function applyFolder(r) {
  if (r.error) return toast(r.error, 5000);
  S.root = r.root; S.files = r.files; S.fns = r.fns; S.file = null;
  $('#folderName').textContent = r.name;
  $('#folderName').title = r.root;
  $('#welcome').classList.add('hidden');
  $('#code').innerHTML = `<div class="vempty">左のツリーからファイルを選んでください。<br>${Object.keys(S.files).length.toLocaleString()} ファイル・${S.fns.length.toLocaleString()} 個の関数/クラスを解析しました。</div>`;
  $('#vpath').textContent = '';
  $('#jump').innerHTML = '';
  if (r.warning) toast(r.warning, 6000);
  renderTree();
}
function showLoading(m) { $('#loadingMsg').textContent = m; $('#loading').classList.remove('hidden'); }
function hideLoading() { $('#loading').classList.add('hidden'); }

// ------------------------------------------------------------------ ツリー
function renderTree() {
  const q = $('#filter').value.trim().toLowerCase();
  const paths = Object.keys(S.files).sort();
  const T = $('#tree');
  if (q) {
    const hits = paths.filter((p) => p.toLowerCase().includes(q)).slice(0, 500);
    T.innerHTML = hits.map((p) => fileRow(p, p)).join('') || '<div class="mut">該当なし</div>';
  } else {
    const root = { d: {}, f: [] };
    for (const p of paths) {
      const parts = p.split('/');
      let n = root;
      for (let i = 0; i < parts.length - 1; i++) n = n.d[parts[i]] ??= { d: {}, f: [] };
      n.f.push(p);
    }
    const rnd = (n, depth) => Object.keys(n.d).sort().map((k) =>
      `<details${depth < 1 ? ' open' : ''}><summary>📁 ${esc(k)}</summary><div class="tin">${rnd(n.d[k], depth + 1)}</div></details>`).join('') +
      n.f.map((p) => fileRow(p, p.split('/').pop())).join('');
    T.innerHTML = rnd(root, 0);
  }
  T.querySelectorAll('.tf').forEach((el) => { el.onclick = () => openFile(el.dataset.p); });
}
function fileRow(p, label) {
  const f = S.files[p];
  const sum = f.sa || f.sm || '';
  return `<div class="tf${p === S.file ? ' on' : ''}" data-p="${esc(p)}" title="${esc(p + (sum ? '\n' + sum : ''))}">📄 ${esc(label)}${f.fn?.length ? `<span class="n">ƒ${f.fn.length}</span>` : ''}</div>`;
}

// ------------------------------------------------------------------ コード表示
const HL = { py: 'python', js: 'javascript', mjs: 'javascript', cjs: 'javascript', jsx: 'javascript', ts: 'typescript', tsx: 'typescript',
  go: 'go', rs: 'rust', java: 'java', kt: 'kotlin', rb: 'ruby', php: 'php', cs: 'csharp', c: 'c', h: 'c', cpp: 'cpp', cc: 'cpp',
  hpp: 'cpp', swift: 'swift', sh: 'bash', zsh: 'bash', sql: 'sql', html: 'xml', vue: 'xml', xml: 'xml', css: 'css', scss: 'scss',
  json: 'json', yml: 'yaml', yaml: 'yaml', md: 'markdown', toml: 'ini', ini: 'ini', dockerfile: 'dockerfile' };

function splitHighlighted(html) {
  // ハイライト結果の <span> が行をまたいでも、行ごとに閉じて開き直す
  const lines = [], stack = [];
  let cur = '';
  const re = /(<span[^>]*>)|(<\/span>)|(\n)|([^<\n]+)|(<)/g;
  let m;
  while ((m = re.exec(html))) {
    if (m[1]) { stack.push(m[1]); cur += m[1]; }
    else if (m[2]) { stack.pop(); cur += m[2]; }
    else if (m[3]) { cur += '</span>'.repeat(stack.length); lines.push(cur); cur = stack.join(''); }
    else cur += m[4] || m[5];
  }
  lines.push(cur);
  return lines;
}

async function openFile(p, flash) {
  let text;
  try { text = await window.api.readFile(p); } catch (e) { return toast(String(e.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, ''), 4000); }
  S.file = p;
  S.lines = text.split(/\r?\n/);
  $('#vpath').textContent = p;
  document.querySelectorAll('#tree .tf').forEach((el) => el.classList.toggle('on', el.dataset.p === p));
  const ext = (p.split('/').pop().toLowerCase().includes('dockerfile') ? 'dockerfile' : p.split('.').pop().toLowerCase());
  const lang = HL[ext];
  let htmlLines;
  if (lang && hljs.getLanguage(lang) && text.length < 500_000) htmlLines = splitHighlighted(hljs.highlight(text, { language: lang, ignoreIllegals: true }).value);
  else htmlLines = S.lines.map(esc);
  const f = S.files[p] || {};
  const starts = new Map((f.fn || []).map((i) => [S.fns[i].l, S.fns[i]]));
  const out = [];
  for (let i = 0; i < htmlLines.length; i++) {
    const s = starts.get(i + 1);
    const role = s ? (s.a || s.d || s.g || '') : '';
    out.push(`<div class="ln${s ? ' fs' : ''}" data-l="${i + 1}"${s ? ` title="${esc(s.q + (role ? ' — ' + role : ''))}"` : ''}><span class="g">${i + 1}</span><span class="t">${htmlLines[i] || ' '}</span></div>`);
  }
  $('#code').innerHTML = out.join('');
  $('#code').scrollTop = 0;
  $('#jump').innerHTML = `<option value="">関数・クラスへ移動（${(f.fn || []).length}）</option>` +
    (f.fn || []).map((i) => { const s = S.fns[i]; const d = s.q.split('.').length - 1;
      return `<option value="${s.l}">${'　'.repeat(d)}${s.k === 'class' ? 'C' : s.k === 'type' ? 'T' : 'ƒ'} ${esc(s.q.split('.').pop())}  L${s.l}</option>`; }).join('');
  if (flash) scrollToLine(flash[0], flash[1]);
}

function scrollToLine(a, b) {
  const el = $(`#code .ln[data-l="${a}"]`);
  if (!el) return;
  el.scrollIntoView({ block: 'center' });
  for (let l = a; l <= b; l++) {
    const x = $(`#code .ln[data-l="${l}"]`);
    if (x) { x.classList.add('flash'); setTimeout(() => x.classList.remove('flash'), 1600); }
  }
}

function getSelectionInfo() {
  const s = window.getSelection();
  if (!s || s.isCollapsed || !S.file) return null;
  const code = $('#code');
  if (!code.contains(s.anchorNode) || !code.contains(s.focusNode)) return null;
  const lineOf = (n) => (n.nodeType === 1 ? n : n.parentElement)?.closest('.ln');
  const a = lineOf(s.anchorNode), b = lineOf(s.focusNode);
  if (!a || !b) return null;
  let la = +a.dataset.l, lb = +b.dataset.l;
  if (la > lb) [la, lb] = [lb, la];
  const r = s.getRangeAt(0);
  if (lb > la && r.endOffset === 0 && lineOf(r.endContainer)?.dataset.l == lb) lb--; // 次の行の先頭まで選択された場合
  const text = la === lb ? s.toString() : S.lines.slice(la - 1, lb).join('\n');
  if (!text.trim()) return null;
  return { start: la, end: lb, text };
}

// ------------------------------------------------------------------ キー操作
function onKey(e) {
  if (S.capturing) return captureKey(e);
  if (!$('#settings').classList.contains('hidden')) return;
  if (e.target.matches('input, textarea, select')) return;
  const c = comboOf(e);
  if (!c) return;
  const preset = S.settings.presets.find((p) => p.shortcut === c);
  if (!preset) return;
  e.preventDefault();
  e.stopPropagation();
  if (!S.root) return toast('先にフォルダを開いてください');
  const sel = getSelectionInfo();
  if (!sel) return toast(`コードを選択してから ${prettyKey(c)} を押してください`);
  askAI(preset, sel);
}

// ------------------------------------------------------------------ AI 解説カード
let seq = 0;
async function askAI(preset, sel) {
  $('#aiempty')?.remove();
  const provider = $('#provider').value;
  const card = document.createElement('div');
  card.className = 'card';
  card.innerHTML = `<div class="chead"><b>${esc(preset.name)}</b><span class="loc mono">${esc(S.file)}:${sel.start}${sel.end > sel.start ? '-' + sel.end : ''}</span>
    <span class="prov">${provider === 'codex' ? 'Codex' : 'Claude'}</span><span class="spacer"></span>
    <button class="small stop">停止</button><button class="small close" title="閉じる">×</button></div>
    <details class="sent"><summary>AI に渡した内容を見る</summary><pre></pre></details>
    <div class="turns"></div>
    <div class="follow"><textarea placeholder="続けて質問（Enter で送信 / Shift+Enter で改行）"></textarea><button class="small send">送信</button></div>`;
  $('#cards').prepend(card);
  $('#cards').scrollTop = 0;
  const conv = { card, file: S.file, sel, provider, history: [], busy: false };
  const loc = card.querySelector('.loc');
  loc.onclick = async () => { if (S.file !== conv.file) await openFile(conv.file); scrollToLine(sel.start, sel.end); };
  card.querySelector('.close').onclick = () => { if (conv.jobId) window.api.cancelAI(conv.jobId); card.remove(); showEmpty(); };
  card.querySelector('.stop').onclick = () => { if (conv.jobId) window.api.cancelAI(conv.jobId); };
  const ta = card.querySelector('textarea');
  const sendFollow = () => {
    const q = ta.value.trim();
    if (!q || conv.busy) return;
    ta.value = '';
    startTurn(conv, { question: q });
  };
  ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); sendFollow(); } });
  card.querySelector('.send').onclick = sendFollow;
  startTurn(conv, { presetId: preset.id, file: S.file, start: sel.start, end: sel.end, selection: sel.text });
}

async function startTurn(conv, req) {
  const id = `j${Date.now()}-${seq++}`;
  conv.jobId = id;
  conv.busy = true;
  const turns = conv.card.querySelector('.turns');
  if (req.question) turns.insertAdjacentHTML('beforeend', `<div class="turn q">Q. ${esc(req.question)}</div>`);
  turns.insertAdjacentHTML('beforeend', `<div class="status"><span class="dot"></span>準備中…</div><div class="turn md"></div>`);
  const job = { conv, text: '', statusEl: turns.lastElementChild.previousElementSibling, mdEl: turns.lastElementChild, pendingQuestion: req.question };
  S.jobs.set(id, job);
  conv.card.querySelector('.stop').disabled = false;
  try {
    const r = await window.api.runAI({ ...req, id, provider: conv.provider, history: req.question ? conv.history : undefined });
    if (!req.question) {
      conv.card.querySelector('details.sent pre').textContent = r.prompt;
      conv.history.push({ role: 'user', text: r.prompt });
    }
  } catch (e) {
    onAIEvent({ id, type: 'error', text: String(e.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '') });
  }
}

let renderPending = new Set();
function onAIEvent(ev) {
  const job = S.jobs.get(ev.id);
  if (!job) return;
  if (ev.type === 'status') {
    job.statusEl.innerHTML = `<span class="dot"></span>${esc(ev.text)}`;
  } else if (ev.type === 'delta') {
    job.text += ev.text;
    if (!job.started) { job.started = true; job.statusEl.innerHTML = '<span class="dot"></span>回答中…'; }
    if (!renderPending.has(job)) {
      renderPending.add(job);
      requestAnimationFrame(() => { renderPending.delete(job); renderMd(job); });
    }
  } else if (ev.type === 'error') {
    job.statusEl.className = 'status err';
    job.statusEl.textContent = '⚠ ' + ev.text;
    finish(ev.id, job, true);
  } else if (ev.type === 'done') {
    renderMd(job, true);
    if (ev.text === 'stopped') { job.statusEl.textContent = '停止しました'; }
    else job.statusEl.remove();
    finish(ev.id, job);
  }
}
function finish(id, job, failed) {
  const conv = job.conv;
  conv.busy = false;
  conv.card.querySelector('.stop').disabled = true;
  if (!failed && job.text) {
    if (job.pendingQuestion) conv.history.push({ role: 'user', text: job.pendingQuestion });
    conv.history.push({ role: 'assistant', text: job.text });
  }
  S.jobs.delete(id);
}
function renderMd(job, final) {
  job.mdEl.innerHTML = DOMPurify.sanitize(marked.parse(job.text || ''));
  if (final) job.mdEl.querySelectorAll('pre code').forEach((el) => { try { hljs.highlightElement(el); } catch { /* 無視 */ } });
}

// ------------------------------------------------------------------ 幅の変更
function setupResizer() {
  const r = $('#resizer');
  r.addEventListener('mousedown', (e) => {
    e.preventDefault();
    const move = (ev) => {
      const w = Math.min(Math.max(window.innerWidth - ev.clientX, 300), window.innerWidth - 600);
      document.documentElement.style.setProperty('--aiw', w + 'px');
    };
    const up = () => { document.removeEventListener('mousemove', move); document.removeEventListener('mouseup', up); };
    document.addEventListener('mousemove', move);
    document.addEventListener('mouseup', up);
  });
}

// ------------------------------------------------------------------ 設定画面
let draft = null;
function openSettings() {
  draft = structuredClone(S.settings);
  renderSettings();
  $('#settings').classList.remove('hidden');
}
function closeSettings() { S.capturing = null; $('#settings').classList.add('hidden'); }
$('#sCancel').onclick = closeSettings;
$('#sSave').onclick = async () => {
  readSettingsForm();
  const err = validate(draft);
  if (err) return toast(err, 4000);
  S.settings = await window.api.saveSettings(draft);
  $('#provider').value = S.settings.provider;
  refreshKeyHints();
  renderWelcome();
  showEmpty();
  closeSettings();
  toast('設定を保存しました');
};

function validate(s) {
  const seen = new Map();
  for (const p of s.presets) {
    if (!p.name.trim()) return 'プロンプトの名前が空です';
    if (!p.template.trim()) return `「${p.name}」のプロンプトが空です`;
    if (!p.shortcut) continue;
    if (RESERVED.has(p.shortcut)) return `${prettyKey(p.shortcut)} はアプリの基本操作で使われているため割り当てられません`;
    if (seen.has(p.shortcut)) return `${prettyKey(p.shortcut)} が「${seen.get(p.shortcut)}」と「${p.name}」で重複しています`;
    seen.set(p.shortcut, p.name);
  }
  return null;
}

function renderSettings() {
  const d = draft;
  const B = $('#sbody');
  B.innerHTML = `
  <h3>AI の接続</h3>
  <div class="row"><label>使う AI</label>
    <select id="sProvider"><option value="claude">Claude（claude コマンド）</option><option value="codex">Codex / GPT（codex コマンド）</option></select></div>
  <div class="row"><label>Claude のモデル</label><input type="text" id="sClaudeModel" list="claudeModels" value="${esc(d.claudeModel)}" placeholder="空欄で既定">
    <datalist id="claudeModels"><option value="sonnet"><option value="opus"><option value="haiku"></datalist></div>
  <div class="row"><label>Codex のモデル</label><input type="text" id="sCodexModel" value="${esc(d.codexModel)}" placeholder="空欄で既定（~/.codex/config.toml）"></div>
  <div class="row"><label>claude コマンド</label><input type="text" id="sClaudePath" value="${esc(d.claudePath)}"></div>
  <div class="row"><label>codex コマンド</label><input type="text" id="sCodexPath" value="${esc(d.codexPath)}"></div>
  <p class="note">普段ログインしている Claude Code / Codex をそのまま使います（API キーは不要）。見つからない場合はフルパスを指定してください。</p>

  <h3>AI に渡す内容</h3>
  <div class="row"><label></label><label><input type="checkbox" id="sCtx"${d.includeContext ? ' checked' : ''}> 周辺情報を自動で付ける（選択箇所を含む関数・呼び出し元・呼び出し先・ファイルの役割）</label></div>
  <div class="row"><label></label><label><input type="checkbox" id="sBrowse"${d.allowBrowse ? ' checked' : ''}> Claude にフォルダ内のファイル閲覧を許可する（読み取り専用。深掘りできるが遅くなる）</label></div>
  <p class="note">Codex は常に読み取り専用のサンドボックスで実行されます（フォルダ内の閲覧は可能、書き込みは不可）。</p>

  <h3>プロンプトとショートカット</h3>
  <p class="note vars">プロンプト内で使える変数: <code>{{selection}}</code> 選択したコード / <code>{{file}}</code> ファイル名 / <code>{{startLine}}</code> <code>{{endLine}}</code> 行番号 /
   <code>{{language}}</code> 言語 / <code>{{context}}</code> 自動で集めた周辺情報 / <code>{{folder}}</code> フォルダ名。<br>
   <code>{{selection}}</code> や <code>{{context}}</code> を書かなかった場合は、末尾に自動で追加されます。</p>
  <div id="presets"></div>
  <div class="row"><button id="addPreset">＋ プロンプトを追加</button><span class="spacer"></span><button id="resetPresets" class="danger">プロンプトを初期設定に戻す</button></div>
  <p id="sWarn" class="warn"></p>`;
  $('#sProvider').value = d.provider;
  renderPresets();
  $('#addPreset').onclick = () => {
    readSettingsForm();
    d.presets.push({ id: 'p' + Date.now(), name: '新しいプロンプト', shortcut: '', template: '以下のコードについて説明してください。\n\n{{selection}}\n\n{{context}}' });
    renderPresets();
  };
  $('#resetPresets').onclick = async () => {
    if (!confirm('プロンプトとショートカットを初期設定に戻しますか？')) return;
    readSettingsForm();
    d.presets = (await window.api.getDefaults()).presets;
    renderPresets();
  };
}
function renderPresets() {
  const P = $('#presets');
  P.innerHTML = draft.presets.map((p, i) => `
    <div class="preset" data-i="${i}">
      <div class="ph"><input type="text" class="pname" value="${esc(p.name)}" placeholder="名前">
        <span class="mut">ショートカット</span><button class="keybtn" data-i="${i}">${esc(prettyKey(p.shortcut))}</button>
        <button class="small clearkey" data-i="${i}">解除</button><span class="spacer"></span>
        <button class="small danger del" data-i="${i}">削除</button></div>
      <textarea class="ptpl" spellcheck="false">${esc(p.template)}</textarea>
    </div>`).join('');
  P.querySelectorAll('.keybtn').forEach((b) => {
    b.onclick = () => {
      readSettingsForm();
      S.capturing = +b.dataset.i;
      P.querySelectorAll('.keybtn').forEach((x) => x.classList.remove('capturing'));
      b.classList.add('capturing');
      b.textContent = 'キーを押してください…';
    };
  });
  P.querySelectorAll('.clearkey').forEach((b) => { b.onclick = () => { readSettingsForm(); draft.presets[+b.dataset.i].shortcut = ''; renderPresets(); }; });
  P.querySelectorAll('.del').forEach((b) => {
    b.onclick = () => {
      readSettingsForm();
      if (draft.presets.length <= 1) return toast('プロンプトは 1 つ以上必要です');
      draft.presets.splice(+b.dataset.i, 1);
      renderPresets();
    };
  });
  $('#sWarn').textContent = validate(draft) || '';
}
function captureKey(e) {
  e.preventDefault();
  e.stopPropagation();
  if (e.key === 'Escape') { S.capturing = null; renderPresets(); return; }
  const c = comboOf(e);
  if (!c) return; // 修飾キーだけの間は待つ
  if (!/^(Cmd|Ctrl|Alt)/.test(c) && !/^F\d+$/.test(c)) { toast('⌘・⌃・⌥ のいずれかと組み合わせてください（F キーは単独可）'); return; }
  draft.presets[S.capturing].shortcut = c;
  S.capturing = null;
  renderPresets();
}
function readSettingsForm() {
  if (!$('#sProvider')) return;
  draft.provider = $('#sProvider').value;
  draft.claudeModel = $('#sClaudeModel').value.trim();
  draft.codexModel = $('#sCodexModel').value.trim();
  draft.claudePath = $('#sClaudePath').value.trim() || 'claude';
  draft.codexPath = $('#sCodexPath').value.trim() || 'codex';
  draft.includeContext = $('#sCtx').checked;
  draft.allowBrowse = $('#sBrowse').checked;
  document.querySelectorAll('#presets .preset').forEach((el) => {
    const p = draft.presets[+el.dataset.i];
    p.name = el.querySelector('.pname').value;
    p.template = el.querySelector('.ptpl').value;
  });
}

// テスト用のフック（自動テストからのみ使用）
window.__ce = { openFolder, openFile, scrollToLine, openSettings,
  selectLines(a, b) {
    const s = window.getSelection(); const r = document.createRange();
    r.setStart($(`#code .ln[data-l="${a}"] .t`), 0);
    const end = $(`#code .ln[data-l="${b}"] .t`); r.setEnd(end, end.childNodes.length);
    s.removeAllRanges(); s.addRange(r);
  },
  busy: () => S.jobs.size };

init();
