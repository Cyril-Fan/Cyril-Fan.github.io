import { diffLines } from 'diff'
import { ARTICLE_LIMITS, pathKind, validateText, readArticle } from '../../supabase/functions/_shared/git-content.ts'
import type { LocalFile, Submission } from './content-local'

export function submissionFor(files:LocalFile[],baseHead:string,requestId:string):Submission{
  return {requestId,baseHead,state:'sending',
    changes:files.map(({path,baseSha,content,encoding})=>({path,baseSha,content,encoding})),
    revisions:Object.fromEntries(files.map(f=>[f.path,f.revision]))}
}

// Unselected files may be incomplete drafts. Validate only the proposed submission.
export function publicationIssue(file:LocalFile,en:boolean){
  if(file.content===null||file.encoding==='base64')return
  try{
    if(pathKind(file.path)==='post'){
      const {data}=readArticle(file.content)
      for(const key of ['title','description'] as const){
        const limit=ARTICLE_LIMITS[key]
        if(typeof data[key]==='string'&&data[key].length>limit)
          return {key,message:en?key+' exceeds '+limit+' characters':(key==='title'?'标题':'摘要')+'超过 '+limit+' 字'}
      }
      if(!data.title?.trim())return {key:'title',message:en?'Enter a title':'请填写标题'}
      if(Number.isNaN(Date.parse(data.publishDate)))return {key:'publishDate',message:en?'Check the publication date':'请检查发布日期'}
    }
    validateText(file.path,file.content)
  }catch(error){return {key:'',message:(error as Error).message}}
}

// Keep a line on either side of each change. A rewrite can use the full text.
export function comparison(before:string,after:string){
  if(!before||!after)return [before,after]
  const chunks=diffLines(before,after,{timeout:50})
  if(!chunks)return [before,after]
  return [false,true].map(right=>chunks.map((chunk,i)=>{
    if(chunk.added||chunk.removed)return right===!!chunk.added?chunk.value:''
    const lines=chunk.value.split('\n')
    if(lines.at(-1)==='')lines.pop()
    if(lines.length<4)return chunk.value
    return (i?lines[0]+'\n':'')+'⋯\n'+(i<chunks.length-1?lines.at(-1)+'\n':'')
  }).join(''))
}
