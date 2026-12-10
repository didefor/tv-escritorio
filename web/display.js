'use strict'
const stage = document.getElementById('stage')
const emptyMsg = document.getElementById('empty')
let mediaBase = ''
let embedBase = ''
let zones = []
let current = null

const $ = (tag, cls, text) => {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (text !== undefined && text !== null) e.textContent = text
  return e
}
const pad = n => String(n).padStart(2, '0')
const unit = el => Math.min(el.clientWidth, el.clientHeight * 1.6)

/** Diminui a fonte ate o bloco caber na zona. */
function fit(box, holder, size) {
  box.style.fontSize = size + 'px'
  for (let i = 0; i < 60 && size > 7 && (box.scrollHeight > holder.clientHeight * 0.92 || box.scrollWidth > holder.clientWidth * 0.96); i++) {
    size *= 0.92
    box.style.fontSize = size + 'px'
  }
}
function paint(el, it) {
  el.style.background = it.bg || DEFAULT_BG[it.kind] || '#000'
  el.style.color = it.fg || DEFAULT_FG[it.kind] || '#fff'
}

const cache = new Map()
async function cached(key, ttl, fn) {
  const c = cache.get(key)
  if (c && Date.now() - c.at < ttl) return c.v
  try {
    const v = await fn()
    cache.set(key, { at: Date.now(), v })
    return v
  } catch (e) {
    if (c) return c.v // sem internet: mostra o ultimo dado obtido
    throw e
  }
}

/** Faixa que corre da direita para a esquerda. Retorna a funcao que para. */
function runTicker(el, content, speed) {
  const track = $('div', 'tick')
  track.append(content)
  el.append(track)
  const h = el.clientHeight
  const size = Math.max(10, Math.min(h * 0.5, el.clientWidth * 0.05))
  track.style.fontSize = size + 'px'
  track.style.lineHeight = h + 'px'
  let x = el.clientWidth * 0.3, last = 0, raf = 0
  const step = t => {
    const dt = last ? Math.min(0.1, (t - last) / 1000) : 0
    last = t
    x -= speed * size * 2.2 * dt
    if (x < -track.offsetWidth) x = el.clientWidth
    track.style.transform = `translateX(${x.toFixed(1)}px)`
    raf = requestAnimationFrame(step)
  }
  raf = requestAnimationFrame(step)
  return () => { cancelAnimationFrame(raf); track.remove() }
}
function note(el, text) {
  const m = $('div', 'msg', text)
  el.append(m)
  return m
}

// ---------- tipos de conteudo ----------
const MAKE = {
  image(it, el, api) {
    const im = new Image()
    im.onload = api.ready
    im.onerror = api.fail
    im.src = mediaBase + encodeURIComponent(it.file)
    el.append(im)
  },
  slides(it, el, api) {
    let order = it.files.map(f => f.file)
    const mix = () => { if (it.shuffle) for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [order[i], order[j]] = [order[j], order[i]] } }
    mix()
    const box = $('div', 'slides fx-' + it.effect + (it.fit === 'cover' ? ' cover' : ''))
    box.style.setProperty('--dur', it.slide_s + 's')
    el.append(box)
    let k = 0, cur = null, t = 0, bad = 0, first = true
    // carrega a imagem antes de trocar; imagem com defeito e pulada
    const load = () => {
      if (k >= order.length) {
        // fim da sequencia: passa para o proximo conteudo da zona, ou recomeca
        if (!api.single && !it.duration_s && !first) return api.next()
        k = 0; mix()
      }
      const im = new Image(), file = order[k++]
      im.onload = () => {
        bad = 0
        const s = $('div', 'sl')
        s.append(im)
        box.append(s)
        requestAnimationFrame(() => requestAnimationFrame(() => s.classList.add('on')))
        if (cur) { const old = cur; old.classList.add('out'); setTimeout(() => old.remove(), 1300) }
        cur = s
        if (first) { first = false; api.ready() }
        t = setTimeout(load, it.slide_s * 1000)
      }
      im.onerror = () => { if (++bad >= order.length) return api.fail(); load() }
      im.src = mediaBase + encodeURIComponent(file)
    }
    load()
    api.onStop(() => clearTimeout(t))
  },
  video(it, el, api) {
    const v = document.createElement('video')
    v.muted = !it.sound
    v.playsInline = true
    v.autoplay = true
    v.loop = api.single || !!it.duration_s
    v.oncanplay = api.ready
    v.onerror = api.fail
    v.onended = () => { if (!v.loop) api.next() }
    v.src = mediaBase + encodeURIComponent(it.file)
    el.append(v)
    const play = () => v.play().catch(() => {})
    play()
    let last = -1, still = 0 // se travar por 30 s, segue adiante
    const w = setInterval(() => {
      if (v.currentTime === last && !v.paused) still++
      else if (v.paused) { play(); still++ } else still = 0
      last = v.currentTime
      if (still >= 6) { clearInterval(w); api.fail() }
    }, 5000)
    api.onStop(() => { clearInterval(w); v.onerror = null; v.pause(); v.removeAttribute('src'); v.load() })
  },
  youtube(it, el, api) {
    const q = `autoplay=1&mute=${it.sound ? 0 : 1}&controls=0&rel=0&playsinline=1&loop=1&modestbranding=1`
    const src = it.list_id
      ? `https://www.youtube.com/embed/videoseries?list=${it.list_id}&${q}`
      : `https://www.youtube.com/embed/${it.video_id}?${q}&playlist=${it.video_id}`
    frame(el, src, 1, false)
    api.ready()
  },
  web(it, el, api) {
    const f = frame(el, it.url, it.zoom || 1, true)
    if (it.reload_min) {
      const t = setInterval(() => { f.src = it.url }, it.reload_min * 60000)
      api.onStop(() => clearInterval(t))
    }
    api.ready()
  },
  clock(it, el, api) {
    paint(el, it)
    const m = $('div', 'mid'), t = $('div', 'big'), d = $('div', 'sub')
    m.append(t, d)
    el.append(m)
    t.style.fontSize = '3em'
    const tick = () => {
      const n = new Date()
      t.textContent = pad(n.getHours()) + ':' + pad(n.getMinutes()) + (it.seconds ? ':' + pad(n.getSeconds()) : '')
      d.textContent = `${cap(WEEK[n.getDay()])}, ${n.getDate()} de ${MONTHS[n.getMonth()]}`
    }
    tick()
    fit(m, el, unit(el) * 0.07)
    const iv = setInterval(tick, 1000)
    api.onStop(() => clearInterval(iv))
    api.ready()
  },
  calendar(it, el, api) {
    paint(el, it)
    let day = ''
    const draw = () => {
      const n = new Date()
      if (n.toDateString() === day) return
      day = n.toDateString()
      el.querySelector('.cal')?.remove()
      const c = $('div', 'cal')
      c.append($('div', 'wd', cap(WEEK[n.getDay()])), $('div', 'day', n.getDate()), $('div', 'my', `${cap(MONTHS[n.getMonth()])} de ${n.getFullYear()}`))
      c.children[1].style.fontSize = '3.2em'
      c.children[0].style.fontSize = '1.25em'
      const roomy = el.clientHeight > el.clientWidth * 0.75 && it.grid !== false
      if (roomy) {
        const tb = $('table'), hr = $('tr')
        WEEK_SHORT.forEach(w => hr.append($('th', null, w[0])))
        tb.append(hr)
        const first = new Date(n.getFullYear(), n.getMonth(), 1)
        let d = new Date(first)
        d.setDate(1 - first.getDay())
        for (let r = 0; r < 6; r++) {
          const tr = $('tr')
          for (let k = 0; k < 7; k++) {
            const td = $('td', d.getMonth() !== n.getMonth() ? 'out' : d.getDate() === n.getDate() ? 'today' : '', d.getDate())
            tr.append(td)
            d.setDate(d.getDate() + 1)
          }
          tb.append(tr)
          if (d.getMonth() !== n.getMonth() && r >= 3) break
        }
        c.append(tb)
      }
      el.append(c)
      fit(c, el, unit(el) * (roomy ? 0.055 : 0.075))
    }
    draw()
    const iv = setInterval(draw, 30000)
    api.onStop(() => clearInterval(iv))
    api.ready()
  },
  weather(it, el, api) {
    paint(el, it)
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${it.lat}&longitude=${it.lon}&current=temperature_2m,weather_code` +
      '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=7'
    const icon = (code, cls) => { const im = new Image(); im.className = 'wi' + (cls ? ' ' + cls : ''); im.alt = wmo(code)[2]; im.src = 'wx-' + wmo(code)[3] + '.svg'; return im }
    const deg = v => Math.round(v) + '°'
    const rain = p => { const r = $('div', 'rain' + (p >= 50 ? ' hi' : '')); r.append($('span', 'drop'), p + '%'); return r }
    const dayName = (dly, i) => (i === 0 ? 'Hoje' : WEEK_SHORT[new Date(dly.time[i] + 'T12:00:00').getDay()])
    let first = true, clockT = 0
    const draw = async () => {
      let o
      try {
        o = await cached('wx:' + url, 30 * 60000, async () => { const r = await fetch(url); if (!r.ok) throw new Error(); return r.json() })
      } catch {
        if (first) { note(el, 'Previsão indisponível (sem internet)'); first = false; api.ready() }
        return
      }
      clearInterval(clockT)
      el.replaceChildren()
      const dly = o.daily, W = el.clientWidth, H = el.clientHeight
      const w = $('div', 'wx2 ' + (it.mode || 'week'))
      const day = (i, extra) => {
        const d = $('div', 'd' + (extra || ''))
        d.append($('div', 'dn', dayName(dly, i)), icon(dly.weather_code[i]))
        const t = $('div', 'mm')
        t.append($('b', null, deg(dly.temperature_2m_max[i])), $('span', null, deg(dly.temperature_2m_min[i])))
        d.append(t)
        if (dly.precipitation_probability_max[i] != null) d.append(rain(dly.precipitation_probability_max[i]))
        return d
      }
      if (it.mode === 'today') {
        const c = $('div', 'center')
        const row = $('div', 'big')
        row.append(icon(o.current.weather_code, 'lg'), $('div', 'temp', deg(o.current.temperature_2m)))
        const mm = $('div', 'meta', `Máx ${deg(dly.temperature_2m_max[0])}  ·  Mín ${deg(dly.temperature_2m_min[0])}`)
        c.append($('div', 'city', it.city), row, $('div', 'cond', wmo(o.current.weather_code)[2]), mm)
        if (dly.precipitation_probability_max[0] != null) c.append(rain(dly.precipitation_probability_max[0]))
        w.append(c)
        w.style.fontSize = Math.max(10, Math.min(H * 0.075, W * 0.06)) + 'px'
      } else if (it.mode === 'full') {
        // agora (cidade, temperatura, hora) a esquerda e os proximos dias a direita
        const now = $('div', 'now'), next = $('div', 'next')
        const top = $('div', 'city', it.city)
        const row = $('div', 'big'), info = $('div', 'info')
        info.append($('div', 'cond', wmo(o.current.weather_code)[2]),
          $('div', 'meta', `Máx ${deg(dly.temperature_2m_max[0])} · Mín ${deg(dly.temperature_2m_min[0])}`))
        if (dly.precipitation_probability_max[0] != null) info.append(rain(dly.precipitation_probability_max[0]))
        row.append(icon(o.current.weather_code, 'lg'), $('div', 'temp', deg(o.current.temperature_2m)), info)
        const clock = $('div', 'clock')
        const tick = () => {
          const n = new Date()
          clock.replaceChildren($('b', null, pad(n.getHours()) + ':' + pad(n.getMinutes())), $('span', null, `${cap(WEEK[n.getDay()])}, ${n.getDate()} de ${MONTHS[n.getMonth()]}`))
        }
        tick()
        clockT = setInterval(tick, 10000)
        now.append(top, row, clock)
        const count = Math.max(1, Math.min(dly.time.length - 1, Math.floor((W * 0.58) / (H * 0.55))))
        for (let i = 1; i <= count; i++) next.append(day(i))
        w.append(now, next)
        w.style.fontSize = Math.max(9, Math.min(H * 0.072, W * 0.016)) + 'px'
      } else {
        const tall = H > W * 1.15
        if (tall) w.classList.add('rows')
        const days = $('div', 'days')
        // zona estreita: menos dias, para nao espremer
        const n = Math.min(dly.time.length, Math.max(3, Math.floor(tall ? H / (W * 0.28) : W / (H * 0.42))))
        for (let i = 0; i < n; i++) days.append(day(i, i === 0 ? ' today' : ''))
        w.append($('div', 'city', it.city), days)
        const per = tall ? H / n : W / n
        w.style.fontSize = Math.max(9, Math.min(tall ? per * 0.3 : per * 0.17, tall ? W * 0.06 : H * 0.075)) + 'px'
      }
      el.append(w)
      if (first) { first = false; api.ready() }
    }
    draw()
    const iv = setInterval(draw, 30 * 60000)
    api.onStop(() => { clearInterval(iv); clearInterval(clockT) })
  },
  rss(it, el, api) {
    paint(el, it)
    let stop = null, page = 0
    const load = () => cached('rss:' + it.url, 15 * 60000, async () => parseFeed(await window.api.fetchText(it.url)))
    const draw = async () => {
      let items
      try { items = (await load()).slice(0, it.max || 15) } catch {
        if (!stop) { el.replaceChildren(); note(el, 'Notícias indisponíveis (sem internet ou feed fora do ar)') }
        return
      }
      if (stop) stop()
      el.replaceChildren()
      if (it.mode === 'card') {
        let k = 0, prev = null
        const show = () => {
          const n = items[k++ % items.length]
          const card = $('div', 'card' + (el.clientWidth > el.clientHeight * 1.25 ? ' wide' : ''))
          card.style.fontSize = Math.max(10, unit(el) * 0.034) + 'px'
          if (n.image) {
            const ph = $('div', 'ph'), im = new Image()
            im.referrerPolicy = 'no-referrer'
            im.onerror = () => { ph.remove(); card.classList.add('noimg') }
            im.src = n.image
            ph.append(im)
            card.append(ph)
          } else card.classList.add('noimg')
          const tx = $('div', 'tx')
          if (it.label) tx.append($('div', 'lb', it.label))
          tx.append($('div', 'hd', n.title))
          if (n.date) tx.append($('div', 'dt', `${n.date.getDate()}/${pad(n.date.getMonth() + 1)}/${n.date.getFullYear()} · ${pad(n.date.getHours())}:${pad(n.date.getMinutes())}`))
          // resumo: ocupa o resto do cartao e contorna o QR code no canto de baixo
          const ds = $('div', 'ds'), spacer = $('div', 'sp'), body = document.createTextNode('')
          const q = it.qr && n.link ? qr(n.link) : null
          if (q) { const f = $('div', 'qr'); f.title = 'Notícia completa'; f.append(q); ds.append(spacer, f) }
          ds.append(body)
          tx.append(ds)
          card.append(tx)
          el.append(card)
          const words = (n.desc || '').split(' ').filter(Boolean)
          const fit = () => {
            if (!ds.isConnected) return
            let used = 0
            const cs = getComputedStyle(tx), gap = parseFloat(cs.rowGap) || 0
            for (const c of tx.children) if (c !== ds) used += c.offsetHeight + gap
            const h = tx.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom) - used
            ds.style.height = Math.max(0, h) + 'px'
            if (q) { const b = ds.querySelector('.qr'); spacer.style.height = Math.max(0, h - b.offsetHeight - parseFloat(getComputedStyle(b).marginTop) - 1) + 'px' }
            // maior quantidade de palavras que cabe sem cortar linha
            const fits = k => { body.textContent = words.slice(0, k).join(' ') + (k < words.length ? '…' : ''); return ds.scrollHeight <= ds.clientHeight + 1 }
            let lo = 0, hi = words.length
            if (fits(hi)) return
            while (lo < hi) { const m = (lo + hi + 1) >> 1; if (fits(m)) lo = m; else hi = m - 1 }
            fits(lo)
          }
          fit()
          document.fonts.ready.then(fit)
          requestAnimationFrame(() => card.classList.add('on'))
          const old = prev
          prev = card
          if (old) setTimeout(() => old.remove(), 700)
        }
        show()
        const t = setInterval(show, (it.card_s || 12) * 1000)
        stop = () => clearInterval(t)
      } else if (it.mode === 'list') {
        const per = Math.max(1, Math.floor(el.clientHeight / Math.max(60, unit(el) * 0.16)))
        const pages = Math.ceil(items.length / per)
        const show = () => {
          el.replaceChildren()
          const box = $('div', 'news')
          if (it.label) box.append($('h3', null, it.label))
          for (const n of items.slice(page * per, page * per + per)) {
            const row = $('div', 'n')
            row.append($('div', null, n.title))
            if (n.date) row.append($('small', null, ago(n.date)))
            box.append(row)
          }
          el.append(box)
          fit(box, el, unit(el) * 0.05)
          page = (page + 1) % pages
        }
        show()
        const t = setInterval(show, 10000)
        stop = () => clearInterval(t)
      } else {
        const frag = document.createDocumentFragment()
        if (it.label) frag.append($('span', 'lbl', it.label))
        items.forEach((n, i) => { if (i) frag.append($('span', 'sep', '•')); frag.append($('span', null, n.title)) })
        stop = runTicker(el, frag, it.speed || 1)
      }
    }
    draw().then(api.ready)
    const iv = setInterval(draw, 15 * 60000)
    api.onStop(() => { clearInterval(iv); if (stop) stop() })
  },
  embed(it, el, api) {
    // o codigo roda em outro endereco, sem acesso ao aplicativo
    const f = frame(el, embedBase + it.id + '.html?v=' + Date.now(), 1, true)
    f.style.background = 'transparent'
    f.onload = api.ready
  },
  market(it, el, api) {
    // faixa de cotacoes do TradingView (dados com atraso, conforme a bolsa)
    const conf = {
      symbols: it.rows.map(r => ({ proName: r.symbol, title: r.title || r.symbol })),
      showSymbolLogo: true, colorTheme: it.theme === 'light' ? 'light' : 'dark', isTransparent: false,
      displayMode: 'adaptive', locale: 'br',
    }
    const zoom = Math.max(1, Math.min(3, el.clientHeight / 46))
    const f = frame(el, 'https://www.tradingview-widget.com/embed-widget/ticker-tape/?locale=br#' + encodeURIComponent(JSON.stringify(conf)), zoom, true)
    f.style.background = it.theme === 'light' ? '#fff' : '#131722'
    el.style.background = f.style.background
    f.onload = api.ready
  },
  quotes(it, el, api) {
    paint(el, it)
    const frag = document.createDocumentFragment()
    if (it.label) frag.append($('span', 'lbl', it.label))
    it.rows.forEach((r, i) => {
      if (i) frag.append($('span', 'sep', '|'))
      const q = $('span', 'q')
      q.append($('b', null, r.label), r.value)
      if (r.change) {
        const down = /^\s*-/.test(r.change), zero = /^[\s+-]*0+([.,]0+)?\s*%?\s*$/.test(r.change)
        q.append(' ', $('span', zero ? '' : down ? 'down' : 'up', (zero ? '' : down ? '▼ ' : '▲ ') + r.change.replace(/^[+-]\s*/, '')))
      }
      frag.append(q)
    })
    api.onStop(runTicker(el, frag, it.speed || 1))
    api.ready()
  },
  ticker(it, el, api) {
    paint(el, it)
    api.onStop(runTicker(el, document.createTextNode(it.text.replace(/\s*\n\s*/g, '   •   ')), it.speed || 1))
    api.ready()
  },
  notice(it, el, api) {
    paint(el, it)
    const m = $('div', 'mid')
    if (it.title) { const t = $('div', 'title', it.title); t.style.fontSize = '1.7em'; m.append(t) }
    if (it.text) m.append($('div', 'sub', it.text))
    el.append(m)
    fit(m, el, unit(el) * 0.06)
    api.ready()
  },
}
function frame(el, src, zoom, sandbox) {
  const f = document.createElement('iframe')
  if (sandbox) f.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms') // sem tirar a TV desta tela
  f.allow = 'autoplay; encrypted-media; fullscreen; picture-in-picture'
  f.referrerPolicy = 'strict-origin-when-cross-origin'
  f.style.width = 100 / zoom + '%'
  f.style.height = 100 / zoom + '%'
  f.style.transform = `scale(${zoom})`
  f.src = src
  el.append(f)
  return f
}
function qr(text) {
  try {
    const q = qrcode(0, 'M')
    q.addData(text)
    q.make()
    const n = q.getModuleCount(), c = document.createElement('canvas'), s = 4
    c.width = c.height = (n + 8) * s
    const g = c.getContext('2d')
    g.fillStyle = '#fff'
    g.fillRect(0, 0, c.width, c.height)
    g.fillStyle = '#000'
    for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) if (q.isDark(r, k)) g.fillRect((k + 4) * s, (r + 4) * s, s, s)
    return c
  } catch { return null } // endereco longo demais para um QR
}
function ago(d) {
  const m = Math.round((Date.now() - d) / 60000)
  if (m < 60) return m <= 1 ? 'agora' : `há ${m} min`
  if (m < 1440) return `há ${Math.round(m / 60)} h`
  return `${d.getDate()}/${d.getMonth() + 1}`
}

// ---------- zona: roda a lista de itens ----------
class Zone {
  constructor(el, items) {
    this.el = el
    this.items = items
    this.idx = -1
    this.cur = null
    this.dead = false
    this.fails = 0
    this.timers = []
    if (items.length) this.next()
  }
  later(fn, ms) { this.timers.push(setTimeout(fn, ms)) }
  clear() { this.timers.forEach(clearTimeout); this.timers = [] }
  kill(o) {
    if (!o || o.stopped) return
    o.stopped = true
    o.stops.forEach(f => { try { f() } catch {} })
    o.el.remove()
  }
  next() {
    if (this.dead) return
    this.clear()
    this.idx = (this.idx + 1) % this.items.length
    this.show(this.items[this.idx])
  }
  show(it) {
    const single = this.items.length === 1
    const o = { el: $('div', 'item' + (it.fit === 'cover' ? ' cover' : '')), stops: [], stopped: false, ready: false }
    const old = this.cur
    this.cur = o
    this.el.append(o.el)
    const live = () => !this.dead && !o.stopped && this.cur === o
    const api = {
      single,
      onStop: fn => { if (o.stopped) fn(); else o.stops.push(fn) },
      next: () => { if (live()) this.next() },
      fail: () => {
        if (!live()) return
        this.fails++
        this.clear()
        // se tudo falha, espera antes de tentar de novo
        this.later(() => { if (live()) { if (single) { this.kill(o); this.cur = null } this.next() } }, this.fails >= this.items.length ? 10000 : 1000)
      },
      ready: () => {
        if (o.ready || !live()) return
        o.ready = true
        this.fails = 0
        this.clear()
        requestAnimationFrame(() => o.el.classList.add('on'))
        if (old) setTimeout(() => this.kill(old), 700)
        const endless = (it.kind === 'video' || it.kind === 'slides') && !it.duration_s
        if (!single && !endless) this.later(() => api.next(), (it.duration_s || 10) * 1000)
      },
    }
    this.later(api.fail, 30000) // nao carregou a tempo
    // se este item falhar antes de aparecer, o anterior so sai quando o proximo estiver pronto
    o.stops.push(() => this.kill(old))
    try { (MAKE[it.kind] || ((a, b, c) => c.fail()))(it, o.el, api) } catch (e) { console.error(e); api.fail() }
  }
  stop() {
    this.dead = true
    this.clear()
    this.kill(this.cur)
    this.el.replaceChildren()
  }
}

function render(cfg) {
  current = cfg
  zones.forEach(z => z.stop())
  zones = []
  stage.replaceChildren()
  let any = false
  for (const z of cfg.zones) {
    const el = $('div', 'zone')
    Object.assign(el.style, { left: z.x + '%', top: z.y + '%', width: z.w + '%', height: z.h + '%', background: z.bg || '#000' })
    stage.append(el)
    if (z.items.length) any = true
    zones.push(new Zone(el, z.items))
  }
  emptyMsg.hidden = any
}

// ---------- controles ao mexer o mouse ----------
let hideT = 0
const bar = document.getElementById('bar')
function wake() {
  document.body.classList.add('mouse')
  clearTimeout(hideT)
  hideT = setTimeout(() => { if (!bar.matches(':hover')) document.body.classList.remove('mouse') }, 3000)
}
addEventListener('mousemove', wake)
addEventListener('mousedown', wake)
bar.addEventListener('mouseleave', wake)
bar.addEventListener('click', e => {
  const a = e.target.closest('button')?.dataset.a
  if (a) window.api.win(a)
})
const fsBtn = document.getElementById('fsbtn')
const setFs = on => { const t = on ? 'Sair da tela cheia' : 'Tela cheia'; fsBtn.title = t; fsBtn.setAttribute('aria-label', t); fsBtn.classList.toggle('off', !on) }
window.api.onFullscreen(setFs)

let resizeT = 0
addEventListener('resize', () => { clearTimeout(resizeT); resizeT = setTimeout(() => current && render(current), 300) })
window.api.onConfig(render)
const bell = document.getElementById('bell')
const showUpd = u => {
  bell.hidden = u.status !== 'ready'
  const t = `Atualização para a versão ${u.version} pronta — abra a configuração para instalar`
  bell.title = t; bell.setAttribute('aria-label', t)
}
window.api.onUpd(showUpd)
window.api.updGet().then(showUpd)
window.api.onUpdating(v => { const u = document.getElementById('upd'); u.textContent = `Atualizando para a versão ${v}… a tela volta em instantes.`; u.hidden = false })
;(async () => {
  const info = await window.api.info()
  mediaBase = info.media
  embedBase = info.embed
  setFs(info.fullscreen)
  render(await window.api.getConfig())
})()
