const mysql=require('mysql2/promise')
const {existsSync,readFileSync}=require('node:fs')
const path=require('node:path')
const envFile=path.join(__dirname,'.env')
if(existsSync(envFile))process.loadEnvFile(envFile)
const env=process.env
const testing=env.NODE_ENV==='test'
const database=testing?env.MYSQL_TEST_DATABASE:env.MYSQL_DATABASE
if(!database||!env.MYSQL_USER||!env.MYSQL_PASSWORD){
  throw Error('Заполните настройки MySQL в .env по примеру .env.example')
}
if(testing&&(!database.endsWith('_test')||database.toLowerCase()===env.MYSQL_DATABASE?.toLowerCase())){
  throw Error('Для тестов укажите отдельную MYSQL_TEST_DATABASE с суффиксом _test')
}
const pool=mysql.createPool({
  host:env.MYSQL_HOST||'127.0.0.1',
  port:Number(env.MYSQL_PORT||3306),
  user:env.MYSQL_USER,password:env.MYSQL_PASSWORD,database,
  serverPublicKey:env.MYSQL_PUBLIC_KEY?readFileSync(env.MYSQL_PUBLIC_KEY):undefined,
  ssl:env.MYSQL_SSL_CA?{ca:readFileSync(env.MYSQL_SSL_CA),rejectUnauthorized:true,verifyIdentity:true}:undefined,
  charset:'utf8mb4',connectionLimit:8,queueLimit:80,
  connectTimeout:5000,enableKeepAlive:true
})

async function init(){
  const schema=readFileSync(path.join(__dirname,'schema.sql'),'utf8')
  for(const sql of schema.split(';').filter(s=>s.trim()))await pool.query(sql)
  await cleanup()
}
async function cleanup(){
  await pool.execute('DELETE FROM sessions WHERE expires <= ?', [Date.now()])
}
async function findUser(email){
  const [rows]=await pool.execute('SELECT id,salt,hash FROM users WHERE email=?',[email])
  return rows[0]
}
async function sessionUser(token){
  const [rows]=await pool.execute(
    'SELECT u.name,u.email FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires>?',
    [token,Date.now()])
  return rows[0]||null
}
async function logout(token){
  if(token)await pool.execute('DELETE FROM sessions WHERE token_hash=?',[token])
}
// A failed session insert must not leave a half-finished registration.
async function startSession({newUser,userId,previous,token,expires}){
  const connection=await pool.getConnection()
  try{
    await connection.beginTransaction()
    if(newUser){
      const {name,email,salt,hash}=newUser
      const [result]=await connection.execute('INSERT INTO users(name,email,salt,hash) VALUES (?,?,?,?)',[name,email,salt,hash])
      userId=result.insertId
    }
    if(previous)await connection.execute('DELETE FROM sessions WHERE token_hash=?',[previous])
    await connection.execute('INSERT INTO sessions(token_hash,user_id,expires) VALUES (?,?,?)',[token,userId,expires])
    await connection.commit()
  }catch(error){
    await connection.rollback()
    throw error
  }finally{connection.release()}
}
module.exports={pool,init,cleanup,findUser,sessionUser,logout,startSession}
