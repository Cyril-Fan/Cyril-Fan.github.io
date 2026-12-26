/** Local integration check. Temporary content is always removed and is never published. */
import assert from 'node:assert/strict'
import { cp, mkdtemp, rm, mkdir, writeFile, readFile, access } from 'node:fs/promises'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { join, resolve, sep } from 'node:path'
import { parse } from 'node-html-parser'
import { newArticle,writeArticle } from '../supabase/functions/_shared/git-content.ts'

const project = fileURLToPath(new URL('../', import.meta.url))
const work = join(project,'work')
await mkdir(work,{recursive:true})
const root = await mkdtemp(join(work,'site-check-'))
const astroPackage = JSON.parse(await readFile(join(project,'node_modules/astro/package.json'),'utf8'))
const astroCli = join(project,'node_modules/astro',astroPackage.bin.astro)
const output = resolve(root, '.content-check-dist')
assert.ok(output.startsWith(root), 'Keep test output inside this repository')
const directories = ['migration-check', 'migration-fallback', 'migration-draft', 'migration-cms'].map(name => join(root,'src/content/blogs',name))
directories.push(join(root,'src/content/blogs/tech'),join(root,'src/content/blogs/tech/migration-nested'),join(root,'src/content/collection/tech'),join(root,'src/content/collection/tech/migration-nested'))
const collection = join(root,'src/content/collection/migration-check.md')
const article = (title, extra = '') => `---\ntitle: "${title}"\ndescription: "Local migration validation"\npublishDate: 2026-10-18\ntags: [Migration]\ncategory: technical\n${extra}---\n\n`
try {
  for (const name of ['src','scripts','public','supabase/functions','astro.config.mjs','tsconfig.json','package.json','tailwind.config.mjs']) {
    await cp(join(project,name),join(root,name),{recursive:true})
  }
  for (const dir of directories) {
    assert.ok(dir.startsWith(join(root,'src/content') + sep))
    try{await mkdir(dir)}catch(error){if(error.code!=='EEXIST')throw error}
  }
  const testAvatar = JSON.parse(await readFile(join(root,'src/data/profile.json'),'utf8')).avatar
  const body = `
## Test heading

**Bold** and [external link](https://example.org/).

| Item | Value |
| --- | --- |
| test | 1 |

- [x] Task list

Inline $x^2$ and a display equation:

$$
E = mc^2
$$

\`\`\`ts title="example.ts"
const answer = 42
\`\`\`

![Test avatar](${testAvatar})

A footnote[^1].

[^1]: Footnote content.
`
  const fixtures = [
    [join(directories[5],'index.md'),writeArticle(newArticle('zh','tech'),{title:'Nested category article'},'## Nested\n\n```CPP\n#include <iostream>\nint main(){ return 0; }\n```')],
    [join(directories[7],'index.md'),'---\ntitle: Nested collection\ncategory: tech\nbloglist: [tech/migration-nested]\n---\n'],
    [join(directories[0],'index.mdx'),article('迁移验收文章','updatedDate: 2026-10-24\n').replace('tags: [Migration]', 'tags: [Migration, C++, C#, a/b, a?b, 100%, 深度 学习]') + body + '\n<Aside type="tip" title="Static theme component">\nSafe MDX content\n</Aside>\n'],
    [join(directories[0],'index-en.mdx'),article('Migration verification','updatedDate: 2026-10-24\n').replace('tags: [Migration]', 'tags: [Migration, C++, C#, a/b, a?b, 100%, 深度 学习]') + body],
    [join(directories[1],'index.md'),article('中文回退验收') + body],
    [join(directories[2],'index.md'),article('NEVER_PUBLISH_MIGRATION_DRAFT','draft: true\n') + body],
    [collection,'---\ntitle: 迁移验收合集\ntitle_en: Migration collection\nbloglist: [migration-check, migration-fallback]\n---\n'],
    [join(directories[3],'index.md'),writeArticle(newArticle(),{title:'后台生成验收',heroImage:{src:'/avatar/avatar.png',alt:'Cover'}},body+'\n<script data-cms-unsafe>bad()</script>')],
    [join(directories[3],'index-en.md'),writeArticle(newArticle('en'),{title:'Editor publishing check',heroImage:{src:'/avatar/avatar.png',alt:'Cover'}},body)]
  ]
  for (const [filename, contents] of fixtures) {
    try { await access(filename); throw new Error(`Refusing to overwrite ${filename}`) } catch (error) { if (error.code !== 'ENOENT') throw error }
    await writeFile(filename, contents, {flag:'wx'})
  }
  const code = await new Promise((done, reject) => {
    const child = spawn(process.execPath,[astroCli,'build','--outDir',output],{cwd:root,stdio:'inherit'})
    child.on('error',reject); child.on('close',done)
  })
  assert.equal(code,0,'Fixture build must succeed')
  assert.ok((await readFile(join(output,'pagefind/pagefind.js'),'utf8')).length>100,'Pagefind output must be written successfully')
  for (const locale of ['', 'en/']) {
    for (const category of ['technical', 'life', 'tech', 'daily', 'all']) {
      const page = parse(await readFile(join(output,locale,'blog',category,'index.html'),'utf8'))
      const alias = category === 'technical' || category === 'life'
      assert.equal(!!page.querySelector('html[data-pagefind-ignore="all"]'), alias, category)
      assert.equal(!!page.querySelector('[data-pagefind-body]'), !alias, category)
    }
    const nested=await readFile(join(output,locale,'blog/tech/migration-nested/index.html'),'utf8');assert.match(nested,/shiki/);assert.match(nested,/data-code-language="cpp"/)
    const nestedCollection=await readFile(join(output,locale,'collection/tech/migration-nested/index.html'),'utf8');assert.match(nestedCollection,/blog\/tech\/migration-nested/)
    const cmsHTML=parse(await readFile(join(output,locale,'blog/migration-cms/index.html'),'utf8'))
    assert.ok(cmsHTML.querySelector('.katex'),'CMS formulas render after publishing')
    assert.ok(cmsHTML.querySelector('table'),'CMS tables render after publishing')
    assert.ok(cmsHTML.querySelector('img[src="/avatar/avatar.png"]'),'CMS public cover paths survive')
    assert.equal(cmsHTML.querySelector('script[data-cms-unsafe]'),null,'Raw HTML never executes in CMS posts')
    const html = await readFile(join(output,locale,'blog/migration-check/index.html'),'utf8')
    const doc = parse(html)
    const other = locale ? '' : '/en'
    assert.equal(doc.querySelector('#language-switch-btn').getAttribute('href'), other+'/blog/migration-check')
    assert.equal(doc.querySelector('meta[property="article:published_time"]').getAttribute('content'),'2026-10-18T00:00:00.000Z')
    assert.equal(doc.querySelector('meta[property="article:modified_time"]').getAttribute('content'),'2026-10-24T00:00:00.000Z')
    for(const link of doc.querySelectorAll('.article-tags a')) {
      const target=decodeURIComponent(link.getAttribute('href')).replace(/^\//,'')
      const tagPage = await readFile(join(output,target,'index.html'),'utf8')
      assert.ok(tagPage.includes('迁移验收文章') || locale)
      const translated=decodeURIComponent(parse(tagPage).querySelector('#language-switch-btn').getAttribute('href'))
      assert.equal(translated, other+'/'+target.slice(locale.length))
      await access(join(output, translated, 'index.html'))
    }
    assert.ok(doc.querySelector('.content-side-column a[href="#comments"]'))
    assert.ok(doc.querySelector('.mobile-toc a[href="#comments"]'))
    assert.ok(doc.querySelector('.katex'),'Math survives the migration')
    assert.ok(doc.querySelector('table'),'GFM tables survive the migration')
    assert.ok(doc.querySelector('input[type="checkbox"]'),'GFM tasks survive the migration')
    assert.ok(doc.querySelector('img.zoomable'),'Image zoom plugin survives the migration')
    assert.ok(doc.querySelector('.shiki'),'Shiki code highlighting survives the migration')
    const external = doc.querySelector('a[href="https://example.org/"]')
    assert.equal(external.getAttribute('target'),'_blank')
    assert.match(external.getAttribute('rel'),/noopener/)
    assert.ok(doc.querySelector('a[href="#test-heading"]'),'Heading anchors survive the migration')
    assert.match(doc.textContent,/Footnote content/)
    if (!locale) assert.ok(doc.querySelector('aside.theme-tip'))
    const list = await readFile(join(output,locale,'blog/all/index.html'),'utf8')
    assert.doesNotMatch(list,/NEVER_PUBLISH_MIGRATION_DRAFT/)
    const fallback = await readFile(join(output,locale,'blog/migration-fallback/index.html'),'utf8')
    assert.match(fallback,/中文回退验收/)
    if(locale)assert.ok(parse(fallback).querySelector('[data-language-fallback]'))
    assert.equal(doc.querySelector('[data-language-fallback]'),null)
    const collectionHtml = await readFile(join(output,locale,'collection/migration-check/index.html'),'utf8')
    assert.match(collectionHtml,/migration-fallback/)
  }
  assert.match(await readFile(join(output,'rss.xml'),'utf8'),/迁移验收文章/)
  assert.doesNotMatch(await readFile(join(output,'rss.xml'),'utf8'),/NEVER_PUBLISH_MIGRATION_DRAFT/)
  if (process.env.SITE_LOCAL_PREVIEW === '1' && !process.env.CI) await cp(output,join(work,'review-preview'),{recursive:true})
  console.log('PASS: bilingual Markdown/MDX, fallback, drafts, images, math, tables, code, footnotes, collections and RSS.')
} finally {
  assert.ok(root.startsWith(work + sep + 'site-check-'))
  await rm(root,{recursive:true,force:true,maxRetries:3})
}
