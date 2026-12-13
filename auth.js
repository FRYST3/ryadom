const {DatabaseSync} = require('node:sqlite')
const {randomBytes, scrypt, timingSafeEqual, createHash} = require('node:crypto')
const {promisify} = require('node:util')
const {mkdirSync} = require('node:fs')
const path = require('node:path')
const {rateLimit} = require('express-rate-limit')
const derive=promisify(scrypt)
const digest=value=>createHash('sha256').update(value).digest('hex')
const hash=(password,salt)=>derive(password,salt,64,{N:32768,r:8,p:3,maxmem:64*1024*1024})
const ttl=7*24*60*60*1000
const cookie={httpOnly:true,sameSite:'lax',secure:process.env.NODE_ENV==='production',path:'/'}

module.exports=function auth(app){
  const filename=process.env.DB_PATH || path.join(__dirname,'data','accounts.sqlite')
  if(filename!==':memory:') mkdirSync(path.dirname(filename),{recursive:true})
  const db=new DatabaseSync(filename)
  db.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;')
  db.exec('CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, salt TEXT NOT NULL, hash BLOB NOT NULL)')
  db.exec('CREATE TABLE IF NOT EXISTS sessions (key TEXT PRIMARY KEY, user_id INTEGER REFERENCES users(id) ON DELETE CASCADE, expires INTEGER NOT NULL)')
  const removeSession=db.prepare('DELETE FROM sessions WHERE key=? OR expires<=?')
  const lookup=db.prepare('SELECT users.name,users.email FROM sessions JOIN users ON sessions.user_id=users.id WHERE key=? AND expires>?')
  const cleanup=db.prepare('DELETE FROM sessions WHERE expires<=?')
  cleanup.run(Date.now())
  setInterval(()=>cleanup.run(Date.now()),3600000).unref()
  app.use((req,res,next)=>{
    const token=req.headers.cookie?.match(/(?:^|;\s*)ryadom=([a-f0-9]{64})(?:;|$)/)?.[1]
    if(token){
      req.sessionKey=digest(token)
      res.locals.user=lookup.get(req.sessionKey,Date.now())||null
    }
    if(req.method==='POST'){
      const origin=req.get('origin')
      const expected=process.env.SITE_ORIGIN||((cookie.secure?'https':'http')+'://'+req.get('host'))
      if(origin!==expected||req.get('sec-fetch-site')==='cross-site')return res.status(403).send('Обновите страницу и повторите попытку.')
    }
    next()
  })
  const title=req=>req.path==='/register'?'Регистрация':'Вход'
  const form=(req,res,error='',status=200)=>{
    const {email,name}=req.body||{}
    res.status(status).render('auth',{title:title(req),error,email:typeof email==='string'?email:'',name:typeof name==='string'?name:''})
  }
  const limits=rateLimit({windowMs:15*60*1000,limit:18,standardHeaders:'draft-8',legacyHeaders:false,
    handler:(req,res)=>form(req,res,'Слишком много попыток. Попробуйте через 15 минут.',429)})
  app.get(['/login','/register'],(req,res)=>res.locals.user?res.redirect('/account'):form(req,res))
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
    let uid
    if(registering){
      if(body.consent!=='on')return fail('Подтвердите, что ознакомились с условиями.')
      const salt=randomBytes(16).toString('hex')
      const key=await hash(password,salt)
      const result=db.prepare('INSERT INTO users(name,email,salt,hash) VALUES (?,?,?,?) ON CONFLICT(email) DO NOTHING').run(name,email,salt,key)
      if(!result.changes)return fail('Адрес уже зарегистрирован. Попробуйте войти.',409)
      uid=result.lastInsertRowid
    }else{
      const user=db.prepare('SELECT id,salt,hash FROM users WHERE email=?').get(email)
      const key=await hash(password,user?.salt||randomBytes(16).toString('hex'))
      if(!user||!timingSafeEqual(key,user.hash))return fail('Неверная почта или пароль.',401)
      uid=user.id
    }
    const token=randomBytes(32).toString('hex')
    removeSession.run(req.sessionKey||'',Date.now())
    db.prepare('INSERT INTO sessions VALUES (?,?,?)').run(digest(token),uid,Date.now()+ttl)
    res.cookie('ryadom',token,{...cookie,maxAge:ttl}).redirect(303,'/account')
  })
  app.post('/logout',(req,res)=>{
    removeSession.run(req.sessionKey||'',Date.now())
    res.clearCookie('ryadom',cookie).redirect(303,'/')
  })
  app.get('/account',(req,res)=>{
    if(!res.locals.user)return res.redirect('/login')
    res.render('account',{title:'Личный кабинет'})
  })
}
