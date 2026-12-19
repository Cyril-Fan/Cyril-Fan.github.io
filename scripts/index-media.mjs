import {execFileSync} from 'node:child_process'
import {readFile,writeFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {fileReferences,pathKind} from '../supabase/functions/_shared/git-content.ts'

// Only tracked public repository paths, never file contents or browser workspaces.
export async function indexMedia(paths,read){
  const media=paths.filter(p=>pathKind(p)==='media')
  const references=Object.fromEntries(media.map(p=>[p,[]]))
  for(const path of paths){
    if(!/\.(?:mdx?|json|astro|tsx?|jsx?|css|html)$/.test(path)||/^(?:package(?:-lock)?\.json$|tests\/|supabase\/)/.test(path))continue
    const source=await read(path)
    for(const image of media)if(fileReferences(source,image,path))references[image].push(path)
  }
  return references
}

if(process.argv[1]===fileURLToPath(import.meta.url)){
  const head=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim()
  if(head!==process.env.GITHUB_SHA)throw Error('The checked out release changed')
  const paths=execFileSync('git',['ls-files','-z'],{encoding:'utf8'}).split('\0').filter(Boolean)
  const references=await indexMedia(paths,p=>readFile(p,'utf8'))
  await writeFile('public/data/media-references.json',JSON.stringify({head,references}))
}
