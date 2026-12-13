const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)]
const menu=$('.menu'),nav=$('#nav')
function toggle(open){
  menu.setAttribute('aria-expanded',open)
  nav.classList.toggle('open',open)
}
menu.onclick=()=>toggle(!nav.classList.contains('open'))
document.addEventListener('click',e=>{if(!menu.contains(e.target))toggle(false)})
document.addEventListener('keydown',e=>{if(e.key==='Escape')toggle(false)})
let saved=new Set()
function readSaved(){
  try{saved=new Set(JSON.parse(localStorage.getItem('saved')||'[]'))}catch{}
}
function hearts(){
  for(const b of $$('[data-save]')){
    const checked=saved.has(b.dataset.save)
    b.setAttribute('aria-pressed',checked)
    b.setAttribute('aria-label',checked?'Убрать из избранного':'В избранное')
  }
  $('.bookmark').classList.toggle('filled',saved.size>0)
}
let timer
function notice(text){
  const toast=$('.toast')
  clearTimeout(timer)
  toast.textContent=text
  toast.hidden=false
  timer=setTimeout(()=>toast.hidden=true,2300)
}
for(const button of $$('[data-save]')) button.onclick=()=>{
  const id=button.dataset.save
  saved.has(id)?saved.delete(id):saved.add(id)
  try{
    localStorage.setItem('saved',JSON.stringify([...saved]))
    notice(saved.has(id)?'Добавлено в избранное':'Удалено из избранного')
  }catch{notice('Список доступен до обновления страницы')}
  hearts()
  render()
}
const list=$('.listing'),dialog=$('#filters'),form=dialog?.querySelector('form')
const cards=$$('.card'),mode=list?.dataset.mode,more=$('.more')
let limit=4
function valid(key,value){
  return form&&Array.from(form.elements[key].options).some(o=>o.value===value)?value:''
}
const active={topic:'',gender:'',price:''}
function restore(){
  readSaved()
  hearts()
  if(!list)return
  const hash=new URLSearchParams(location.hash.slice(1))
  for(const key in active)active[key]=valid(key,hash.get(key))
  limit=history.state?.limit||4
  render()
}
function matches(c,criteria){
  const {topic,gender,price}=criteria
  return (!topic||c.dataset.topics.split(' ').includes(topic))&&(!gender||c.dataset.gender===gender)&&(!price||Number(c.dataset.price)<=Number(price))
}
function fragment(){
  const q=new URLSearchParams()
  for(const key in active)if(active[key])q.set(key,active[key])
  return q.size?'#'+q:''
}
function render(){
  if(!list)return
  let count=0
  for(const card of cards){
    const show=mode==='favorites'?saved.has(card.dataset.id):matches(card,active)
    if(show)count++
    card.hidden=!show||(mode==='home'&&count>limit)
  }
  $('.empty').hidden=count>0
  if(more)more.hidden=count<=limit
  if(mode==='favorites')return
  for(const b of $$('[data-topic]')){
    b.setAttribute('aria-pressed',active.topic===b.dataset.topic)
    if(active.topic===b.dataset.topic){
      const strip=b.parentElement
      strip.scrollLeft=b.offsetLeft-strip.offsetLeft-(strip.clientWidth-b.offsetWidth)/2
    }
  }
  const badge=$('.extra span')
  badge.textContent=Number(!!active.price)+Number(!!active.gender)
  badge.hidden=badge.textContent==='0'
  if($('.all'))$('.all').href='/psychologists'+fragment()
}
function apply(next){
  Object.assign(active,next)
  limit=4
  history.replaceState({limit},'',location.pathname+fragment())
  render()
}
if(list){
  for(const b of $$('[data-topic]'))b.onclick=()=>apply({topic:b.dataset.topic})
  for(const b of $$('[data-open]'))b.onclick=()=>{
    for(const key in active){
      const select=form.elements[key]
      select.value=active[key]
      select.dispatchEvent(new Event('change'))
    }
    form.onchange()
    dialog.showModal()
  }
  form.onchange=()=>{
    const draft=Object.fromEntries(new FormData(form))
    const n=cards.filter(c=>matches(c,draft)).length
    form.querySelector('[type=submit]').textContent=n?'Показать анкеты ('+n+')':'Нет совпадений'
    form.querySelector('[type=submit]').disabled=!n
  }
  form.onsubmit=e=>{
    e.preventDefault()
    dialog.close()
    apply(Object.fromEntries(new FormData(form)))
    list.scrollIntoView({block:'start'})
  }
  for(const b of $$('[data-reset]'))b.onclick=()=>{
    if(dialog.open){form.reset();form.onchange()}else apply({topic:'',price:'',gender:''})
  }
  $('[data-close]').onclick=()=>dialog.close()
  dialog.onclick=e=>{if(e.target===dialog)dialog.close()}
  if(more)more.onclick=()=>{limit+=4;history.replaceState({limit},'');render()}
}
restore()
window.addEventListener('pageshow',restore)
window.addEventListener('hashchange',restore)
window.addEventListener('storage',restore)
const booking=$('[data-booking]')
if(booking){
  const dateInput=booking.elements.startsAt
  let selectedDay=booking.querySelector('[data-day][aria-pressed=true]')?.dataset.day||''
  const update=()=>{
    const time=booking.querySelector('.timeOption[aria-pressed=true]')?.dataset.time||''
    dateInput.value=selectedDay&&time?selectedDay+'T'+time:''
    const submit=booking.querySelector('[type=submit]')
    if(submit)submit.disabled=!dateInput.value
  }
  for(const button of booking.querySelectorAll('[data-day]'))button.onclick=()=>{
    selectedDay=button.dataset.day
    booking.querySelectorAll('[data-day]').forEach(item=>item.setAttribute('aria-pressed',String(item===button)))
    booking.querySelectorAll('[data-day-group]').forEach(group=>group.hidden=group.dataset.dayGroup!==selectedDay)
    booking.querySelectorAll('.timeOption').forEach(item=>item.setAttribute('aria-pressed','false'))
    update()
  }
  for(const button of booking.querySelectorAll('.timeOption'))button.onclick=()=>{
    booking.querySelectorAll('.timeOption').forEach(item=>item.setAttribute('aria-pressed',String(item===button)))
    update()
  }
  update()
}
const reviews=$('.reviewList')
if(reviews){
  $('[data-next]').onclick=()=>reviews.append(reviews.firstElementChild)
  $('[data-prev]').onclick=()=>reviews.prepend(reviews.lastElementChild)
}
