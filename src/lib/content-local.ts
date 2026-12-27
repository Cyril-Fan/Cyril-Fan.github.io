import { REPOSITORY, decodeBase64, encodeBase64, fileReferences, pathKind, type Change } from '../../supabase/functions/_shared/git-content'
export type LocalFile = Change & { baseText: string | null; revision: number; title?: string; mediaOwners?:string[]; autoRemovedFor?:string; autoRemovedBy?:string }
export type Submission = { requestId:string; baseHead:string; changes:Change[]; revisions:Record<string,number>; commitSha?:string; state:string; uncertain?:boolean; phase?:'building'|'confirming'|'unknown'; runUrl?:string; files?:{path:string;sha:string|null}[] }
export type Workspace = { id:string; owner:string; repository:string; updated:string; files:LocalFile[]; submission?:Submission }

export const mediaUseLock=(owner:string)=>'cyril-editor-media:'+REPOSITORY+':'+owner
/** All stored copies, including pending/unknown submissions, protect their images. */
export function imageUsedInCopies(path:string,current:Workspace,copies:Workspace[]|null){
  if(copies===null)return true
  return copies.some(s=>s.id!==current.id&&s.owner===current.owner&&s.repository===current.repository&&
    [...s.files,...s.submission?.changes||[]].some(f=>f.content!==null&&(f.path===path||f.encoding!=='base64'&&fileReferences(f.content,path,f.path))))
}

/** Each workspace owns its full image bytes. Never mutate another tab's record.
 * Unknown/unreadable other copies disable automatic collection (fail closed). */
export function discardLocalFile(space:Workspace,path:string,remote:Change[],existingPaths:Set<string>,otherCopies:Workspace[]|null){
  const discarded=space.files.find(f=>f.path===path)
  const kept=space.files.filter(f=>f.path!==path),effective=new Map(remote.map(f=>[f.path,f]))
  for(const f of kept)effective.set(f.path,f)
  const references=(files:Change[],image:string)=>files.some(f=>f.encoding!=='base64'&&f.content&&fileReferences(f.content,image,f.path))
  const pending=space.submission?.changes||[]
  // Restored tabs own a complete duplicate payload. Removing this tab's bytes
  // cannot invalidate that copy. A cross-copy reference without its own bytes
  // must retain this payload; never assume an unfinished save has succeeded.
  const dependsElsewhere=(image:LocalFile)=>otherCopies?.some(s=>s.id!==space.id&&s.owner===space.owner&&s.repository===space.repository&&
    ![...s.files,...s.submission?.changes||[]].some(f=>f.path===image.path&&f.encoding==='base64'&&f.content===image.content)&&
    (references(s.files,image.path)||s.submission?.changes.some(c=>c.path===image.path)||references(s.submission?.changes||[],image.path)))
  const associated=(f:LocalFile)=>f.mediaOwners?.includes(path)||!!(discarded?.content&&discarded.encoding!=='base64'&&fileReferences(discarded.content,f.path,path))
  if(discarded?.encoding==='base64'&&!discarded.baseSha&&discarded.content&&
    (references([...effective.values()],path)||pending.some(c=>c.path===path)||references(pending,path)||otherCopies===null||
     dependsElsewhere(discarded)))return {files:space.files,removed:[],restored:[],blocked:true}
  const candidates=kept.filter(f=>pathKind(f.path)==='media'&&f.encoding==='base64'&&!f.baseSha&&f.content&&!existingPaths.has(f.path)&&associated(f))
  const removed=new Set(candidates.filter(f=>otherCopies!==null&&!references([...effective.values()],f.path)&&
    !pending.some(c=>c.path===f.path)&&!references(pending,f.path)&&
    !dependsElsewhere(f)).map(f=>f.path))
  // Undo only replacement-generated old-image deletions if restored text needs them.
  const restored=new Set(kept.filter(f=>f.autoRemovedFor&&f.content===null&&
    (f.autoRemovedBy===path||candidates.some(c=>c.path===f.autoRemovedFor))&&references([...effective.values()],f.path)&&!pending.some(c=>c.path===f.path)).map(f=>f.path))
  return {files:kept.filter(f=>!removed.has(f.path)&&!restored.has(f.path)),removed:[...removed],restored:[...restored]}
}
// A pending request and its file can refer to the same immutable image.
export function splitCopy(value:Workspace){
  const images:string[]=[]
  const strip=<T extends Change>(f:T)=>{
    if(!f.content||f.encoding!=='base64')return f
    let i=images.indexOf(f.content)
    if(i<0)i=images.push(f.content)-1
    return {...f,content:'@'+i}
  }
  const workspace={...value,files:value.files.map(strip)}
  if(value.submission)workspace.submission={...value.submission,changes:value.submission.changes.map(strip)}
  return {workspace,images}
}
export function joinCopy(workspace:Workspace,images:string[]){
  for(const file of [...workspace.files,...workspace.submission?.changes||[]]){
    if(file.encoding!=='base64'||file.content===null)continue
    const bytes=images[Number(file.content.slice(1))]
    if(!file.content.startsWith('@')||typeof bytes!=='string'||!bytes)throw new Error('Missing image in backup')
    file.content=bytes
  }
  return workspace
}
type Sealed = { media?:string[]; id:string; owner:string; repository:string; updated:string; iv:string; data:string }
const DATABASE='cyril-content-local-v2'
// Keys are supplied only after a fresh server-side owner check and are never persisted.
export class LocalContentStore {
  private constructor(private db:IDBDatabase,private owner:string,private key:CryptoKey) {}
  static async open(owner:string,secret:string){
    const key=await crypto.subtle.importKey('raw',decodeBase64(secret),{name:'AES-GCM'},false,['encrypt','decrypt'])
    const db=await new Promise<IDBDatabase>((resolve,reject)=>{
      const request=indexedDB.open(DATABASE,1)
      request.onupgradeneeded=()=>request.result.createObjectStore('workspaces',{keyPath:'id'})
      request.onsuccess=()=>resolve(request.result)
      request.onerror=()=>reject(request.error)
      request.onblocked=()=>reject(new Error('Local storage is blocked by another browser window'))
    })
    return new LocalContentStore(db,owner,key)
  }
  private operation<T>(mode:IDBTransactionMode,run:(store:IDBObjectStore)=>IDBRequest<T>){
    return new Promise<T>((resolve,reject)=>{
      const tx=this.db.transaction('workspaces',mode),request=run(tx.objectStore('workspaces'))
      tx.oncomplete=()=>resolve(request.result)
      tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||new Error('Local save aborted'))
    })
  }
  private cache=new Map<string,string>()
  private async seal(id:string,text:string){
    const iv=crypto.getRandomValues(new Uint8Array(12))
    const data=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:new TextEncoder().encode(id+this.owner+REPOSITORY)},this.key,new TextEncoder().encode(text))
    return {id,iv:encodeBase64(iv),data:encodeBase64(new Uint8Array(data))}
  }
  private async decrypt(r:Sealed){
    const bytes=await crypto.subtle.decrypt({name:'AES-GCM',iv:decodeBase64(r.iv),additionalData:new TextEncoder().encode(r.id+this.owner+REPOSITORY)},this.key,decodeBase64(r.data))
    return new TextDecoder().decode(bytes)
  }
  async save(value:Workspace){
    if(value.owner!==this.owner||value.repository!==REPOSITORY)throw new Error('Local account mismatch')
    const {workspace,images}=splitCopy(value),media:string[]=[],fresh:Pick<Sealed,'id'|'iv'|'data'>[]=[]
    for(const content of images){
      let key=this.cache.get(content)
      if(!key?.startsWith(value.id+':media:')){
        key=value.id+':media:'+crypto.randomUUID()
        fresh.push(await this.seal(key,content))
      }
      media.push(key)
    }
    const sealed=await this.seal(value.id,JSON.stringify(media.length?{workspace,media}:value))
    // No version bump or mass migration. Write manifest and image changes atomically.
    await this.operation('readwrite',s=>{
      const current=s.get(value.id)
      current.onsuccess=()=>{
        const old=current.result as Sealed|undefined
        if(old&&(old.owner!==this.owner||old.repository!==REPOSITORY)){s.transaction.abort();return}
        for(const id of old?.media||[])if(id.startsWith(value.id+':media:')&&!media.includes(id))s.delete(id)
        for(const image of fresh)s.put(image)
        s.put({...sealed,owner:this.owner,repository:REPOSITORY,updated:value.updated,media} satisfies Sealed)
      }
      return current
    })
    this.cache=new Map(images.map((content,i)=>[content,media[i]]))
  }
  async list(){
    const records=await this.operation('readonly',s=>s.getAll()) as Sealed[],result:Workspace[]=[]
    for(const r of records.filter(r=>r.owner===this.owner&&r.repository===REPOSITORY)){
      try{
        const data=JSON.parse(await this.decrypt(r))
        if(!data.media){result.push(data);continue} // Original v2 copy
        const images=await Promise.all(data.media.map((id:string)=>this.decrypt(records.find(item=>item.id===id)!)))
        result.push(joinCopy(data.workspace,images))
      }catch{throw new Error('A local copy could not be decrypted. Do not clear browser data; restore from your export or ask the maintainer to restore the previous server recovery key.')}
    }
    return result.sort((a,b)=>b.updated.localeCompare(a.updated))
  }
  async remove(id:string){
    let mismatch=false
    await this.operation('readwrite',s=>{
      const current=s.get(id)
      current.onsuccess=()=>{
        const entry=current.result as Sealed|undefined
        if(!entry)return
        if(entry.owner!==this.owner||entry.repository!==REPOSITORY){mismatch=true;return}
        for(const key of entry.media||[])if(key.startsWith(id+':media:'))s.delete(key)
        s.delete(id)
      }
      return current
    })
    if(mismatch)throw new Error('Local account mismatch')
    this.cache.clear()
  }
  /** Compare encrypted records inside the delete transaction; a concurrent save always wins. */
  async removeIfUnchanged(expected:Workspace){
    const record=await this.operation('readonly',s=>s.get(expected.id)) as Sealed|undefined
    if(!record||record.owner!==this.owner||record.repository!==REPOSITORY)return false
    // A split workspace seals the image keys in its manifest. Replacing image
    // bytes always creates a new key in the same transaction as the manifest.
    const saved=JSON.parse(await this.decrypt(record))
    const snapshot=record.media?.length?{workspace:splitCopy(expected).workspace,media:record.media}:expected
    if(record.updated!==expected.updated||JSON.stringify(saved)!==JSON.stringify(snapshot))return false
    return new Promise<boolean>((resolve,reject)=>{
      const tx=this.db.transaction('workspaces','readwrite'),s=tx.objectStore('workspaces'),r=s.get(expected.id);let removed=false
      r.onsuccess=()=>{const latest=r.result as Sealed|undefined;if(latest?.data===record.data&&latest.iv===record.iv){
        for(const id of saved.media||[])if(id.startsWith(expected.id+':media:'))s.delete(id)
        s.delete(expected.id);removed=true
      }}
      tx.oncomplete=()=>resolve(removed);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error)
    })
  }
  close(){this.db.close()}
}
export const workspaceLock=(owner:string,id:string)=>'cyril-editor:'+REPOSITORY+':'+owner+':'+id
/** Manual removal uses the same tab lock as cleanup, even after a long confirmation. */
export async function removeInactiveCopy(store:Pick<LocalContentStore,'removeIfUnchanged'>,copy:Workspace,locks?:LockManager){
  if(!locks)return false
  return locks.request(workspaceLock(copy.owner,copy.id),{ifAvailable:true},lock=>lock?store.removeIfUnchanged(copy):false)
}
export const completedCandidate=(s:Workspace)=>!s.files.length&&!!s.submission?.commitSha&&['committed','live'].includes(s.submission.state)
/** Only empty, positively verified deployed jobs are garbage. Unknown/failed jobs remain recoverable. */
export async function reconcileCompletedCopies(store:Pick<LocalContentStore,'list'|'removeIfUnchanged'>,check:(s:Submission)=>Promise<{state:string}>,currentId:string,locks:LockManager|undefined,valid=()=>true){
  if(!locks)return 0 // No reliable cross-tab exclusion: keep all records.
  let removed=0;const states=new Map<string,Promise<{state:string}>>()
  for(const copy of await store.list()){
    if(!valid())break
    if(copy.id===currentId||!completedCandidate(copy))continue
    await locks.request(workspaceLock(copy.owner,copy.id),{ifAvailable:true},async lock=>{
      if(!lock||!valid())return
      try{
        const sub=copy.submission!,key=sub.requestId+sub.commitSha
        if(!states.has(key))states.set(key,check(sub))
        if((await states.get(key))?.state==='live'&&valid()&&await store.removeIfUnchanged(copy))removed++
      }catch{ /* Offline, expired tasks and ambiguous deployment status must remain recoverable. */ }
    })
  }
  return removed
}
export function markCommitted(files:LocalFile[],submission:Submission,results:{path:string;sha:string|null}[]){
  const selected=new Map(submission.changes.map(c=>[c.path,c])),next:LocalFile[]=[]
  for(const file of files){
    const sent=selected.get(file.path),result=results.find(r=>r.path===file.path)
    // An optional deletion declined during review belongs only to that edit.
    // Retire the suggestion after its owner commits, never the actual image.
    if(!sent&&file.content===null&&file.autoRemovedBy&&selected.has(file.autoRemovedBy)&&
      results.some(r=>r.path===file.autoRemovedBy))continue
    if(!sent||!result){next.push(file);continue}
    if(file.revision===submission.revisions[file.path]&&file.content===sent.content)continue
    // Typing continued after Publish: rebase the newer local edit, never erase it.
    next.push({...file,baseSha:result.sha,baseText:sent.content})
  }
  return next
}

type Store = Pick<LocalContentStore,'save'|'remove'>
/** Serialize writes and collapse only pending writes for the same open workspace.
 * Each caller waits for the actual write, including any replacement snapshot. */
export class WorkspaceWriter {
  private pending?: {value:Workspace;store:Store}
  private tail:Promise<void>=Promise.resolve()
  save(store:Store,space:Workspace){
    const value:Workspace={...space,files:space.files.map(file=>({...file,...(file.mediaOwners?{mediaOwners:file.mediaOwners.slice()}:{})}))}
    if(space.submission)value.submission={...space.submission}
    if(this.pending?.store===store&&this.pending.value.id===value.id){
      this.pending.value=value
      return this.tail
    }
    const entry={store,value}
    this.pending=entry
    this.tail=this.tail.catch(()=>{}).then(async()=>{
      if(this.pending===entry)this.pending=undefined
      const snapshot=entry.value
      if(!snapshot.files.length&&(!snapshot.submission||snapshot.submission.state==='live'))
        await store.remove(snapshot.id)
      else await store.save(snapshot)
    })
    return this.tail
  }
}
