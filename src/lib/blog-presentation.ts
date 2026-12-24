import { normalizeCategory, CONTENT_CATEGORIES } from '../../supabase/functions/_shared/content-rules.ts'
/** Stable Axi-style activity order; publication dates remain distinct in archives/metadata. */
export function postActivity(data: { publishDate: Date | string; updatedDate?: Date | string }) {
  return Math.max(
    new Date(data.publishDate).valueOf(),
    new Date(data.updatedDate || data.publishDate).valueOf()
  )
}
export function sortPosts<
  T extends { id: string; data: { publishDate: Date | string; updatedDate?: Date | string } }
>(posts: T[]): T[] {
  return [...posts].sort(
    (a, b) =>
      postActivity(b.data) - postActivity(a.data) ||
      new Date(b.data.publishDate).valueOf() - new Date(a.data.publishDate).valueOf() ||
      a.id.localeCompare(b.id, 'en')
  )
}
/** Reserved path separators need a filesystem-safe, reversible segment on GitHub Pages. */
export function tagSegment(tag: string) {
  return /[\/#?%\\~<>:"|*\u0000-\u001f]|[. ]$|^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(
    tag
  )
    ? '~' + [...new TextEncoder().encode(tag)].map((x) => x.toString(16).padStart(2, '0')).join('')
    : tag
}
export function tagUrl(tag: string, en = false) {
  return (en ? '/en' : '') + '/tags/' + encodeURIComponent(tagSegment(tag))
}
export function readingMinutes(body:string){
  return Math.max(1, Math.ceil((body.match(/[\u3400-\u9fff]|\b\w+\b/g) || []).length / 220))
}
export function readingTime(body:string, en=false, n=readingMinutes(body)){
  return en ? n + ' min read' : n + ' 分钟阅读'
}

export { CONTENT_CATEGORIES as blogSections, normalizeTags } from '../../supabase/functions/_shared/content-rules.ts'
export function categoryNames(en:boolean):Record<string,string> {
  return {all:en?'All posts':'全部文章',research:en?'Research':'科研',tech:en?'Technical':'技术',daily:en?'Daily Life':'日常'}
}

/** IDs have already been normalized by the Markdown loader. */
export function withFallback<T extends {id:string}>(preferred:T[],fallback:T[]){
  const ids=new Set(preferred.map(p=>p.id))
  return [...preferred,...fallback.filter(p=>!ids.has(p.id))]
}
export function orderedPosts<T extends {id:string}>(posts:T[],ids:string[]){
  const byId=new Map(posts.map(p=>[p.id.toLowerCase(),p]))
  return ids.map(id=>byId.get(id.toLowerCase())).filter((post):post is T=>!!post)
}
export function articleNeighbors(posts:{id:string;data:{title:string;category?:string}}[],id:string,en:boolean){
  const category=posts.find(p=>p.id===id)?.data.category
  const peers=category?posts.filter(p=>p.data.category===category):posts
  const i=peers.findIndex(p=>p.id===id)
  return i<0?[]:[{post:peers[i-1],direction:'prev'},{post:peers[i+1],direction:'next'}]
    .filter(x=>x.post).map(x=>({title:x.post.data.title,href:(en?'/en':'')+'/blog/'+x.post.id,direction:x.direction}))
}

// The destination language can have different tags, drafts and page counts.
export function availableTranslation(url:string, posts:{id:string;data:{category?:string;tags:string[]}}[], size:number) {
  const [,prefix='',section,tail] = url.match(/^(\/en)?\/(blog|tags)\/(.+?)\/?$/) || []
  if(!tail)return url
  const path = decodeURIComponent(tail)
  if(section==='blog'&&posts.some(post=>post.id===path))return url
  const [,name,page] = path.match(/^([^/]+)(?:\/(\d+))?$/) || []
  let count: number
  if(section==='tags'){
    count=posts.filter(p=>p.data.tags.some(tag=>tagSegment(tag)===name)).length
    if(!count)return prefix+'/tags'
  }else{
    const category=normalizeCategory(name||'')
    count=category==='all'?posts.length:posts.filter(p=>normalizeCategory(p.data.category||'')===category).length
    if(!count&&category!=='all'&&!CONTENT_CATEGORIES.some(c=>category===c))return prefix+'/blog/all'
  }
  return Number(page)>Math.max(1,Math.ceil(count/size))?url.replace(/\/\d+\/?$/,''):url
}
