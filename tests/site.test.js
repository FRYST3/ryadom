const {test,before,after}=require('node:test')
const assert=require('node:assert/strict')
const {people,themes}=require('../content')
process.env.NODE_ENV='test'
delete process.env.SITE_ORIGIN
const app=require('../server')
const db=require('../db')
const email='test-'+require('node:crypto').randomUUID()+'@example.org'
let server,base
before(async()=>{
  await db.init()
  server=app.listen(0,'127.0.0.1')
  await require('node:events').once(server,'listening')
  base='http://127.0.0.1:'+server.address().port
})
after(async()=>{
  server?.close()
  try{await db.pool.execute('DELETE FROM users WHERE email=?',[email])}
  finally{await db.pool.end()}
})
const get=(url,cookie='')=>fetch(base+url,{headers:{cookie},redirect:'manual'})
const post=(url,body,cookie='',origin=base)=>fetch(base+url,{method:'POST',headers:{cookie,origin},body:new URLSearchParams(body),redirect:'manual'})
test('Публичные страницы и все внутренние ссылки',async()=>{
  const queue=new Set(['/','/ui-kit.html',...people.map(p=>'/psychologists/'+p.slug),...themes.map(t=>'/services/'+t.id)])
  for(const path of queue){
    const res=await get(path)
    assert.equal(res.status,200,path)
    if(!res.headers.get('content-type').includes('text/html')){await res.arrayBuffer();continue}
    const html=await res.text()
    assert.match(html,/<title>.+<\/title>/)
    for(const [,url] of html.matchAll(/(?:href|src)="(\/[^"]*)"/g))queue.add(url.split('#')[0])
  }
  assert.ok(queue.has('/terms')&&queue.has('/register')&&queue.has('/faq'))
  assert.equal((await get('/psychologists/unknown')).status,404)
  assert.equal((await get('/services/unknown')).status,404)
})
test('Регистрация, ограничения, сессия и повторный вход',async()=>{
  const account={name:'<b>Тест</b>',email:email.toUpperCase(),password:'development-only123',consent:'on'}
  assert.equal((await get('/account')).headers.get('location'),'/login')
  assert.equal((await post('/register',account,'','https://invalid.example')).status,403)
  for(const error of [{email:'broken'},{name:'  '},{password:'123'},{consent:''}]){
    assert.equal((await post('/register',{...account,...error})).status,400)
  }
  const register=await post('/register',account)
  assert.equal(register.status,303)
  const set=register.headers.get('set-cookie')
  assert.match(set,/HttpOnly/)
  assert.match(set,/SameSite=Lax/)
  const cookie=set.split(';')[0]
  const html=await (await get('/account',cookie)).text()
  assert.match(html,/&lt;b&gt;Тест&lt;\/b&gt;/)
  assert.ok(!html.includes(account.password))
  const stored=await db.findUser(email)
  assert.equal(stored.hash.length,64)
  assert.equal((await post('/register',{...account,email})).status,409)
  assert.equal((await post('/logout',{},cookie)).status,303)
  assert.equal((await get('/account',cookie)).status,302)
  assert.equal((await post('/login',{...account,password:'incorrect'})).status,401)
  const login=await post('/login',account)
  assert.equal(login.headers.get('location'),'/account')
  assert.notEqual(cookie,login.headers.get('set-cookie').split(';')[0])
  const [rows]=await db.pool.execute('SELECT COUNT(*) AS n FROM sessions WHERE user_id=?',[stored.id])
  assert.equal(rows[0].n,1)
})
