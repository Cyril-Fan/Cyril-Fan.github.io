export type Field={key:string;label:string;en?:string;type?:'text'|'textarea'|'markdown'|'image'|'checkbox'|'group'|'list'|'number'|'date'|'select';fields?:Field[];options?:string[]}
const t=(key:string,label:string,en?:string):Field=>({key,label,en})
const m=(key:string,label:string,en?:string):Field=>({key,label,en,type:'markdown'})
const list=(key:string,label:string,fields:Field[],en?:string):Field=>({key,label,en,type:'list',fields})
const g=(key:string,label:string,fields:Field[],en?:string):Field=>({key,label,en,type:'group',fields})
export const friendFields:Field[]=[t('name','名称','Name'),t('intro','简介','Description'),t('link','网站地址','Website'),{...t('avatar','头像','Avatar'),type:'image'},t('feed','RSS / Atom')]
const profileFields:Field[]=[
 t('name','显示姓名','Display name'),t('homeName','首页姓名','Home name'),t('role','身份','Role'),t('spoiler','悬停介绍','Spoiler'),
 {...t('intro','首页介绍','Home introduction'),type:'textarea'},m('about','关于正文','About body'),t('photoAlt','照片说明','Photo description'),
 {...t('interests','研究兴趣（留空沿用学术页，每行一项）','Interests (one per line, blank follows Academic)'),type:'textarea'},
 g('education','学历',[
  {...t('first','第一学历','First education'),type:'textarea'},
  {...t('second','第二学历','Second education'),type:'textarea'}
 ],'Education'),t('contactIntro','联系介绍','Contact introduction')
]
const links=[t('type','链接类型','Type'),t('href','链接地址','URL'),t('label','显示文字（可选）','Label (optional)')]
const academicFields:Field[]=[
 m('background','学术背景','Background'),t('cv','简历链接（可选）','CV link (optional)'),
 list('interests','研究兴趣',[t('title','标题','Title'),t('description','说明','Description'),{...t('icon','图标','Icon'),type:'select',options:['cpu','brain','image','robot','code','book','earth']}],'Research interests'),
 list('publications','论文',[
  t('title','标题','Title'),t('venue','会议 / 期刊','Venue'),t('year','年份','Year'),
  {...t('type','类型','Type'),type:'select',options:['conference','journal','workshop','preprint']},
  {...t('status','状态','Status'),type:'select',options:['published','accepted','under-review','preprint']},
  list('authors','作者',[t('name','姓名','Name'),t('homepage','主页','Homepage'),{...t('isMe','本人','Me'),type:'checkbox'},{...t('isEqual','共同一作','Equal contribution'),type:'checkbox'},{...t('isCoreContributor','核心贡献者','Core contributor'),type:'checkbox'},{...t('role','角色','Role'),type:'select',options:['','corresponding','project-leader']}],'Authors'),
  {...t('authorsAlphabetical','作者按字母排列','Alphabetical authors'),type:'checkbox'},
  {...t('abstract','摘要','Abstract'),type:'textarea'},{...t('image','论文配图（可选）','Publication image (optional)'),type:'image'},t('imageAlt','图片说明','Image description'),list('links','相关链接',links,'Links'),
  {...t('citations','引用数（可选）','Citations (optional)'),type:'number'}
 ],'Publications'),
 list('projects','项目',[t('title','名称','Title'),{...t('description','说明','Description'),type:'textarea'},t('category','分类','Category'),t('year','年份（可选）','Year (optional)'),{...t('status','状态','Status'),type:'select',options:['active','completed','archived']},{...t('image','图片','Image'),type:'image'},t('imageAlt','图片说明','Image description'),list('links','相关链接',links,'Links')],'Projects')
]
export const jsonFields:Record<string,Field[]>={
 profile:[
  g('zh','中文',profileFields),g('en','English',profileFields),
  {...t('avatar','主页头像','Home avatar'),type:'image'},{...t('photo','关于页照片','About photo'),type:'image'},
  t('email','公开联系邮箱','Public email'),t('github','GitHub 用户名','GitHub username'),
  t('acwingUrl','AcWing 个人主页','AcWing profile URL'),t('zhihuUrl','知乎个人主页','Zhihu profile URL'),
  t('schoolUrl','学校链接','School link')
 ],
 academic:[g('zh','中文',academicFields),g('en','English',academicFields)]
}
export const articleFields:Field[]=[t('title','标题','Title'),{...t('description','摘要','Description'),type:'textarea'},{...t('publishDate','发布日期','Publish date'),type:'date'},{...t('updatedDate','更新日期（可选）','Updated date (optional)'),type:'date'},t('category','分类','Category'),t('tags','标签（逗号分隔）','Tags (comma separated)'),g('heroImage','封面 / Cover',[{...t('src','图片','Image'),type:'image'},t('alt','图片说明','Alt text'),t('color','主题色（可选）','Accent (optional)')]),t('source','来源链接（可选）','Source URL (optional)'),t('pixivLink','Pixiv 作品编号（保留原字段）','Pixiv artwork ID (legacy)'),{...t('comment','允许评论','Enable comments'),type:'checkbox'},{...t('draft','在网站中隐藏（提交后源码仍公开）','Hide on the site (committed source remains public)'),type:'checkbox'}]
export const collectionFields:Field[]=[t('title','标题','Title'),t('title_en','英文标题','English title'),{...t('description','介绍','Description'),type:'textarea'},{...t('description_en','英文介绍','English description'),type:'textarea'},g('heroImage','封面 / Cover',[{...t('src','图片','Image'),type:'image'},t('alt','图片说明','Alt text')]),{...t('bloglist','文章网址顺序（每行一个）','Article slugs in order (one per line)'),type:'textarea'}]

const optionLabels:Record<string,[string,string]>={
  conference:['会议','Conference'],journal:['期刊','Journal'],workshop:['研讨会','Workshop'],preprint:['预印本','Preprint'],
  published:['已发表','Published'],accepted:['已接收','Accepted'],'under-review':['审稿中','Under review'],
  corresponding:['通讯作者','Corresponding author'],'project-leader':['项目负责人','Project lead'],
  active:['进行中','Active'],completed:['已完成','Completed'],archived:['已归档','Archived'],
  cpu:['芯片','Chip'],brain:['大脑','Brain'],image:['图像','Image'],robot:['机器人','Robot'],
  code:['代码','Code'],book:['书籍','Book'],earth:['地球','Globe']
}
export function optionLabel(value:string,en:boolean){
  return optionLabels[value]?.[en?1:0]||value||'—'
}
