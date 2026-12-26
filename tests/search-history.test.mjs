import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {test} from 'node:test'
import {JSDOM} from 'jsdom'
import ts from 'typescript'

const component = readFileSync('src/components/pages/PFSearch.astro','utf8')
const script = component.match(/<script>([\s\S]*?)<\/script>/)[1]
  .replaceAll('import.meta.env.DEV','false').replaceAll('import.meta.env.BASE_URL','"/"')
  .replace("await import('@pagefind/default-ui')", 'window.fixture')
const code = ts.transpileModule(script,{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText

async function page(t,state={},desktop=false){
  const {window:w}=new JSDOM('<site-search><div id="site-search"></div></site-search>',
    {url:'https://fixture.invalid/search/',runScripts:'outside-only'})
  t.after(()=>w.close())
  const root=w.document.getElementById('site-search'),calls=[]
  w.history.replaceState(state,'')
  w.matchMedia=()=>({matches:desktop})
  w.requestIdleCallback=fn=>fn()
  w.scrollTo=({top})=>calls.push(top)
  let refresh
  w.ResizeObserver=class {constructor(cb){refresh=cb}observe(){}disconnect(){refresh=null}}
  w.fixture={PagefindUI:class {
    constructor(opts){
      root.innerHTML='<input class="pagefind-ui__search-input"><div class="pagefind-ui__result"><a href="#result">Result</a></div>'
      if(opts.autofocus)root.firstChild.focus()
    }
    triggerSearch(term){root.firstChild.value=term}
  }}
  w.eval(code)
  await new Promise(resolve=>w.addEventListener('DOMContentLoaded',resolve,{once:true}))
  return {w,root,input:root.firstChild,calls,layout:()=>refresh?.()}
}

test('returning to results restores the query and scroll position in the same history entry only',async t=>{
  const start=await page(t,{untouched:1},true)
  assert.equal(start.w.document.activeElement,start.input)
  start.input.value='C# 深度学习'
  start.w.scrollY=428
  start.root.querySelector('a').addEventListener('click',e=>e.preventDefault())
  start.root.querySelector('a').click()
  const saved=start.w.history.state
  assert.equal(saved.untouched,1)
  assert.equal(start.w.history.length,1)
  assert.equal(start.w.location.href,'https://fixture.invalid/search/')
  const back=await page(t,saved)
  assert.equal(back.input.value,'C# 深度学习')
  assert.notEqual(back.w.document.activeElement,back.input)
  back.layout();back.layout();assert.deepEqual(back.calls,[428])
  back.input.value=''
  back.w.dispatchEvent(new back.w.Event('pagehide'))
  assert.equal(back.w.history.state.siteSearch,null)
  const mobile=await page(t)
  assert.notEqual(mobile.w.document.activeElement,mobile.input)
  assert.equal(mobile.input.value,'')
})

test('restoration waits for further results and yields to user scrolling or editing',async t=>{
  const state={siteSearch:{query:'test',rows:2,y:600}}
  const back=await page(t,state)
  const more=back.w.document.createElement('button')
  more.className='pagefind-ui__button'
  more.onclick=()=>more.replaceWith(back.root.lastElementChild.previousElementSibling.cloneNode(true))
  back.root.append(more);back.layout()
  assert.deepEqual(back.calls,[])
  back.layout();assert.deepEqual(back.calls,[600])
  const atTop=await page(t,{siteSearch:{...state.siteSearch,y:0}})
  const load=atTop.w.document.createElement('button')
  load.className='pagefind-ui__button'
  load.onclick=()=>load.replaceWith(atTop.root.querySelector('.pagefind-ui__result').cloneNode(true))
  atTop.root.append(load);atTop.layout()
  assert.equal(atTop.root.querySelectorAll('.pagefind-ui__result').length,2)
  atTop.layout();assert.deepEqual(atTop.calls,[0])
  for(const type of ['wheel','touchstart','pointerdown','keydown']){
    const p=await page(t,state)
    p.w.dispatchEvent(new p.w.Event(type));p.layout()
    assert.deepEqual(p.calls,[])
  }
})
