/** Only reuse public file paths for the exact Git revision. */
export async function loadMediaIndex(head:string):Promise<Record<string,string[]>|null>{
  try{
    const response=await fetch('/data/media-references.json',{credentials:'omit',cache:'no-cache',signal:AbortSignal.timeout(5000)})
    if(!response.ok)return null
    const data=await response.json()
    if(data.head===head&&data.references)return data.references
  }catch{ /* Existing authenticated lookup handles missing or stale builds. */ }
  return null
}
