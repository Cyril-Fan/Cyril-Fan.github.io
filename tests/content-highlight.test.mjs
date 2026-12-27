import { test } from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { mkdir,unlink } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import { JSDOM } from 'jsdom'
await mkdir('work',{recursive:true})
const path='work/highlight-test-'+randomUUID()+'.mjs'
await build({stdin:{
  contents:"export * from './src/lib/content-render.ts';export {enhanceArticle} from './src/lib/article-interactions.ts'",
  resolveDir:process.cwd()
},bundle:true,packages:'external',platform:'node',format:'esm',outfile:path})
const {highlightCode,renderArticleDocument,enhanceArticle}=await import(pathToFileURL(process.cwd()+'/'+path));await unlink(path)

test('rendering fenced code preserves literal replacement tokens and surrounding paragraphs',async t=>{
 const code="echo $$ $& $` $'"
 const {html}=await renderArticleDocument(['before','~~~text',code,'~~~','after','~~~text',code,'~~~'].join('\n'))
 const dom=new JSDOM(html);t.after(()=>dom.window.close())
 const text=selector=>[...dom.window.document.querySelectorAll(selector)].map(n=>n.textContent.trim())
 assert.deepEqual(text('pre code'),[code,code])
 assert.deepEqual(text('p'),['before','after'])
})

test('headings keep distinct anchors and readable labels despite collisions, links or a trailing hash',async t=>{
 const labels=['Content','Comments','Article Comments','Introduction','Introduction','Introduction-1','C#','[Overview](#introduction)']
 const {html,headings}=await renderArticleDocument(labels.map(s=>'## '+s).join('\n\n'))
 const dom=new JSDOM('<main id="content">'+html+'</main><section id="comments"></section>');t.after(()=>dom.window.close())
 const doc=dom.window.document
 assert.equal(headings.length,labels.length)
 assert.equal(headings[1].slug,'article-comments')
 assert.equal(headings[4].slug,'introduction-1')
 assert.deepEqual(headings.map(h=>h.text),[...labels.slice(0,-1),'Overview'])
 headings.forEach(({slug},i)=>assert.equal(doc.getElementById(slug),doc.querySelectorAll('h2')[i],slug))
})

test('outline labels use the original formula once and include image alt text',async t=>{
 const {html,headings}=await renderArticleDocument('## 时间复杂度 $O(n^2)$\n\n## ![Flow chart](./flow.png)\n\n## ![](/photo.png)\n\nText[^1]\n\n[^1]: Note')
 const dom=new JSDOM(html);t.after(()=>dom.window.close())
 const doc=dom.window.document
 assert.ok(doc.querySelector('h2 .katex'))
 assert.deepEqual(headings.map(h=>h.text),['时间复杂度 O(n^2)','Flow chart'])
 for(const h of headings)assert.equal(doc.getElementById(h.slug)?.tagName,'H2')
 assert.ok(doc.getElementById('footnote-label'))
})

test('shorter or different fences inside examples do not enable or disable theme markup',async t=>{
 for(const [outer,inner,eol] of [['~~~~','~~~','\n'],['````','```','\n'],['~~~','```','\r\n'],['```','~~~','\r\n']]){
   const code=[inner+'js',':::tip','hello',':::','<Collapse title="Demo">','</Collapse>'].join('\n')
   const source=[outer+'text',code,outer,'',':::note Test','Outside',':::'].join('\n')
   const {html}=await renderArticleDocument(source.replaceAll('\n',eol))
   const dom=new JSDOM(html);t.after(()=>dom.window.close())
   const doc=dom.window.document
   assert.equal(doc.querySelector('pre code').textContent.trimEnd(),code)
   assert.match(doc.querySelector('aside.theme-note')?.textContent||'',/Outside/)
 }
})

test('code copy briefly confirms success and restarts its timer without changing the code',async t=>{
 const dom=new JSDOM('<html lang="zh"><main><div class="article-code"><button data-copy-code></button><pre class="shiki"><code>print("Hello")</code></pre></div></main></html>')
 t.after(()=>dom.window.close());const root=dom.window.document.querySelector('main'),button=root.querySelector('button'),timers=new Map();let sequence=0,fail=false
 const savedNavigator=Object.getOwnPropertyDescriptor(globalThis,'navigator'),savedTimeout=setTimeout,savedClear=clearTimeout
 t.after(()=>{if(savedNavigator)Object.defineProperty(globalThis,'navigator',savedNavigator);else delete globalThis.navigator;globalThis.setTimeout=savedTimeout;globalThis.clearTimeout=savedClear})
 Object.defineProperty(globalThis,'navigator',{configurable:true,value:{clipboard:{writeText:async text=>{assert.equal(text,'print("Hello")');if(fail)throw Error('Denied')}}}})
 globalThis.setTimeout=(fn,ms)=>{assert.equal(ms,1600);timers.set(++sequence,fn);return sequence};globalThis.clearTimeout=id=>timers.delete(id)
 await enhanceArticle(root)
 await button.onclick();assert.equal(button.textContent,'已复制');const previous=sequence
 await button.onclick();assert.equal(timers.has(previous),false);assert.equal(timers.size,1)
 timers.get(sequence)();assert.equal(button.textContent,'复制')
 fail=true;await button.onclick();assert.equal(button.textContent,'请选中后复制');assert.equal(timers.size,0)
 assert.equal(root.querySelector('code').textContent,'print("Hello")')
})

test('C++ aliases and recognizable legacy fences use VS Code dual palettes without altering code',async()=>{
 const source='#include <iostream>\n// A comment\nint main() { std::cout << "Hello"; return 0; }'
 for(const language of ['CPP','c++','cc','cxx','text']){
  const html=await highlightCode(source,language),dom=new JSDOM(html),pre=dom.window.document.querySelector('pre')
  assert.match(pre.className,/light-plus dark-plus/)
  assert.equal(pre.querySelector('code').textContent,source)
  assert.match(pre.getAttribute('style'),/--shiki-dark-bg:#1E1E1E/i)
  assert.ok(pre.querySelectorAll('span[style]').length>12)
  assert.match(html,/--shiki-dark:#569CD6/i,'Keywords use the classic blue')
  assert.match(html,/--shiki-dark:#6A9955/i,'Comments use the classic green')
  assert.match(html,/--shiki-dark:#CE9178/i,'Strings use the classic orange')
  dom.window.close()
 }
})

test('article and preview rendering retains safe code, mathematics and unknown-language fallback',async()=>{
 const {html}=await renderArticleDocument('```python\nprint("<script>unsafe()</script>")\n```\n\n$$x^2$$\n\n```unknown\nplain <b>text</b>\n```')
 const dom=new JSDOM(html),d=dom.window.document
 assert.equal(d.querySelector('script'),null)
 assert.ok(d.querySelector('.katex'))
 assert.equal(d.querySelectorAll('.article-code').length,2)
 assert.match(d.querySelectorAll('code')[1].textContent,/plain <b>text<\/b>/)
 dom.window.close()
})


test('popular language fences share the classic palettes and preserve the original source',async()=>{
 const samples={python:'def square(x):\n    return x * x # note',javascript:'const value = "hello"; // note',typescript:'const count: number = 42;',jsx:'const App = () => <button>Hi</button>;',tsx:'const App = (p: Props) => <b>{p.name}</b>;',java:'public class App { int count = 2; }',c:'int main(void) { return 0; }',csharp:'public class App { string name = "Hello"; }',php:'<?php echo "hello"; ?>',rust:'fn main() { let x = 42; }',go:'package main\nfunc main() { println("hi") }',kotlin:'fun main() { println("Hi") }',swift:'let name: String = "Hi"',powershell:'$name = "Hi"; Write-Host $name',bash:'echo "$HOME" # note',sql:'SELECT name FROM users WHERE id = 1;',html:'<div class="card">Hello</div>',css:'.card { color: red; }',json:'{"name": "Hello", "count": 1}',yaml:'name: Hello\ncount: 1',r:'square <- function(x) { x * x }',dockerfile:'FROM node:24\nRUN npm ci',toml:'name = "site"',diff:'-before\n+after',markdown:'# Heading\n**bold**',latex:'\\frac{1}{2}',xml:'<node id="1">text</node>'}
 for(const [language,source]of Object.entries(samples)){
  const html=await highlightCode(source,language),dom=new JSDOM(html),pre=dom.window.document.querySelector('pre')
  assert.equal(pre.querySelector('code').textContent,source,language)
  assert.match(pre.className,/light-plus dark-plus/,language)
  assert.equal(dom.window.document.querySelector('[data-code-language]').dataset.codeLanguage,language,language)
  assert.ok(pre.querySelectorAll('span[style]').length>1,language+' should receive token colors')
  dom.window.close()
 }
})
