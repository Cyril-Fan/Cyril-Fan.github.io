import {execFileSync} from 'node:child_process'
import {readFile,writeFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {readingMinutes} from '../src/lib/blog-presentation.ts'
import {fileReferences,pathKind,readArticle,referenceSource} from '../supabase/functions/_shared/git-content.ts'

// Only published metadata. Never include article bodies or local workspaces.
export async function indexMedia(paths,read,documents={}){
  const media=paths.filter(p=>pathKind(p)==='media')
  const references=Object.fromEntries(media.map(p=>[p,[]]))
  for(const path of paths){
    if(!referenceSource(path))continue
    const source=await read(path)
    const kind=pathKind(path)
    if(kind==='post'||kind==='collection'){
      const {data,body}=readArticle(source)
      if(!data.draft){
        const {title,category,description,publishDate,updatedDate,tags,language,heroImage}=data
        documents[path]={title,category,description,publishDate,updatedDate,tags,language,heroImage,minutes:readingMinutes(body)}
      }
    }
    for(const image of media)if(fileReferences(source,image,path))references[image].push(path)
  }
  return references
}

if(process.argv[1]===fileURLToPath(import.meta.url)){
  const head=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim()
  if(head!==process.env.GITHUB_SHA)throw Error('The checked out release changed')
  const paths=execFileSync('git',['ls-files','-z'],{encoding:'utf8'}).split('\0').filter(Boolean)
  const documents={}
  const references=await indexMedia(paths,p=>readFile(p,'utf8'),documents)
  await writeFile('public/data/media-references.json',JSON.stringify({version:2,head,references,documents}))
}
