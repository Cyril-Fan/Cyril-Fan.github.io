import { unified } from 'unified'
import type { MarkdownHeading } from 'astro'
import type { Blockquote, Nodes as MdNode, Paragraph, Parent as MdParent, Root as MdRoot, RootContent } from 'mdast'
import type { Element as HtmlElement, Nodes as HtmlNode, Root as HtmlRoot } from 'hast'
import remarkParse from 'remark-parse'
import remarkGfm from 'remark-gfm'
import remarkMath from 'remark-math'
import remarkRehype from 'remark-rehype'
import rehypeSanitize, { defaultSchema } from 'rehype-sanitize'
import rehypeKatex from 'rehype-katex'
import rehypeStringify from 'rehype-stringify'
import { Icons } from '../libs/icons.ts'

/** Data-only theme syntax shared by the editor and published articles. */
export function prepareThemeSource(source: string): string {
  let fence='',math=false
  return source.split(/\r\n?|\n/).map(line=>{
    const marker=line.match(/^\s*(`{3,}|~{3,})(.*)$/)
    if(fence){
      // A closing fence must use the same character, be at least as long and stand alone.
      if(marker?.[1].startsWith(fence)&&!marker[2].trim())fence=''
      return line
    }
    if(marker&&!math&&!(marker[1][0]==='`'&&marker[2].includes('`'))){fence=marker[1];return line}
    if(/^\s*\$\$/.test(line)&&((line.match(/\$\$/g)||[]).length%2))math=!math
    if(math)return line
    let value=line
    const open=line.match(/^\s*<(Aside|Collapse|Steps|Spoiler)((?:\s+(?:type|title)="[^"<>]*")*)\s*>\s*$/)
    if(open){
      const title=open[2].match(/\btitle="([^"]*)"/)?.[1]||'',type=open[2].match(/\btype="([^"]*)"/)?.[1]||'note'
      value=':::'+(open[1]==='Aside'?type:open[1]==='Collapse'?'details':open[1].toLowerCase())+' '+title
    }else if(/^\s*<\/(?:Aside|Collapse|Steps|Spoiler)>\s*$/.test(line))value=':::'
    if(/^\s*:::(?:(?:note|tip|caution|danger|details|steps|spoiler)(?:\s.*)?)?\s*$/.test(value))return '\n'+value+'\n'
    return value
  }).join('\n')
}
function themeBlocks(){
  return (tree:MdRoot)=>{
    const marker=(n:RootContent)=>n.type==='paragraph'&&n.children?.length===1&&n.children[0].type==='text'?n.children[0].value.trim():null
    const process=(children:RootContent[]):RootContent[]=>{
      const output:RootContent[]=[]
      for(let i=0;i<children.length;i++){
        const m=marker(children[i])?.match(/^:::(note|tip|caution|danger|details|steps|spoiler)(?:\s+(.*))?$/)
        if(m){
          let depth=1,j=i+1
          for(;j<children.length;j++){const value=marker(children[j]);if(/^:::\w/.test(value||''))depth++;else if(value===':::')depth--;if(!depth)break}
          if(!depth){
            const kind=m[1],title=m[2]|| (kind==='details'?'Details':kind.toUpperCase()),content=process(children.slice(i+1,j)) as Blockquote['children']
            const heading:Paragraph={type:'paragraph',data:{hName:kind==='details'?'summary':'p',hProperties:{className:['theme-block-title']}},children:[{type:'text',value:title}]}
            output.push({type:'blockquote',data:{hName:kind==='details'?'details':kind==='steps'?'div':'aside',hProperties:{className:['theme-block','theme-'+kind]}},children:kind==='steps'?content:[heading,...content]});i=j;continue
          }
        }
        const n=children[i]
        if('children' in n){
          const parent:MdParent=n
          parent.children=process(parent.children)
        }
        output.push(n)
      }
      return output
    };tree.children=process(tree.children)
  }
}
function codeMetadata(){
  return (tree:MdRoot)=>{
    const walk=(n:MdNode)=>{
      if(n.type==='code'&&n.meta){
        n.data||={}
        n.data.hProperties={...n.data.hProperties,dataMeta:n.meta}
      }
      if('children' in n)n.children.forEach(walk)
    }
    walk(tree)
  }
}

function classesOf(node:HtmlElement){
  const value=node.properties.className
  return Array.isArray(value)||typeof value==='string'?value:[]
}
/** Reuse Axi's trusted Aside icons and Steps presentation after sanitizing author input.
 * This does not permit author-supplied SVG, CSS, scripts or arbitrary MDX components. */
function themePresentation(options: { en?: boolean } = {}){
  const icons={note:'info',tip:'bulb',caution:'alert',danger:'octangon'} as const
  return (tree:HtmlRoot)=>{
    const walk=(node:HtmlNode)=>{
      if(node.type==='element'){
        const classes=classesOf(node)
        const kind=(Object.keys(icons) as (keyof typeof icons)[]).find(k=>classes.includes('theme-'+k))
        if(node.tagName==='aside'){
          const title=node.children.find((n):n is HtmlElement=>n.type==='element'&&classesOf(n).includes('theme-block-title'))
          const path=kind&&Icons[icons[kind]].match(/<path fill="currentColor" d="([^"]+)"/)?.[1]
          if(title&&path)title.children.unshift({type:'element',tagName:'svg',properties:{className:['theme-block-icon'],viewBox:'0 0 24 24',width:22,height:22,ariaHidden:'true',focusable:'false'},children:[{type:'element',tagName:'path',properties:{fill:'currentColor',d:path},children:[]}]})
          if(title&&classes.includes('theme-spoiler')){
            title.tagName='label'
            title.children.unshift({
              type:'element', tagName:'input',
              properties:{ type:'checkbox', className:['theme-spoiler-toggle','sr-only'], ariaLabel:options.en?'Show spoiler content':'显示隐藏内容' },
              children:[]
            })
          }
        }
        if(classes.includes('theme-steps'))for(const list of node.children.filter((n):n is HtmlElement=>n.type==='element'&&n.tagName==='ol')){
          list.properties||={};list.properties.className=['sl-steps'];list.properties.role='list'
          const start=Number(list.properties.start??1)
          if(Number.isSafeInteger(start))list.properties.style='--sl-steps-start: '+(start-1)
        }
      }
      if('children' in node)node.children.forEach(walk)
    };walk(tree)
  }
}
function articleStructure(options:{en?:boolean;headings?:MarkdownHeading[]}={}){
  return (tree:HtmlRoot)=>{
    const used=new Set(['content','content-header','sidebar','to-top-btn','mobile-page-contents','header-navigation','footnote-label'])
    const nextSuffix=new Map<string,number>()
    const text=(n:HtmlNode):string=>{
      if(n.type==='text')return n.value
      if(n.type==='element'&&n.tagName==='img')return String(n.properties.alt||'')
      return 'children' in n?n.children.map(text).join(''):''
    }
    const visit=(n:HtmlNode)=>{
      if(n.type==='element'&&/^h[1-6]$/.test(n.tagName)){
        const label=text(n).trim()
        const slug=label.toLowerCase().replace(/\s+/g,'-').replace(/[^\p{L}\p{N}_-]/gu,'')||'section'
        const base=slug==='comments'?'article-comments':slug
        let id=String(n.properties.id||base)
        if(!n.properties.id){
          let suffix=nextSuffix.get(base)||1
          while(used.has(id))id=base+'-'+suffix++
          nextSuffix.set(base,suffix)
          n.properties.id=id
        }
        used.add(id)
        // Read the label before KaTeX adds its visual and accessibility representations.
        if(label&&!classesOf(n).includes('sr-only'))options.headings?.push({depth:Number(n.tagName[1]),slug:id,text:label})
        n.children.push({type:'element',tagName:'a',properties:{href:'#'+id,className:['anchor'],'ariaLabel':options.en?'Link to section':'跳转到此章节'},children:[{type:'text',value:'#'}]})
      }
      if(n.type==='element'&&n.tagName==='img'){n.properties||={};n.properties.className=['zoomable'];n.properties.loading='lazy'}
      if(n.type==='element'&&n.tagName==='a'&&/^https:\/\//.test(String(n.properties.href||''))){n.properties.target='_blank';n.properties.rel=['noopener','noreferrer'];n.properties.className=['external-link']}
      if('children' in n)n.children.forEach(visit)
    };visit(tree)
  }
}

/** Raw HTML is text, not executable content, in both previews and published posts. */
export function literalArticleHtml() {
  return (tree: MdRoot) => {
    const walk = (node: MdParent) => {
      node.children = node.children.map(n => {
        if (n.type === 'html') return { type:'text', value:n.value }
        if ('children' in n) walk(n)
        return n
      })
    }; walk(tree)
  }
}
export function boundedArticleMath() {
  return (tree: MdRoot) => {
    let count=0
    const walk=(node: MdParent)=>{
      node.children=node.children.map(n=>{
        if((n.type==='math'||n.type==='inlineMath')&&(++count>256||n.value.length>2000))return {type:'text',value:`${n.type==='math'?'$$':'$'}${n.value}${n.type==='math'?'$$':'$'}`}
        if('children' in n)walk(n)
        return n
      })
    };walk(tree)
  }
}
export const articleMathOptions = { trust:false, strict:'ignore' as const, maxExpand:100, maxSize:10 }
export function articleMarkdown(source: string,en=false,headings?:MarkdownHeading[]): string {
  return String(unified().use(remarkParse).use(remarkGfm).use(remarkMath).use(literalArticleHtml).use(themeBlocks).use(codeMetadata).use(boundedArticleMath)
    // remark-rehype already prefixes footnote IDs. Raw HTML is literal text, so
    // sanitizing a second prefix would break every footnote/back-reference link.
    .use(remarkRehype,{footnoteLabel:en?'Footnotes':'脚注',footnoteBackLabel:en?'Back to reference':'返回引用'}).use(rehypeSanitize,{...defaultSchema,clobberPrefix:'',tagNames:[...defaultSchema.tagNames!,'aside','details','summary'],attributes:{...defaultSchema.attributes,'*':[...(defaultSchema.attributes?.['*']||[]),['className',/^theme-/]],code:[['className',/^language-./,'math-inline','math-display'],'dataMeta']}})
    .use(themePresentation,{en}).use(articleStructure,{en,headings}).use(rehypeKatex,articleMathOptions).use(rehypeStringify).processSync(prepareThemeSource(source.slice(0,500000))))
}
