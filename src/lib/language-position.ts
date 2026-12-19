// One same-tab handoff. Keep the normal link, URL, history and browser Back behavior.
const key = 'cyril:language-position'
const path = (url: URL | Location) => url.pathname.replace(/\/$/, '') || '/'
const groups = [
  '#content > :is(h2,h3,section)', '.post-preview', '[data-article-body] > *',
  '#content .interest-card', '#content article:not([data-feed-article])',
  '[data-feed-article]', '#comments', '.comment-item', '#site-search .pagefind-ui__result'
]
type Position = {
  to: string; time: number; y: number; bottom: boolean; rows: number; query?: string
  expanded?: boolean
  anchor?: { group: number; index: number; id: string; href?: string; top: number }
}

function readingLink(node:Element){
  const href=node.querySelector<HTMLAnchorElement>('.feed-title, :scope > a[href*="/blog/"]')?.getAttribute('href')
  return href?.replace(/^\/en(?=\/blog\/)/,'')
}

function capture(to: string): Position {
  const pos: Position = {
    to, time: Date.now(), y: window.scrollY,
    bottom: window.scrollY > 0 && document.documentElement.scrollHeight - window.innerHeight - window.scrollY <= 2,
    rows: document.querySelectorAll('[data-feed-article]:not([hidden])').length,
    query: document.querySelector<HTMLInputElement>('#site-search .pagefind-ui__search-input')?.value
  }
  // Keep the current block at its screen offset, even when the preceding translation is longer.
  const line = Math.min(180, window.innerHeight / 4)
  groups.forEach((selector, group) => {
    document.querySelectorAll<HTMLElement>(selector).forEach((node, index) => {
      const { top, height } = node.getBoundingClientRect()
      if (height && top <= line && top >= (pos.anchor?.top ?? -Infinity)) {
        pos.anchor = { group, index, id: node.id, href:readingLink(node), top }
        pos.expanded = node.matches('.comment-item') && !!node.querySelector(':scope > .comment-body-toggle[aria-expanded=true]')
      }
    })
  })
  return pos
}

function resume(pos: Position) {
  const { anchor } = pos
  if (pos.query) document.querySelector('site-search')?.dispatchEvent(new CustomEvent('restore-search', { detail: pos.query }))
  if (pos.rows) document.querySelector('friend-feed')?.dispatchEvent(new CustomEvent('restore-feed', { detail: pos.rows }))
  if (pos.expanded && anchor?.id) document.querySelector('site-comments')?.dispatchEvent(new CustomEvent('restore-comment', {detail: anchor.id}))
  if (pos.y <= 0) return
  const root = document.documentElement
  // The entry animation translates whole sections while their positions are measured.
  document.querySelectorAll('main .animate').forEach(node => node.classList.remove('animate'))
  const align = () => {
    if (controller.signal.aborted) return
    let y = pos.y
    if (pos.bottom) y = root.scrollHeight - window.innerHeight
    else if (anchor) {
      const selector = groups[anchor.group]
      const blocks=document.querySelectorAll<HTMLElement>(selector)
      const block = (anchor.id && document.getElementById(anchor.id)) ||
        (anchor.href && [...blocks].find(node=>!node.hidden&&readingLink(node)===anchor.href)) ||
        blocks[anchor.index]
      if (block?.getBoundingClientRect().height) y = window.scrollY + block.getBoundingClientRect().top - anchor.top
    }
    if (Math.abs(window.scrollY - y) > 1) window.scrollTo({top: y, behavior: 'instant'})
  }
  // Fonts, media and comments can settle after the first paint. Never fight a reader's input.
  const controller = new AbortController()
  const observer = new ResizeObserver(align)
  const stop = () => {
    observer.disconnect()
    controller.abort()
    clearTimeout(timer)
    delete root.dataset.restoringLanguage
  }
  const timer = window.setTimeout(stop, 5000)
  for (const event of ['wheel', 'touchstart', 'pointerdown', 'keydown', 'pagehide']) {
    window.addEventListener(event, stop, { passive: true, signal: controller.signal })
  }
  root.dataset.restoringLanguage = ''
  observer.observe(document.body)
  window.addEventListener('load', align, { once: true, signal: controller.signal })
  align()
}

export function installLanguageSwitch() {
  const link = document.querySelector<HTMLAnchorElement>('#language-switch-btn')
  if (!link) return
  link.addEventListener('click', e => {
    if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey || link.target === '_blank') return
    try {
      const next = new URL(link.href)
      if (next.origin === location.origin) sessionStorage.setItem(key, JSON.stringify(capture(path(next))))
    } catch { /* Storage is optional. Native navigation still works. */ }
  })

  let pos: Position
  try {
    const saved = sessionStorage.getItem(key)
    if (!saved) return
    sessionStorage.removeItem(key)
    pos = JSON.parse(saved)
  } catch { return }
  const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined
  if (pos?.to !== path(location) || Date.now() - pos.time > 60000 || location.hash || (nav && nav.type !== 'navigate')) return
  const restore = () => resume(pos)
  if (document.readyState === 'complete') restore()
  else document.addEventListener('DOMContentLoaded', restore, { once: true })
}
