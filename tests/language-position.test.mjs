import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {JSDOM} from 'jsdom'
import ts from 'typescript'

const source=readFileSync('src/lib/language-position.ts','utf8')
const code=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText
function page(t, navigation='navigate') {
  const {window:w}=new JSDOM('<a id="language-switch-btn" href="/en/about">English</a><div id="content"><h2 id="tools">工具</h2></div>',{url:'https://fixture.invalid/about/#old',runScripts:'outside-only'})
  t.after(()=>w.close())
  const doc=w.document,link=doc.querySelector('a')
  let measure,top=900
  w.exports={}
  w.eval(code)
  w.performance.getEntriesByType=()=>[{type:navigation}]
  w.ResizeObserver=class {
    constructor(update){measure=update}
    observe(){}
    disconnect(){measure=undefined}
  }
  Object.defineProperty(doc.documentElement,'scrollHeight',{value:3000})
  doc.querySelector('h2').getBoundingClientRect=()=>({top:top-w.scrollY,height:30})
  w.scrollY=800
  w.scrollTo=({top})=>{w.scrollY=top}
  const install=w.exports.installLanguageSwitch
  install()
  link.addEventListener('click',e=>e.preventDefault())
  return {
    w,link,
    go(path='/en/about/'){
      w.history.replaceState(null,'',path)
      w.scrollY=0;top=1150
      install()
      doc.dispatchEvent(new w.Event('DOMContentLoaded'))
    },
    reflow(){top+=80;measure?.()}
  }
}

test('locale change keeps section offset across reflow and stops when the reader scrolls', t=>{
  const p=page(t)
  p.link.click();p.go()
  assert.equal(p.w.scrollY,1050)
  assert.equal(p.w.sessionStorage.length,0)
  p.reflow();assert.equal(p.w.scrollY,1130)
  p.w.dispatchEvent(new p.w.Event('wheel'))
  p.reflow();assert.equal(p.w.scrollY,1130)
})

test('ordinary visits, history, explicit hashes and modified clicks keep native scrolling',t=>{
  for(const [type,path] of [['navigate','/en/links'],['navigate','/en/about/#tools'],['back_forward'],['reload']]){
    const p=page(t,type);p.link.click();p.go(path)
    assert.equal(p.w.scrollY,0)
  }
  const p=page(t)
  p.link.dispatchEvent(new p.w.MouseEvent('click',{ctrlKey:true,cancelable:true}))
  assert.equal(p.w.sessionStorage.length,0)
})

test('unavailable session storage does not intercept language navigation',t=>{
  const p=page(t)
  Object.defineProperty(p.w,'sessionStorage',{get(){throw Error('unavailable')}})
  p.link.click();p.go()
  assert.equal(p.w.scrollY,0)
})

test('search carries over the query even at the top without copying unrelated inputs',t=>{
  const p=page(t),doc=p.w.document
  doc.body.insertAdjacentHTML('beforeend','<site-search id="site-search"><input class="pagefind-ui__search-input" value="C++"></site-search><input value="private-draft">')
  p.w.scrollY=0
  let query
  doc.querySelector('site-search').addEventListener('restore-search',e=>{query=e.detail})
  p.link.click()
  assert.ok(!p.w.sessionStorage.getItem(p.w.sessionStorage.key(0)).includes('private-draft'))
  p.go()
  assert.equal(query,'C++')
  assert.equal(p.w.scrollY,0)
})

test('a long comment is located by ID after loading and stays expanded',t=>{
  const p=page(t),doc=p.w.document
  doc.body.insertAdjacentHTML('beforeend','<site-comments><article class="comment-item" id="comment-42"><button class="comment-body-toggle" aria-expanded="true"></button></article></site-comments>')
  const target=doc.querySelector('article')
  let expanded,position=930
  target.getBoundingClientRect=()=>({top:position-p.w.scrollY,height:1000})
  doc.querySelector('site-comments').addEventListener('restore-comment',e=>{expanded=e.detail})
  p.link.click()
  target.remove()
  p.go()
  assert.equal(expanded,'comment-42')
  position=1240
  doc.querySelector('site-comments').append(target)
  p.reflow()
  assert.equal(p.w.scrollY,1110)
  p.w.dispatchEvent(new p.w.Event('pagehide'))
  position+=50
  p.reflow()
  assert.equal(p.w.scrollY,1110)
})

test('when a newer feed item moves into the list, language switch follows the same article',t=>{
  const p=page(t),doc=p.w.document
  const row=doc.createElement('article')
  row.dataset.feedArticle=''
  row.innerHTML='<a class="feed-title" href="https://example.org/same"></a>'
  doc.body.append(row)
  row.getBoundingClientRect=()=>({top:120,height:50})
  p.link.click()
  const first=row.cloneNode(true)
  first.querySelector('a').href='https://example.org/new'
  row.before(first)
  first.getBoundingClientRect=()=>({top:600,height:50})
  row.getBoundingClientRect=()=>({top:1300,height:50})
  p.go()
  assert.equal(p.w.scrollY,1180)
})
