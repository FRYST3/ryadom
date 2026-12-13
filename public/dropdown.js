// The original select remains the form value and the no-script fallback.
function enhanceDropdown(select){
  const field=select.parentElement
  const label=select.labels[0]
  const trigger=document.createElement('button')
  const menu=document.createElement('div')
  trigger.type='button'
  trigger.id=select.id+'-button'
  trigger.className='picker'
  trigger.setAttribute('role','combobox')
  trigger.setAttribute('aria-expanded','false')
  trigger.setAttribute('aria-haspopup','listbox')
  label.htmlFor=trigger.id
  label.id=select.id+'-label'
  menu.id=select.id+'-list'
  menu.className='choices'
  menu.hidden=true
  menu.setAttribute('role','listbox')
  menu.setAttribute('aria-labelledby',label.id)
  trigger.setAttribute('aria-controls',menu.id)
  const options=Array.from(select.options,(option,i)=>{
    const item=document.createElement('div')
    item.id=menu.id+'-'+i
    item.setAttribute('role','option')
    item.textContent=option.label
    item.addEventListener('pointermove',e=>{
      if(e.pointerType==='mouse')highlight(i,false)
    })
    item.onclick=()=>choose(i)
    menu.append(item)
    return item
  })
  select.hidden=true
  field.append(trigger,menu)
  let index=0, prefix='', timer
  function sync(){
    trigger.textContent=select.selectedOptions[0].label
    options.forEach((item,i)=>item.setAttribute('aria-selected',i===select.selectedIndex))
  }
  function highlight(i,scroll=true){
    options[index].classList.remove('active')
    index=Math.max(0,Math.min(options.length-1,i))
    const item=options[index]
    item.classList.add('active')
    trigger.setAttribute('aria-activedescendant',item.id)
    if(scroll){
      const top=item.offsetTop-5, bottom=item.offsetTop+item.offsetHeight+5
      if(top<menu.scrollTop)menu.scrollTop=top
      if(bottom>menu.scrollTop+menu.clientHeight)menu.scrollTop=bottom-menu.clientHeight
    }
  }
  function place(){
    const box=trigger.getBoundingClientRect()
    const above=box.top-16,below=innerHeight-box.bottom-16
    const up=below<menu.scrollHeight+2&&above>below
    Object.assign(menu.style,{
      width:box.width+'px',left:box.left+'px',
      maxHeight:Math.max(0,up?above:below)+'px',
      top:up?'auto':box.bottom+6+'px',
      bottom:up?innerHeight-box.top+6+'px':'auto'
    })
  }
  function close(){
    menu.hidden=true
    prefix=''
    trigger.setAttribute('aria-expanded','false')
    trigger.removeAttribute('aria-activedescendant')
    window.removeEventListener('resize',place)
    document.removeEventListener('scroll',onScroll,true)
    document.removeEventListener('pointerdown',outside,true)
  }
  function onScroll(e){
    if(e.target!==menu)close()
  }
  function outside(e){
    if(!field.contains(e.target))close()
  }
  function open(){
    trigger.focus({preventScroll:true})
    menu.hidden=false
    trigger.setAttribute('aria-expanded','true')
    place()
    highlight(select.selectedIndex)
    window.addEventListener('resize',place)
    document.addEventListener('scroll',onScroll,true)
    document.addEventListener('pointerdown',outside,true)
  }
  function choose(i){
    select.selectedIndex=i
    close()
    select.dispatchEvent(new Event('change',{bubbles:true}))
    trigger.focus({preventScroll:true})
  }
  trigger.onclick=()=>menu.hidden?open():close()
  menu.onmousedown=e=>e.preventDefault()
  trigger.onblur=close
  trigger.onkeydown=e=>{
    const key=e.key
    if(key==='Tab'){close();return}
    if(key==='Escape'&&!menu.hidden){
      e.preventDefault()
      e.stopPropagation()
      close()
      return
    }
    if(e.ctrlKey||e.metaKey||e.altKey)return
    if(key==='Enter'||key===' '){
      e.preventDefault()
      if(menu.hidden)open()
      else choose(index)
      return
    }
    if(['ArrowDown','ArrowUp','Home','End'].includes(key)){
      e.preventDefault()
      if(menu.hidden)open()
      const targets={Home:0,End:options.length-1,ArrowDown:index+1,ArrowUp:index-1}
      highlight(targets[key])
    }else if(key.length===1){
      e.preventDefault()
      if(menu.hidden)open()
      prefix+=key.toLowerCase()
      clearTimeout(timer)
      timer=setTimeout(()=>prefix='',650)
      const match=options.findIndex(o=>o.textContent.toLowerCase().startsWith(prefix))
      if(match>=0)highlight(match)
    }
  }
  select.addEventListener('change',sync)
  select.form?.addEventListener('reset',()=>queueMicrotask(sync))
  field.closest('dialog')?.addEventListener('close',close)
  sync()
}
document.querySelectorAll('.field select').forEach(enhanceDropdown)
