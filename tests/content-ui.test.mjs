import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { JSDOM } from 'jsdom'
import ts from 'typescript'
import * as git from '../supabase/functions/_shared/git-content.ts'
import * as markdown from '../src/lib/article-markdown.ts'
import * as fields from '../src/lib/content-fields.ts'
import * as rules from '../supabase/functions/_shared/content-rules.ts'
import * as education from '../src/lib/profile-education.ts'
import * as friendsApi from '../src/lib/friends.ts'
import * as publishApi from '../src/lib/content-publish.ts'
import * as previewApi from '../src/lib/content-preview.ts'
import * as blog from '../src/lib/blog-presentation.ts'
const source=(await readFile('src/lib/content-editor.ts','utf8')).replaceAll('import.meta.env.PUBLIC_SUPABASE_URL',"'https://fixture.invalid'").replaceAll('import.meta.env.PUBLIC_SUPABASE_ANON_KEY',"'fixture-public'")
const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText
const controlsCode=ts.transpileModule(await readFile('src/lib/editor-controls.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText
const localModule={exports:{}}
Function('module','exports','require',ts.transpileModule(await readFile('src/lib/content-local.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(localModule,localModule.exports,()=>git)
const profile=await readFile('src/data/profile.json','utf8'),academic=await readFile('src/data/academic.json','utf8'),friends=await readFile('public/links.json','utf8')
const markup='<content-editor><p data-message></p><p data-gate></p><div data-shell hidden><nav>'+[['profile','首页与关于'],['blog','博客'],['academic','学术与项目'],['friend','友链'],['media','图片']].map(([k,n])=>'<button data-kind="'+k+'">'+n+'</button>').join('')+'</nav><div data-category-tools hidden><button data-back-blog>博客目录</button><span data-category-name></span><button data-create>新建文章</button><button data-create-collection>新建合集</button></div><button data-refresh>刷新</button><button data-recover>恢复本地副本</button><button data-export>导出</button><button data-import-trigger>从文件恢复</button><input data-import type=file><div class="cms-utilities"><details><summary>备份与恢复</summary></details><div data-search-box><button data-search-toggle>查找内容</button><input data-search><button data-search-clear>清空查找</button></div></div><div class="cms-workspace"><aside class="cms-sidebar"><div data-list></div></aside><div data-editor></div></div><footer class="cms-publish-bar"><span data-save></span><button data-review>发布</button><div data-submission></div></footer></div><dialog><form method=dialog><button>关闭</button></form><div data-dialog></div></dialog></content-editor>'

const tick=async()=>{for(let i=0;i<15;i++)await Promise.resolve();await new Promise(setImmediate)}
async function setup(t,{role='owner',published=null,saved=new Map(),locks,initialStatus='live',saveHook=async()=>{}}={}){
 const dom=new JSDOM(markup,{url:'https://fixture.invalid/admin',runScripts:'outside-only'}),w=dom.window;t.after(()=>w.close())
 w.structuredClone=structuredClone;w.URL.createObjectURL=()=> 'blob:fixture';w.URL.revokeObjectURL=()=>{}
 if(locks)Object.defineProperty(w.navigator,'locks',{value:locks})
 w.HTMLDialogElement.prototype.showModal=function(){this.open=true};w.HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new w.Event('close'))}
 const files=new Map([[git.PROFILE,profile],[git.ACADEMIC,academic],[git.LINKS,friends]].map(([path,content])=>[path,{path,content,sha:'a'.repeat(40),encoding:'utf-8'}]))
 const calls=[];let override
 class MemoryStore{static async open(){return new MemoryStore()}async save(s){await saveHook(s);saved.set(s.id,structuredClone(s))}async list(){return [...saved.values()].filter(s=>s.owner==='owner').map(s=>structuredClone(s))}async remove(id){saved.delete(id)}async removeIfUnchanged(s){if(JSON.stringify(saved.get(s.id))!==JSON.stringify(s))return false;saved.delete(s.id);return true}close(){}}
 const client={auth:{getSession:async()=>({data:{session:role==='guest'?null:{user:{id:role},access_token:'fixture'}}})}}
 w.fetch=async(url,options)=>{
   const input=options.method==='HEAD'?{action:'image-head',url}:JSON.parse(options.body);calls.push(structuredClone(input))
   if(role!=='owner')return {ok:false,status:403,json:async()=>({error:'Owner access required'})}
   if(override){const value=await override(input);if(value)return value}
   let result
   if(input.action==='image-head')return {ok:true,headers:{get:()=> 'image/webp'}}
   if(input.action==='list')result={owner:'owner',localKey:'fixture',repository:git.REPOSITORY,head:'b'.repeat(40),entries:[...files.values()].map(f=>({path:f.path,sha:f.sha,size:f.content.length,kind:git.pathKind(f.path),writable:true}))}
   else if(input.action==='read')result={head:'b'.repeat(40),files:input.paths.map(p=>files.get(p)||{path:p,sha:null,content:null})}
   else if(input.action==='publish'){result={state:'committed',commitSha:'c'.repeat(40),files:input.changes.map(c=>({path:c.path,sha:c.content===null?null:'d'.repeat(40)}))};for(const c of input.changes){if(c.content===null)files.delete(c.path);else files.set(c.path,{...c,sha:'d'.repeat(40)})}}
   else if(input.action==='status')result={state:initialStatus}
   else if(input.action==='references')result={references:[]}
   else throw Error('Unknown action '+input.action)
   return {ok:true,json:async()=>result}
 }
 const controls={}
 w.Function('exports','require',controlsCode)(controls,name=>name==='./content-fields'?fields:name.endsWith('/content-rules')?rules:git)
 w.require=name=>{
   if(name==='./editor-controls')return controls
   if(name==='./comment-auth')return {getCommentClient:()=>client,COMMENT_AUTH_EVENT:'auth-change'}
   if(name==='./article-markdown')return markdown
   if(name==='./article-interactions')return {enhanceArticle:async()=>{}}
   if(name==='./content-local')return {...localModule.exports,LocalContentStore:MemoryStore}
   if(name==='./content-fields')return fields
   if(name==='./profile-education')return education
   if(name==='./content-media')return {loadMediaIndex:async()=>published}
   if(name==='./content-publish')return publishApi
   if(name==='./content-preview')return previewApi
   if(name==='./friends')return friendsApi
   if(name==='./blog-presentation')return blog
   if(name==='./cms-image')return {encodeCMSImage:()=>{throw Error('Browser codec acceptance required')}}
   if(name.includes('_shared/git-content'))return git
   throw Error(name)
 };w.module={exports:{}};w.exports=w.module.exports;w.eval(code);w.module.exports.installContentEditor();await tick()
 const root=w.document.querySelector('content-editor'),find=text=>[...root.querySelectorAll('button')].find(b=>(b.textContent===text||b.textContent.startsWith(text+' ('))&&!b.closest('[hidden]')&&(!b.closest('dialog')||b.closest('dialog').open))
 const click=async text=>{const b=find(text);assert.ok(b,'button '+text);b.click();await tick()}
 const fill=(name,value)=>{const i=root.querySelector('[name="'+name+'"]');assert.ok(i,'input '+name);i.value=value;i.dispatchEvent(new w.Event('input',{bubbles:true}))}
 const open=async kind=>{await click(kind);await tick()}
 return {w,root,files,calls,saved,click,find,fill,open,override:fn=>override=fn,role:value=>{role=value;w.dispatchEvent(new w.Event('auth-change'))}}
}
test('editor search stays put at the backup summary and closes explicitly even with focus',async t=>{
 const {w,root,open}=await setup(t)
 await open('图片')
 const box=root.querySelector('[data-search-box]'),tools=box.parentElement,backup=tools.querySelector('details')
 const toggle=box.querySelector('[data-search-toggle]'),input=box.querySelector('input'),clear=box.querySelector('[data-search-clear]')
 const enter=pointerType=>box.dispatchEvent(Object.assign(new w.Event('pointerenter'),{pointerType}))
 const expanded=value=>{
   assert.equal(box.dataset.open,String(value))
   assert.equal(toggle.getAttribute('aria-expanded'),String(value))
 }
 enter('mouse');expanded(true)
 box.dispatchEvent(new w.Event('pointerleave'));expanded(true)
 tools.dispatchEvent(new w.Event('pointerleave'));expanded(false)
 enter('touch');expanded(false)
 toggle.click();assert.equal(w.document.activeElement,input)
 const summary=backup.querySelector('summary')
 summary.focus();expanded(true);summary.click();assert.ok(backup.open)
 tools.dispatchEvent(new w.Event('pointerleave'));expanded(true)
 summary.click();assert.ok(!backup.open)
 clear.focus();clear.click();expanded(false);assert.equal(w.document.activeElement,toggle)
 toggle.click();input.value='example';input.dispatchEvent(new w.Event('input'))
 clear.focus();clear.click();expanded(false);assert.equal(input.value,'')
 toggle.click();input.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Escape',bubbles:true}))
 expanded(false);assert.equal(w.document.activeElement,toggle)
 summary.click();assert.ok(backup.open)
 summary.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Escape',bubbles:true}))
 assert.equal(backup.open,false);assert.equal(w.document.activeElement,summary)
 summary.click();w.document.body.click();assert.equal(backup.open,false)
 toggle.click();input.value='private filter';summary.click()
 await open('友链');assert.equal(backup.open,false);assert.equal(input.value,'');expanded(false)
})
test('click particles skip header links, nested icons, mobile controls and the entire editor',async t=>{
 const layout=await readFile('src/layouts/BaseLayout.astro','utf8')
 const script=layout.split('<script>').find(s=>s.includes('function createParticle(')).split('</script>')[0]
 const js=ts.transpileModule(script,{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText
 for(const editor of [false,true]){
   const {window:w}=new JSDOM('<header-component><a><span>Blog</span></a><button><svg><path/></svg></button><button>Menu</button></header-component>'+(editor?'<content-editor></content-editor>':'<main></main>'),{runScripts:'outside-only'})
   t.after(()=>w.close())
   w.matchMedia=()=>({matches:false})
   w.setTimeout=(fn,delay)=>{if(delay<1000)fn()}
   w.eval(js);w.document.dispatchEvent(new w.Event('DOMContentLoaded'))
   const click=el=>el.dispatchEvent(new w.MouseEvent('click',{bubbles:true,detail:1}))
   for(const el of w.document.querySelectorAll('header-component *'))click(el)
   assert.equal(w.document.querySelector('.click-particle'),null)
   click(w.document.body)
   assert.equal(!!w.document.querySelector('.click-particle'),!editor)
 }
})
test('guest and normal account cannot load private editor content',async t=>{
 for(const role of ['guest','member']){const ui=await setup(t,{role});assert.equal(ui.root.querySelector('[data-shell]').hidden,true);assert.ok(!ui.calls.some(c=>c.action==='read'));assert.equal(ui.root.querySelector('[data-editor]').textContent,'')}
})
test('owner edits canonical profile locally without any publish or server draft writes',async t=>{
 const ui=await setup(t);await ui.open('首页与关于');ui.fill('zh.intro','Local only');await tick();assert.equal(JSON.parse(ui.files.get(git.PROFILE).content).zh.intro,JSON.parse(profile).zh.intro);assert.ok([...ui.saved.values()].some(s=>s.files.some(f=>f.content.includes('Local only'))));assert.ok(!ui.calls.some(c=>c.action==='publish'))
})
test('selected changes publish once, keep newer typing, and exclude another changed file',async t=>{
 const ui=await setup(t);await ui.open('首页与关于');ui.fill('zh.intro','First');await ui.open('学术与项目')
 const md=ui.root.querySelector('[aria-label="Markdown 正文"]');md.value='Unselected academic';md.dispatchEvent(new ui.w.Event('input',{bubbles:true}));await ui.open('首页与关于')
 let finish;ui.override(input=>input.action==='publish'?new Promise(r=>finish=r):null)
 ui.root.querySelector('[data-review]').click();await tick();const rows=[...ui.root.querySelectorAll('.cms-review-row')];const academicRow=rows.find(r=>r.textContent.includes(git.ACADEMIC));academicRow.querySelector('input').click()
 await ui.click('提交所选修改');ui.fill('zh.intro','Second');await tick();assert.equal(ui.calls.filter(c=>c.action==='publish').length,1);assert.deepEqual(ui.calls.find(c=>c.action==='publish').changes.map(c=>c.path),[git.PROFILE])
 finish({ok:true,json:async()=>({state:'committed',commitSha:'c'.repeat(40),files:[{path:git.PROFILE,sha:'d'.repeat(40)}]})});await tick()
 const latest=[...ui.saved.values()].at(-1);assert.ok(latest.files.find(f=>f.path===git.PROFILE).content.includes('Second'));assert.ok(latest.files.some(f=>f.path===git.ACADEMIC));assert.match(ui.root.querySelector('[data-submission]').textContent,/已发布上线/)
})
test('failed request retains edits and retries the exact idempotency key',async t=>{
 const ui=await setup(t);await ui.open('首页与关于');ui.fill('zh.intro','Keep me');let count=0
 ui.override(input=>input.action==='publish'&&count++===0?{ok:false,status:400,json:async()=>({error:'network interrupted'})}:null)
 ui.root.querySelector('[data-review]').click();await tick();await ui.click('提交所选修改');assert.match(ui.root.querySelector('[data-submission]').textContent,/失败/)
 await ui.click('安全重试同一提交');const calls=ui.calls.filter(c=>c.action==='publish');assert.equal(calls[0].requestId,calls[1].requestId);assert.deepEqual(calls[0].changes,calls[1].changes)
})
test('sign-out clears forms and a late request cannot reveal private editor content',async t=>{
 const ui=await setup(t);await ui.open('首页与关于');ui.fill('zh.intro','Private text');ui.role('guest');await tick();assert.equal(ui.root.querySelector('[data-shell]').hidden,true);assert.equal(ui.root.querySelector('[data-editor]').textContent,'');assert.ok(!ui.root.textContent.includes('Private text'))
})
test('repeated exports release the previous backup URL while keeping image previews and local drafts',async t=>{
 const ui=await setup(t),revoked=[];let next=0
 ui.w.URL.createObjectURL=()=>`blob:fixture-${++next}`;ui.w.URL.revokeObjectURL=url=>revoked.push(url)
 await ui.open('首页与关于');ui.fill('zh.intro','Private backup content')
 ui.root.edit('public/media/local.webp','aW1hZ2U=','base64');await tick()
 const image=await ui.root.imageUrl('/media/local.webp'),before=JSON.stringify([...ui.saved])
 await ui.click('导出');const first=ui.root.querySelector('.cms-download').href
 assert.notEqual(first,image);assert.deepEqual(revoked,[])
 ui.root.querySelector('dialog').close();await ui.click('导出')
 const current=ui.root.querySelector('.cms-download').href
 assert.notEqual(current,first);assert.deepEqual(revoked,[first])
 assert.equal(await ui.root.imageUrl('/media/local.webp'),image)
 assert.match(ui.root.querySelector('[aria-label="备份内容"]').value,/Private backup content/)
 assert.equal(JSON.stringify([...ui.saved]),before,'Export URL cleanup cannot change stored drafts')
 ui.role('guest');await tick()
 assert.deepEqual(new Set(revoked),new Set([first,image,current]),'Leaving the editor releases the remaining temporary URLs')
 assert.equal(JSON.stringify([...ui.saved]),before)
})

test('local recovery creates an independent tab copy and preserves the old one',async t=>{
 const saved=new Map(),a=await setup(t,{saved});await a.open('首页与关于');a.fill('zh.intro','Restore this');await tick();const first=[...saved.keys()][0]
 const b=await setup(t,{saved});await b.click('恢复本地副本');await b.click('恢复此副本');assert.equal(b.root.querySelector('[name="zh.intro"]').value,'Restore this');assert.ok(saved.has(first));assert.equal(saved.size,2)
})
test('Markdown toolbar uses the selection and previews math without scripts',async t=>{
 const ui=await setup(t);await ui.open('学术与项目');const area=ui.root.querySelector('[aria-label="Markdown 正文"]');area.value='hello';area.setSelectionRange(0,5);await ui.click('B');assert.equal(area.value,'**hello**')
 area.value='$$\nx^2\n$$\n\n<script>bad()</script>';area.dispatchEvent(new ui.w.Event('input',{bubbles:true}));await new Promise(r=>setTimeout(r,210));assert.ok(ui.root.querySelector('.cms-md-preview .katex'));assert.equal(ui.root.querySelector('.cms-md-preview script'),null)
})

test('writing mode has an explicit initial selection and follows preview/edit controls',async t=>{
 const ui=await setup(t);await ui.open('学术与项目')
 const compose=ui.root.querySelector('.content-compose'),tabs=compose.querySelector('.cms-preview-tabs')
 assert.equal(tabs.querySelector('[aria-pressed=true]').dataset.mode,'split')
 tabs.querySelector('[data-mode=preview]').click();await tick()
 assert.equal(compose.dataset.mode,'preview');assert.equal(tabs.querySelectorAll('[aria-pressed=true]').length,1)
 ui.w.innerWidth=430;await ui.open('首页与关于')
 assert.equal(ui.root.querySelector('.content-compose').dataset.mode,'edit')
 assert.equal(ui.root.querySelector('.cms-preview-tabs [aria-pressed=true]').dataset.mode,'edit')
})

test('academic title and order update without collapsing an open item or losing its fields',async t=>{
 const ui=await setup(t);await ui.open('学术与项目')
 const section=ui.root.querySelector('.cms-array')
 const rows=()=>[...section.querySelectorAll(':scope > div > details')]
 const first=rows()[0],second=rows()[1];first.open=second.open=true
 first.dispatchEvent(new ui.w.Event('toggle'));second.dispatchEvent(new ui.w.Event('toggle'))
 ui.fill('zh.interests.1.title','Isolated interest')
 assert.match(second.querySelector('summary').textContent,/Isolated interest/)
 assert.equal(first.querySelector('[aria-label="上移"]').disabled,true)
 second.querySelector('[aria-label="上移"]').click();await tick()
 assert.match(rows()[0].querySelector('summary').textContent,/1\. Isolated interest/)
 assert.equal(rows()[0].open,true);assert.equal(rows()[1].open,true)
 assert.equal(ui.w.document.activeElement,rows()[0].querySelector('summary'))
 assert.equal(rows().at(-1).querySelector('[aria-label="下移"]').disabled,true)
 assert.equal(JSON.parse([...ui.saved.values()].at(-1).files[0].content).zh.interests[0].title,'Isolated interest')
 assert.ok(!ui.calls.some(c=>c.action==='publish'))
})

test('image refresh reflects GitHub additions and deletions while retaining local images',async t=>{
 const ui=await setup(t),old='public/media/old.webp',fresh='public/media/fresh.webp'
 ui.files.set(old,{path:old,content:'b2xk',encoding:'base64',sha:'a'.repeat(40)})
 await ui.click('刷新');await ui.open('图片')
 assert.ok(ui.root.querySelector('[data-editor]').textContent.includes(old))
 ui.root.edit('public/media/local.webp','bG9jYWw=','base64');await tick()
 ui.files.delete(old);ui.files.set(fresh,{path:fresh,content:'bmV3',encoding:'base64',sha:'b'.repeat(40)})
 await ui.click('刷新')
 const text=ui.root.querySelector('[data-editor]').textContent
 assert.ok(text.includes(fresh));assert.ok(text.includes('public/media/local.webp'));assert.ok(!text.includes(old))
 const search=ui.root.querySelector('[data-search]');search.value='no-matching-image';search.dispatchEvent(new ui.w.Event('input'));await tick()
 assert.match(ui.root.querySelector('.cms-media-grid').textContent,/没有匹配的图片/)
 assert.ok([...ui.saved.values()].some(s=>s.files.some(f=>f.path==='public/media/local.webp')))
})

test('blog folders contain articles and collections and creation is local with no language selector',async t=>{
 const ui=await setup(t);await ui.click('博客')
 assert.equal(ui.root.querySelectorAll('.cms-folder').length,3)
 ui.root.querySelectorAll('.cms-folder')[1].click();await tick();await ui.click('新建文章')
 assert.equal(ui.root.querySelector('dialog select'),null)
 const input=ui.root.querySelector('dialog input');input.value='nested-test';await ui.click('建立本地副本')
 assert.ok([...ui.saved.values()].some(s=>s.files.some(f=>f.path==='src/content/blogs/tech/nested-test/index.md')))
 await ui.click('编辑英文版')
 assert.ok(![...ui.saved.values()].some(s=>s.files.some(f=>f.path.endsWith('index-en.md'))))
 ui.fill('title','English draft');await tick()
 assert.ok([...ui.saved.values()].some(s=>s.files.some(f=>f.path==='src/content/blogs/tech/nested-test/index-en.md')))
 await ui.click('新建合集');ui.root.querySelector('dialog input').value='reading-list';await ui.click('建立本地副本')
 assert.ok([...ui.saved.values()].some(s=>s.files.some(f=>f.path==='src/content/collection/tech/reading-list/index.md')))
 const search=ui.root.querySelector('[data-search]');search.value='reading-list';search.dispatchEvent(new ui.w.Event('input'))
 assert.equal(ui.root.querySelectorAll('[data-list] button').length,1)
 assert.ok(!ui.calls.some(c=>c.action==='publish'))
})

test('collection picker selects, reorders and removes membership without deleting articles',async t=>{
 const ui=await setup(t);await ui.click('博客');ui.root.querySelectorAll('.cms-folder')[1].click();await tick()
 for(const name of ['first','second']){await ui.click('新建文章');ui.root.querySelector('dialog input').value=name;await ui.click('建立本地副本');ui.fill('title',name)}
 await ui.click('新建合集');ui.root.querySelector('dialog input').value='series';await ui.click('建立本地副本')
 const picker=ui.root.querySelector('.cms-collection-picker');for(let i=0;i<2;i++){picker.querySelectorAll('label')[i].querySelector('input').click();await tick()}
 const before=picker.querySelectorAll('ol li')[1].querySelector('span').textContent;picker.querySelectorAll('ol li')[1].querySelector('button').click();await tick();assert.equal(picker.querySelectorAll('ol li')[0].querySelector('span').textContent,before)
 picker.querySelector('ol li').querySelectorAll('button')[2].click();await tick()
 const files=[...ui.saved.values()].at(-1).files;assert.equal(files.filter(f=>git.pathKind(f.path)==='post').length,2);assert.equal(git.readArticle(files.find(f=>git.pathKind(f.path)==='collection').content).data.bloglist.length,1)
 assert.ok(!ui.calls.some(c=>c.action==='publish'))
})

async function createPreviewDocument(ui,name,kind='post'){
 if(ui.root.querySelector('[data-category-tools]').hidden){await ui.click('博客');ui.root.querySelectorAll('.cms-folder')[1].click();await tick()}
 await ui.click(kind==='collection'?'新建合集':'新建文章')
 ui.root.querySelector('dialog input').value=name;await ui.click('建立本地副本')
 return ui.root.querySelector('[data-editor] iframe')
}
test('default collection titles remain strings even for YAML scalars',async t=>{
 const ui=await setup(t)
 for(const name of ['2026','001','true','null','lab-notes']){
   await createPreviewDocument(ui,name,'collection')
   const file=ui.root.space.files.find(f=>f.path.endsWith('/'+name+'/index.md'))
   assert.equal(ui.root.querySelector('[name="title"]').value,name)
   assert.equal(git.readArticle(file.content).data.title,name)
   assert.equal(publishApi.publicationIssue(file,false),undefined)
 }
 assert.ok(!ui.calls.some(c=>c.action==='publish'))
})

test('an empty title keeps the file identifiable in the editor and review without changing the draft',async t=>{
 for(const kind of ['collection','post']){
   const ui=await setup(t)
   await createPreviewDocument(ui,'lab-notes',kind)
   ui.fill('title','');await tick()
   assert.equal(ui.root.querySelector('.cms-editor-head h2').textContent,'tech/lab-notes · ZH')
   await ui.root.review()
   assert.match(ui.root.querySelector('.cms-review-row').textContent,/新增 · tech\/lab-notes · ZH/)
   await ui.click('提交所选修改')
   assert.match(ui.root.querySelector('.cms-review-issue').textContent,/tech\/lab-notes · ZH · 请填写标题/)
   await ui.click('返回修改')
   assert.equal(ui.w.document.activeElement.name,'title')
   assert.equal(ui.w.document.activeElement.value,'')
   assert.ok(!ui.calls.some(c=>c.action==='publish'))
 }
})

test('discarded or deleted posts cannot reappear as pending deletions on refresh',async t=>{
 for(const discard of [true,false]){
   const ui=await setup(t)
   await createPreviewDocument(ui,'removed-post')
   const path=ui.root.current
   assert.ok(path.includes('removed-post'))
   ui.root.confirm=async()=>true
   if(discard)await ui.click('放弃本地修改')
   else{
     const publish=async()=>{ui.root.querySelector('[data-review]').click();await tick();await ui.click('提交所选修改')}
     await publish();assert.ok(ui.files.has(path))
     await ui.click('删除文件')
     assert.equal(ui.find('编辑原文件'),undefined)
     assert.equal(ui.find('编辑英文版'),undefined)
     await publish();assert.ok(!ui.files.has(path))
   }
   assert.equal(ui.root.current,'')
   await ui.click('刷新')
   assert.doesNotMatch(ui.root.querySelector('[data-editor]').textContent,/removed-post|等待删除/)
 }
})
const previewTick=async()=>{await new Promise(r=>setTimeout(r,220));await tick()}
function observePreview(ui,frame){
 assert.ok(frame,'article preview is immediately available in the editor')
 const messages=[],peer=frame.contentWindow
 peer.postMessage=(payload,origin)=>messages.push({payload:structuredClone(payload),origin})
 const signal=(type,options={})=>ui.w.dispatchEvent(new ui.w.MessageEvent('message',{data:{type},origin:ui.w.location.origin,source:peer,...options}))
 return {messages,signal,latest:()=>messages.at(-1)?.payload}
}

test('new article shows a private whole-article preview and accepts only its own frame handshake',async t=>{
 const ui=await setup(t),frame=await createPreviewDocument(ui,'whole-article'),preview=observePreview(ui,frame)
 assert.equal(frame.getAttribute('src'),'/admin/preview/')
 assert.equal(frame.title,'当前文章整体预览')
 assert.equal(frame.style.visibility,'hidden')
 preview.signal('cyril-preview-ready',{origin:'https://other.invalid'});preview.signal('cyril-preview-ready',{source:ui.w});await tick()
 assert.equal(preview.messages.length,0)
 preview.signal('cyril-preview-ready');await tick()
 assert.equal(preview.latest().kind,'post');assert.equal(preview.latest().compact,true)
 assert.equal(preview.latest().url,'https://cyril-fan.top/blog/tech/whole-article')
 assert.equal(preview.messages.at(-1).origin,ui.w.location.origin)
 assert.equal(preview.latest().data.title,ui.root.querySelector('[name="title"]').value)
 const status=frame.parentElement.querySelector('[role="status"]')
 preview.signal('cyril-preview-rendered',{source:ui.w});assert.equal(status.hidden,false);assert.equal(frame.style.visibility,'hidden')
 preview.signal('cyril-preview-rendered');assert.equal(status.hidden,true);assert.equal(frame.style.visibility,'visible')
 ui.fill('title','Retain my draft');const area=ui.root.querySelector('[aria-label="Markdown 正文"]');area.value='Unpublished text stays local';area.dispatchEvent(new ui.w.Event('input',{bubbles:true}));await tick()
 const savedBeforeError=JSON.stringify([...ui.saved.values()])
 preview.signal('cyril-preview-error',{origin:'https://other.invalid'});preview.signal('cyril-preview-error',{source:ui.w});assert.equal(status.hidden,true)
 preview.signal('cyril-preview-error');assert.equal(status.hidden,false);assert.match(status.textContent,/文章暂时无法渲染，编辑内容已保留/)
 assert.equal(ui.root.querySelector('[name="title"]').value,'Retain my draft');assert.equal(area.value,'Unpublished text stays local');assert.equal(JSON.stringify([...ui.saved.values()]),savedBeforeError)
 assert.ok(!ui.files.has('src/content/blogs/tech/whole-article/index.md'))
 assert.ok(!ui.calls.some(c=>c.action==='publish'))
})

test('whole-article preview tracks current metadata, body, theme and English fallback without publishing',async t=>{
 const ui=await setup(t),frame=await createPreviewDocument(ui,'live-edit'),preview=observePreview(ui,frame)
 preview.signal('cyril-preview-ready');await tick()
 ui.fill('title','Current title');ui.fill('description','Current description');ui.fill('tags','C++, Deep Learning, c++');ui.fill('publishDate','2026-02-03');ui.fill('updatedDate','2026-04-05')
 const area=ui.root.querySelector('[aria-label="Markdown 正文"]');area.value='## Local heading\n\nCurrent article body with $x^2$.';area.dispatchEvent(new ui.w.Event('input',{bubbles:true}))
 ui.w.document.documentElement.classList.add('dark');await previewTick()
 const sent=preview.latest();assert.equal(sent.data.title,'Current title');assert.equal(sent.data.description,'Current description');assert.deepEqual(sent.data.tags,['c++','deep learning'])
 assert.equal(sent.data.publishDate,'2026-02-03');assert.equal(sent.data.updatedDate,'2026-04-05');assert.equal(sent.body,area.value);assert.equal(sent.dark,true)
 const language=frame.parentElement.querySelector('select');language.value='en';language.dispatchEvent(new ui.w.Event('change'))
 assert.equal(frame.getAttribute('src'),'/en/admin/preview/')
 const english=observePreview(ui,frame);english.signal('cyril-preview-ready');await tick()
 assert.equal(english.latest().en,true);assert.equal(english.latest().fallback,true);assert.equal(english.latest().data.title,'Current title')
 assert.equal(english.latest().url,'https://cyril-fan.top/en/blog/tech/live-edit')
 assert.ok(!ui.calls.some(c=>c.action==='publish'))
})

test('clearing an existing cover and optional article fields removes their YAML keys and preserves unrelated content',async t=>{
 const ui=await setup(t),path='src/content/blogs/tech/cover-clear/index.md'
 const original='---\ntitle: Original title\ndescription: Original description\npublishDate: 2026-02-03\nupdatedDate: 2026-03-04\ncategory: tech\ntags: [cpp]\nheroImage:\n  src: /avatar/avatar.png\n  alt: Preview image\n  width: 800\nsource: https://example.com/source\npixivLink: "12345"\ncustomField: Preserve this\ncomment: true\n---\n## Original body\n\nKeep this text.\n'
 ui.files.set(path,{path,sha:'a'.repeat(40),content:original,encoding:'utf-8'});await ui.click('刷新');await ui.click('博客');ui.root.querySelectorAll('.cms-folder')[1].click();await tick();ui.root.querySelector('[data-list] button').click();await tick()
 ui.fill('title','Updated title');ui.fill('description','Updated description');await ui.click('清除');await tick()
 assert.equal(ui.root.querySelector('[name="heroImage.src"]').value,'')
 ui.fill('source','');ui.fill('updatedDate','');ui.fill('pixivLink','');await tick();await ui.click('编辑原文件')
 const edited=git.readArticle(ui.root.querySelector('.cms-source').value)
 for(const key of ['heroImage','source','updatedDate','pixivLink'])assert.equal(Object.hasOwn(edited.data,key),false,key+' is removed from YAML')
 assert.equal(edited.data.title,'Updated title');assert.equal(edited.data.description,'Updated description');assert.equal(edited.data.customField,'Preserve this');assert.equal(edited.data.publishDate,'2026-02-03');assert.deepEqual(edited.data.tags,['cpp']);assert.equal(edited.data.comment,true);assert.equal(edited.body,git.readArticle(original).body)
 assert.equal(ui.files.get(path).content,original);assert.ok(!ui.calls.some(c=>c.action==='publish'))
})

test('new collection preview reflects selected article order and removals as well as its own text',async t=>{
 const ui=await setup(t)
 for(const name of ['one','two']){await createPreviewDocument(ui,name);ui.fill('title','Article '+name)}
 const frame=await createPreviewDocument(ui,'reading-order','collection'),preview=observePreview(ui,frame)
 preview.signal('cyril-preview-ready');await tick();assert.equal(preview.latest().kind,'collection');assert.deepEqual(preview.latest().collectionPosts,[])
 const picker=ui.root.querySelector('.cms-collection-picker')
 for(let i=0;i<2;i++){picker.querySelectorAll('label')[i].querySelector('input').click();await tick()}
 picker.querySelectorAll('ol li')[1].querySelector('button').click();await tick()
 ui.fill('title','A useful collection');const area=ui.root.querySelector('[aria-label="Markdown 正文"]');area.value='Collection introduction';area.dispatchEvent(new ui.w.Event('input',{bubbles:true}));await previewTick()
 assert.equal(preview.latest().data.title,'A useful collection');assert.equal(preview.latest().body,'Collection introduction')
 assert.deepEqual(preview.latest().collectionPosts.map(p=>p.title),[...picker.querySelectorAll('ol li>span')].map(s=>s.textContent))
 assert.ok(preview.latest().collectionPosts.every(p=>p.href.startsWith('/blog/tech/')))
 picker.querySelector('ol li').querySelectorAll('button')[2].click();await previewTick();assert.equal(preview.latest().collectionPosts.length,1)
 assert.equal([...ui.saved.values()].at(-1).files.filter(f=>git.pathKind(f.path)==='post').length,2)
 assert.ok(!ui.calls.some(c=>c.action==='publish'))
})

test('Academic retains its section Markdown preview without offering the article-page preview',async t=>{
 const ui=await setup(t);await ui.open('学术与项目')
 assert.equal(ui.find('全屏文章预览'),undefined);assert.equal(ui.root.querySelector('[data-editor] iframe'),null)
 assert.ok(ui.root.querySelector('[aria-label="实时预览"]'))
 const area=ui.root.querySelector('[aria-label="Markdown 正文"]');area.value='## Research note';area.dispatchEvent(new ui.w.Event('input',{bubbles:true}));await previewTick()
 assert.match(ui.root.querySelector('[aria-label="实时预览"]').textContent,/Research note/)
})

test('closing full-screen preview stops its updates while inline preview stays live; switching sections stops the old frame',async t=>{
 const ui=await setup(t),inlineFrame=await createPreviewDocument(ui,'lifecycle'),inline=observePreview(ui,inlineFrame)
 inline.signal('cyril-preview-ready');await tick();await ui.click('全屏文章预览')
 const dialog=ui.root.querySelector('dialog'),fullFrame=dialog.querySelector('iframe'),full=observePreview(ui,fullFrame)
 full.signal('cyril-preview-ready');await tick();assert.equal(full.latest().compact,false)
 dialog.close();const fullCount=full.messages.length
 ui.fill('title','Edited after closing');full.signal('cyril-preview-ready');await previewTick()
 assert.equal(full.messages.length,fullCount);assert.equal(inline.latest().data.title,'Edited after closing')
 const inlineCount=inline.messages.length;await ui.open('友链');assert.equal(inlineFrame.isConnected,false)
 inline.signal('cyril-preview-ready');ui.w.document.documentElement.classList.toggle('dark');await previewTick();assert.equal(inline.messages.length,inlineCount)
 assert.ok(!ui.calls.some(c=>c.action==='publish'))
})

test('sign-out and editor removal tear down both article preview channels and private frame contents',async t=>{
 for(const teardown of ['sign-out','remove']){
  const ui=await setup(t),frame=await createPreviewDocument(ui,'private-preview'),inline=observePreview(ui,frame)
  ui.fill('title','Private working title');inline.signal('cyril-preview-ready');await tick();await ui.click('全屏文章预览')
  const fullFrame=ui.root.querySelector('dialog iframe'),full=observePreview(ui,fullFrame);full.signal('cyril-preview-ready');await tick()
  const inlineCount=inline.messages.length,fullCount=full.messages.length
  if(teardown==='sign-out'){ui.role('guest');await tick()}else ui.root.remove()
  assert.equal(ui.root.querySelectorAll('iframe').length,0);assert.ok(!ui.root.textContent.includes('Private working title'))
  inline.signal('cyril-preview-ready');full.signal('cyril-preview-ready');ui.w.document.documentElement.classList.toggle('dark');await previewTick()
  assert.equal(inline.messages.length,inlineCount);assert.equal(full.messages.length,fullCount)
 }
})

const testLocks=()=>{const held=new Set();return {held,async request(name,options,fn){if(typeof options==='function'){held.add(name);try{return await options({name})}finally{held.delete(name)}}return fn(held.has(name)?null:{name})}}}
const oldJob=id=>({id,owner:'owner',repository:git.REPOSITORY,updated:'2026-01-01T00:00:00Z',files:[],submission:{requestId:id,commitSha:'c'.repeat(40),state:'committed',changes:[],revisions:{}}})
test('entering editor reconciles confirmed deployment and refreshes restore list without restoring copies',async t=>{
 const saved=new Map([['original',oldJob('original')],['restored',oldJob('restored')]]),ui=await setup(t,{saved,locks:testLocks()});await tick()
 assert.equal(saved.size,0);assert.match(ui.root.querySelector('[data-message]').textContent,/已清理 2/);await ui.click('恢复本地副本');assert.match(ui.root.querySelector('[data-dialog]').textContent,/没有其它/)
})
test('build-in-progress and active tab jobs remain recoverable on entry',async t=>{
 const saved=new Map([['building',oldJob('building')]]),locks=testLocks();locks.held.add(localModule.exports.workspaceLock('owner','building'))
 const ui=await setup(t,{saved,locks});assert.equal(saved.size,1);assert.ok(!ui.calls.some(c=>c.action==='status'))
 locks.held.clear();const other=await setup(t,{saved,locks,initialStatus:'committed'});assert.equal(saved.size,1);assert.ok(other.calls.some(c=>c.action==='status'))
})



test('discard deletes the current local file and removes an empty stored workspace',async t=>{
 const ui=await setup(t);await ui.open('首页与关于');ui.fill('zh.intro','Discard test');await tick()
 assert.equal(ui.saved.size,1)
 await ui.click('放弃本地修改');await ui.click('确认');await tick()
 assert.equal(ui.saved.size,0)
 assert.equal(ui.root.querySelector('[name="zh.intro"]').value,JSON.parse(profile).zh.intro)
 assert.ok(!ui.calls.some(c=>c.action==='publish'))
})

test('signing out while local storage opens keeps the editor closed',async t=>{
 const ui=await setup(t),Store=ui.root.store.constructor
 let finish
 Store.open=()=>new Promise(resolve=>finish=resolve)
 ui.role('guest');await tick()
 ui.role('owner');await tick()
 ui.role('guest');await tick()
 finish(new Store());await tick()
 assert.equal(ui.root.querySelector('[data-shell]').hidden,true)
 assert.equal(ui.root.querySelector('[data-gate]').hidden,false)
 assert.equal(ui.root.store,undefined)
 assert.equal(ui.root.space,undefined)
})

test('discard cannot remove text typed while re-reading the GitHub original',async t=>{
 const ui=await setup(t)
 ui.fill('zh.intro','Old value')
 ui.root.remote.delete(git.PROFILE)
 let finish
 ui.override(input=>input.action==='read'?new Promise(resolve=>finish=resolve):null)
 await ui.click('放弃本地修改');await ui.click('确认')
 ui.fill('zh.intro','A newer edit')
 finish({ok:true,json:async()=>({files:[ui.files.get(git.PROFILE)]})})
 await tick()
 assert.match(ui.root.file(git.PROFILE).content,/A newer edit/)
 assert.match(ui.saved.get(ui.root.space.id).files[0].content,/A newer edit/)
 assert.equal(ui.root.querySelector('[name="zh.intro"]').value,'A newer edit')
})

test('discard automatically collects attached new uploads but keeps unrelated library uploads',async t=>{
 const ui=await setup(t),attached='public/media/attached.webp',unrelated='public/media/unrelated.webp'
 ui.root.edit(attached,'aW1hZ2U=','base64');ui.root.edit(unrelated,'aW1hZ2U=','base64')
 ui.fill('photo','/media/attached.webp');await tick()
 assert.ok(ui.root.space.files.find(f=>f.path===attached).mediaOwners.includes(git.PROFILE))
 await ui.click('放弃本地修改');await ui.click('确认');await tick()
 assert.deepEqual([...ui.saved.values()][0].files.map(f=>f.path),[unrelated])
 assert.match(ui.root.querySelector('[data-message]').textContent,/自动清理 1 张/)
 assert.ok(!ui.calls.some(c=>c.action==='publish'))
})

test('discard leaves another tab copy and shared images intact',async t=>{
 const saved=new Map(),a=await setup(t,{saved}),image='public/media/shared.webp'
 a.root.edit(image,'aW1hZ2U=','base64');a.fill('photo','/media/shared.webp');await tick()
 const b=await setup(t,{saved});await b.click('恢复本地副本');await b.click('恢复此副本');await b.open('首页与关于')
 const before=structuredClone(a.root.space)
 await b.click('放弃本地修改');await b.click('确认');await tick()
 assert.equal(b.root.space.files.length,0);assert.deepEqual(saved.get(a.root.space.id),before)
 assert.equal(a.root.querySelector('[name="photo"]').value,'/media/shared.webp')
})

test('typing during the asynchronous reference check cannot be erased by discard',async t=>{
 const ui=await setup(t);ui.fill('zh.intro','First');await tick();let release
 ui.root.store.list=()=>new Promise(resolve=>release=resolve)
 await ui.click('放弃本地修改');ui.find('确认').click();await tick()
 ui.fill('zh.intro','New typing');release([]);await tick()
 assert.ok(ui.root.space.files[0].content.includes('New typing'));assert.match(ui.root.querySelector('[data-message]').textContent,/刚刚发生变化/)
})

test('failed local deletion never reports successful automatic cleanup',async t=>{
 const ui=await setup(t);ui.fill('zh.intro','Preserved on disk');await tick()
 ui.root.store.remove=async()=>{throw Error('IndexedDB unavailable')}
 await ui.click('放弃本地修改');await ui.click('确认');await tick()
 assert.equal(ui.saved.size,1);assert.match(ui.root.querySelector('[data-message]').textContent,/存储已满或不可用/)
 assert.equal(ui.root.querySelector('[data-message]').textContent.includes('自动清理'),false)
})

const recoverFixture=()=>({...oldJob('private-source'),submission:undefined,files:[{path:git.PROFILE,baseSha:'a'.repeat(40),baseText:profile,content:JSON.stringify({...JSON.parse(profile),email:'private@example.invalid'}),encoding:'utf-8',revision:1}]})
test('restore and import stop on either failed save and preserve the active editor and source copy',async t=>{
 for(const method of ['restore','import'])for(const phase of ['current','candidate']){
  const source=recoverFixture(),saved=new Map([[source.id,structuredClone(source)]]),ui=await setup(t,{saved})
  ui.fill('zh.intro','Keep current typing');await tick();const active=ui.root.space,save=ui.root.store.save.bind(ui.root.store)
  ui.root.store.save=async s=>{if(phase==='current'||s.id!==active.id)throw Error('Quota exceeded');await save(s)}
  ui.root.confirm=async()=>true
  if(method==='restore'){await ui.click('恢复本地副本');await ui.click('恢复此副本')}
  else await ui.root.importLocal({size:200,text:async()=>JSON.stringify({version:2,repository:git.REPOSITORY,workspace:source})})
  assert.equal(ui.root.space,active);assert.equal(ui.root.querySelector('[name="zh.intro"]').value,'Keep current typing')
  assert.deepEqual(saved.get(source.id),source);assert.match(ui.root.querySelector('[data-message]').textContent,/失败|存储/)
  assert.ok(!ui.root.querySelector('[data-message]').textContent.includes('已导入'));assert.ok(!ui.calls.some(c=>c.action==='publish'))
 }
})
test('typing while the recovered candidate is saved cancels the switch without losing either copy',async t=>{
 const ui=await setup(t);ui.fill('zh.intro','Before');await tick();const active=ui.root.space,save=ui.root.store.save.bind(ui.root.store);let finish
 ui.root.store.save=async s=>{if(s.id!==active.id)await new Promise(r=>finish=r);await save(s)}
 const switching=ui.root.switchLocalCopy(recoverFixture());await tick();ui.fill('zh.intro','Typed during save');finish();assert.equal(await switching,false);await tick()
 assert.equal(ui.root.space,active);assert.equal(ui.root.querySelector('[name="zh.intro"]').value,'Typed during save')
 assert.equal(ui.saved.size,2);assert.ok(ui.saved.get(active.id).files[0].content.includes('Typed during save'))
})

test('a restored edited copy shows its saved-local status instead of Matches GitHub',async t=>{
 const ui=await setup(t)
 assert.equal(await ui.root.switchLocalCopy(recoverFixture()),true)
 assert.match(ui.root.querySelector('[data-save]').textContent,/本地已暂存/)
 assert.equal(ui.root.querySelector('[data-review]').disabled,false)
})
test('published fingerprinted media uses the exact public blob; unpublished media falls back to GitHub',async t=>{
 const ui=await setup(t),path='public/media/image-'+ 'e'.repeat(20)+'.webp',url=git.publicImage(path)
 ui.files.set(path,{path,content:'aW1hZ2U=',sha:'e'.repeat(40),encoding:'base64'});await ui.root.refresh()
 let start=ui.calls.length
 assert.equal(await ui.root.imageUrl(url),url)
 assert.deepEqual(ui.calls.slice(start).map(c=>c.action),['image-head'])
 ui.override(input=>input.action==='image-head'?{ok:false,status:404,headers:{get:()=> 'text/html'}}:null)
 start=ui.calls.length;assert.equal(await ui.root.imageUrl(url),'blob:fixture')
 assert.deepEqual(ui.calls.slice(start).map(c=>c.action),['image-head','read'])
 ui.root.edit(path,null);start=ui.calls.length
 await assert.rejects(ui.root.imageUrl(url));assert.equal(ui.calls.length,start)
})

test('deletion staged during a public preview check cannot resurrect or fetch the image',async t=>{
 const ui=await setup(t),path='public/media/image-'+ 'e'.repeat(20)+'.webp'
 ui.files.set(path,{path,content:'aW1hZ2U=',sha:'e'.repeat(40),encoding:'base64'});await ui.root.refresh()
 let finish;ui.override(input=>input.action==='image-head'?new Promise(resolve=>finish=resolve):null)
 const pending=ui.root.imageUrl(git.publicImage(path));await tick();ui.root.edit(path,null)
 finish({ok:true,headers:{get:()=> 'image/webp'}})
 await assert.rejects(pending);assert.ok(!ui.calls.some(c=>c.action==='read'&&c.paths.includes(path)))
})

test('a slow image cannot delay other media cards or their controls',async t=>{
 const ui=await setup(t),paths=['slow','small','another','last'].map(name=>'public/media/'+name+'.webp')
 for(const path of paths)ui.files.set(path,{path,content:'aW1hZ2U=',sha:'e'.repeat(40),encoding:'base64'})
 await ui.root.refresh();let finish
 ui.override(input=>input.action==='read'&&input.paths[0]===paths[0]?new Promise(resolve=>finish=resolve):null)
 await ui.open('图片')
 const cards=[...ui.root.querySelectorAll('.cms-media-card')]
 assert.equal(cards.length,4);assert.equal(cards[0].querySelectorAll('button').length,3)
 assert.equal(cards[0].querySelector('img').getAttribute('src'),null)
 for(const card of cards.slice(1))assert.equal(card.querySelector('img').getAttribute('src'),'blob:fixture')
 finish({ok:false,status:503,json:async()=>({error:'isolated image unavailable'})});await tick()
 assert.equal(cards[0].querySelector('img').hidden,true)
 assert.match(cards[0].textContent,/暂时无法预览/)
 assert.ok(cards[0].querySelectorAll('button')[1].disabled===false)
 assert.ok(!ui.calls.some(c=>c.action==='publish'))
})

test('staged deletion and missing image blobs stop preview requests instead of recursing',async t=>{
 const ui=await setup(t),path='public/media/deleted.webp';ui.files.set(path,{path,content:'aW1hZ2U=',sha:'e'.repeat(40),encoding:'base64'});await ui.root.refresh()
 ui.root.edit(path,null);await tick();const before=ui.calls.length
 await assert.rejects(ui.root.imageUrl('/media/deleted.webp'));await assert.rejects(ui.root.imageUrl('/media/deleted.webp'))
 assert.equal(ui.calls.length,before)
 ui.root.space.files=[];ui.files.delete(path);ui.root.remote.delete(path)
 await assert.rejects(ui.root.imageUrl('/media/deleted.webp'));await assert.rejects(ui.root.imageUrl('/media/deleted.webp'))
 assert.equal(ui.calls.slice(before).filter(c=>c.action==='read').length,1)
})
test('a failed deployment check replaces the old phase and recovers without re-submitting',async t=>{
 const ui=await setup(t)
 ui.root.space.submission=oldJob('submitted').submission
 const submission=ui.root.querySelector('[data-submission]')
 const status=()=>submission.textContent+ui.root.querySelector('[data-message]').textContent
 ui.override(input=>input.action==='status'?{ok:true,json:async()=>({state:'committed',deploy:{status:'in_progress'}})}:null)
 await ui.root.checkStatus();assert.match(status(),/正在构建/)
 ui.override(()=>{throw Error('unreachable')})
 await ui.root.checkStatus();assert.match(status(),/暂时无法确认上线/);assert.doesNotMatch(status(),/正在构建/)
 assert.equal(ui.saved.get(ui.root.space.id).submission.phase,'unknown')
 ui.override(input=>input.action==='status'?{ok:true,json:async()=>({state:'committed',deploy:{status:'completed',conclusion:'success'}})}:null)
 await ui.root.checkStatus();assert.match(status(),/待确认上线/);assert.doesNotMatch(status(),/暂时无法确认|正在构建/)
 assert.ok(!ui.calls.some(c=>c.action==='publish'))
})

test('deployment checks resume when returning online and do not erase newer edits',async t=>{
 const ui=await setup(t,{initialStatus:'committed'});ui.fill('zh.intro','First');await tick();ui.root.space.submission=oldJob('submitted').submission
 await ui.root.checkStatus();ui.fill('zh.intro','After commit');await tick()
 ui.override(input=>input.action==='status'?{ok:true,json:async()=>({state:'live'})}:null)
 ui.w.dispatchEvent(new ui.w.Event('online'));await tick()
 assert.match(ui.root.querySelector('[data-submission]').textContent,/已发布上线/)
 assert.ok(ui.root.space.files[0].content.includes('After commit'));assert.ok(ui.saved.get(ui.root.space.id).files.length)
})

// Shared/exclusive Web Locks, including pending opens during publication.
function mediaLocks(){
 const held=[],pending=[]
 const drain=()=>{for(const request of [...pending]){
  const conflicts=held.some(h=>h.name===request.name&&(h.mode!=='shared'||request.mode!=='shared'))
  if(conflicts){if(request.ifAvailable){pending.splice(pending.indexOf(request),1);Promise.resolve(request.fn(null)).then(request.resolve,request.reject)}continue}
  pending.splice(pending.indexOf(request),1);held.push(request)
  Promise.resolve(request.fn({name:request.name,mode:request.mode})).then(request.resolve,request.reject).finally(()=>{held.splice(held.indexOf(request),1);drain()})
 }}
 return {query:async()=>({held:held.map(({name,mode})=>({name,mode})),pending:pending.map(({name,mode})=>({name,mode}))}),request(name,options,fn){if(typeof options==='function'){fn=options;options={}}return new Promise((resolve,reject)=>{pending.push({name,mode:options.mode||'exclusive',ifAvailable:options.ifAvailable,fn,resolve,reject});drain()})}}
}
async function avatarFixture(t,options={}){
 const ui=await setup(t,{locks:mediaLocks(),...options}),old=git.imageRepositoryPath(JSON.parse(profile).avatar)
 const data={path:old,sha:'e'.repeat(40),content:'b3JpZ2luYWw=',encoding:'base64'}
 ui.files.set(old,data);ui.root.entries.push({...data,kind:'media',size:8,writable:true})
 const next='public/media/image-fixture-new.webp'
 ui.root.edit(next,'bmV3','base64');ui.fill('avatar',git.publicImage(next));await tick()
 t.after(()=>ui.root.clear())
 return {...ui,old,next}
}

test('avatar replacement stages new bytes, profile and safe old deletion in one selected commit',async t=>{
 const ui=await avatarFixture(t)
 assert.ok(!ui.calls.some(c=>c.action==='publish'))
 await ui.click('检查并发布')
 assert.deepEqual(new Set(ui.root.space.files.map(f=>f.path)),new Set([git.PROFILE,ui.old,ui.next]))
 await ui.click('提交所选修改');await tick()
 const publishes=ui.calls.filter(c=>c.action==='publish');assert.equal(publishes.length,1,ui.root.querySelector('[data-message]').textContent)
 assert.deepEqual(new Set(publishes[0].changes.map(f=>f.path)),new Set([git.PROFILE,ui.old,ui.next]))
 assert.equal(ui.files.has(ui.old),false);assert.equal(JSON.parse(ui.files.get(git.PROFILE).content).avatar,git.publicImage(ui.next))
})

test('keeping the old avatar survives other review toggles and leaves no pending deletion',async t=>{
 const ui=await avatarFixture(t)
 const other='src/content/blogs/tech/kept/index.md'
 ui.root.edit(other,git.newArticle())
 await ui.click('检查并发布')
 const input=path=>[...ui.root.querySelectorAll('.cms-review-row')].find(r=>r.textContent.includes(path)).querySelector('input')
 assert.equal(input(ui.old).checked,true)
 input(ui.old).click()
 input(other).click()
 assert.equal(input(ui.old).checked,false)
 input(git.PROFILE).click();input(git.PROFILE).click()
 assert.equal(input(ui.old).checked,false)
 assert.equal(input(ui.next).checked,true)
 await ui.click('提交所选修改');await tick()
 assert.deepEqual(new Set(ui.calls.find(c=>c.action==='publish').changes.map(c=>c.path)),new Set([git.PROFILE,ui.next]))
 assert.equal(ui.files.has(ui.old),true)
 assert.deepEqual([...ui.root.space.files].map(f=>f.path),[other])
})

test('other content and closed local copies protect old avatar files',async t=>{
 for(const protection of ['content','copy','active','unknown']){
  const locks=mediaLocks(),saved=new Map(),ui=await avatarFixture(t,{locks,saved})
  if(protection==='content'){const doc={path:'src/content/blogs/tech/reference/index.md',sha:'f'.repeat(40),content:'![Old]('+git.publicImage(ui.old)+')',encoding:'utf-8'};ui.root.remote.set(doc.path,doc);ui.files.set(doc.path,doc)}
  if(protection==='copy')saved.set('other',{id:'other',owner:'owner',repository:git.REPOSITORY,updated:'2026-01-01',files:[{path:'src/content/blogs/tech/private/index.md',content:'![Old]('+git.publicImage(ui.old)+')',encoding:'utf-8',revision:1}]})
  if(protection==='active'){const other=await setup(t,{saved,locks});t.after(()=>other.root.clear())}
  if(protection==='unknown')ui.root.store.list=async()=>{throw Error('Cannot decrypt')}
  if(protection==='unknown')await assert.rejects(ui.root.prepareAvatarChanges(),/decrypt/)
  else await ui.root.prepareAvatarChanges()
  assert.ok(!ui.root.space.files.some(f=>f.path===ui.old&&f.content===null),protection)
  assert.ok(ui.root.space.files.some(f=>f.path===git.PROFILE));assert.ok(ui.root.space.files.some(f=>f.path===ui.next))
 }
})

test('successive local avatar selections collect only their unused uploads; discard restores old GitHub avatar',async t=>{
 const ui=await avatarFixture(t),next='public/media/image-fixture-final.webp',unrelated='public/media/unrelated.webp'
 ui.root.edit(next,'ZmluYWw=','base64');ui.root.edit(unrelated,'b3RoZXI=','base64');ui.fill('avatar',git.publicImage(next));await tick()
 await ui.root.prepareAvatarChanges()
 assert.ok(!ui.root.space.files.some(f=>f.path===ui.next));assert.ok(ui.root.space.files.some(f=>f.path===unrelated))
 await ui.click('放弃本地修改');await ui.click('确认');await tick()
 assert.deepEqual(Array.from(ui.root.space.files,f=>f.path),[unrelated]);assert.ok(ui.files.has(ui.old));assert.ok(!ui.calls.some(c=>c.action==='publish'))
})

test('avatar publishing failure preserves files, retries one request, and retains typing during commit',async t=>{
 const ui=await avatarFixture(t);let tries=0
 ui.override(async input=>{if(input.action!=='publish')return null;tries++
  if(tries===1)return {ok:false,status:503,json:async()=>({error:'Offline fixture'})}
  ui.fill('photo',git.publicImage(ui.old));await tick();return null
 })
 await ui.click('检查并发布');await ui.click('提交所选修改');await tick()
 assert.equal(ui.root.space.submission.state,'failed');assert.equal(ui.files.has(ui.old),true)
 await ui.click('安全重试同一提交');await tick()
 const calls=ui.calls.filter(c=>c.action==='publish');assert.equal(calls.length,2);assert.equal(calls[0].requestId,calls[1].requestId)
 assert.equal(ui.root.space.files.find(f=>f.path===ui.old).content,'b3JpZ2luYWw=')
 assert.equal(JSON.parse(ui.root.space.files.find(f=>f.path===git.PROFILE).content).photo,git.publicImage(ui.old))
})

test('edits and another copy appearing during cleanup checks stop unsafe removal',async t=>{
 const ui=await avatarFixture(t)
 ui.override(async input=>{if(input.action==='references'){ui.fill('photo',git.publicImage(ui.old));await tick()}return null})
 await assert.rejects(ui.root.prepareAvatarChanges(),/检查期间/)
 assert.ok(!ui.root.space.files.some(f=>f.path===ui.old&&f.content===null))
 assert.equal(JSON.parse(ui.root.space.files.find(f=>f.path===git.PROFILE).content).photo,git.publicImage(ui.old))
})

test('legacy education draft migrates on edit and preserves text; new fields remain local',async t=>{
 const ui=await setup(t),legacy=JSON.parse(profile)
 delete legacy.zh.education;legacy.zh.school='私有学校';legacy.zh.major='私有专业';legacy.zh.period='私有时间'
 legacy.avatar='/src/assets/avatar.png';ui.root.edit(git.PROFILE,JSON.stringify(legacy));await ui.root.open(git.PROFILE)
 assert.equal(ui.root.querySelector('[name="zh.education.first"]').value,'私有学校\n私有专业\n私有时间')
 ui.fill('zh.education.second','第二学校\n第二专业\n第二时间');await tick()
 const current=JSON.parse(ui.root.space.files.find(f=>f.path===git.PROFILE).content)
 assert.equal(current.zh.education.second,'第二学校\n第二专业\n第二时间');assert.equal(current.zh.school,undefined)
 assert.equal(current.avatar,JSON.parse(profile).avatar);assert.equal(JSON.parse(ui.files.get(git.PROFILE).content).zh.education.second,'')
})

test('image reference dialog separates every path and distinguishes unpublished removals',async t=>{
 const ui=await avatarFixture(t)
 ui.override(input=>input.action==='references'?{ok:true,json:async()=>({references:[git.PROFILE,'src/example.ts']})}:null)
 await ui.root.showImageReferences(ui.old)
 const rows=ui.root.querySelectorAll('.cms-reference-list li');assert.equal(rows.length,2)
 assert.equal(rows[0].querySelector('code').textContent,git.PROFILE)
 assert.match(rows[0].textContent,/已在本地移除引用/);assert.equal(rows[1].querySelector('code').textContent,'src/example.ts')
})

test('hidden posts and their images require an explicit selection',async t=>{
 const ui=await setup(t),path='src/content/blogs/tech/private/index.md',image='public/media/private.webp'
 ui.root.edit(path,git.writeArticle(git.newArticle(),{draft:true},'![test](/media/private.webp)'))
 ui.root.edit(image,'YWJj','base64')
 ui.fill('zh.intro','Selected public profile')
 await ui.click('检查并发布')
 const rows=[...ui.root.querySelectorAll('.cms-review-row')],input=p=>rows.find(r=>r.textContent.includes(p)).querySelector('input')
 assert.equal(input(path).checked,false);assert.equal(input(image).checked,false)
 input(path).click();assert.equal(input(image).checked,true);input(path).click()
 await ui.click('提交所选修改')
 assert.deepEqual(ui.calls.find(c=>c.action==='publish').changes.map(c=>c.path),[git.PROFILE])
})

test('opening the profile does not download other sections and a refresh reuses unchanged blobs',async t=>{
 const ui=await setup(t)
 const reads=()=>ui.calls.filter(c=>c.action==='read').flatMap(c=>c.paths)
 assert.deepEqual(reads(),[git.PROFILE])
 await ui.click('刷新')
 assert.deepEqual(reads(),[git.PROFILE])
 await ui.open('学术与项目')
 assert.deepEqual(reads(),[git.PROFILE,git.ACADEMIC])
})

test('save failure before dispatch leaves no phantom submission and allows another publish',async t=>{
 let reject=true
 const ui=await setup(t,{saveHook:async s=>{if(reject&&s.submission?.state==='sending')throw Error('full')}})
 ui.fill('zh.intro','Not lost');await tick()
 const publish=async()=>{await ui.root.review();await ui.click('提交所选修改')}
 await publish()
 assert.ok(!ui.root.space.submission);assert.ok(!ui.calls.some(c=>c.action==='publish'))
 assert.ok(ui.root.space.files[0].content.includes('Not lost'))
 reject=false;await publish()
 assert.equal(ui.calls.filter(c=>c.action==='publish').length,1)
 assert.equal(ui.find('刷新上线状态'),undefined)
})
test('incomplete publish responses leave the local copy and the original retry key intact',async t=>{
 const ui=await setup(t)
 ui.fill('zh.intro','keep this draft');await tick()
 ui.override(input=>input.action==='publish'?{ok:true,json:async()=>({state:'committed',commitSha:'c'.repeat(40),files:[]})}:null)
 await ui.root.review();await ui.click('提交所选修改')
 const {submission,files}=ui.root.space
 assert.equal(submission.state,'failed')
 assert.equal(submission.uncertain,true)
 assert.ok(files[0].content.includes('keep this draft'))
 assert.equal(ui.calls.some(c=>c.action==='status'),false)
 ui.override(()=>null)
 await ui.click('安全重试同一提交')
 assert.deepEqual(ui.calls.filter(c=>c.action==='publish').map(c=>c.requestId),[submission.requestId,submission.requestId])
 assert.equal(ui.root.space.files.length,0)
})

test('only complete conflict details can be used to rebase an edit',async t=>{
 const ui=await setup(t),remote={path:git.PROFILE,current:profile,currentSha:'d'.repeat(40)}
 ui.fill('zh.intro','my text');await tick()
 let detail=[remote,{path:git.PROFILE}]
 ui.override(input=>input.action==='publish'?{ok:false,status:409,json:async()=>({error:'conflict',detail})}:null)
 await ui.root.review();await ui.click('提交所选修改')
 assert.equal(ui.find('采用此合并结果'),undefined)
 assert.ok(ui.root.space.files[0].content.includes('my text'))
 detail=[remote]
 await ui.click('安全重试同一提交')
 assert.ok(ui.find('采用此合并结果'))
 assert.ok(ui.root.space.files[0].content.includes('my text'))
})

test('existing article fields show site dates and the default enabled comments without rewriting metadata',async t=>{
 const ui=await setup(t),path='src/content/blogs/tech/existing/index.md'
 const date='2026-12-12T20:30:00Z'
 const source=git.writeArticle(git.newArticle(),{publishDate:date,comment:undefined})
 ui.files.set(path,{path,content:source,sha:'a'.repeat(40),encoding:'utf-8'})
 await ui.root.refresh();await ui.root.open(path)
 const comments=ui.root.querySelector('[name="comment"]')
 assert.equal(comments.checked,true)
 assert.equal(ui.root.querySelector('[name="publishDate"]').value,'2026-12-13')
 assert.equal(ui.root.space.files.length,0)
 ui.fill('title','Renamed')
 const data=()=>git.readArticle(ui.root.file(path).content).data
 assert.equal(data().publishDate,date)
 assert.equal(data().comment,undefined)
 comments.click();assert.equal(data().comment,false)
})

test('editing a title preserves existing tags with commas and does not add missing tags',async t=>{
 const ui=await setup(t)
 for(const tags of [['ACM, ICPC','甲，乙','C#'],undefined]){
   const path='src/content/blogs/tech/'+(tags?'tagged':'untagged')+'/index.md'
   const content=git.writeArticle(git.newArticle(),{tags})
   ui.files.set(path,{path,content,sha:'a'.repeat(40),encoding:'utf-8'})
   await ui.root.refresh();await ui.root.open(path)
   const stored=()=>git.readArticle(ui.root.file(path).content).data.tags
   ui.fill('title','New title')
   assert.deepEqual(stored(),tags)
   ui.fill('tags','Math, C++，C#')
   ui.fill('description','New summary')
   assert.deepEqual(stored(),['Math','C++','C#'])
 }
})

test('both profile previews update independently and never attach an image marked for deletion',async t=>{
 const ui=await setup(t),src='/media/removed.webp',url='https://cyril-fan.top'+src
 ui.root.edit('public'+src,null,'base64')
 const markup='![Unavailable]('+url+')\n\n中文'
 const zh=ui.w.document.getElementById('field-zh.about'),en=ui.w.document.getElementById('field-en.about')
 const preview=area=>area.closest('.content-compose').querySelector('.cms-md-preview')
 const observed=[]
 const observer=new ui.w.MutationObserver(changes=>{
   for(const record of changes)if(record.attributeName==='src'&&record.oldValue)observed.push(record.oldValue)
 })
 observer.observe(preview(zh),{childList:true,attributes:true,attributeOldValue:true,subtree:true})
 t.after(()=>observer.disconnect())
 zh.value=markup;zh.dispatchEvent(new ui.w.Event('input'))
 en.value='Second preview';en.dispatchEvent(new ui.w.Event('input'))
 await previewTick()
 assert.match(preview(zh).textContent,/中文/);assert.match(preview(en).textContent,/Second preview/)
 assert.ok(preview(zh).querySelector('img:not([src])'))
 assert.deepEqual(observed,[])
 assert.equal(zh.value,markup)
 assert.equal(await ui.root.imageUrl('https://example.org'+src),'https://example.org'+src)
})

test('article preview skips pending image deletions and preserves the source',async t=>{
 const ui=await setup(t),frame=await createPreviewDocument(ui,'pending-image'),preview=observePreview(ui,frame)
 const src='/media/removed.webp'
 ui.root.edit('public'+src,null,'base64')
 ui.fill('heroImage.src',src)
 const area=ui.root.querySelector('[aria-label="Markdown 正文"]')
 area.value='![alt]('+src+')\n\nUnchanged text'
 area.dispatchEvent(new ui.w.Event('input',{bubbles:true}))
 preview.signal('cyril-preview-ready');await previewTick()
 assert.equal(preview.latest().images[src],null)
 assert.equal(preview.latest().data.heroImage,undefined)
 assert.equal(preview.latest().body,area.value)
 assert.equal(ui.root.querySelector('[name="heroImage.src"]').value,src)
 assert.equal(ui.calls.some(c=>c.action==='read'&&c.paths.includes('public'+src)),false)
})

test('changing an image while a read is pending keeps the newest selection',async t=>{
 const ui=await setup(t),path='public/media/slow.webp'
 ui.root.entries.push({path,kind:'media',sha:'a'.repeat(40),writable:true})
 let finish
 ui.override(input=>input.action==='read'&&input.paths.includes(path)?new Promise(r=>finish=r):null)
 ui.fill('photo',git.publicImage(path));await tick()
 ui.fill('photo','https://fixture.invalid/next.png');await tick()
 finish({ok:true,json:async()=>({files:[{path,content:'YWJj',encoding:'base64',sha:'a'.repeat(40)}]})});await tick()
 const img=ui.root.querySelector('[name="photo"]').closest('.cms-image-field').querySelector('img')
 assert.equal(img.getAttribute('src'),'https://fixture.invalid/next.png')
})

test('restoring an interrupted dispatch offers manual replay of the original request only',async t=>{
 const ui=await setup(t),copy=recoverFixture()
 copy.submission=publishApi.submissionFor(copy.files,'b'.repeat(40),'original-key')
 await ui.root.switchLocalCopy(copy)
 assert.ok(!ui.calls.some(c=>c.action==='publish'))
 await ui.click('安全重试同一提交')
 assert.equal(ui.calls.find(c=>c.action==='publish').requestId,'original-key')
})
test('a manual removal rechecks the tab lock and never deletes a newer version',async t=>{
 for(const situation of ['active','changed','idle']){
  const locks=testLocks(),copy=recoverFixture(),saved=new Map([[copy.id,copy]])
  const ui=await setup(t,{saved,locks})
  await ui.click('恢复本地副本')
  ui.root.confirm=async()=>{
   if(situation==='active')locks.held.add(localModule.exports.workspaceLock(copy.owner,copy.id))
   if(situation==='changed')copy.files[0].revision++
   return true
  }
  await ui.click('移除此本地副本')
  assert.equal(saved.has(copy.id),situation!=='idle')
 }
})
test('return to exact base clears dirty state, including unload warning',async t=>{
 const ui=await setup(t)
 await ui.root.edit(git.PROFILE,'different')
 await ui.root.edit(git.PROFILE,profile)
 assert.equal(ui.root.space.files.length,0)
 assert.equal(ui.saved.size,0)
 assert.ok(ui.w.dispatchEvent(new ui.w.Event('beforeunload',{cancelable:true})))
})
test('folder loading is scoped, alternative extensions do not duplicate and English prefill stays unstaged',async t=>{
 const ui=await setup(t),tech='src/content/blogs/tech/sample/index.mdx',daily='src/content/blogs/daily/day/index.md'
 for(const path of [tech,daily])ui.files.set(path,{path,content:git.newArticle('zh',path.split('/')[3]),sha:'e'.repeat(40),encoding:'utf-8'})
 await ui.root.refresh();await ui.root.selectView('blog','tech')
 assert.ok(!ui.calls.some(c=>c.paths?.includes(daily)))
 await ui.click('新建文章');ui.root.querySelector('dialog input').value='sample';await ui.click('建立本地副本')
 assert.match(ui.root.querySelector('[data-dialog]').textContent,/同名/)
 ui.root.querySelector('dialog').close();await ui.root.open(tech)
 await ui.click('编辑英文版')
 assert.deepEqual([...ui.root.space.files],[])
 ui.fill('title','English title');await tick()
 assert.equal(ui.root.space.files[0].path,tech.replace('index.mdx','index-en.mdx'))
})
test('field errors reveal nested rows and the right friend after sorting, without starting a submission',async t=>{
 const data=JSON.parse(academic)
 data.en.projects=[{title:'Fixture',description:'',links:[{type:'code',href:'http://invalid.example'}]}]
 const cases=[
  [git.ACADEMIC,data,'en.projects.0.links.0.href','https://example.org/'],
  [git.LINKS,{friends:[{link_list:[{name:'Z',link:'https://z.example'},{name:'A',link:'bad'}]}]},'friend.0.0.link','https://a.example/'],
  [git.PROFILE,{...JSON.parse(profile),email:'bad'},'email','valid@example.org']
 ]
 for(const [path,value,key,correction] of cases){
   const ui=await setup(t)
   await ui.root.edit(path,JSON.stringify(value))
   await ui.root.review();await ui.click('提交所选修改')
   await ui.click('返回修改')
   const field=ui.w.document.activeElement
   assert.equal(field.name,key)
   assert.equal(field.closest('details:not([open])'),null)
   assert.ok(ui.w.document.getElementById(field.getAttribute('aria-describedby'))?.textContent)
   assert.equal(field.getAttribute('aria-invalid'),'true')
   ui.fill(key,correction);await tick()
   assert.equal(ui.root.querySelector('.cms-field-error'),null)
   assert.equal(field.hasAttribute('aria-describedby'),false)
   assert.equal(publishApi.publicationIssue(ui.root.space.files.find(f=>f.path===path),true),undefined)
   assert.ok(!ui.calls.some(c=>c.action==='publish'))
 }
})

test('save errors remain visible in the action bar until the latest edit is safely stored',async t=>{
 let fail=true
 const ui=await setup(t,{saveHook:async()=>{if(fail)throw Error('Quota exceeded')}})
 ui.fill('zh.intro','Local draft');await tick()
 const bar=ui.root.querySelector('.cms-publish-bar')
 assert.match(bar.querySelector('[data-message]').textContent,/存储已满/)
 assert.match(bar.querySelector('[data-save]').textContent,/暂存失败/)
 fail=false
 ui.fill('zh.intro','New text after retry');await tick()
 assert.equal(ui.root.querySelector('[data-message]').textContent,'')
 assert.match(bar.querySelector('[data-save]').textContent,/本地已暂存/)
 assert.ok(ui.saved.get(ui.root.space.id).files.some(f=>f.content.includes('New text after retry')))
 assert.ok(!ui.calls.some(c=>c.action==='publish'))
})

test('only selected content is validated and a field error returns to the article',async t=>{
 const ui=await setup(t)
 await createPreviewDocument(ui,'limits');ui.fill('title','A'.repeat(61))
 await ui.root.review();await ui.click('提交所选修改')
 assert.match(ui.root.querySelector('[data-dialog]').textContent,/超过 60/)
 assert.ok(!ui.calls.some(c=>c.action==='publish'))
 await ui.click('返回修改')
 assert.equal(ui.w.document.activeElement.name,'title')
 assert.match(ui.root.querySelector('.cms-field-error').textContent,/超过 60/)
 ui.fill('title','B'.repeat(62))
 assert.equal(ui.w.document.activeElement.getAttribute('aria-invalid'),'true')
 assert.equal(ui.root.querySelector('.cms-field-error'),null)
 await ui.open('首页与关于');ui.fill('zh.intro','x');await tick()
 await ui.root.review();ui.root.querySelector('.cms-review-row input').click();await ui.click('提交所选修改')
 assert.equal(ui.calls.find(c=>c.action==='publish').changes[0].path,git.PROFILE)
})
test('mobile editing loads a single preview only when requested',async t=>{
 const ui=await setup(t)
 ui.w.innerWidth=390
 assert.equal(await createPreviewDocument(ui,'mobile'),null)
 await ui.click('文章预览')
 assert.equal(ui.root.querySelectorAll('iframe').length,1)
 await ui.click('编辑');await ui.click('文章预览')
 assert.equal(ui.root.querySelectorAll('iframe').length,1)
})
test('distant changes omit unrelated paragraphs only in the summary',()=>{
 const middle=Array.from({length:50},(_,i)=>'line '+i).join('\n')
 const result=publishApi.comparison('old\n'+middle+'\nbefore','new\n'+middle+'\nafter')
 assert.match(result[0],/old[\s\S]*before/);assert.match(result[1],/new[\s\S]*after/)
 assert.ok(!result.join('').includes('line 20'))
})

test('matching release lists metadata and reads only the opened article',async t=>{
 const path='src/content/blogs/tech/sample/index.md'
 const ui=await setup(t,{published:{head:'b'.repeat(40),documents:{[path]:{title:'Sample',category:'tech',publishDate:'2026-12-01'}},references:{}}})
 ui.files.set(path,{path,sha:'e'.repeat(40),encoding:'utf-8',content:git.newArticle().replace('未命名文章','Sample')})
 await ui.root.refresh();await ui.root.selectView('blog','tech')
 assert.match(ui.root.querySelector('[data-list]').textContent,/Sample/)
 assert.equal(ui.calls.filter(c=>c.action==='read'&&c.paths.includes(path)).length,0)
 await ui.root.open(path)
 assert.equal(ui.calls.filter(c=>c.action==='read'&&c.paths.includes(path)).length,1)
})

test('a failed or superseded lazy read keeps the active document and its edits',async t=>{
 const ui=await setup(t),path='src/content/blogs/tech/remote/index.md'
 ui.files.set(path,{path,sha:'e'.repeat(40),encoding:'utf-8',content:git.newArticle()})
 await ui.root.refresh()
 await ui.root.selectView('academic')
 ui.fill('zh.interests.1.title','My unsaved interest')
 const field=ui.root.querySelector('[name="zh.interests.1.title"]')
 ui.override(async input=>{if(input.action==='read'&&input.paths.includes(path))throw Error('offline')})
 await assert.rejects(ui.root.open(path),/offline/)
 assert.equal(ui.root.current,git.ACADEMIC)
 assert.equal(field.isConnected,true)
 assert.equal(field.value,'My unsaved interest')
 let resume
 ui.override(async input=>{if(input.action==='read'&&input.paths.includes(path))await new Promise(r=>resume=r)})
 const delayed=ui.root.open(path)
 await tick()
 await ui.root.selectView('profile')
 resume();await delayed
 assert.equal(ui.root.current,git.PROFILE)
 assert.match(ui.root.space.files.find(f=>f.path===git.ACADEMIC).content,/My unsaved interest/)
})
