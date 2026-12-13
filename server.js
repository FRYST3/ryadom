const express = require('express')
const helmet = require('helmet')
const path = require('node:path')
const {existsSync} = require('node:fs')
const {createHash,timingSafeEqual} = require('node:crypto')
const {people, themes, reviews} = require('./content')
const db=require('./db')
const {makeDays}=require('./booking')
const app = express()
app.set('view engine','ejs')
app.set('views',path.join(__dirname,'views'))
app.use(helmet({contentSecurityPolicy:{directives:{'upgrade-insecure-requests':null}},strictTransportSecurity:false,referrerPolicy:{policy:'same-origin'}}))
const previewKey=process.env.PREVIEW_KEY
if(previewKey){
  const previewCookie=createHash('sha256').update(previewKey).digest('hex')
  const matches=(a,b)=>{
    const left=Buffer.from(a||'')
    const right=Buffer.from(b||'')
    return left.length===right.length&&timingSafeEqual(left,right)
  }
  app.use((req,res,next)=>{
    res.set('Cache-Control','no-store')
    res.set('Referrer-Policy','no-referrer')
    const cookie=req.headers.cookie?.match(/(?:^|;\s*)ryadom_preview=([a-f0-9]{64})(?:;|$)/)?.[1]
    if(matches(cookie,previewCookie))return next()
    const query=new URL(req.originalUrl,'http://127.0.0.1').searchParams
    if(['GET','HEAD'].includes(req.method)&&matches(query.get('preview'),previewKey)){
      res.cookie('ryadom_preview',previewCookie,{httpOnly:true,secure:true,sameSite:'lax',path:'/',maxAge:6*60*60*1000})
      query.delete('preview')
      const clean=req.path+(query.size?'?'+query.toString():'')
      return res.redirect(303,clean)
    }
    return res.status(404).send('Страница не найдена')
  })
}
app.use(express.static(path.join(__dirname,'public'),{maxAge:'1h'}))
app.use(express.urlencoded({extended:false,limit:'8kb'}))
Object.assign(app.locals,{people,themes,reviews,...require('./guide'),icon:require('./icons'),
  price:n=>new Intl.NumberFormat('ru-RU').format(n)+' ₽',
  photo:p=>existsSync(path.join(__dirname,'public','photos',p.slug+'.jpg')),
  nav:[['/psychologists','Психологи'],['/services','С чем поможем'],['/how','Как это работает'],['/#reviews','Отзывы'],['/faq','Вопросы']]
})
app.use((req,res,next)=>{
  res.set('Cache-Control','private, no-store')
  res.locals.current=req.path
  res.locals.user=null
  res.locals.description='Подберите психолога для онлайн-консультации по теме, опыту и стоимости. Знакомьтесь со специалистами и читайте отзывы о встречах.'
  next()
})
require('./auth')(app)
const page=(view,title,props={})=>(req,res)=>res.render(view,{title,...props})
app.get('/',page('home','Психолог онлайн — подбор специалиста'))
app.get('/psychologists',page('catalog','Психологи онлайн'))
app.get('/favorites',page('catalog','Избранное'))
app.get('/services',page('guide','Темы консультаций'))
app.get('/services/:id',(req,res,next)=>{
  const theme=themes.find(t=>t.id===req.params.id)
  if(!theme)return next()
  res.render('guide',{title:theme.label+' — консультация психолога',theme,description:theme.description})
})
app.get('/how',page('guide','Как проходит онлайн-консультация'))
app.get('/faq',page('guide','Частые вопросы'))
app.get('/privacy',page('legal','Политика конфиденциальности'))
app.get('/terms',page('legal','Пользовательское соглашение'))
app.get('/booking/:slug',async(req,res,next)=>{
  const p=people.find(p=>p.slug===req.params.slug)
  if(!p)return next()
  const days=makeDays(await db.bookedSlots(p.slug))
  res.render('booking',{title:'Выбор времени — '+p.name,p,days,error:'',description:'Выберите удобное время для заявки на консультацию с '+p.name+'.'})
})
app.post('/booking/:slug',async(req,res,next)=>{
  const p=people.find(p=>p.slug===req.params.slug)
  if(!p)return next()
  if(!res.locals.user)return res.redirect(303,'/login?next='+encodeURIComponent('/booking/'+p.slug))
  const startsAt=typeof req.body.startsAt==='string'?req.body.startsAt:''
  const days=makeDays(await db.bookedSlots(p.slug))
  const available=days.some(day=>day.slots.some(time=>startsAt===day.value+'T'+time))
  if(!available){
    const newDays=makeDays(await db.bookedSlots(p.slug))
    return res.status(409).render('booking',{title:'Выбор времени — '+p.name,p,days:newDays,error:'Это время уже недоступно. Выберите другой вариант.',description:'Выберите удобное время для заявки на консультацию с '+p.name+'.'})
  }
  try{
    await db.createBooking({userId:res.locals.user.id,person:p,startsAt})
  }catch(error){
    if(error.code==='ER_DUP_ENTRY'){
      const newDays=makeDays(await db.bookedSlots(p.slug))
      return res.status(409).render('booking',{title:'Выбор времени — '+p.name,p,days:newDays,error:'Это время только что выбрали. Укажите другое.',description:'Выберите удобное время для заявки на консультацию с '+p.name+'.'})
    }
    throw error
  }
  res.redirect(303,'/account?booking=success')
})
app.post('/booking/:slug/cancel/:id',async(req,res,next)=>{
  if(!res.locals.user)return res.redirect(303,'/login')
  if(!/^\d+$/.test(req.params.id))return next()
  const removed=await db.cancelBooking(res.locals.user.id,req.params.id)
  res.redirect(303,'/account?booking='+(removed?'cancelled':'missing'))
})
app.get('/psychologists/:slug',(req,res,next)=>{
  const p=people.find(p=>p.slug===req.params.slug)
  if(!p) return next()
  res.render('profile',{title:p.name+' — '+p.role.toLowerCase(),description:p.intro,p})
})
app.use((req,res)=>res.status(404).render('error',{title:'Страница не найдена'}))
app.use((err,req,res,next)=>{
  if(err.status!==413) console.error(err.code||err.name)
  res.status(err.status||500).send('Не удалось открыть страницу. Попробуйте ещё раз.')
})
if(require.main===module){
  const port=Number(process.env.PORT||3000)
  db.init().then(()=>{
    setInterval(()=>db.cleanup().catch(err=>console.error(err.code)),3600000).unref()
    app.listen(port,process.env.HOST||'127.0.0.1',()=>console.log('Рядом · MySQL · http://127.0.0.1:'+port))
  }).catch(async err=>{
    console.error('Нет подключения к MySQL. Проверьте .env и доступ к базе.',err.code)
    await db.pool.end()
    process.exitCode=1
  })
}
module.exports=app
