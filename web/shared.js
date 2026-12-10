'use strict'
// Usado pela tela de exibicao e pela configuracao.
const KINDS = {
  image: 'Imagem', slides: 'Slides (várias imagens)', video: 'Vídeo', youtube: 'YouTube', web: 'Site', clock: 'Relógio', calendar: 'Calendário',
  weather: 'Previsão do tempo', rss: 'Notícias (RSS)', market: 'Cotações automáticas (TradingView)', embed: 'Código incorporado (Embed)', quotes: 'Cotações digitadas',
  ticker: 'Letreiro', notice: 'Aviso',
}
const cap = s => (s ? s[0].toUpperCase() + s.slice(1) : '')
const DEFAULT_BG = { clock: '#101418', calendar: '#f4f1ea', weather: '#1d4e89', rss: '#14171a', quotes: '#0f2b20', ticker: '#b3261e', notice: '#12355b' }
const DEFAULT_FG = { calendar: '#1c2321' }
const WEEK = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado']
const WEEK_SHORT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']
const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']

// codigo WMO (Open-Meteo) -> [ate o codigo, emoji, texto, icone]
const WMO = [
  [0, '☀️', 'Céu limpo', 'sol'], [1, '🌤️', 'Poucas nuvens', 'sol-nuvem'], [2, '⛅', 'Parcialmente nublado', 'sol-nuvem'],
  [3, '☁️', 'Nublado', 'nublado'], [48, '🌫️', 'Neblina', 'neblina'], [57, '🌦️', 'Garoa', 'garoa'], [67, '🌧️', 'Chuva', 'chuva'],
  [77, '🌨️', 'Neve', 'neve'], [82, '🌦️', 'Pancadas de chuva', 'pancadas'], [86, '🌨️', 'Neve', 'neve'], [99, '⛈️', 'Trovoadas', 'trovoada'],
]
const wmo = code => WMO.find(w => code <= w[0]) || WMO[WMO.length - 1]

function parseYouTube(s) {
  s = String(s || '').trim()
  const list = /[?&]list=([\w-]{10,64})/.exec(s)
  const vid = /(?:youtu\.be\/|[?&]v=|\/(?:embed|shorts|live)\/)([\w-]{11})/.exec(s) || /^([\w-]{11})$/.exec(s)
  return { video_id: vid ? vid[1] : '', list_id: list ? list[1] : '' }
}

/** Le RSS ou Atom. Retorna [{ title, date }]. */
function parseFeed(xml) {
  const doc = new DOMParser().parseFromString(xml, 'text/xml')
  if (doc.querySelector('parsererror')) throw new Error('O endereço não devolveu um feed RSS válido.')
  const text = (n, sel) => { const e = n.querySelector(sel); return e ? e.textContent.replace(/\s+/g, ' ').trim() : '' }
  const web = u => { try { const x = new URL(u); return /^https?:$/.test(x.protocol) ? x.href : '' } catch { return '' } }
  const byName = (n, name) => [...n.getElementsByTagNameNS('*', name)]
  const items = [...doc.querySelectorAll('item, entry')].map(n => {
    const d = new Date(text(n, 'pubDate') || text(n, 'updated') || text(n, 'published') || text(n, 'date'))
    // resumo e foto: o HTML do feed e so lido, nunca exibido como HTML
    const html = (byName(n, 'encoded')[0] || n.querySelector('description, summary') || {}).textContent || ''
    const body = new DOMParser().parseFromString(html, 'text/html')
    const clean = t => t.replace(/\s+/g, ' ').replace(/\s*(The post|O post) .*$/, '').trim()
    const summ = (n.querySelector('description, summary') || {}).textContent || ''
    const short = clean(/</.test(summ) ? new DOMParser().parseFromString(summ, 'text/html').body.textContent : summ)
    // texto completo da materia (content:encoded), paragrafo por paragrafo, quando o feed manda
    const paras = [...body.querySelectorAll('p')].map(p => clean(p.textContent)).filter(t => t.length > 40 && !/^(Leia|Veja) (também|mais)/i.test(t))
    const full = paras.join(' ')
    const desc = (full.length > short.length ? full : short || clean(body.body.textContent)).slice(0, 1500)
    let image = ''
    for (const m of [...byName(n, 'content'), ...byName(n, 'thumbnail'), ...n.querySelectorAll('enclosure')]) {
      const u = m.getAttribute('url'), t = m.getAttribute('type') || m.getAttribute('medium') || 'image'
      if (u && /image/.test(t) && web(u)) { image = web(u); break }
    }
    if (!image) { const im = body.querySelector('img[src]'); if (im) image = web(im.getAttribute('src')) }
    const al = n.querySelector('link[rel="alternate"][href]') || n.querySelector('link[href]')
    const link = web(al ? al.getAttribute('href') : text(n, 'link'))
    return { title: text(n, 'title'), date: isNaN(d) ? null : d, desc, image, link }
  }).filter(i => i.title)
  if (!items.length) throw new Error('O feed não tem notícias.')
  return items
}
