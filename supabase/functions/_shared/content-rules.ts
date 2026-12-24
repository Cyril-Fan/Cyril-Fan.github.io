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

export const SITE_TIME_ZONE = 'Asia/Shanghai'
const dayFormat = new Intl.DateTimeFormat('sv-SE', {
  timeZone: SITE_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit'
})
export function siteDate(date: Date = new Date()) {
  return dayFormat.format(date)
}
export const PROFILE_URL_FIELDS = ['schoolUrl', 'acwingUrl', 'zhihuUrl'] as const
