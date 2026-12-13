const db = require('./db')
const {randomBytes, scrypt, timingSafeEqual, createHash} = require('node:crypto')
const {promisify} = require('node:util')
const {rateLimit} = require('express-rate-limit')
const derive=promisify(scrypt)
const digest=value=>createHash('sha256').update(value).digest('hex')
const hash=(password,salt)=>derive(password,salt,64,{N:32768,r:8,p:3,maxmem:64*1024*1024})
const ttl=7*24*60*60*1000
const cookie={httpOnly:true,sameSite:'lax',secure:process.env.NODE_ENV==='production',path:'/'}

module.exports=function auth(app){
  app.use(async(req,res,next)=>{
    const token=req.headers.cookie?.match(/(?:^|;\s*)ryadom=([a-f0-9]{64})(?:;|$)/)?.[1]
    if(token){
      req.sessionKey=digest(token)
      res.locals.user=await db.sessionUser(req.sessionKey)
    }
    if(req.method==='POST'){
      const origin=req.get('origin')
      const expected=process.env.SITE_ORIGIN||((cookie.secure?'https':'http')+'://'+req.get('host'))
      if(origin!==expected||req.get('sec-fetch-site')==='cross-site')return res.status(403).send('Обновите страницу и повторите попытку.')
    }
    next()
  })
  const title=req=>req.path==='/register'?'Регистрация':'Вход'
  const safeNext=value=>typeof value==='string'&&/^\/booking\/[a-z0-9-]+$/.test(value)?value:'/account'
  const form=(req,res,error='',status=200)=>{
    const {email,name}=req.body||{}
    const next=safeNext(req.body?.next||req.query.next)
    res.status(status).render('auth',{title:title(req),error,email:typeof email==='string'?email:'',name:typeof name==='string'?name:'',next})
  }
  const limits=rateLimit({windowMs:15*60*1000,limit:18,standardHeaders:'draft-8',legacyHeaders:false,
    handler:(req,res)=>form(req,res,'Слишком много попыток. Попробуйте через 15 минут.',429)})
  app.get(['/login','/register'],(req,res)=>res.locals.user?res.redirect(303,safeNext(req.query.next)):form(req,res))
  app.post(['/login','/register'],limits,async(req,res)=>{
    if(res.locals.user)return res.redirect(303,'/account')
    const body=req.body||{}
    const registering=req.path==='/register'
    const name=typeof body.name==='string'?body.name.trim():''
    const email=typeof body.email==='string'?body.email.trim().toLowerCase():''
    const password=body.password
    const fail=(message,code=400)=>form(req,res,message,code)
    if(registering&&(!name||name.length>60))return fail('Укажите имя до 60 символов.')
    if(email.length>254||!/^[^@\s]+@[^@\s.]+(?:\.[^@\s.]+)+$/.test(email))return fail('Проверьте адрес электронной почты.')
    if(typeof password!=='string'||password.length<8||password.length>128)return fail('Пароль должен содержать от 8 до 128 символов.')
    let uid,newUser
    if(registering){
      if(body.consent!=='on')return fail('Подтвердите, что ознакомились с условиями.')
      const salt=randomBytes(16).toString('hex')
      const key=await hash(password,salt)
      newUser={name,email,salt,hash:key}
    }else{
      const user=await db.findUser(email)
      const key=await hash(password,user?.salt||randomBytes(16).toString('hex'))
      if(!user||!timingSafeEqual(key,user.hash))return fail('Неверная почта или пароль.',401)
      uid=user.id
    }
    const token=randomBytes(32).toString('hex')
    try{
      await db.startSession({newUser,userId:uid,previous:req.sessionKey,token:digest(token),expires:Date.now()+ttl})
    }catch(error){
      if(registering&&error.code==='ER_DUP_ENTRY')return fail('Этот адрес уже зарегистрирован. Попробуйте войти.',409)
      throw error
    }
    res.cookie('ryadom',token,{...cookie,maxAge:ttl}).redirect(303,safeNext(body.next))
  })
  app.post('/logout',async(req,res)=>{
    await db.logout(req.sessionKey)
    res.clearCookie('ryadom',cookie).redirect(303,'/')
  })
  app.get('/account',async(req,res)=>{
    if(!res.locals.user)return res.redirect('/login')
    const bookings=await db.bookingsForUser(res.locals.user.id)
    const {formatMinsk}=require('./booking')
    res.render('account',{title:'Личный кабинет',bookings,formatMinsk,bookingStatus:req.query.booking})
  })
}
