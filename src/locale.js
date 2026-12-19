// No saved preference. A bare link always opens in English.
const initial = new URLSearchParams(globalThis.location?.search).get('lang')
export let chinese = initial === 'zh' || initial === 'zh-CN'
export const tr = (en,zh) => chinese ? zh : en
export const shotName = i => tr(['Center','Triple','Off-center'],['正中','连击','偏心'])[i]
export const moldName = i => tr(['Berry','Mint','Orange'],['莓果','薄荷','蜜橙'])[i]

export function initLanguage(onChange){
  const links = [...document.querySelectorAll('[data-lang]')]
  const fields = []
  for(const [key,attr] of [['zh',null],['zh-title','title'],['zh-label','aria-label'],['zh-content','content']]){
    for(const el of document.querySelectorAll('[data-'+key+']')){
      const en = attr ? el.getAttribute(attr) : el.textContent
      const cn = el.getAttribute('data-'+key)
      fields.push(()=>{
        if(attr) el.setAttribute(attr,tr(en,cn))
        else el.textContent=tr(en,cn)
      })
    }
  }
  const update=()=>{
    document.documentElement.lang=tr('en','zh-CN')
    fields.forEach(render=>render())
    for(const link of links) link.setAttribute('aria-pressed',link.dataset.lang===tr('en','zh'))
  }
  for(const link of links)link.addEventListener('click',()=>{
    const lang=link.dataset.lang
    if(lang===tr('en','zh'))return
    chinese=lang==='zh'
    const url=new URL(location.href)
    url.searchParams.set('lang',lang)
    history.replaceState(history.state,'',url)
    update()
    onChange()
  })
  update()
}
