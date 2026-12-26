import { diffLines } from 'diff'
import { ARTICLE_LIMITS, pathKind, safeUrl, validateText, readArticle } from '../../supabase/functions/_shared/git-content.ts'
import { PROFILE_URL_FIELDS } from '../../supabase/functions/_shared/content-rules.ts'
import { sortFriends } from './friends.ts'
import type { LocalFile, Submission } from './content-local'

export type FileConflict = { path:string; current:string|null; currentSha:string|null }
export function isFileConflict(value:unknown):value is FileConflict {
  return typeof value==='object' && value!==null &&
    'path' in value && typeof value.path==='string' &&
    'current' in value && (value.current===null || typeof value.current==='string') &&
    'currentSha' in value && (value.currentSha===null || typeof value.currentSha==='string')
}

type PublishResult = { files:NonNullable<Submission['files']> } &
  ({ state:'committed'; commitSha:string } | { state:'unchanged' })

// Never discard a local change based on a partial acknowledgement.
export function confirmsSubmission(result:unknown, sub:Submission):result is PublishResult {
  if(!result || typeof result!=='object' || !('state' in result) || !('files' in result))return false
  if(result.state!=='unchanged' && (result.state!=='committed' || !('commitSha' in result) ||
    typeof result.commitSha!=='string' || !result.commitSha))return false
  const files=result.files
  return Array.isArray(files) && files.length===sub.changes.length && sub.changes.every(change=>{
    const file=files.find(f=>f?.path===change.path)
    return file && (change.content===null ? file.sha===null : typeof file.sha==='string' && file.sha.length>0)
  })
}

export function submissionFor(files:LocalFile[],baseHead:string,requestId:string):Submission{
  return {requestId,baseHead,state:'sending',
    changes:files.map(({path,baseSha,content,encoding})=>({path,baseSha,content,encoding})),
    revisions:Object.fromEntries(files.map(f=>[f.path,f.revision]))}
}

// Unselected files may be incomplete drafts. Validate only the proposed submission.
export function publicationIssue(file:LocalFile,en:boolean){
  if(file.content===null||file.encoding==='base64')return
  try{
    validateText(file.path,file.content)
  }catch(error){
    const message=(error as Error).message
    try{
      const issue=locateIssue(file.path,file.content,message,en)
      if(issue)return issue
    }catch{ /* Invalid source may not have an editable form field. */ }
    return {key:'',message}
  }
}

// Shared validation remains authoritative. Only inspect rejected files for field hints.
function locateIssue(path:string,text:string,message:string,en:boolean){
  const kind=pathKind(path)
  const issue=(key:string,zh:string,english:string)=>({key,message:en?english:zh})
  const link=(key:string)=>issue(key,'请填写有效的 HTTPS 链接','Enter a valid HTTPS URL')
  const title=(key:string)=>issue(key,'请填写标题','Enter a title')
  if(kind==='post'||kind==='collection'){
    const {data}=readArticle(text)
    if(typeof data.title!=='string'||!data.title.trim())return title('title')
    const limits=kind==='post'?ARTICLE_LIMITS:{title:200}
    for(const [key,limit] of Object.entries(limits)){
      if(typeof data[key]==='string'&&data[key].length>limit)
        return issue(key,(key==='title'?'标题':'摘要')+'超过 '+limit+' 字',key+' exceeds '+limit+' characters')
    }
    if(kind==='post'&&Number.isNaN(Date.parse(data.publishDate)))return issue('publishDate','请检查发布日期','Check the publication date')
    if(data.updatedDate!==undefined&&Number.isNaN(Date.parse(data.updatedDate)))return issue('updatedDate','请检查更新日期','Check the update date')
    if(data.source&&!safeUrl(data.source))return link('source')
    if(data.pixivLink&&!/^\d+$/.test(data.pixivLink))return issue('pixivLink','作品编号只能包含数字','Use a numeric artwork ID')
    if(/cover image|Cover source/.test(message))return issue('heroImage.src','请检查封面图片地址','Check the cover image URL')
    return
  }
  const data=JSON.parse(text)
  if(kind==='profile'){
    if(message==='Invalid email')return issue('email','请检查联系邮箱','Check the contact email')
    if(message==='Invalid GitHub username')return issue('github','请检查 GitHub 用户名','Check the GitHub username')
    if(/avatar/.test(message))return issue('avatar','请使用头像原图地址','Choose a valid source image for the avatar')
    if(message==='Invalid image: photo')return issue('photo','请检查照片地址','Check the photo URL')
    for(const key of PROFILE_URL_FIELDS)if(data[key]&&!safeUrl(data[key]))return link(key)
  }
  if(kind==='friend'){
    const seen=new Set<string>()
    for(const [g,group] of data.friends.entries()){
      const rows=sortFriends<{name:string;link:string;avatar:string;feed:string}>(group.link_list)
      for(const [i,row] of rows.entries()){
        const prefix='friend.'+g+'.'+i+'.'
        if(!row.name.trim())return issue(prefix+'name','请填写友链名称','Enter a site name')
        if(!safeUrl(row.link))return link(prefix+'link')
        if(seen.has(row.link))return issue(prefix+'link','这个网址已在友链中','This website is already listed')
        seen.add(row.link)
        if(row.avatar&&!safeUrl(row.avatar,true))return issue(prefix+'avatar','请检查头像地址','Check the avatar URL')
        if(row.feed&&!safeUrl(row.feed))return link(prefix+'feed')
      }
    }
  }
  if(kind==='academic')for(const lang of ['zh','en']){
    if(data[lang].cv&&!safeUrl(data[lang].cv))return link(lang+'.cv')
    for(const group of ['interests','publications','projects']){
      for(const [i,row] of data[lang][group].entries()){
        const prefix=lang+'.'+group+'.'+i+'.'
        if(!row.title?.trim())return title(prefix+'title')
        for(const [j,item] of (row.links||[]).entries())if(!safeUrl(item.href))return link(prefix+'links.'+j+'.href')
        for(const [j,author] of (row.authors||[]).entries()){
          if(!author.name?.trim())return issue(prefix+'authors.'+j+'.name','请填写作者姓名','Enter the author name')
          if(author.homepage&&!safeUrl(author.homepage))return link(prefix+'authors.'+j+'.homepage')
        }
      }
    }
  }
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
