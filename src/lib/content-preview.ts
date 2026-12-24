import type {DocumentSummary} from './content-media.ts'
import { pathKind, readArticle } from '../../supabase/functions/_shared/git-content.ts'
import { articleNeighbors, normalizeTags, orderedPosts, readingTime, sortPosts, withFallback } from './blog-presentation.ts'

export function articleId(path:string){
  return path.replace(/^src\/content\/(blogs|collection)\//,'').replace(/\/index(?:-en)?\.mdx?$|\.mdx?$/,'')
}

// Reuse parsed metadata while typing. A local replacement always wins over the remote file.
export class ArticleIndex {
  private cache=new Map<string,{source:string;article:ReturnType<typeof readArticle>}>()
  clear(){this.cache.clear()}
  read(path:string,source:string){
    const old=this.cache.get(path)
    if(old?.source===source)return old.article
    const article=readArticle(source)
    this.cache.set(path,{source,article})
    return article
  }
  list(files:Map<string,string|null>,en:boolean,picker=false,metadata: Record<string,DocumentSummary>={}){
    const entries=[]
    for(const [path,data] of Object.entries(metadata)){
      if(!files.has(path)&&pathKind(path)==='post')
        entries.push({id:articleId(path),path,data,body:'',title:data.title,draft:false,minutes:data.minutes})
    }
    for(const [path,content] of files){
      if(!content||pathKind(path)!=='post')continue
      try{
        const {data,body}=this.read(path,content)
        if(!picker&&data.draft)continue
        entries.push({id:articleId(path),path,data,body,title:String(data.title||articleId(path)),draft:!!data.draft,minutes:undefined})
      }catch{ /* An unfinished local source must not break other previews. */ }
    }
    const zh=entries.filter(p=>!/index-en\.mdx?$/.test(p.path))
    const english=entries.filter(p=>/index-en\.mdx?$/.test(p.path))
    return sortPosts(en?withFallback(english,zh):picker?withFallback(zh,english):zh)
  }
}
export function previewLinks(articles:ReturnType<ArticleIndex['list']>,id:string,en:boolean,ids?:string[]){
  const neighbors=ids?[]:articleNeighbors(articles,id,en)
  const collectionPosts=orderedPosts(articles,ids||[]).map(({id,title,path,data,body,minutes})=>({
    title,path,href:(en?'/en':'')+'/blog/'+id,description:data.description,language:data.language,
    minutes:readingTime(body,en,minutes),tags:normalizeTags(data.tags||[]),heroImage:data.heroImage,
    publishDate:data.publishDate,updatedDate:data.updatedDate
  }))
  return {neighbors,collectionPosts}
}
