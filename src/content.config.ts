import { defineCollection } from 'astro:content'
import { z } from 'astro/zod'
import { contentFiles } from './lib/content-loader'
import { ARTICLE_LIMITS, normalizeTags } from '../supabase/functions/_shared/content-rules'
const heroImage=z.looseObject({src:z.string(),alt:z.string().optional(),inferSize:z.boolean().optional(),width:z.number().positive().optional(),height:z.number().positive().optional(),color:z.string().optional()}).optional()
const blogSchema=z.looseObject({title:z.string().max(ARTICLE_LIMITS.title),description:z.string().max(ARTICLE_LIMITS.description),publishDate:z.coerce.date(),updatedDate:z.coerce.date().optional(),heroImage,tags:z.array(z.string()).default([]).transform(normalizeTags),category:z.string().optional(),language:z.string().optional(),draft:z.boolean().default(false),comment:z.boolean().default(true),pixivLink:z.string().optional(),source:z.string().optional()})
const blog=defineCollection({loader:contentFiles('blog'),schema:blogSchema})
const blogEn=defineCollection({loader:contentFiles('blogEn'),schema:blogSchema})
const postCollections=defineCollection({loader:contentFiles('collection'),schema:z.looseObject({title:z.string(),title_en:z.string().optional(),description:z.string().optional(),description_en:z.string().optional(),heroImage,bloglist:z.array(z.string()).default([])})})
export const collections={blog,blogEn,postCollections}
