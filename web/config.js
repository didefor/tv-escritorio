'use strict'
let cfg = { version: 1, zones: [] }
let savedJson = ''
let sel = null
let mediaBase = ''
let ratio = 16 / 9

const PRESETS = {
  'Tela cheia': [['Principal', 0, 0, 100, 100]],
  'Agro: cotações, vídeo, lateral e notícias': [['Cotações', 0, 0, 100, 9], ['Principal', 0, 9, 70, 82], ['Calendário', 70, 9, 30, 36], ['Previsão', 70, 45, 30, 46], ['Notícias', 0, 91, 100, 9]],
  'Mercado, logo, notícia, vídeo e clima': [['Mercado', 0, 0, 100, 9], ['Logo', 0, 9, 50, 61], ['Notícia', 50, 9, 50, 61], ['Vídeo', 0, 70, 21, 30], ['Clima', 21, 70, 79, 30]],
  'Principal e rodapé': [['Principal', 0, 0, 100, 88], ['Rodapé', 0, 88, 100, 12]],
  'Principal e lateral': [['Principal', 0, 0, 70, 100], ['Lateral', 70, 0, 30, 100]],
  'Principal, lateral e rodapé': [['Principal', 0, 0, 72, 88], ['Lateral', 72, 0, 28, 88], ['Rodapé', 0, 88, 100, 12]],
  'Duas colunas': [['Esquerda', 0, 0, 50, 100], ['Direita', 50, 0, 50, 100]],
  'Quatro quadros': [['Quadro 1', 0, 0, 50, 50], ['Quadro 2', 50, 0, 50, 50], ['Quadro 3', 0, 50, 50, 50], ['Quadro 4', 50, 50, 50, 50]],
}

function h(tag, props, ...kids) {
  const e = document.createElement(tag)
  for (const [k, v] of Object.entries(props || {})) {
    if (v === null || v === undefined || v === false) continue
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v)
    else if (k === 'class') e.className = v
    else if (k in e) e[k] = v
    else e.setAttribute(k, v === true ? '' : v)
  }
  for (const c of kids.flat()) if (c !== null && c !== undefined && c !== false) e.append(c.nodeType ? c : String(c))
  return e
}
const uid = () => crypto.randomUUID()
const clamp = (v, a, b) => Math.min(b, Math.max(a, v))
const zone = () => cfg.zones.find(z => z.id === sel)
const field = (label, input, hint) => h('label', { class: 'field' }, h('span', null, label), input, hint && h('small', null, hint))
const dirty = () => JSON.stringify(cfg) !== savedJson
function changed() {
  const d = dirty()
  document.getElementById('save').disabled = !d
  document.getElementById('status').textContent = d ? 'Alterações não salvas' : 'Tudo salvo'
}
function toast(text) {
  const t = h('div', { class: 'toast', role: 'status' }, text)
  document.body.append(t)
  setTimeout(() => t.remove(), 2500)
}
window.addEventListener('beforeunload', e => { if (dirty()) { e.preventDefault(); e.returnValue = false } })

function summary(it) {
  switch (it.kind) {
    case 'image': case 'video': return it.name || 'arquivo'
    case 'slides': return `${it.files.length} ${it.files.length === 1 ? 'imagem' : 'imagens'} · ${it.slide_s} s cada`
    case 'youtube': return it.list_id ? 'playlist' : it.video_id
    case 'web': try { return new URL(it.url).host } catch { return it.url }
    case 'weather': return `${it.city} · ${{ today: 'hoje', full: 'completo' }[it.mode] || '7 dias'}`
    case 'embed': return 'código HTML'
    case 'market': return it.rows.map(r => r.title || r.symbol).join(', ')
    case 'rss': try { return new URL(it.url).host } catch { return it.url }
    case 'quotes': return it.rows.map(r => r.label).join(', ')
    case 'ticker': return it.text
    case 'notice': return it.title || it.text
    case 'clock': return it.seconds ? 'com segundos' : ''
    default: return ''
  }
}

// ---------- layout ----------
const canvas = document.getElementById('canvas')
function sizeCanvas() {
  const maxH = Math.max(240, innerHeight - canvas.getBoundingClientRect().top - 24)
  const width = Math.min(canvas.parentElement.clientWidth, maxH * ratio)
  canvas.style.width = width + 'px'
  canvas.style.height = width / ratio + 'px'
}
function drawCanvas() {
  canvas.replaceChildren(...cfg.zones.map(z => {
    const el = h('div', { class: 'zone' + (z.id === sel ? ' sel' : ''), tabIndex: 0, 'aria-label': `Zona ${z.name}` },
      h('b', null, z.name || 'Zona'),
      h('span', null, z.items.length ? z.items.map(i => KINDS[i.kind]).join(' · ') : 'vazia'),
      h('div', { class: 'rs', title: 'Arraste para mudar o tamanho' }))
    Object.assign(el.style, { left: z.x + '%', top: z.y + '%', width: z.w + '%', height: z.h + '%' })
    el.addEventListener('pointerdown', e => drag(e, z, el, e.target.classList.contains('rs')))
    el.addEventListener('keydown', e => { if (e.key === 'Enter') select(z.id) })
    return el
  }))
}
function drag(e, z, el, resize) {
  e.preventDefault()
  if (sel !== z.id) select(z.id)
  const r = canvas.getBoundingClientRect()
  const sx = e.clientX, sy = e.clientY, o = { ...z }
  const target = canvas.querySelector('.zone.sel') || el
  target.setPointerCapture(e.pointerId)
  const move = ev => {
    const dx = Math.round(((ev.clientX - sx) / r.width) * 100)
    const dy = Math.round(((ev.clientY - sy) / r.height) * 100)
    if (resize) { z.w = clamp(o.w + dx, 3, 100 - z.x); z.h = clamp(o.h + dy, 3, 100 - z.y) }
    else { z.x = clamp(o.x + dx, 0, 100 - z.w); z.y = clamp(o.y + dy, 0, 100 - z.h) }
    Object.assign(target.style, { left: z.x + '%', top: z.y + '%', width: z.w + '%', height: z.h + '%' })
  }
  const up = () => {
    target.removeEventListener('pointermove', move)
    target.removeEventListener('pointerup', up)
    target.removeEventListener('pointercancel', up)
    drawPanel()
    changed()
  }
  target.addEventListener('pointermove', move)
  target.addEventListener('pointerup', up)
  target.addEventListener('pointercancel', up)
}
function select(id) { sel = id; drawCanvas(); drawPanel() }

const presetSel = document.getElementById('preset')
for (const n of Object.keys(PRESETS)) presetSel.append(h('option', { value: n }, n))
presetSel.addEventListener('change', () => {
  const p = PRESETS[presetSel.value]
  presetSel.value = ''
  if (!p) return
  const old = cfg.zones
  if (old.some(z => z.items.length) && !confirm('Trocar o layout? O conteúdo das zonas atuais é mantido na mesma ordem; zonas que sobrarem são removidas.')) return
  cfg.zones = p.map(([name, x, y, w, hh], i) => ({ id: old[i]?.id || uid(), name: old[i]?.items.length ? old[i].name : name, x, y, w, h: hh, bg: old[i]?.bg, items: old[i]?.items || [] }))
  select(cfg.zones[0].id)
  changed()
})
document.getElementById('addzone').addEventListener('click', () => {
  const z = { id: uid(), name: 'Zona ' + (cfg.zones.length + 1), x: 35, y: 35, w: 30, h: 30, items: [] }
  cfg.zones.push(z)
  select(z.id)
  changed()
})

// ---------- painel da zona ----------
const panel = document.getElementById('panel')
function drawPanel() {
  const z = zone()
  if (!z) {
    panel.replaceChildren(cfg.zones.length
      ? h('p', { class: 'muted' }, 'Clique numa zona do layout para escolher o que ela mostra.')
      : h('div', { class: 'empty' }, h('h2', null, 'Comece pelo layout'), h('p', null, 'Escolha um modelo em “Aplicar modelo…” ou adicione uma zona.')))
    return
  }
  const num = (key, label) => h('label', { class: 'field' }, h('span', null, label),
    h('input', { type: 'number', min: 0, max: 100, value: z[key], oninput: e => {
      const v = Number(e.target.value)
      if (!Number.isFinite(v)) return
      if (key === 'x') z.x = clamp(v, 0, 100 - z.w)
      if (key === 'y') z.y = clamp(v, 0, 100 - z.h)
      if (key === 'w') z.w = clamp(v, 1, 100 - z.x)
      if (key === 'h') z.h = clamp(v, 1, 100 - z.y)
      drawCanvas(); changed()
    } }))
  const add = h('select', { 'aria-label': 'Adicionar conteúdo', onchange: e => { const k = e.target.value; e.target.value = ''; if (k) editItem(z, k) } },
    h('option', { value: '' }, 'Adicionar conteúdo…'), Object.entries(KINDS).map(([k, l]) => h('option', { value: k }, l)))
  panel.replaceChildren(
    h('div', { class: 'row' }, h('h2', { class: 'grow' }, 'Zona selecionada'),
      h('button', { class: 'danger', onclick: () => {
        if (z.items.length && !confirm(`Remover a zona "${z.name}" e o que está nela?`)) return
        cfg.zones = cfg.zones.filter(x => x !== z); sel = null; drawCanvas(); drawPanel(); changed()
      } }, 'Remover zona')),
    h('div', { class: 'cols' },
      field('Nome', h('input', { value: z.name, maxLength: 60, oninput: e => { z.name = e.target.value; drawCanvas(); changed() } })),
      field('Fundo da zona', h('input', { type: 'color', value: z.bg || '#000000', oninput: e => { z.bg = e.target.value; changed() } }))),
    h('div', { class: 'cols4' }, num('x', 'X %'), num('y', 'Y %'), num('w', 'Largura %'), num('h', 'Altura %')),
    h('h2', null, 'Conteúdo da zona'),
    h('p', { class: 'muted' }, z.items.length > 1 ? 'Os itens se revezam na ordem abaixo.' : 'Com um item só, ele fica fixo na zona.'),
    z.items.length ? h('ol', { class: 'items' }, z.items.map((it, i) => h('li', null,
      h('div', { class: 'grow' }, h('b', null, KINDS[it.kind]), h('small', null, summary(it) || ' ')),
      z.items.length > 1 && h('label', { class: 'dur', title: 'Tempo na tela, em segundos' },
        h('input', { type: 'number', min: 2, max: 86400, value: it.duration_s ?? '', placeholder: it.kind === 'video' || it.kind === 'slides' ? 'até o fim' : '10', 'aria-label': 'Segundos',
          oninput: e => { it.duration_s = e.target.value ? Number(e.target.value) : null; changed() } }), 's'),
      h('button', { 'aria-label': 'Subir', disabled: i === 0, onclick: () => { z.items.splice(i - 1, 0, z.items.splice(i, 1)[0]); drawPanel(); drawCanvas(); changed() } }, '↑'),
      h('button', { 'aria-label': 'Descer', disabled: i === z.items.length - 1, onclick: () => { z.items.splice(i + 1, 0, z.items.splice(i, 1)[0]); drawPanel(); drawCanvas(); changed() } }, '↓'),
      h('button', { onclick: () => editItem(z, it.kind, it) }, 'Editar'),
      h('button', { class: 'danger', 'aria-label': 'Remover', onclick: () => { z.items.splice(i, 1); drawPanel(); drawCanvas(); changed() } }, '✕'))))
      : h('div', { class: 'empty' }, 'Zona vazia'),
    add)
}

// ---------- editor de item ----------
const DEFAULTS = {
  image: { fit: 'contain' }, slides: { files: [], fit: 'cover', slide_s: 8, effect: 'fade', shuffle: false }, video: { fit: 'contain', sound: false }, youtube: { sound: false }, web: { zoom: 1, reload_min: 0 },
  clock: { seconds: false }, calendar: { grid: true }, weather: { mode: 'week' }, rss: { mode: 'ticker', speed: 1, max: 15, label: '', qr: true, card_s: 12 },
  embed: { code: '' },
  market: { theme: 'dark', rows: [
    { symbol: 'FX_IDC:USDBRL', title: 'Dólar' }, { symbol: 'BMFBOVESPA:SJC1!', title: 'Soja B3 (US$/sc)' }, { symbol: 'BMFBOVESPA:CCM1!', title: 'Milho B3 (R$/sc)' },
    { symbol: 'BMFBOVESPA:BGI1!', title: 'Boi gordo B3 (R$/@)' }, { symbol: 'CAPITALCOM:SOYBEAN', title: 'Soja Chicago' }, { symbol: 'CAPITALCOM:CORN', title: 'Milho Chicago' },
    { symbol: 'BMFBOVESPA:ICF1!', title: 'Café arábica B3' }] },
  quotes: { rows: [{ label: '', value: '', change: '' }], speed: 1, label: '' }, ticker: { text: '', speed: 1 }, notice: { title: '', text: '' },
}
const defaults = kind => ({ id: uid(), kind, duration_s: null, ...structuredClone(DEFAULTS[kind]) })

function editItem(z, kind, orig) {
  const it = structuredClone(orig || defaults(kind))
  const readers = []
  const err = h('p', { class: 'err', hidden: true, role: 'alert' })
  const bind = (key, input, conv = v => v) => { readers.push(() => { it[key] = conv(input.type === 'checkbox' ? input.checked : input.value) }); return input }
  const text = (key, label, o = {}) => field(label, bind(key, h('input', { value: it[key] ?? '', ...o })), o.hint)
  const area = (key, label, o = {}) => field(label, bind(key, h('textarea', { rows: o.rows || 4, value: it[key] ?? '', maxLength: o.max || 5000 })), o.hint)
  const choose = (key, label, opts, conv) => field(label, bind(key, h('select', null, opts.map(([v, l]) => h('option', { value: v, selected: String(it[key]) === String(v) }, l))), conv))
  const check = (key, label) => h('label', { class: 'field inline' }, bind(key, h('input', { type: 'checkbox', checked: !!it[key] })), h('span', null, label))
  const speed = () => choose('speed', 'Velocidade', [[0.6, 'Lenta'], [1, 'Normal'], [1.6, 'Rápida']], Number)
  const fields = []

  if (kind === 'image' || kind === 'video') {
    const prev = h('div')
    const name = h('p', { class: 'muted' })
    const show = () => {
      name.textContent = it.file ? it.name : 'Nenhum arquivo escolhido'
      prev.replaceChildren(it.file ? (kind === 'image' ? h('img', { class: 'preview', src: mediaBase + it.file, alt: '' }) : h('video', { class: 'preview', src: mediaBase + it.file, muted: true, controls: true })) : '')
    }
    show()
    fields.push(h('div', { class: 'field' }, h('span', null, kind === 'image' ? 'Imagem' : 'Vídeo'), prev, name,
      h('div', { class: 'row' }, h('button', { type: 'button', onclick: async () => {
        const files = await window.api.importMedia(kind)
        if (!files.length) return
        Object.assign(it, { file: files[0].file, name: files[0].name })
        show()
        // varios arquivos de uma vez: os demais entram na zona como itens seguintes
        it._extra = files.slice(1)
        if (files.length > 1) name.textContent = `${files[0].name} e mais ${files.length - 1} arquivo(s)`
      } }, 'Escolher arquivo…'))),
    choose('fit', 'Ajuste na zona', [['contain', 'Inteiro (pode sobrar borda)'], ['cover', 'Preencher (pode cortar)']]))
    if (kind === 'video') fields.push(check('sound', 'Tocar com som'))
  }
  if (kind === 'slides') {
    const grid = h('div', { class: 'thumbs' })
    const count = h('p', { class: 'muted' })
    const draw = () => {
      count.textContent = it.files.length ? `${it.files.length} ${it.files.length === 1 ? 'imagem' : 'imagens'} — na ordem em que vão passar` : 'Nenhuma imagem ainda'
      grid.replaceChildren(...it.files.map((f, i) => h('figure', { class: 'thumb' },
        h('img', { src: mediaBase + f.file, alt: f.name, title: f.name, loading: 'lazy' }),
        h('span', { class: 'n' }, String(i + 1)),
        h('div', { class: 'acts' },
          h('button', { type: 'button', 'aria-label': 'Mover para antes', disabled: i === 0, onclick: () => { [it.files[i - 1], it.files[i]] = [it.files[i], it.files[i - 1]]; draw() } }, '←'),
          h('button', { type: 'button', 'aria-label': 'Mover para depois', disabled: i === it.files.length - 1, onclick: () => { [it.files[i + 1], it.files[i]] = [it.files[i], it.files[i + 1]]; draw() } }, '→'),
          h('button', { type: 'button', class: 'danger', 'aria-label': 'Tirar imagem', onclick: () => { it.files.splice(i, 1); draw() } }, '✕')))))
    }
    draw()
    fields.push(h('div', { class: 'field' }, h('span', null, 'Imagens'), count, grid,
      h('div', { class: 'row' }, h('button', { type: 'button', onclick: async () => {
        const files = await window.api.importMedia('image')
        it.files.push(...files.map(f => ({ file: f.file, name: f.name })))
        draw()
      } }, 'Adicionar imagens…'), h('small', null, 'Dá para escolher várias de uma vez (Ctrl ou Shift).'))),
    h('div', { class: 'cols' },
      field('Tempo de cada imagem (segundos)', bind('slide_s', h('input', { type: 'number', min: 2, max: 3600, value: it.slide_s }), Number)),
      choose('effect', 'Transição', [['fade', 'Esmaecer'], ['slide', 'Deslizar'], ['zoom', 'Esmaecer com zoom lento']])),
    choose('fit', 'Ajuste na zona', [['cover', 'Preencher (pode cortar)'], ['contain', 'Inteiro (pode sobrar borda)']]),
    check('shuffle', 'Ordem aleatória'))
  }
  if (kind === 'youtube') {
    const inp = h('input', { value: it.list_id ? `https://www.youtube.com/playlist?list=${it.list_id}` : it.video_id ? `https://youtu.be/${it.video_id}` : '', placeholder: 'https://www.youtube.com/watch?v=…' })
    readers.push(() => Object.assign(it, parseYouTube(inp.value)))
    fields.push(field('Link do vídeo ou da playlist', inp, 'Repete sem parar. Vídeos com incorporação bloqueada pelo dono não tocam.'), check('sound', 'Tocar com som'))
  }
  if (kind === 'web') {
    fields.push(text('url', 'Endereço do site', { type: 'url', placeholder: 'https://', hint: 'Power BI e Google Slides: use o link de “publicar na web”.' }),
      h('div', { class: 'cols' }, choose('zoom', 'Zoom', [[0.5, '50%'], [0.67, '67%'], [0.8, '80%'], [1, '100%'], [1.25, '125%'], [1.5, '150%'], [2, '200%']], Number),
        choose('reload_min', 'Recarregar a página', [[0, 'Nunca'], [5, 'A cada 5 min'], [15, 'A cada 15 min'], [60, 'A cada hora']], Number)))
  }
  if (kind === 'clock') fields.push(check('seconds', 'Mostrar segundos'))
  if (kind === 'calendar') fields.push(check('grid', 'Mostrar o mês inteiro quando a zona for alta'))
  if (kind === 'weather') {
    const chosen = h('p', { class: 'muted' }, it.city ? `Cidade: ${it.city}` : 'Nenhuma cidade escolhida')
    const q = h('input', { placeholder: 'Ex.: Rio Verde', value: '' })
    const results = h('div', { class: 'results' })
    const search = async () => {
      results.replaceChildren(h('small', null, 'Buscando…'))
      try {
        const r = await fetch('https://geocoding-api.open-meteo.com/v1/search?count=6&language=pt&name=' + encodeURIComponent(q.value.trim()))
        const list = (await r.json()).results || []
        results.replaceChildren(...(list.length ? list.map(c => h('button', { type: 'button', onclick: () => {
          Object.assign(it, { city: [c.name, c.admin1].filter(Boolean).join(', '), lat: c.latitude, lon: c.longitude })
          chosen.textContent = `Cidade: ${it.city}`
          results.replaceChildren()
        } }, [c.name, c.admin1, c.country].filter(Boolean).join(', '))) : [h('small', null, 'Nenhuma cidade encontrada.')]))
      } catch { results.replaceChildren(h('small', null, 'Sem internet para buscar a cidade.')) }
    }
    q.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); search() } })
    fields.push(h('div', { class: 'field' }, h('span', null, 'Cidade'), h('div', { class: 'row' }, q, h('button', { type: 'button', onclick: search }, 'Buscar')), results, chosen),
      choose('mode', 'Mostrar', [['week', 'Previsão da semana (7 dias)'], ['full', 'Completo: hora e temperatura agora + próximos dias (faixa larga)'], ['today', 'Só hoje, com temperatura atual']]))
  }
  if (kind === 'rss') {
    const out = h('small')
    const url = h('input', { type: 'url', value: it.url || '', placeholder: 'https://www.canalrural.com.br/feed/' })
    readers.push(() => { it.url = url.value.trim() })
    fields.push(h('div', { class: 'field' }, h('span', null, 'Endereço do feed RSS'), h('div', { class: 'row' }, url,
      h('button', { type: 'button', onclick: async () => {
        out.textContent = 'Testando…'
        try { const items = parseFeed(await window.api.fetchText(url.value.trim())); out.textContent = `${items.length} notícias. Primeira: ${items[0].title}` }
        catch (e) { out.textContent = 'Não funcionou: ' + String(e.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '') }
      } }, 'Testar')), out),
    text('label', 'Etiqueta (opcional)', { maxLength: 60, placeholder: 'Notícias do agro' }),
    h('div', { class: 'cols' }, choose('mode', 'Formato', [['ticker', 'Letreiro correndo'], ['list', 'Lista de manchetes'], ['card', 'Cartão com foto e resumo']]), speed()),
    h('div', { class: 'cols' }, choose('max', 'Quantidade de notícias', [[5, '5'], [10, '10'], [15, '15'], [25, '25']], Number),
      choose('card_s', 'No cartão, trocar a cada', [[8, '8 segundos'], [12, '12 segundos'], [20, '20 segundos'], [30, '30 segundos']], Number)),
    check('qr', 'No cartão, mostrar QR code para abrir a notícia no celular'))
  }
  if (kind === 'embed') fields.push(area('code', 'Código', { rows: 12, max: 20000,
    hint: 'Cole o código de incorporação do site (widget do TradingView, Windy, Google Agenda, Power BI etc.). É o mesmo código do app Embed do OptiSigns.' }))
  if (kind === 'market') {
    const box = h('div', { class: 'qrows' })
    const addRow = r => box.append(h('div', { class: 'qrow m' },
      h('input', { value: r.symbol, placeholder: 'CBOT:ZS1!', maxLength: 40, 'aria-label': 'Código no TradingView' }),
      h('input', { value: r.title, placeholder: 'Soja Chicago', maxLength: 40, 'aria-label': 'Nome na tela' }),
      h('button', { type: 'button', class: 'danger', 'aria-label': 'Remover linha', onclick: e => e.target.closest('.qrow').remove() }, '✕')))
    it.rows.forEach(addRow)
    readers.push(() => { it.rows = [...box.children].map(r => { const [a, b] = r.querySelectorAll('input'); return { symbol: a.value.trim().toUpperCase(), title: b.value.trim() } }).filter(r => r.symbol) })
    fields.push(h('div', { class: 'field' }, h('span', null, 'Ativos'),
      h('small', null, 'Código como aparece no tradingview.com (ex.: BMFBOVESPA:SJC1! soja B3, CAPITALCOM:SOYBEAN soja Chicago, FX_IDC:USDBRL dólar) e o nome que aparece na TV. Os valores se atualizam sozinhos, com o atraso da bolsa. Se aparecer “!” na TV, aquele código não é liberado no widget gratuito: troque por outro.'),
      box, h('div', null, h('button', { type: 'button', onclick: () => addRow({ symbol: '', title: '' }) }, 'Adicionar ativo'))),
    choose('theme', 'Tema', [['dark', 'Escuro'], ['light', 'Claro']]))
  }
  if (kind === 'quotes') {
    const box = h('div', { class: 'qrows' })
    const addRow = r => box.append(h('div', { class: 'qrow' },
      h('input', { value: r.label, placeholder: 'Milho (sc 60 kg)', maxLength: 40, 'aria-label': 'Produto' }),
      h('input', { value: r.value, placeholder: 'R$ 68,50', maxLength: 40, 'aria-label': 'Valor' }),
      h('input', { value: r.change, placeholder: '+1,2%', maxLength: 20, 'aria-label': 'Variação' }),
      h('button', { type: 'button', class: 'danger', 'aria-label': 'Remover linha', onclick: e => e.target.closest('.qrow').remove() }, '✕')))
    it.rows.forEach(addRow)
    readers.push(() => { it.rows = [...box.children].map(r => { const [a, b, c] = r.querySelectorAll('input'); return { label: a.value.trim(), value: b.value.trim(), change: c.value.trim() } }).filter(r => r.label || r.value) })
    fields.push(h('div', { class: 'field' }, h('span', null, 'Cotações'), h('small', null, 'Produto, valor e variação. Variação com “-” aparece em vermelho; as demais, em verde.'), box,
      h('div', null, h('button', { type: 'button', onclick: () => addRow({ label: '', value: '', change: '' }) }, 'Adicionar linha'))),
    text('label', 'Etiqueta (opcional)', { maxLength: 60, placeholder: 'Cotações de hoje' }), speed())
  }
  if (kind === 'ticker') fields.push(area('text', 'Texto', { hint: 'Cada linha vira um trecho separado por “•”.' }), speed())
  if (kind === 'notice') fields.push(text('title', 'Título', { maxLength: 200 }), area('text', 'Texto', { max: 3000 }))
  if (DEFAULT_BG[kind]) {
    fields.push(h('div', { class: 'cols' },
      field('Cor de fundo', bind('bg', h('input', { type: 'color', value: it.bg || DEFAULT_BG[kind] }))),
      field('Cor do texto', bind('fg', h('input', { type: 'color', value: it.fg || DEFAULT_FG[kind] || '#ffffff' })))))
  }

  const problem = () => {
    if ((kind === 'image' || kind === 'video') && !it.file) return 'Escolha um arquivo.'
    if (kind === 'slides' && !it.files.length) return 'Adicione ao menos uma imagem.'
    if (kind === 'slides' && !(it.slide_s >= 2 && it.slide_s <= 3600)) return 'O tempo de cada imagem vai de 2 a 3600 segundos.'
    if (kind === 'youtube' && !it.video_id && !it.list_id) return 'Link do YouTube não reconhecido.'
    if ((kind === 'web' || kind === 'rss') && !/^https?:\/\/[^\s]+\.[^\s]+/i.test(it.url || '')) return 'Digite um endereço começando com https://'
    if (kind === 'weather' && !Number.isFinite(it.lat)) return 'Busque e escolha uma cidade.'
    if (kind === 'quotes' && !it.rows.length) return 'Preencha ao menos uma cotação.'
    if (kind === 'embed' && !it.code.trim()) return 'Cole o código.'
    if (kind === 'market' && !it.rows.length) return 'Preencha ao menos um ativo.'
    if (kind === 'market' && it.rows.some(r => !/^[\w.:!&-]{1,40}$/.test(r.symbol))) return 'Código inválido: use o formato BOLSA:CÓDIGO, sem espaços.'
    if (kind === 'ticker' && !it.text.trim()) return 'Digite o texto do letreiro.'
    if (kind === 'notice' && !it.title.trim() && !it.text.trim()) return 'Digite o título ou o texto.'
    return ''
  }
  const dlg = h('dialog', { 'aria-label': KINDS[kind] })
  const close = () => { dlg.close(); dlg.remove() }
  const form = h('form', { onsubmit: e => {
    e.preventDefault()
    readers.forEach(r => r())
    const p = problem()
    if (p) { err.textContent = p; err.hidden = false; return }
    const extra = it._extra || []
    delete it._extra
    if (orig) Object.assign(orig, it)
    else z.items.push(it)
    const at = z.items.indexOf(orig || it) + 1
    z.items.splice(at, 0, ...extra.map(f => ({ ...structuredClone(it), id: uid(), file: f.file, name: f.name })))
    close(); drawPanel(); drawCanvas(); changed()
  } },
  h('header', null, h('h2', null, (orig ? 'Editar: ' : 'Novo: ') + KINDS[kind]), h('button', { type: 'button', 'aria-label': 'Fechar', onclick: close }, '✕')),
  fields, err,
  h('footer', null, h('button', { type: 'button', onclick: close }, 'Cancelar'), h('button', { class: 'primary' }, orig ? 'Salvar item' : 'Adicionar')))
  dlg.append(form)
  dlg.addEventListener('cancel', e => { e.preventDefault(); close() })
  document.body.append(dlg)
  dlg.showModal()
}

// ---------- salvar ----------
document.getElementById('save').addEventListener('click', async () => {
  const btn = document.getElementById('save')
  btn.disabled = true
  try {
    cfg = await window.api.saveConfig(cfg)
    savedJson = JSON.stringify(cfg)
    if (sel && !zone()) sel = null
    drawCanvas(); drawPanel(); changed()
    toast('Salvo. A TV já está mostrando a nova configuração.')
  } catch (e) {
    btn.disabled = false
    alert('Não foi possível salvar: ' + (e.message || e))
  }
})
document.getElementById('show').addEventListener('click', () => window.api.win('display'))
addEventListener('resize', sizeCanvas)
addEventListener('keydown', e => { if (e.ctrlKey && e.key.toLowerCase() === 's') { e.preventDefault(); document.getElementById('save').click() } })

// ---------- atualizacoes ----------
let appVersion = '', updState = null
const verEl = document.getElementById('ver'), updBtn = document.getElementById('updbtn'), cbell = document.getElementById('cbell')
const hhmm = t => new Date(t).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
function showUpd(u) {
  const was = updState && updState.status
  updState = u
  const ready = u.status === 'ready'
  cbell.querySelector('.dot').hidden = !ready
  cbell.classList.toggle('on', ready)
  if (ready && was !== 'ready') { cbell.classList.remove('on'); void cbell.offsetWidth; cbell.classList.add('on') }
  cbell.title = ready ? `Atualização pendente: versão ${u.version}` : 'Nenhuma atualização pendente'
  updBtn.classList.toggle('ready', ready)
  updBtn.disabled = u.status === 'checking' || u.status === 'downloading'
  const map = {
    idle: [`versão ${appVersion}`, 'Buscar atualização'],
    none: [`versão ${appVersion} · em dia`, 'Buscar atualização'],
    checking: ['Procurando atualização…', 'Buscar atualização'],
    downloading: [`Baixando versão ${u.version}… ${u.percent || 0}%`, 'Baixando…'],
    ready: [`Versão ${u.version} pronta para instalar`, 'Atualizar agora'],
    error: ['Não foi possível verificar (sem internet?)', 'Tentar de novo'],
    dev: [`versão ${appVersion} (modo de teste)`, 'Buscar atualização'],
  }
  const [txt, btn] = map[u.status] || map.idle
  verEl.textContent = txt
  verEl.title = [u.error, u.checkedAt && `Última verificação às ${hhmm(u.checkedAt)}`].filter(Boolean).join(' · ')
  updBtn.textContent = btn
}
updBtn.addEventListener('click', async () => {
  if (updState && updState.status === 'ready') {
    const dirty = !document.getElementById('save').disabled
    const msg = dirty ? 'Há alterações não salvas que serão perdidas. Atualizar mesmo assim?' : `Instalar a versão ${updState.version} agora? A TV fecha e volta sozinha em alguns segundos.`
    if (!confirm(msg)) return
    await window.api.updInstall()
    return
  }
  const u = await window.api.updCheck()
  if (u.status === 'dev') alert('A busca por atualização só funciona no aplicativo instalado.')
  showUpd(u)
})
window.api.onUpd(showUpd)

;(async () => {
  const info = await window.api.info()
  mediaBase = info.media
  appVersion = info.version
  showUpd(await window.api.updGet())
  ratio = info.screen.width / info.screen.height || 16 / 9
  cfg = await window.api.getConfig()
  savedJson = JSON.stringify(cfg)
  sel = cfg.zones[0]?.id || null
  sizeCanvas(); drawCanvas(); drawPanel(); changed()
})()
