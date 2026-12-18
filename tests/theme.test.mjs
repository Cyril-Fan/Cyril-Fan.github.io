import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'
import ts from 'typescript'
import { JSDOM } from 'jsdom'

test('keyboard navigation, escape, resize and repeated theme clicks keep header state consistent', t => {
  const {window:w} = new JSDOM(`<header-component data-locale="en">
    <div class="menu-item-with-dropdown"><a class="blog-menu-link" href="/">Blog</a>
    <button class="blog-disclosure"></button><a class="category-link" href="/">All</a></div>
    <button id="toggleDarkMode"></button><button id="toggleMenu"></button>
  </header-component>`, {runScripts:'outside-only'})
  t.after(()=>w.close())
  const query = new w.EventTarget()
  w.matchMedia = () => query
  Object.assign(w, {
    getTheme:()=> 'system', setTheme:()=> 'dark', Icons:{info:''},
    listenThemeChange:()=>{}, showToast:detail=>w.document.dispatchEvent(new w.CustomEvent('toast',{detail}))
  })
  for (const file of ['ThemeProvider','Header']) {
    const component=readFileSync(new URL('../src/components/basic/'+file+'.astro',import.meta.url),'utf8')
    const script=component.split('<script>')[1].split('</script>')[0].replace(/^\s*import .*$/gm,'')
    w.eval(ts.transpileModule(script,{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText)
  }
  const $=s=>w.document.querySelector(s)
  const escape=()=>w.document.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Escape'}))
  const toggle=$('#toggleMenu'), blog=$('.blog-disclosure'), dropdown=$('.menu-item-with-dropdown')
  toggle.click();assert.equal(w.document.activeElement,blog)
  blog.click();assert.equal(blog.getAttribute('aria-expanded'),'true')
  escape();assert.equal(w.document.activeElement,toggle)
  assert.equal(blog.getAttribute('aria-expanded'),'false')
  toggle.click();query.matches=true;query.dispatchEvent(Object.assign(new w.Event('change'),{matches:true}))
  assert.equal(toggle.getAttribute('aria-expanded'),'false')
  $('.category-link').focus();escape()
  assert.equal(w.document.activeElement,$('.blog-menu-link'))
  assert.ok(dropdown.classList.contains('dismissed'))
  dropdown.dispatchEvent(new w.Event('pointerenter'))
  assert.ok(!dropdown.classList.contains('dismissed'))
  $('#toggleDarkMode').click();$('#toggleDarkMode').click()
  assert.equal(w.document.querySelectorAll('[data-site-toast]').length,1)
})

const source = readFileSync(new URL('../src/utils/theme.ts', import.meta.url), 'utf8')
const compiled = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS }
}).outputText

function runtime(saved, failWrites = false) {
  const state = { saved, failReads: false }
  const darkClasses = new Set()
  const media = { matches: false, listeners: [], addEventListener(_type, callback) { this.listeners.push(callback) } }
  const context = {
    exports: {},
    localStorage: {
      getItem() { if (state.failReads) throw new Error('Storage denied'); return state.saved },
      setItem(_key, value) { if (failWrites) throw new Error('QuotaExceededError'); state.saved = value }
    },
    window: { matchMedia: () => media },
    document: {
      querySelector: () => null,
      documentElement: { dataset: {}, classList: { toggle(name, enabled) { if (enabled) darkClasses.add(name); else darkClasses.delete(name) } } }
    }
  }
  vm.runInNewContext(compiled, context)
  return { api: context.exports, state, media, darkClasses }
}

test('readable but unwritable storage does not trap the theme cycle on its old persisted value', () => {
  const { api, state } = runtime('light', true)
  assert.equal(api.getTheme(), 'light')
  for (const expected of ['system', 'dark', 'light', 'system']) {
    assert.equal(api.setTheme(undefined, true), expected)
    assert.equal(api.getTheme(), expected)
  }
  assert.equal(state.saved, 'light', 'Failed persistence must not be mistaken for a successful write')
})

test('storage becoming unreadable keeps the last known explicit preference through system changes', () => {
  const { api, state, media, darkClasses } = runtime('dark')
  api.listenThemeChange()
  api.setTheme()
  assert.equal(darkClasses.has('dark'), true)
  state.failReads = true
  media.matches = false
  media.listeners.forEach((callback) => callback())
  assert.equal(api.getTheme(), 'dark')
  assert.equal(darkClasses.has('dark'), true)
})

test('writable storage still persists a selection for a new document', () => {
  const { api, state } = runtime(null)
  api.setTheme('dark', true)
  assert.equal(state.saved, 'dark')
  assert.equal(runtime(state.saved).api.getTheme(), 'dark')
})
