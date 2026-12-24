import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { parse } from 'yaml'
import { siteDate } from '../supabase/functions/_shared/content-rules.ts'
import { validateText, newArticle, PROFILE } from '../supabase/functions/_shared/git-content.ts'
import { availableTranslation } from '../src/lib/blog-presentation.ts'

test('authoring and archive dates use Shanghai calendar days at midnight',()=>{
  assert.equal(siteDate(new Date('2025-12-31T16:00Z')),'2026-01-01')
  assert.equal(siteDate(new Date('2025-12-31T15:59Z')),'2025-12-31')
  assert.ok(newArticle().includes(siteDate()))
})
test('profile URLs and article cover types are checked before publication',async()=>{
  const profile=JSON.parse(await readFile(PROFILE,'utf8'))
  for(const key of ['acwingUrl','zhihuUrl']){
    assert.throws(()=>validateText(PROFILE,JSON.stringify({...profile,[key]:'invalid'})),/HTTPS/)
  }
  for(const field of ['alt: 2','inferSize: 0','color: true']){
    const text=newArticle().replace('tags: []','tags: []\nheroImage: {src: test.png, '+field+'}')
    assert.throws(()=>validateText('src/content/blogs/tech/example/index.md',text))
  }
})
test('switching language keeps real routes and avoids unavailable pages',()=>{
  const posts=[{id:'tech/name',data:{category:'tech',tags:['c++']}}]
  for(const [input,expected] of [['/blog/tech/name','/blog/tech/name'],['/blog/tech/missing','/blog/all'],['/blog/tech/2','/blog/tech'],['/blog/daily','/blog/daily'],['/en/tags/c%2B%2B/3','/en/tags/c%2B%2B'],['/tags/missing','/tags']]){
    assert.equal(availableTranslation(input,posts,15),expected)
  }
})
test('both deployment and public confirmation require a fresh main revision',async()=>{
  const {jobs}=parse(await readFile('.github/workflows/deploy.yml','utf8'))
  const steps=jobs.deploy.steps
  const gate=steps.findIndex(s=>s.id==='current')
  assert.match(steps[gate].run,/git\/ref\/heads\/main/)
  assert.match(steps[gate].run,/GITHUB_SHA.*head/)
  for(const s of steps.slice(gate+1))assert.match(s.if,/steps.current.outputs.publish/)
})

test('About inherits both academic lists, preserving custom overrides and page clearing',async()=>{
  const {profileInterests}=await import('../src/lib/profile-interests.ts')
  for(const title of ['方向甲','Interest A']){
    const academic={interests:[{title}]}
    assert.deepEqual(profileInterests({interests:''},academic),[title])
    assert.deepEqual(profileInterests({interests:'Custom\nOnly'},academic),['Custom','Only'])
    assert.deepEqual(profileInterests({interests:'',hideInterests:true},academic),[])
  }
})
