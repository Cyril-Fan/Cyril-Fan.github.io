import { CODE_COPY_FEEDBACK_DURATION_MS } from './ui-feedback'
export async function enhanceArticle(root:HTMLElement){
  const en=(root.closest('[lang]')?.getAttribute('lang')||root.ownerDocument.documentElement.lang).startsWith('en')
  const copyLabel=en?'Copy':'复制',copiedLabel=en?'Copied':'已复制'
  for(const pre of root.querySelectorAll<HTMLPreElement>('pre:not(.shiki)')){
    const code=pre.querySelector('code');if(!code)continue
    const html=await (await import('./content-render')).highlightCode(code.textContent||'',(code.className.match(/language-(\S+)/)||[])[1]||'text',code.dataset.meta||'')
    if(!pre.isConnected)continue
    const wrap=document.createElement('div');wrap.innerHTML=html;pre.replaceWith(wrap.firstElementChild!)
  }
  for(const button of root.querySelectorAll<HTMLButtonElement>('[data-copy-code]')){
    if(button.dataset.bound)continue;button.dataset.bound='true'
    button.textContent=copyLabel;button.setAttribute('aria-label',en?'Copy code':'复制代码')
    let resetTimer:ReturnType<typeof setTimeout>|undefined,copyVersion=0
    button.onclick=async()=>{
      const version=++copyVersion
      clearTimeout(resetTimer)
      try {
        await navigator.clipboard.writeText(button.closest('.article-code')!.querySelector('code')!.textContent||'')
        if(version!==copyVersion||!button.isConnected)return
        button.textContent=copiedLabel
        resetTimer=setTimeout(()=>{button.textContent=copyLabel},CODE_COPY_FEEDBACK_DURATION_MS)
      } catch {
        if(version===copyVersion&&button.isConnected)button.textContent=en?'Select & copy':'请选中后复制'
      }
    }
  }
  const images=[...root.querySelectorAll<HTMLImageElement>('img.zoomable:not([data-preview-zoom])')]
  images.forEach(img=>img.dataset.previewZoom='true')
  if(images.length)(await import('medium-zoom')).default(images,{background:'hsl(var(--background) / 0.85)'})
}
