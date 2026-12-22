const $ = s => document.querySelector(s), ROOT = '/home/user/projects', CONF = '/home/user/.config/gcli-studio.json';
const APPSPOT = 'https://raw.githubusercontent.com/PolandBallHub-Operator/unionx-repo/refs/heads/main/package/appspot.wpk';
const MIME = { html:'text/html;charset=utf-8', css:'text/css', js:'text/javascript', json:'application/json', png:'image/png', jpg:'image/jpeg', gif:'image/gif', svg:'image/svg+xml', webp:'image/webp', mp3:'audio/mpeg', ogg:'audio/ogg', wav:'audio/wav' };
let U, cfg = {}, proj = null, history = [], busy = false, editing = '', dir = '', cwd = '';
const q = s => "'" + String(s).replace(/'/g, "'\\''") + "'";
const base = () => ROOT + '/' + proj;
function safe(rel) { // プロジェクト外へのパスとシンボリックリンクを拒否
  const parts = String(rel).replace(/\\/g, '/').split('/').filter(x => x && x !== '.');
  if (parts.includes('..')) throw new Error('プロジェクト外にはアクセスできません');
  let p = base();
  for (const x of parts) { p += '/' + x; let s; try { s = U.vfs?.lstat(p); } catch {} if (s && /^(l|symlink)/.test(s.type)) throw new Error('リンクは開けません'); }
  return p;
}
async function sh(cmd, opts) {
  const r = await U.exec(cmd, opts);
  $('#cout').textContent += `$ ${cmd}\n${r.stdout}${r.stderr}`;
  return r;
}
async function must(cmd, opts) { const r = await sh(cmd, opts); if (!r.ok) throw new Error(r.stderr || r.stdout || cmd); return r; }
const isDir = async p => { const s = await U.fs.stat(p); return s.type === 'd' || s.type === 'directory' || s.isDirectory === true || (typeof s.isDirectory === 'function' && s.isDirectory()); };
const names = async p => (await U.fs.readdir(p)).map(e => e.name || e).filter(n => n !== '.' && n !== '..');
async function walk(rel = '') {
  let out = [];
  for (const n of await names(safe(rel))) {
    const r = rel ? rel + '/' + n : n; let p; try { p = safe(r); } catch { continue; }
    const dir = await isDir(p); out.push({ path: r, dir });
    if (dir) out = out.concat(await walk(r));
  }
  return out;
}
async function write(rel, data) {
  const p = safe(rel); await must('mkdir -p ' + q(p.slice(0, p.lastIndexOf('/'))));
  await U.fs.writeFile(p, data); await U.fs.flush();
}
function view(id) { if (id === 'setup') stage(0); for (const v of ['setup', 'home', 'work']) $('#' + v).hidden = v !== id; $('#back').hidden = $('#zip').hidden = id !== 'work'; }
function el(tag, text, cls) { const e = document.createElement(tag); e.textContent = text; if (cls) e.className = cls; return e; }

function modal(title, { input = false, ok = 'OK', danger = false, alert = false, body = '' } = {}) {
  const d = $('#modal'), i = $('#minput');
  $('#mtitle').textContent = title; $('#mbody').textContent = body; i.hidden = !input; i.value = ''; $('#mok').textContent = ok;
  $('#mok').classList.toggle('danger', danger); d.querySelector('[value=""]').hidden = alert;
  d.returnValue = ''; d.showModal(); if (input) i.focus();
  return new Promise(res => d.addEventListener('close', () => res(d.returnValue ? (input ? i.value : true) : null), { once: true }));
}
const notice = t => modal(t, { alert: true });
function stage(n) {
  document.querySelectorAll('.pane').forEach(p => p.hidden = +p.dataset.s !== n);
  document.querySelectorAll('#stages li').forEach((l, i) => l.className = i < n ? 'done' : i === n ? 'now' : '');
  document.querySelectorAll('[data-m]').forEach(b => b.classList.toggle('on', b.dataset.m === $('#model').value));
}
async function setup() {
  cfg = { key: $('#key').value.trim(), model: $('#model').value.trim() };
  if (!cfg.key || !cfg.model) return notice('APIキーとモデル名を入力してください');
  $('#run').disabled = true; $('#rocket').classList.add('fly'); $('#prog').value = 0; $('#log').textContent = '';
  try {
    await must('mkdir -p /home/user/.config ' + ROOT);
    await U.fs.writeText(CONF, JSON.stringify(cfg), { mode: 0o600 });
    const steps = ['command -v appspot || pkg install ' + APPSPOT, 'appspot update', 'command -v gcli || appspot install gcli', 'appspot install x11-full', 'appspot install pfile', 'mkdir -p ' + ROOT, 'gcli --version'];
    for (const [i, c] of steps.entries()) {
      $('#status').textContent = ['道具箱を用意中…', '地図を更新中…', '相棒を呼んでいます…', '画面まわりを準備中…', '素材ツールを追加中…', '作業机を設置中…', '最終チェック中…'][i];
      $('#log').textContent += '$ ' + c + '\n';
      const r = await sh(c, { stdin: 'y\ny\n' });
      $('#log').textContent += r.stdout + r.stderr; $('#prog').value = i + 1;
      if (!r.ok && !/x11-full|pfile/.test(c)) throw new Error(c + ' に失敗しました');
    }
    $('#status').textContent = 'gcliでGeminiに接続テスト中…';
    const t = await doctor(); $('#log').textContent += t; if (t[0] !== '✓') throw new Error('gcliの接続テストに失敗しました');
    await U.fs.flush(); await home();
  } catch (e) { $('#log').textContent += e.message; $('#status').textContent = 'つまずきました。ログを確認して、もう一度お試しください'; }
  $('#rocket').classList.remove('fly');
  $('#run').disabled = false;
}
async function home() {
  proj = null; view('home'); $('#title').textContent = 'プロジェクト'; $('#frame').src = 'about:blank';
  const g = $('#grid'); g.textContent = '';
  for (const n of await names(ROOT)) {
    const c = el('div', '', 'card'), open_ = el('button', '開く', 'btn'), del = el('button', '削除');
    open_.onclick = () => open(n);
    del.onclick = async () => { if (await modal(n + ' を削除しますか？', { ok: '削除', danger: true })) { await must('rm -rf ' + q(ROOT + '/' + n)); await U.fs.flush(); home(); } };
    c.append(el('h2', n), open_, del); g.append(c);
  }
  if (!g.children.length) g.textContent = 'まだプロジェクトがありません。右下のボタンから作成してください。';
}
const validName = n => n && /^[^\/\\.#?%][^\/\\#?%]*$/.test(n);
async function create() {
  const n = (await modal('新しいゲームの名前', { input: true, ok: '作成' }))?.trim(); if (!n) return;
  if (!validName(n)) return notice('使えない名前です');
  if (await U.fs.exists(ROOT + '/' + n)) return notice('同じ名前があります');
  proj = n; await must('mkdir -p ' + q(base() + '/assets'));
  await write('index.html', '<!doctype html>\n<meta charset="utf-8">\n<link rel="stylesheet" href="style.css">\n<canvas id="c" width="640" height="360"></canvas>\n<script src="game.js"></script>\n');
  await write('style.css', 'body{margin:0;background:#222}canvas{display:block;margin:auto;max-width:100%}\n');
  await write('game.js', "const x = document.getElementById('c').getContext('2d');\nx.fillStyle = '#fff';\nx.fillText('New game', 20, 30);\n");
  open(n);
}
function open(n) { proj = n; history = []; dir = ''; cwd = base(); $('#tout').textContent = ''; $('#tcwd').textContent = '~project'; $('#msgs').textContent = ''; view('work'); $('#title').textContent = n; tab('chat'); }
function tab(t) {
  for (const b of document.querySelectorAll('nav button')) { b.classList.toggle('on', b.dataset.t === t); $('#' + b.dataset.t).hidden = b.dataset.t !== t; }
  if (t === 'files') tree(); if (t === 'preview') preview();
}
function say(text, cls) { const e = el('pre', text, cls); $('#msgs').append(e); e.scrollIntoView(); return e; }
async function send() {
  const text = $('#ask').value.trim(); if (!text || busy) return;
  $('#ask').value = ''; say('> ' + text, 'u');
  if (text === '/help') return say('/help  /clear  /model <名前>  /doctor（gcliの確認）');
  if (text === '/clear') { history = []; $('#msgs').textContent = ''; return; }
  if (text.startsWith('/model')) { cfg.model = text.slice(6).trim() || cfg.model; await U.fs.writeText(CONF, JSON.stringify(cfg), { mode: 0o600 }); return say('model: ' + cfg.model); }
  busy = true; $('#send').disabled = $('#back').disabled = true; const wait = say('✦ 考えています…', text === '/doctor' ? '' : 'think');
  try {
    if (text === '/doctor') wait.textContent = await doctor(); else {
    const before = await snapshot();
    const list = [...before.keys()].join('\n');
    const prompt = `ブラウザゲームを制作します。作業ディレクトリ ${base()} の中だけを読み書きしてください。外のファイルやシェルは使わないでください。HTML内の参照はすべて相対パスにします。ユーザーの「~/assets/」はこのプロジェクトの ./assets/ です。ファイルを実際に編集してから日本語で短く解説してください。\n# ファイル一覧\n${list}\n# これまでの会話\n${history.slice(-6).join('\n')}\n# 指示\n${text}`;
    const r = await runGcli(prompt, base(), t => { if (!t) return; wait.classList.remove('think'); wait.textContent = t; $('#msgs').scrollTop = $('#msgs').scrollHeight; });
    wait.classList.remove('think');
    const after = await snapshot();
    const changed = [...new Set([...before.keys(), ...after.keys()])].filter(k => before.get(k) !== after.get(k));
    const out = r.out;
    wait.textContent = (r.ok ? '' : `✗ 終了コード ${r.code}\n`) + out + '\n\n' + (changed.length ? '変更したファイル: ' + changed.join(', ') : 'ファイルの変更はありません');
    history.push('ユーザー: ' + text, 'Gemini: ' + out.slice(-800));
    await U.fs.flush(); }
  } catch (e) { wait.classList.remove('think'); wait.textContent = '✗ ' + e.message; }
  busy = false; $('#send').disabled = $('#back').disabled = false;
}
const join = (d, n) => d ? d + '/' + n : n;
const attempt = f => async (...a) => { try { await f(...a); } catch (e) { await notice(e.message); } };
function newName(n) { if (!n || n.includes('/') || n === '.' || n === '..') throw new Error('名前に / は使えません'); return n; }
async function move(from, to) {
  const dst = safe(to); if (await U.fs.exists(dst)) throw new Error('同じ名前があります');
  await must('mv ' + q(safe(from)) + ' ' + q(dst)); await U.fs.flush();
}
async function tree() {
  if (dir && !(await U.fs.exists(safe(dir)))) dir = '';
  const bc = $('#crumbs'), parts = dir ? dir.split('/') : []; bc.textContent = '';
  [proj, ...parts].forEach((n, i) => { const b = el('button', n); b.onclick = () => { dir = parts.slice(0, i).join('/'); tree(); }; bc.append(b, '/'); });
  $('#up').disabled = !dir;
  const items = [];
  for (const n of await names(safe(dir))) { try { items.push({ n, path: join(dir, n), d: await isDir(safe(join(dir, n))) }); } catch {} }
  items.sort((a, b) => b.d - a.d || a.n.localeCompare(b.n));
  const ul = $('#tree'); ul.textContent = items.length ? '' : '空のフォルダです。ファイルをここにドロップできます。';
  for (const f of items) {
    const li = el('li', ''), s = el('span', (f.d ? '📁 ' : '📄 ') + f.n);
    s.onclick = attempt(async () => {
      if (f.d) { dir = f.path; return tree(); }
      if (!/\.(html|css|js|json|txt|md)$/i.test(f.n)) return notice('このファイルは編集できません。プレビューで確認してください。');
      editing = f.path; $('#ename').textContent = f.path; $('#code').value = await U.fs.readText(safe(f.path)); $('#editor').showModal();
    });
    const btn = (label, fn) => { const b = el('button', label); b.onclick = attempt(async () => { await fn(); await tree(); }); return b; };
    li.append(s, btn('名前変更', async () => { const n = await modal(f.n + ' の新しい名前', { input: true }); if (n) await move(f.path, join(dir, newName(n))); }),
      btn('移動', async () => { const to = await modal('移動先フォルダ（空欄で一番上）', { input: true }); if (to !== null) await move(f.path, join(to.replace(/^\/+|\/+$/g, ''), f.n)); }),
      btn('削除', async () => { if (await modal(f.n + ' を削除しますか？', { ok: '削除', danger: true })) { await must('rm -rf ' + q(safe(f.path))); await U.fs.flush(); } }));
    ul.append(li);
  }
}
async function upload(files) {
  try { for (const f of files) await write(join(dir, f.webkitRelativePath || f.name), new Uint8Array(await f.arrayBuffer())); }
  catch (e) { await notice(e.message); }
  tree();
}
async function term(line) {
  const out = $('#tout'); out.textContent += cwd + ' $ ' + line + '\n';
  const r = await U.exec(line + '\npwd > /tmp/.studio-cwd', { cwd });
  try { cwd = (await U.fs.readText('/tmp/.studio-cwd')).trim() || cwd; } catch {}
  out.textContent += r.stdout + r.stderr; $('#tcwd').textContent = cwd.replace(base(), '~project'); out.scrollTop = out.scrollHeight;
  await U.fs.flush();
}
const clean = s => (cfg.key ? s.split(cfg.key).join('***') : s).replace(/\x1b\[[0-9;]*m/g, '');
async function runGcli(prompt, where, onText) { // 実物の gcli を起動し、出力を逐次受け取る。キーは標準入力で渡す
  const p = await U.spawn(`gcli -y -C ${q(where)} -m ${q(cfg.model)} -p ${q(prompt)}`, { stdin: cfg.key + '\n', cwd: where });
  let buf = '';
  const text = () => clean(buf).replace(/^[\s\S]*?Type \/help for commands\.\n+/, '');
  const read = s => { buf += s; onText?.(text()); };
  p.stdout.onData(read); p.stderr.onData(read); p.stdin.end();
  const code = await p.wait();
  return { ok: code === 0, code, out: code === 0 ? text() : clean(buf) };
}
async function doctor() {
  const v = await U.exec('command -v gcli && gcli --version');
  if (v.code !== 0) return '✗ gcli がインストールされていません';
  const r = await runGcli('「OK」とだけ返してください。ツールは使わないでください。', '/tmp');
  return (r.ok ? '✓ gcli からGeminiに接続できました\n' : `✗ gcli が失敗しました（終了コード ${r.code}）\n`) + v.stdout + r.out;
}
async function snapshot() {
  const m = new Map();
  for (const f of await walk()) if (!f.dir) m.set(f.path, Array.from(await U.fs.readFile(safe(f.path))).join());
  return m;
}
async function preview() {
  if (!navigator.serviceWorker) return notice('https か http://localhost で開いてください');
  await navigator.serviceWorker.ready;
  if (!navigator.serviceWorker.controller) await new Promise(r => navigator.serviceWorker.addEventListener('controllerchange', r, { once: true }));
  await caches.delete('preview'); const c = await caches.open('preview');
  const root = new URL('__preview__/' + encodeURIComponent(proj) + '/', location.href);
  for (const f of await walk()) if (!f.dir) {
    const url = new URL(f.path.split('/').map(encodeURIComponent).join('/'), root);
    await c.put(url.href, new Response(await U.fs.readFile(safe(f.path)), { headers: { 'Content-Type': MIME[f.path.split('.').pop().toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' } }));
  }
  $('#frame').src = root.href;
}
async function zip() {
  const z = new JSZip();
  for (const f of await walk()) f.dir ? z.folder(f.path) : z.file(f.path, await U.fs.readFile(safe(f.path)));
  const a = el('a', ''); a.href = URL.createObjectURL(await z.generateAsync({ type: 'blob' })); a.download = proj + '.zip'; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
document.querySelectorAll('[data-go]').forEach(b => b.onclick = () => +b.dataset.go && !$('#key').value.trim() ? notice('APIキーを入力してください') : stage(+b.dataset.go));
document.querySelectorAll('[data-m]').forEach(b => b.onclick = () => { $('#model').value = b.dataset.m; stage(1); });
document.querySelectorAll('#chips button').forEach(b => b.onclick = () => { $('#ask').value = b.textContent; $('#ask').focus(); });
$('#run').onclick = setup; $('#new').onclick = create; $('#back').onclick = home; $('#zip').onclick = zip; $('#send').onclick = send;
$('#conf').onclick = () => { if (!busy) view('setup'); };
$('#dbg').onclick = () => $('#console').hidden = !$('#console').hidden;
$('#cin').onkeydown = async e => { if (e.key === 'Enter' && !e.isComposing) { const c = e.target.value; e.target.value = ''; await sh(c); } };
$('#ask').onkeydown = e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) send(); };
for (const b of document.querySelectorAll('nav button')) b.onclick = () => tab(b.dataset.t);
$('#mkdir').onclick = attempt(async () => { const n = await modal('フォルダ名', { input: true, ok: '作成' }); if (n) { await must('mkdir ' + q(safe(join(dir, newName(n))))); await U.fs.flush(); await tree(); } });
$('#newf').onclick = attempt(async () => { const n = await modal('ファイル名', { input: true, ok: '作成' }); if (!n) return; const p = join(dir, newName(n)); if (await U.fs.exists(safe(p))) throw new Error('同じ名前があります'); await write(p, ''); await tree(); });
$('#up').onclick = () => { dir = dir.split('/').slice(0, -1).join('/'); tree(); };
$('#upf').onchange = async e => { await upload(e.target.files); e.target.value = ''; }; $('#upd').onchange = async e => { await upload(e.target.files); e.target.value = ''; };
$('#files').ondragover = e => e.preventDefault(); $('#files').ondrop = e => { e.preventDefault(); upload(e.dataTransfer.files); };
$('#tin').onkeydown = attempt(async e => { if (e.key !== 'Enter' || e.isComposing || busy) return; const c = e.target.value.trim(); if (!c) return; e.target.value = ''; busy = true; try { await term(c); } finally { busy = false; } });
$('#test').onclick = attempt(async () => { cfg = { key: $('#key').value.trim(), model: $('#model').value.trim() }; $('#status').textContent = '接続テスト中…'; const t = await doctor(); $('#status').textContent = t.split('\n')[0]; $('#log').textContent += t; });
$('#save').onclick = async () => { await write(editing, $('#code').value); $('#editor').close(); };
$('#close').onclick = () => $('#editor').close();
$('#reload').onclick = preview; $('#full').onclick = () => $('#frame').requestFullscreen();
(async () => {
  navigator.serviceWorker?.register('sw.js');
  U = window.Unionx; await U.ready;
  try { cfg = JSON.parse(await U.fs.readText(CONF)); $('#key').value = cfg.key; $('#model').value = cfg.model; } catch {}
  const ready = Boolean(cfg.key) && (await U.exec('command -v gcli')).ok;
  const start = $('#start'); start.disabled = false; start.textContent = 'はじめる';
  start.onclick = async () => {
    start.disabled = true;
    if (!localStorage.getItem('seen')) {
      await modal('ここはLinuxではありません', { alert: true, ok: 'わかった', body: 'このアプリが動かすUnionXは、ブラウザの中で動くUnix/Linux風の仮想環境です。本物のLinuxとは動作が違うことがあります。' });
      localStorage.setItem('seen', '1');
    }
    $('#splash').hidden = true; if (ready) home(); else view('setup');
  };
})().catch(e => notice('起動に失敗しました: ' + e.message));
const theme = t => { document.documentElement.dataset.theme = t; localStorage.setItem('theme', t); };
theme(localStorage.getItem('theme') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));
document.querySelectorAll('.theme').forEach(b => b.onclick = () => theme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'));
document.querySelectorAll('.about').forEach(b => b.onclick = () => modal('UnionXって？', { alert: true, ok: '閉じる', body: 'JavaScriptだけで作られた、ブラウザで動く仮想Unix/Linux風ランタイムです。ファイルはブラウザ内の仮想ディスク(IndexedDB)に保存され、pkgやappspotでツールを追加できます。このアプリはその上でgcli(Gemini CLI移植版)を動かしています。' }));
