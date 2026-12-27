import { ARTICLE_LIMITS, PROFILE, pathKind } from '../../supabase/functions/_shared/git-content'
import { siteDate } from '../../supabase/functions/_shared/content-rules'
import { optionLabel, type Field } from './content-fields'

export const el=<K extends keyof HTMLElementTagNameMap>(tag:K,text='',className='')=>{const n=document.createElement(tag);n.textContent=text;n.className=className;return n}
type EditorUI = {
  en: boolean
  current: string
  t: (zh:string,en:string)=>string
  btn: (text:string,action:()=>unknown,cls?:string)=>HTMLButtonElement
  confirm: (title:string,lines:string[])=>Promise<boolean>
  markdownArea: (value:string,change:(text:string)=>void)=>HTMLElement
  imageUrl: (url:string)=>Promise<string>
  imagePicker: (use:(path:string)=>unknown)=>Promise<void>
}

export function renderFields(ui:EditorUI,fields:Field[],value:Record<string,unknown>,changed:()=>void,prefix=''):HTMLElement{
    const box=el('div','','cms-form')
    for(const f of fields){
      const title=ui.en?(f.en||f.label):f.label
      if(f.type==='group'){
        const group=value[f.key]??=(f.key==='education'?{first:'',second:''}:{})
        if(typeof group!=='object'||Array.isArray(group))throw new Error('Invalid field group')
        if(f.key==='education'){
          const section=el('section','','cms-form');section.append(el('h3',title),el('p',ui.t('每框依次填写学校、专业、就读时间，各占一行。第二学历留空则不显示；填写后排在第一学历上方。','Enter school, major and dates on separate lines. Leave the second education empty to hide it; otherwise it appears first.'),'cms-hint'),renderFields(ui,f.fields!,group as Record<string,unknown>,changed,prefix+f.key+'.'));box.append(section);continue
        }
        const details=el('details');details.open=!prefix&&(!['zh','en'].includes(f.key)||f.key===(ui.en?'en':'zh'));details.append(el('summary',title))
        details.append(renderFields(ui,f.fields!,group as Record<string,unknown>,changed,prefix+f.key+'.'));box.append(details);continue
      }
      if(f.type==='list'){
        const items=value[f.key]??=[]
        if(!Array.isArray(items))throw new Error('Invalid field list')
        const section=el('section','','cms-array');section.append(el('h3',title))
        const rows=el('div');section.append(rows)
        const expanded=new Set<Record<string,unknown>>()
        const render=()=>{rows.replaceChildren();items.forEach((item:Record<string,unknown>,i:number)=>{
          const row=el('details','','cms-row'),summary=el('summary');row.open=expanded.has(item)
          const updateTitle=()=>{summary.textContent=(i+1)+'. '+(item.title||item.name||item.type||title)};updateTitle();row.append(summary)
          row.addEventListener('toggle',()=>{if(row.isConnected){if(row.open)expanded.add(item);else expanded.delete(item)}})
          const controls=el('div','','cms-row-footer')
          const move=(delta:number)=>{const j=i+delta;if(j<0||j>=items.length)return;expanded.add(item);[items[i],items[j]]=[items[j],items[i]];changed();render();rows.children[j]?.querySelector<HTMLElement>('summary')?.focus()}
          for(const [delta,label]of [[-1,ui.t('上移','Move up')],[1,ui.t('下移','Move down')]] as const){const button=ui.btn(delta===-1?'↑':'↓',()=>move(delta));button.title=label;button.setAttribute('aria-label',label);button.disabled=i+delta<0||i+delta>=items.length;controls.append(button)}
          controls.append(ui.btn(ui.t('移除','Remove'),async()=>{if(await ui.confirm(ui.t('移除此条目？','Remove this item?'),[String(item.title||item.name||title)])){items.splice(i,1);expanded.delete(item);changed();render()}}))
          row.append(renderFields(ui,f.fields!,item,()=>{changed();updateTitle()},prefix+f.key+'.'+i+'.'),controls);rows.append(row)
        })};render()
        const footer=el('div','','cms-row-footer');footer.append(ui.btn(ui.t('添加条目','Add item'),()=>{const defaults=(fields:Field[]):Record<string,unknown>=>Object.fromEntries(fields.map(x=>[x.key,x.type==='group'?defaults(x.fields!):x.type==='list'?[]:x.type==='checkbox'?false:x.type==='select'?x.options?.[0]||'':x.type==='number'?undefined:'']));const item=defaults(f.fields!);items.push(item);expanded.add(item);changed();render();rows.lastElementChild?.querySelector<HTMLInputElement>('input')?.focus()}));section.append(footer);box.append(section);continue
      }
      const label=el('label',title),id='field-'+prefix+f.key
      if(f.type==='markdown'){const area=ui.markdownArea(String(value[f.key]||''),text=>{value[f.key]=text;changed()});const input=area.querySelector('textarea')!;input.id=id;label.htmlFor=id;const group=el('div');group.append(label,area);box.append(group);continue}
      const input=f.type==='textarea'?el('textarea'):f.type==='select'?el('select'):el('input')
      input.id=id;input.name=prefix+f.key;label.htmlFor=id
      if(input instanceof HTMLTextAreaElement&&prefix.endsWith('education.'))input.rows=3
      if(input instanceof HTMLSelectElement)for(const option of f.options||[]){const o=el('option',optionLabel(option,ui.en));o.value=option;input.append(o)}
      if(input instanceof HTMLInputElement)input.type=f.type==='checkbox'?'checkbox':f.type==='date'?'date':f.type==='number'?'number':'text'
      if(f.type==='checkbox'){
        const checked=value[f.key]??(f.key==='comment'&&pathKind(ui.current)==='post')
        ;(input as HTMLInputElement).checked=checked===true
      }else{
        const raw=String(value[f.key]??'')
        input.value=raw
        // Date controls reject timestamps. Keep the source intact until edited.
        if(f.type==='date'&&!input.value&&Number.isFinite(Date.parse(raw)))input.value=siteDate(new Date(raw))
      }
      input.addEventListener('input',()=>{
        if(f.type==='checkbox')value[f.key]=(input as HTMLInputElement).checked
        else if(f.type==='number')value[f.key]=input.value===''?undefined:Number(input.value)
        else value[f.key]=input.value
        if(f.key==='interests')delete value.hideInterests
        changed()
        if(f.type==='image')void showImage()
      })
      label.append(input)
      if(!prefix&&pathKind(ui.current)==='post'&&(f.key==='title'||f.key==='description')){
        const limit=ARTICLE_LIMITS[f.key],counter=el('small','','cms-muted')
        const count=()=>{
          const left=limit-input.value.length
          counter.hidden=left>10
          counter.textContent=left>=0?ui.t('还可输入 '+left+' 字',left+' characters left'):ui.t('超出 '+(-left)+' 字',(-left)+' characters over')
          input.setAttribute('aria-invalid',String(left<0))
        }
        input.addEventListener('input',count);count();label.append(counter)
      }
      let showImage=async()=>{}
      if(f.type==='image'){
        const image=el('img');image.alt=title;image.className='cms-field-image';image.hidden=!value[f.key]
        showImage=async()=>{
          const src=input.value
          image.hidden=!src
          if(!src){image.removeAttribute('src');return}
          try{
            const resolved=await ui.imageUrl(src)
            if(input.value===src){image.src=resolved;image.alt=title}
          }catch{
            if(input.value!==src)return
            image.removeAttribute('src');image.alt=ui.t('暂时无法预览','Preview unavailable')
          }
        }
        const controls=el('div','','cms-field-actions')
        controls.append(ui.btn(ui.t('选择 / 上传图片','Select / upload image'),()=>ui.imagePicker(path=>{value[f.key]=path;input.value=path;changed();void showImage()})))
        if(!(ui.current===PROFILE&&f.key==='avatar'))controls.append(ui.btn(ui.t('清除','Clear'),()=>{value[f.key]='';input.value='';changed();void showImage()}))
        const group=el('div','','cms-image-field');group.append(label,controls,image)
        if(ui.current===PROFILE&&f.key==='avatar')group.append(el('p',ui.t('发布前仅本地暂存。发布时头像、资料引用和可安全清理的旧图一起提交；主页、站长评论与固定友链头像地址同步更新。','Local only until Publish. The avatar, profile reference and safe unused-image removal are committed together; home, owner comments and the permanent avatar URL stay in sync.'),'cms-hint'))
        box.append(group);void showImage();continue
      }
      box.append(label)
    }
    return box
  }

export function markdownCommands(t:EditorUI['t']){
    const commands:[string,string,string,string][]=[
      ['H2','\n## ','\n',t('标题','Heading')],['H3','\n### ','\n',t('小标题','Subheading')],['B','**','**',t('粗体','bold')],['I','*','*',t('斜体','italic')],['S','~~','~~',t('删除线','strike')],
      [t('引用','Quote'),'\n> ','\n',t('引用内容','Quotation')],[t('列表','List'),'\n- ','\n',t('条目','Item')],['1.','\n1. ','\n',t('条目','Item')],['☑','\n- [ ] ','\n',t('任务','Task')],
      [t('链接','Link'),'[','](https://example.com)',t('链接文字','Link text')],
      [t('表格','Table'),'\n','\n','| A | B |\n| --- | --- |\n| 1 | 2 |'],
      [t('脚注','Footnote'),'','',t('说明[^note]\n\n[^note]: 脚注内容','Text[^note]\n\n[^note]: Footnote')],
      [t('代码','Code'),'\n'+String.fromCharCode(96).repeat(3)+'python\n','\n'+String.fromCharCode(96).repeat(3)+'\n','print("Hello")'],
      ['∑','$$\n','\n$$','E = mc^2'],['x²','$','$','x^2'],
      [t('提示块','Aside'),'\n:::note '+t('提示','Note')+'\n','\n:::\n',t('提示内容','Your note')],
      [t('折叠块','Collapse'),'\n:::details '+t('点击展开','Show details')+'\n','\n:::\n',t('折叠内容','Details')],
      [t('步骤','Steps'),'\n:::steps\n','\n:::\n',t('1. 第一步\n2. 第二步','1. First step\n2. Second step')]
    ]
  return commands
}

export function splitDivider(panes:HTMLElement,t:EditorUI['t']){
    // Only the gap is draggable. Single-pane and mobile layouts ignore it.
    const divider=el('div','','cms-divider')
    divider.tabIndex=0
    divider.setAttribute('role','separator');divider.setAttribute('aria-orientation','vertical')
    divider.setAttribute('aria-label',t('调整编辑区宽度','Resize editing pane'))
    let ratio=50
    const resize=(value:number)=>{
      ratio=Math.round(Math.max(30,Math.min(70,value)))
      panes.style.setProperty('--split',ratio+'%')
      divider.setAttribute('aria-valuenow',String(ratio))
    }
    divider.setAttribute('aria-valuemin','30');divider.setAttribute('aria-valuemax','70')
    divider.onpointerdown=e=>divider.setPointerCapture(e.pointerId)
    divider.onpointermove=e=>{
      if(!divider.hasPointerCapture(e.pointerId))return
      const bounds=panes.getBoundingClientRect()
      resize(100*(e.clientX-bounds.left)/bounds.width)
    }
    divider.ondblclick=()=>resize(50)
    divider.onkeydown=e=>{
      if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();resize(ratio+(e.key==='ArrowRight'?5:-5))}
    }
    resize(50)
  return divider
}
