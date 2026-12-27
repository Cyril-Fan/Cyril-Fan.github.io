import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { URL } from 'node:url'
import { JSDOM } from 'jsdom'
import ts from 'typescript'

const source = readFileSync(new URL('../src/components/pages/TOC.astro', import.meta.url), 'utf8')
const script = source.match(/<script>([\s\S]*?)<\/script>/)?.[1]
assert.ok(script, 'Exercise the real TOC component script')
const compiled = ts.transpileModule(script, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 }
}).outputText

const backScript = readFileSync(new URL('../src/components/pages/BackToTop.astro', import.meta.url), 'utf8').match(/<script is:inline[^>]*>([\s\S]*?)<\/script>/)[1]
function readingProgress(t, boundary = true) {
  const dom = new JSDOM('<h1 id="header">Title</h1><article id="content"><h2 id="feed">Feed</h2></article><button id="to-top-btn"><span class="text">0</span></button>', {runScripts:'outside-only'})
  t.after(()=>dom.window.close())
  const w=dom.window, frames=[], geometry={y:100,top:100,end:2100,bottom:6000,height:800}, calls=[]
  Object.defineProperty(w,'scrollY',{get:()=>geometry.y});Object.defineProperty(w,'innerHeight',{get:()=>geometry.height})
  const content=w.document.getElementById('content'),feed=w.document.getElementById('feed'),button=w.document.getElementById('to-top-btn')
  content.getBoundingClientRect=()=>({top:geometry.top-geometry.y,bottom:geometry.bottom-geometry.y})
  feed.getBoundingClientRect=()=>({top:geometry.end-geometry.y})
  w.requestAnimationFrame=fn=>{frames.push(fn);return frames.length}
  w.ResizeObserver=class{constructor(fn){this.fn=fn}observe(){}}
  w.IntersectionObserver=class{constructor(fn){this.fn=fn}observe(){this.fn([{isIntersecting:false}])}}
  w.matchMedia=()=>({matches:true});w.scrollTo=options=>calls.push(options)
  w.Function('headerName','contentName','endName','needPercent',backScript)('header','content',boundary?'feed':undefined,true)
  const update=()=>{w.document.dispatchEvent(new w.Event('scroll'));while(frames.length)frames.shift()()}
  return {w,geometry,button,calls,update,value:()=>Number(button.querySelector('.text').textContent)}
}

test('reading progress ends before the feed and does not regress as more posts load',t=>{
  const p=readingProgress(t)
  assert.equal(p.value(),0)
  p.geometry.y=700;p.update();assert.equal(p.value(),50)
  p.geometry.y=1300;p.update();assert.equal(p.value(),100)
  p.geometry.bottom=12000;p.update();assert.equal(p.value(),100)
  p.geometry.y=5000;p.update();assert.equal(p.value(),100)
  p.geometry.y=0;p.update();assert.equal(p.value(),0)
})

test('reading progress responds to viewport and image layout changes and honors reduced motion',t=>{
  const p=readingProgress(t,false)
  p.geometry.y=2650;p.update();assert.equal(p.value(),50)
  p.geometry.bottom=7000;p.update();assert.equal(p.value(),42)
  p.geometry.height=1800;p.update();assert.equal(p.value(),50)
  p.button.click();assert.deepEqual(JSON.parse(JSON.stringify(p.calls)),[{behavior:'auto',top:0}])
})

function setup(context, { content = true, reducedMotion = false, includeComments = false } = {}) {
  const links = ['first', 'missing', 'second', 'third', ...(includeComments ? ['comments'] : [])].map((id) =>
    `<li><div><span data-toc-progress></span><a href="#${id}">${id}</a></div></li>`
  ).join('')
  const dom = new JSDOM(`<!doctype html><main>
    <aside><toc-heading><ul>${links}</ul></toc-heading></aside>
    <div data-toc-content><article>${content ? '<div id="content"><h2 id="first">First</h2><h2 id="second">Second</h2><h2 id="third">Third</h2></div>' : ''}</article>
    <section id="comments"><h2 id="comment-title">Comments</h2></section>
    </div></main>`, { url: 'https://cyril-fan.top/about', runScripts: 'outside-only' })
  context.after(() => dom.window.close())
  const { window } = dom
  const frames = new Map()
  const observers = []
  const scrolled = []
  const geometry = { scrollY: 0, first: 100, second: 1000, third: 1700, bottom: 2100, comments: 2200, pageBottom: 4000 }
  let nextFrame = 0
  Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true })
  window.requestAnimationFrame = (callback) => { frames.set(++nextFrame, callback); return nextFrame }
  window.cancelAnimationFrame = (id) => frames.delete(id)
  window.setInterval = () => { throw new Error('The TOC must not keep polling') }
  window.matchMedia = () => ({ matches: reducedMotion })
  window.ResizeObserver = class {
    constructor(callback) { this.callback = callback; this.disconnected = false; observers.push(this) }
    observe(element) { this.element = element }
    disconnect() { this.disconnected = true }
  }
  const contentElement = window.document.getElementById('content')
  window.document.querySelector('[data-toc-content]').getBoundingClientRect = () => new window.DOMRect(0, 100 - geometry.scrollY, 700, geometry.pageBottom - 100)
  const comments = window.document.getElementById('comments')
  comments.getBoundingClientRect = () => new window.DOMRect(0, geometry.comments - geometry.scrollY, 700, geometry.pageBottom - geometry.comments)
  comments.scrollIntoView = options => scrolled.push({id:'comments',options})
  if (contentElement) {
    contentElement.getBoundingClientRect = () => new window.DOMRect(0, 100 - geometry.scrollY, 700, geometry.bottom - 100)
    for (const id of ['first', 'second', 'third']) {
      const heading = window.document.getElementById(id)
      heading.getBoundingClientRect = () => new window.DOMRect(0, geometry[id] - geometry.scrollY, 700, 30)
      heading.scrollIntoView = (options) => scrolled.push({ id, options })
    }
  }
  window.Function(compiled)()
  const toc = window.document.querySelector('toc-heading')
  const link = (id) => toc.querySelector(`a[href="#${id}"]`)
  const progress = (id) => link(id).previousElementSibling
  const flushFrame = () => {
    const callbacks = Array.from(frames.values())
    frames.clear()
    callbacks.forEach((callback) => callback())
  }
  return { window, toc, link, progress, frames, observers, scrolled, geometry, flushFrame }
}

test('missing headings do not break section highlighting or finite progress', (context) => {
  const { window, toc, link, progress, geometry, flushFrame } = setup(context)
  assert.equal(link('first').getAttribute('aria-current'), 'location')
  assert.equal(link('missing').classList.contains('highlight'), false)
  assert.equal(progress('missing').style.height, '0%')
  assert.equal(toc.headings.some((heading) => heading.id === 'comment-title'), false)

  geometry.scrollY = 1100
  window.dispatchEvent(new window.Event('scroll'))
  flushFrame()
  assert.equal(progress('first').classList.contains('readed'), true)
  assert.equal(link('second').getAttribute('aria-current'), 'location')
  assert.equal(link('second').classList.contains('rounded-2xl'), true)
  assert.equal(link('third').classList.contains('highlight'), false)
  assert.equal(progress('third').classList.contains('highlight-bg'), true)

  geometry.second = geometry.first
  geometry.third = geometry.first
  geometry.bottom = geometry.first
  assert.doesNotThrow(() => toc.updatePositionAndStyle())
  for (const id of ['first', 'missing', 'second', 'third']) {
    const height = Number.parseFloat(progress(id).style.height)
    assert.ok(Number.isFinite(height) && height >= 0 && height <= 90)
  }
})

test('disconnect cancels pending work, releases observers and reconnects clicks once', (context) => {
  const { window, toc, link, frames, observers, scrolled, flushFrame } = setup(context)
  const parent = toc.parentElement
  window.dispatchEvent(new window.Event('scroll'))
  assert.equal(frames.size, 1)
  toc.remove()
  assert.equal(frames.size, 0)
  assert.equal(observers[0].disconnected, true)
  window.dispatchEvent(new window.Event('scroll'))
  window.dispatchEvent(new window.Event('resize'))
  assert.equal(frames.size, 0)

  parent.append(toc)
  assert.equal(observers.length, 2)
  const click = new window.MouseEvent('click', { bubbles: true, cancelable: true, button: 0 })
  link('second').dispatchEvent(click)
  assert.equal(click.defaultPrevented, true)
  assert.equal(scrolled.length, 1)
  assert.equal(scrolled[0].id, 'second')
  assert.equal(scrolled[0].options.behavior, 'smooth')
  assert.equal(window.location.hash, '#second')
  assert.equal(window.document.activeElement.id, 'second')
  flushFrame()
  assert.doesNotThrow(() => window.Function(compiled)(), 'Loading the module twice must not redefine its custom element')
})

test('content reflow updates progress and reduced motion keeps anchor scrolling immediate', (context) => {
  const { window, toc, link, progress, observers, geometry, scrolled, flushFrame } = setup(context, { reducedMotion: true })
  geometry.scrollY = 1500
  toc.updatePositionAndStyle()
  const before = Number.parseFloat(progress('third').style.height)
  geometry.bottom = 4000
  observers[0].callback()
  flushFrame()
  assert.ok(Number.parseFloat(progress('third').style.height) < before)
  link('third').dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }))
  assert.equal(scrolled[0].options.behavior, 'auto')
  const modifiedClick = new window.MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true })
  link('third').dispatchEvent(modifiedClick)
  assert.equal(modifiedClick.defaultPrevented, false)
  assert.equal(scrolled.length, 1)
})

test('reading position accounts for header space and short pages only highlight the requested heading', t => {
  const {window, toc, link, geometry, flushFrame} = setup(t)
  geometry.scrollY = geometry.second - 96
  toc.updatePositionAndStyle()
  assert.equal(link('second').getAttribute('aria-current'), 'location')
  assert.equal(toc.querySelectorAll('.highlight').length, 1)
  Object.assign(geometry, {scrollY:0, first:160, second:340, third:510, bottom:630})
  link('third').click(); flushFrame()
  assert.equal(link('third').getAttribute('aria-current'), 'location')
  assert.equal(toc.querySelectorAll('.highlight').length, 1)
  window.history.replaceState(null, '', '#second')
  window.dispatchEvent(new window.Event('hashchange')); flushFrame()
  assert.equal(toc.querySelector('.highlight').textContent, 'second')
  Object.assign(geometry, {scrollY:520})
  toc.updatePositionAndStyle()
  assert.equal(toc.querySelector('.highlight').textContent, 'third')
})

test('short scroll ranges track all visible sections in both directions without moving the anchors', t => {
  const { window, toc, link, geometry, flushFrame, scrolled } = setup(t, { includeComments: true })
  Object.assign(geometry, { first: 174, second: 306, third: 498, comments: 643, pageBottom: 924 })
  Object.defineProperty(window, 'scrollY', { get: () => geometry.scrollY })
  Object.defineProperty(window, 'innerHeight', { value: 777 })
  Object.defineProperty(window.document.documentElement, 'scrollHeight', { get: () => geometry.pageBottom })
  const scroll = (y, expected) => {
    geometry.scrollY = y
    window.dispatchEvent(new window.Event('scroll'))
    flushFrame()
    assert.equal(toc.querySelector('[aria-current]').textContent, expected)
    assert.equal(toc.querySelectorAll('.highlight').length, 1)
  }
  scroll(0, 'first')
  scroll(65, 'second')
  scroll(120, 'third')
  scroll(147, 'comments')
  scroll(107, 'third')
  scroll(67, 'second')
  scroll(0, 'first')
  assert.equal(scrolled.length, 0)
  link('second').click()
  scroll(147, 'second')
  assert.equal(scrolled[0].id, 'second')
  geometry.pageBottom = 3000
  scroll(120, 'first')
})

test('scrolling past an earlier anchor releases its selection on a short page',t=>{
  const {window,toc,link,geometry}=setup(t,{includeComments:true})
  Object.assign(geometry,{first:174,second:306,third:498,comments:643,pageBottom:924})
  Object.defineProperty(window,'scrollY',{get:()=>geometry.scrollY})
  Object.defineProperty(window,'innerHeight',{value:777})
  Object.defineProperty(window.document.documentElement,'scrollHeight',{get:()=>geometry.pageBottom})
  window.document.getElementById('first').style.scrollMarginTop='96px'
  link('first').click()
  for(const [y,slug] of [[78,'first'],[120,'third'],[147,'comments']]){
    geometry.scrollY=y
    toc.updatePositionAndStyle()
    assert.equal(toc.querySelector('[aria-current]').textContent,slug)
  }
})

test('a scrollable TOC keeps the active entry visible without pulling the article or undoing manual sidebar scrolling',t=>{
  const {toc,link,geometry,scrolled,window}=setup(t)
  const panel=toc.parentElement
  panel.className='content-sidebar'
  Object.defineProperties(panel,{clientHeight:{value:180},scrollHeight:{value:600}})
  panel.getBoundingClientRect=()=>new window.DOMRect(0,96,240,180)
  for(const [id,offset] of [['first',40],['second',260],['third',500]])
    link(id).getBoundingClientRect=()=>new window.DOMRect(0,96+offset-panel.scrollTop,210,32)
  geometry.scrollY=1060
  toc.updatePositionAndStyle()
  assert.ok(link('second').getBoundingClientRect().bottom<=276)
  panel.scrollTop=300
  toc.updatePositionAndStyle()
  assert.equal(panel.scrollTop,300)
  geometry.scrollY=0
  toc.updatePositionAndStyle()
  assert.equal(panel.scrollTop,0)
  assert.deepEqual(scrolled,[])
})

test('closed details do not take the highlight and TOC navigation opens the target before scrolling',t=>{
  const {window,toc,link,geometry,flushFrame}=setup(t)
  const doc=window.document,heading=doc.getElementById('second')
  const outer=doc.createElement('details'),inner=doc.createElement('details')
  heading.before(outer);outer.append(inner);inner.append(heading)
  const rect=heading.getBoundingClientRect
  heading.getBoundingClientRect=()=>outer.open&&inner.open?rect():new window.DOMRect()
  let visibleWhenScrolled=false
  heading.scrollIntoView=()=>{visibleWhenScrolled=outer.open&&inner.open}
  toc.updatePositionAndStyle()
  assert.equal(link('first').getAttribute('aria-current'),'location')
  assert.equal(link('second').hasAttribute('aria-current'),false)
  link('second').click()
  assert.equal(visibleWhenScrolled,true)
  geometry.scrollY=geometry.second-100;flushFrame()
  assert.equal(link('second').getAttribute('aria-current'),'location')
  outer.open=false;outer.dispatchEvent(new window.Event('toggle'));flushFrame()
  assert.equal(link('first').getAttribute('aria-current'),'location')
})

test('a page without article content remains safe to connect and disconnect', (context) => {
  const { toc } = setup(context, { content: false })
  assert.doesNotThrow(() => toc.updatePositionAndStyle())
  assert.doesNotThrow(() => toc.remove())
})

test('explicit comment anchor remains active while reading replies and observes their reflow', context => {
  const { toc, link, progress, geometry, observers, scrolled, flushFrame } = setup(context,{includeComments:true})
  assert.deepEqual(Array.from(toc.headings,heading=>heading.id),['first','second','third','comments'])
  assert.equal(observers[0].element.hasAttribute('data-toc-content'),true)
  geometry.scrollY=2600
  toc.updatePositionAndStyle()
  assert.equal(link('comments').getAttribute('aria-current'),'location')
  const before=Number.parseFloat(progress('comments').style.height)
  geometry.pageBottom=6000
  observers[0].callback(); flushFrame()
  assert.ok(Number.parseFloat(progress('comments').style.height)<before)
  link('comments').dispatchEvent(new toc.ownerDocument.defaultView.MouseEvent('click',{bubbles:true,cancelable:true,button:0}))
  assert.equal(scrolled[0].id,'comments')
})
