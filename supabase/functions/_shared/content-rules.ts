// Pure values shared by the reader, editor and GitHub validation. No runtime dependencies.
export const BLOG_PAGE_SIZE = 15
export const CONTENT_CATEGORIES = ['research', 'tech', 'daily'] as const
export const ARTICLE_LIMITS = {title: 60, description: 160} as const

const aliases: Record<string,string> = {
  technical:'tech',life:'daily',journal:'daily','month-journal':'daily',
  '科研':'research','技术':'tech','日常':'daily'
}
export const normalizeCategory = (value:string) => Object.hasOwn(aliases,value)?aliases[value]:value
export function folderCategory(path:string){
  const parts=path.split('/')
  const folder = parts.length===6?parts[3]:''
  return CONTENT_CATEGORIES.find(c=>c===folder)
}
export const normalizeTags = (tags:string[]) => [...new Set(tags.map(t=>t.trim().toLowerCase()).filter(Boolean))]
