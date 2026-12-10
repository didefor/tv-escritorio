const { app, BrowserWindow, ipcMain, dialog, net, powerSaveBlocker, screen, session } = require('electron')
const http = require('http')
const fs = require('fs')
const fsp = fs.promises
const path = require('path')
const crypto = require('crypto')
const { autoUpdater } = require('electron-updater')

const windowed = process.argv.includes('--janela') // para testes: janela comum
const WEB = path.join(__dirname, 'web')
const DATA = app.getPath('userData')
const MEDIA = path.join(DATA, 'media')
const CFG = path.join(DATA, 'config.json')
const TOKEN = crypto.randomBytes(16).toString('hex')

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif',
  '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/quicktime',
}
const IMAGE_EXT = ['jpg', 'jpeg', 'png', 'webp', 'gif']
const VIDEO_EXT = ['mp4', 'm4v', 'webm', 'mov']
const CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https: http:; media-src 'self'; " +
  "frame-src https: http:; connect-src 'self' https://api.open-meteo.com https://geocoding-api.open-meteo.com"

let base = ''
let embedBase = ''
let display = null
let configWin = null
let config = { version: 1, zones: [] }

// ---------- configuracao ----------
const KINDS = ['image', 'slides', 'video', 'youtube', 'web', 'clock', 'calendar', 'weather', 'rss', 'market', 'embed', 'quotes', 'ticker', 'notice']
const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '')
const num = (v, min, max, d) => { v = Number(v); return Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : d }
const color = v => (/^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : undefined)
const mediaName = v => (typeof v === 'string' && /^[0-9a-f-]{36}\.(png|jpe?g|webp|gif|mp4|m4v|webm|mov)$/i.test(v) ? v : '')
function webUrl(v) {
  try { const u = new URL(String(v)); return /^https?:$/.test(u.protocol) ? u.href : '' } catch { return '' }
}

function cleanItem(i) {
  if (!i || !KINDS.includes(i.kind)) return null
  const o = {
    id: /^[\w-]{1,40}$/.test(i.id) ? i.id : crypto.randomUUID(), kind: i.kind,
    duration_s: i.duration_s === null || i.duration_s === undefined || i.duration_s === '' ? null : num(i.duration_s, 2, 86400, 10),
    bg: color(i.bg), fg: color(i.fg),
  }
  const speed = () => num(i.speed, 0.3, 3, 1)
  switch (i.kind) {
    case 'image': case 'video':
      o.file = mediaName(i.file); o.name = str(i.name, 200); o.fit = i.fit === 'cover' ? 'cover' : 'contain'
      if (i.kind === 'video') o.sound = !!i.sound
      if (!o.file) return null
      break
    case 'slides':
      o.files = (Array.isArray(i.files) ? i.files : []).slice(0, 300).map(f => ({ file: mediaName(f && f.file), name: str(f && f.name, 200) })).filter(f => f.file)
      o.fit = i.fit === 'cover' ? 'cover' : 'contain'
      o.slide_s = num(i.slide_s, 2, 3600, 8)
      o.effect = ['fade', 'slide', 'zoom'].includes(i.effect) ? i.effect : 'fade'
      o.shuffle = !!i.shuffle
      if (!o.files.length) return null
      break
    case 'youtube':
      o.video_id = /^[\w-]{11}$/.test(i.video_id) ? i.video_id : ''
      o.list_id = /^[\w-]{10,64}$/.test(i.list_id) ? i.list_id : ''
      o.sound = !!i.sound
      if (!o.video_id && !o.list_id) return null
      break
    case 'web':
      o.url = webUrl(i.url); o.zoom = num(i.zoom, 0.25, 3, 1); o.reload_min = num(i.reload_min, 0, 1440, 0)
      if (!o.url) return null
      break
    case 'clock': o.seconds = !!i.seconds; break
    case 'calendar': o.grid = i.grid !== false; break
    case 'weather':
      o.city = str(i.city, 120); o.lat = num(i.lat, -90, 90, NaN); o.lon = num(i.lon, -180, 180, NaN)
      o.mode = ['today', 'full'].includes(i.mode) ? i.mode : 'week'
      if (!Number.isFinite(o.lat) || !Number.isFinite(o.lon)) return null
      break
    case 'rss':
      o.url = webUrl(i.url); o.mode = ['list', 'card'].includes(i.mode) ? i.mode : 'ticker'; o.speed = speed()
      o.qr = i.qr !== false; o.card_s = num(i.card_s, 5, 600, 12)
      o.max = num(i.max, 1, 50, 15); o.label = str(i.label, 60)
      if (!o.url) return null
      break
    case 'embed': o.code = str(i.code, 20000); if (!o.code.trim()) return null; break
    case 'market':
      o.rows = (Array.isArray(i.rows) ? i.rows : []).slice(0, 40)
        .map(r => ({ symbol: str(r && r.symbol, 40).trim().toUpperCase(), title: str(r && r.title, 40).trim() }))
        .filter(r => /^[\w.:!&-]{1,40}$/.test(r.symbol))
      o.theme = i.theme === 'light' ? 'light' : 'dark'
      if (!o.rows.length) return null
      break
    case 'quotes':
      o.rows = (Array.isArray(i.rows) ? i.rows : []).slice(0, 40)
        .map(r => ({ label: str(r && r.label, 40).trim(), value: str(r && r.value, 40).trim(), change: str(r && r.change, 20).trim() }))
        .filter(r => r.label || r.value)
      o.label = str(i.label, 60); o.speed = speed()
      if (!o.rows.length) return null
      break
    case 'ticker': o.text = str(i.text, 5000); o.speed = speed(); if (!o.text.trim()) return null; break
    case 'notice': o.title = str(i.title, 200); o.text = str(i.text, 3000); if (!o.title && !o.text) return null; break
  }
  return o
}
function cleanConfig(c) {
  const zones = (c && Array.isArray(c.zones) ? c.zones : []).slice(0, 24).map(z => {
    const x = num(z.x, 0, 99, 0), y = num(z.y, 0, 99, 0)
    return {
      id: /^[\w-]{1,40}$/.test(z.id) ? z.id : crypto.randomUUID(), name: str(z.name, 60),
      x, y, w: num(z.w, 1, 100 - x, 100 - x), h: num(z.h, 1, 100 - y, 100 - y), bg: color(z.bg),
      items: (Array.isArray(z.items) ? z.items : []).slice(0, 200).map(cleanItem).filter(Boolean),
    }
  })
  return { version: 1, zones }
}
function loadConfig() {
  for (const f of [CFG, CFG + '.bak']) {
    try { return cleanConfig(JSON.parse(fs.readFileSync(f, 'utf8'))) } catch {}
  }
  return { version: 1, zones: [] }
}
function writeConfig(c) {
  const tmp = CFG + '.tmp'
  fs.writeFileSync(tmp, JSON.stringify(c, null, 1))
  if (fs.existsSync(CFG)) fs.copyFileSync(CFG, CFG + '.bak')
  fs.renameSync(tmp, CFG)
}
// apaga arquivos que nenhuma configuracao usa (os da copia de seguranca tambem contam)
async function cleanMedia() {
  const used = new Set()
  for (const f of [CFG, CFG + '.bak']) {
    try { for (const z of JSON.parse(fs.readFileSync(f, 'utf8')).zones) for (const i of z.items) { if (i.file) used.add(i.file); for (const f of i.files || []) used.add(f.file) } } catch {}
  }
  for (const f of await fsp.readdir(MEDIA).catch(() => [])) {
    if (!used.has(f)) {
      const st = await fsp.stat(path.join(MEDIA, f)).catch(() => null)
      // arquivos recem-importados podem estar numa configuracao ainda nao salva
      if (st && Date.now() - st.mtimeMs > 24 * 3600e3) await fsp.unlink(path.join(MEDIA, f)).catch(() => {})
    }
  }
}

// ---------- servidor local (so neste computador) ----------
// Codigo "Embed" colado pelo usuario: servido por outra porta (outra origem),
// assim nao enxerga a tela nem as funcoes do aplicativo.
const EMBED_CSP = "default-src * data: blob: 'unsafe-inline' 'unsafe-eval'"
function serveEmbed(req, res) {
  const m = /^\/([0-9a-f]{32})\/embed\/([\w-]{1,40})\.html$/.exec(new URL(req.url, 'http://x').pathname)
  const it = m && m[1] === TOKEN && req.method === 'GET' &&
    config.zones.flatMap(z => z.items).find(i => i.kind === 'embed' && i.id === m[2])
  if (!it) { res.writeHead(404); return res.end() }
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'content-security-policy': EMBED_CSP })
  res.end('<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;width:100%;height:100%;overflow:hidden}</style></head><body>' + it.code + '</body></html>')
}
function serve(req, res) {
  const notFound = () => { res.writeHead(404); res.end() }
  const m = /^\/([0-9a-f]{32})\/(app|media)\/([\w.-]+)$/.exec(new URL(req.url, 'http://x').pathname)
  if (!m || m[1] !== TOKEN || (req.method !== 'GET' && req.method !== 'HEAD')) return notFound()
  const file = path.join(m[2] === 'app' ? WEB : MEDIA, m[3])
  const type = TYPES[path.extname(file).toLowerCase()]
  if (!type) return notFound()
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) return notFound()
    const headers = { 'content-type': type, 'accept-ranges': 'bytes', 'x-content-type-options': 'nosniff', 'cache-control': m[2] === 'media' ? 'max-age=31536000' : 'no-store' }
    if (type.startsWith('text/html')) headers['content-security-policy'] = CSP
    let start = 0, end = st.size - 1, status = 200
    const r = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '')
    if (r && st.size) {
      if (r[1] === '') start = Math.max(0, st.size - Number(r[2]))
      else { start = Number(r[1]); if (r[2]) end = Math.min(Number(r[2]), end) }
      if (start > end) { res.writeHead(416, { 'content-range': `bytes */${st.size}` }); return res.end() }
      status = 206
      headers['content-range'] = `bytes ${start}-${end}/${st.size}`
    }
    headers['content-length'] = st.size ? end - start + 1 : 0
    res.writeHead(status, headers)
    if (req.method === 'HEAD' || !st.size) return res.end()
    fs.createReadStream(file, { start, end }).on('error', () => res.destroy()).pipe(res)
  })
}

// ---------- janelas ----------
const prefs = () => ({ preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false })
function guard(win) {
  const wc = win.webContents
  wc.setWindowOpenHandler(() => ({ action: 'deny' }))
  wc.on('will-navigate', (e, url) => { if (!url.startsWith(base + '/app/')) e.preventDefault() })
  wc.on('render-process-gone', () => setTimeout(() => { if (!win.isDestroyed()) win.reload() }, 2000))
  win.on('unresponsive', () => wc.forcefullyCrashRenderer())
  wc.on('before-input-event', (e, k) => {
    if (k.type === 'keyDown' && k.control && k.shift && k.key.toLowerCase() === 'c') { e.preventDefault(); openConfig() }
  })
}
function openDisplay() {
  display = new BrowserWindow({
    width: 1280, height: 720, show: false, backgroundColor: '#000000', title: 'TV Escritório',
    autoHideMenuBar: true, fullscreen: !windowed, webPreferences: prefs(),
  })
  display.removeMenu()
  guard(display)
  display.once('ready-to-show', () => display.show())
  const fsState = () => display.webContents.send('fs', display.isFullScreen())
  display.on('enter-full-screen', fsState)
  display.on('leave-full-screen', fsState)
  display.on('closed', () => { display = null; app.quit() })
  display.loadURL(base + '/app/display.html')
}
function openConfig() {
  if (configWin) { configWin.show(); configWin.focus(); return }
  configWin = new BrowserWindow({
    width: 1280, height: 840, minWidth: 980, minHeight: 640, show: false, title: 'TV Escritório · Configuração',
    autoHideMenuBar: true, backgroundColor: '#f4f5f3', webPreferences: prefs(),
  })
  configWin.removeMenu()
  guard(configWin)
  // com a TV em tela cheia, a configuracao precisa ficar visivel por cima
  configWin.once('ready-to-show', () => { configWin.show(); configWin.moveTop(); configWin.focus() })
  configWin.webContents.on('will-prevent-unload', e => {
    const c = dialog.showMessageBoxSync(configWin, {
      type: 'question', buttons: ['Sair sem salvar', 'Continuar editando'], defaultId: 1, cancelId: 1,
      title: 'Configuração', message: 'Há alterações que não foram salvas.',
    })
    if (c === 0) e.preventDefault()
  })
  configWin.on('closed', () => { configWin = null })
  configWin.loadURL(base + '/app/config.html')
}

// ---------- comunicacao com as telas ----------
const fromApp = e => !!(e.senderFrame && e.senderFrame.url.startsWith(base + '/app/'))
function handle(name, fn) {
  ipcMain.handle(name, (e, ...args) => {
    if (!fromApp(e)) throw new Error('Não permitido')
    return fn(e, ...args)
  })
}
handle('info', () => {
  const d = display && !display.isDestroyed() ? screen.getDisplayMatching(display.getBounds()) : screen.getPrimaryDisplay()
  return { version: app.getVersion(), media: base + '/media/', embed: embedBase + '/embed/', screen: d.size, fullscreen: !!(display && display.isFullScreen()) }
})
handle('cfg:get', () => config)
handle('cfg:save', (e, c) => {
  config = cleanConfig(c)
  writeConfig(config)
  if (display) display.webContents.send('cfg', config)
  cleanMedia().catch(() => {})
  return config
})
handle('media:import', async (e, kind) => {
  const exts = kind === 'video' ? VIDEO_EXT : IMAGE_EXT
  const r = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), {
    title: kind === 'video' ? 'Escolher vídeos' : 'Escolher imagens', properties: ['openFile', 'multiSelections'],
    filters: [{ name: kind === 'video' ? 'Vídeos' : 'Imagens', extensions: exts }],
  })
  if (r.canceled) return []
  const out = []
  for (const f of r.filePaths) {
    const ext = path.extname(f).toLowerCase()
    if (!exts.includes(ext.slice(1))) continue
    const file = crypto.randomUUID() + ext
    await fsp.copyFile(f, path.join(MEDIA, file))
    out.push({ file, name: path.basename(f, ext).slice(0, 200), size: (await fsp.stat(path.join(MEDIA, file))).size })
  }
  return out
})
handle('fetch:text', async (e, url) => {
  const href = webUrl(url)
  if (!href) throw new Error('Endereço inválido')
  const r = await net.fetch(href, { signal: AbortSignal.timeout(15000), headers: { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) TV-Escritorio' } })
  if (!r.ok) throw new Error('O site respondeu com erro ' + r.status)
  const buf = Buffer.from(await r.arrayBuffer())
  if (buf.length > 5e6) throw new Error('Resposta grande demais')
  // muitos feeds brasileiros usam ISO-8859-1
  const head = buf.subarray(0, 200).toString('latin1')
  let cs = (/charset=([\w-]+)/i.exec(r.headers.get('content-type') || '') || /encoding=["']([\w-]+)/i.exec(head) || [])[1] || 'utf-8'
  try { return new TextDecoder(cs.toLowerCase()).decode(buf) } catch { return new TextDecoder('utf-8').decode(buf) }
})
handle('win', (e, action) => {
  if (!display) return
  if (action === 'config') openConfig()
  if (action === 'display') { if (display.isMinimized()) display.restore(); display.show(); display.focus() }
  if (action === 'fullscreen') display.setFullScreen(!display.isFullScreen())
  if (action === 'minimize') display.minimize()
  if (action === 'close') {
    const c = dialog.showMessageBoxSync(display, {
      type: 'question', buttons: ['Fechar', 'Cancelar'], defaultId: 1, cancelId: 1, title: 'TV Escritório',
      message: 'Fechar a exibição?', detail: 'Ela volta a abrir quando o computador for ligado.',
    })
    if (c === 0) app.quit()
  }
})

// ---------- atualizacoes (versoes publicadas no GitHub) ----------
// Verifica ao abrir e uma vez por dia; baixa em segundo plano e avisa com o sininho.
// Instala quando alguem clica em "Atualizar agora" ou na proxima vez que o app fechar.
const DAY = 24 * 60 * 60 * 1000
let upd = { status: 'idle', version: null, percent: 0, error: '', checkedAt: 0 }
function setUpd(patch) {
  upd = { ...upd, ...patch }
  for (const w of [display, configWin]) if (w && !w.isDestroyed()) w.webContents.send('upd', upd)
}
function checkUpdates() {
  if (!app.isPackaged) { setUpd({ status: 'dev', checkedAt: Date.now() }); return }
  if (upd.status === 'checking' || upd.status === 'downloading' || upd.status === 'ready') return
  setUpd({ status: 'checking', error: '' })
  autoUpdater.checkForUpdates().catch(e => setUpd({ status: 'error', error: (e && e.message) || String(e), checkedAt: Date.now() }))
}
function startUpdates() {
  if (!app.isPackaged) return
  autoUpdater.autoDownload = true
  autoUpdater.autoInstallOnAppQuit = true
  autoUpdater.on('update-available', i => setUpd({ status: 'downloading', version: i.version, percent: 0, checkedAt: Date.now() }))
  autoUpdater.on('update-not-available', () => setUpd({ status: 'none', checkedAt: Date.now() }))
  autoUpdater.on('download-progress', p => setUpd({ status: 'downloading', percent: Math.round(p.percent || 0) }))
  autoUpdater.on('update-downloaded', i => setUpd({ status: 'ready', version: i.version, percent: 100 }))
  autoUpdater.on('error', e => { if (upd.status !== 'ready') setUpd({ status: 'error', error: (e && e.message) || String(e), checkedAt: Date.now() }) })
  setTimeout(checkUpdates, 60 * 1000)
  // confere de hora em hora se ja passou um dia desde a ultima verificacao (resiste a suspensao)
  setInterval(() => { if (Date.now() - upd.checkedAt >= DAY) checkUpdates() }, 60 * 60 * 1000)
}
function installUpdate() {
  if (upd.status !== 'ready') return false
  if (display && !display.isDestroyed()) display.webContents.send('updating', upd.version)
  if (configWin && !configWin.isDestroyed()) configWin.destroy()
  setTimeout(() => autoUpdater.quitAndInstall(true, true), 4000)
  return true
}
handle('upd:get', () => upd)
handle('upd:check', () => { checkUpdates(); return upd })
handle('upd:install', () => installUpdate())

// ---------- inicio ----------
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required')

if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', () => { if (display) { if (display.isMinimized()) display.restore(); display.show(); display.focus() } })
  app.on('window-all-closed', () => app.quit())
  app.whenReady().then(start)
}

async function start() {
  fs.mkdirSync(MEDIA, { recursive: true })
  config = loadConfig()
  const server = http.createServer(serve)
  await new Promise(r => server.listen(0, '127.0.0.1', r))
  base = `http://127.0.0.1:${server.address().port}/${TOKEN}`
  const embedServer = http.createServer(serveEmbed)
  await new Promise(r => embedServer.listen(0, '127.0.0.1', r))
  embedBase = `http://127.0.0.1:${embedServer.address().port}/${TOKEN}`

  powerSaveBlocker.start('prevent-display-sleep')
  const ses = session.defaultSession
  const allow = ['fullscreen', 'screen-wake-lock']
  ses.setPermissionRequestHandler((wc, perm, cb) => cb(allow.includes(perm)))
  ses.setPermissionCheckHandler((wc, perm) => allow.includes(perm))
  // Muitos sites proibem aparecer dentro de outra pagina; nesta tela local isso e liberado.
  ses.webRequest.onHeadersReceived({ urls: ['http://*/*', 'https://*/*'] }, (d, cb) => {
    if (d.resourceType !== 'subFrame') return cb({})
    const h = {}
    for (const [k, v] of Object.entries(d.responseHeaders || {})) {
      const n = k.toLowerCase()
      if (n === 'x-frame-options') continue
      if (n === 'content-security-policy') {
        const kept = v.map(p => p.split(';').filter(x => !/^\s*frame-ancestors/i.test(x)).join(';'))
        h[k] = kept
        continue
      }
      h[k] = v
    }
    cb({ responseHeaders: h })
  })

  openDisplay()
  if (!config.zones.some(z => z.items.length)) display.once('ready-to-show', openConfig)
  cleanMedia().catch(() => {})
  startUpdates()

  // recarrega a exibicao uma vez por dia, de madrugada, para liberar memoria
  let reloaded = ''
  setInterval(() => {
    const d = new Date()
    if (d.getHours() === 4 && reloaded !== d.toDateString() && display) { reloaded = d.toDateString(); display.reload() }
  }, 60000)
}
