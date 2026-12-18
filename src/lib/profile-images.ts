import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import sharp from 'sharp'
import profile from '../data/profile.json'

// Generate only small display variants. Never flatten animation or rewrite the originals.
async function variants(source:string|undefined, widths:number[]) {
  if (!source || !/^\/media\/[a-zA-Z0-9_.-]+\.(?:webp|png|jpe?g|avif)$/i.test(source)) return []
  const file='public'+source
  const bytes=await readFile(file)
  const metadata=await sharp(bytes).metadata()
  if ((metadata.pages||1)>1) return []
  const digest=createHash('sha256').update(bytes).digest('hex').slice(0,16)
  return widths.filter(width=>width<(metadata.autoOrient.width||0)).map(width=>{
    const name=digest+'-'+width
    return {file,name,width,url:'/display/'+name+'.webp'}
  })
}
export const avatarSizes=await variants(profile.avatar,[96,176,352,528])
export const photoSizes=await variants(profile.photo,[480,768,1024,1440])
export function srcset(images:typeof photoSizes) {
  return images.map(image=>image.url+' '+image.width+'w').join(', ')||undefined
}
