import profileData from '../data/profile.json'
import academicData from '../data/academic.json'
// Empty project and publication lists must still describe the next entry an editor can add.
export type ResourceLink = { type:string; href:string; label?:string }
type Author = {
  name:string; homepage?:string; isMe?:boolean; role?:string
  isEqual?:boolean; isCoreContributor?:boolean; corresponding?:boolean; 'project-leader'?:boolean
}
type AcademicItem = {
  title:string; year?:string|number; status?:string
  image?:string; imageAlt?:string; links?:ResourceLink[]
}
export type Publication = AcademicItem & {
  authors?:Author[]; authorsAlphabetical?:boolean; type?:string; venue?:string; abstract?:string; citations?:number
}
export type Project = AcademicItem & { category?:string; description?:string }
export type Interest = { title:string; description?:string; icon?:string }
export type AcademicPage = {
  background?:string; cv?:string; interests:Interest[]; publications:Publication[]; projects:Project[]
}

export const profile = profileData
export const academic: Record<'zh'|'en',AcademicPage> = academicData
export const lines = (value: string): string[] => (value || '').split('\n').map(x => x.trim()).filter(Boolean)
