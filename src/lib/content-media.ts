export type DocumentSummary = {
  title: string; category?: string; tags?: string[]; description?: string
  language?: string; heroImage?: Record<string,unknown>; minutes: number
  publishDate: string; updatedDate?: string
}
export type PublishedIndex = {
  head: string
  documents: Record<string,DocumentSummary>
  references: Record<string,string[]>
}

/** Only use metadata from the revision verified by the authenticated list. */
export async function loadMediaIndex(head:string):Promise<PublishedIndex|null>{
  try{
    const response=await fetch('/data/media-references.json',{credentials:'omit',cache:'no-cache',signal:AbortSignal.timeout(5000)})
    if(!response.ok)return null
    const data=await response.json()
    if(data.version===2&&data.head===head&&data.references&&data.documents)return data
  }catch{ /* Authenticated lookup also works before the first deployment. */ }
  return null
}
