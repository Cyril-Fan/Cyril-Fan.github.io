import type { GetStaticPaths, Page } from 'astro'
import type { BlogPostEntry } from './server'
import { getBlogCollection, getBlogCollectionEn, getUniqueCategories, getUniqueTags, sortMDByDate } from '@/server'
import { categoryNames, blogSections, tagSegment } from '../lib/blog-presentation'
import config from '@/site-config'

type Options = Parameters<GetStaticPaths>[0]
export async function categoryPaths(en:boolean,{paginate}:Options){
  const categoryMap = categoryNames(en)
  categoryMap.technical=categoryMap.tech
  categoryMap.life=categoryMap.daily
  const aliases: Record<string, string> = {
    technical: 'tech',
    life: 'daily',
    journal: 'daily',
    'month-journal': 'daily'
  }
  const normalizeCategory = (category: string) => aliases[category] || category
  const categoryOrder = [...blogSections, 'all']
  const allCollections = en?await getBlogCollectionEn():await getBlogCollection()
  const allUniqueCategories = getUniqueCategories(allCollections).map(normalizeCategory)
  const navigationCategories = [...new Set([...categoryOrder, ...allUniqueCategories])]
  const uniqueCategories = [...new Set([...navigationCategories, 'technical', 'life'])]

  return uniqueCategories.flatMap((category) => {
    const normalizedCategory = normalizeCategory(category)
    const collections = sortMDByDate(category === 'all'
      ? allCollections
      : allCollections.filter((post) => normalizeCategory(post.data.category || '') === normalizedCategory))
    const uniqueTags = getUniqueTags(collections)
    const collectionsCount = collections.length

    // Get previous and next categories (circular navigation)
    const navigationIndex = navigationCategories.indexOf(normalizedCategory)
    const prevCategory = navigationCategories[(navigationIndex - 1 + navigationCategories.length) % navigationCategories.length]
    const nextCategory = navigationCategories[(navigationIndex + 1) % navigationCategories.length]
    const props = { uniqueTags, collectionsCount, category, prevCategory, nextCategory, categoryMap }
    const pageSize = config.content?.blogPageSize || 8

    if (collections.length === 0) {
      const page: Page<BlogPostEntry> = {
        data: [], start: 0, end: 0, total: 0, size: pageSize, currentPage: 1, lastPage: 1,
        url: { current: `${en?'/en':''}/blog/${category}`, prev: undefined, next: undefined, first: undefined, last: undefined }
      }
      return [{ params: { category, page: undefined }, props: { ...props, page } }]
    }

    return paginate(collections, {
      params: { category },
      pageSize,
      props
    })
  })
}

export async function tagPaths(en:boolean,{paginate}:Options){
  const allPosts:BlogPostEntry[] = en?await getBlogCollectionEn():await getBlogCollection()
  const allPostsByDate = sortMDByDate(allPosts)
  const uniqueTags = getUniqueTags(allPostsByDate)

  return uniqueTags.flatMap((tag) => {
    const filterPosts = allPostsByDate.filter((post) => post.data.tags.includes(tag))
    return paginate(filterPosts, {
      pageSize: config.content?.blogPageSize || 8,
      params: { tag:tagSegment(tag) }, props:{tag}
    })
  })
}
