// Optional, project-local Windows setup. Never modifies an installed MySQL service.
const {existsSync,writeFileSync,unlinkSync,readFileSync}=require('node:fs')
const {resolve,join}=require('node:path')
const {randomBytes}=require('node:crypto')
const {spawn,execFileSync}=require('node:child_process')
const mysql=require('mysql2/promise')
const {setTimeout:wait}=require('node:timers/promises')
const base=resolve('data/mysql-8.4.13.1-winx64')
const exe=join(base,'bin','mysqld.exe')
const dir=resolve('data/mysql-data')
const init=resolve('data/first-start.sql')
const port=Number(process.env.DEMO_MYSQL_PORT||3307)
const options=['--no-defaults','--basedir='+base,'--datadir='+dir,'--log-error='+resolve('data/mysql.log')]
function prepare(){
  if(existsSync('.env'))throw Error('Для существующего .env используйте уже настроенный сервер MySQL.')
  const secret=()=>randomBytes(32).toString('hex')
  const root=secret(),password=secret()
  execFileSync(exe,[...options,'--initialize'],{windowsHide:true})
  const sql=[
    "ALTER USER 'root'@'localhost' IDENTIFIED BY '"+root+"';",
    "CREATE USER 'ryadom'@'127.0.0.1' IDENTIFIED BY '"+password+"';"
  ]
  for(const name of ['ryadom','ryadom_test']){
    sql.push('CREATE DATABASE '+name+' CHARACTER SET utf8mb4;',
      'GRANT CREATE, REFERENCES, SELECT, INSERT, DELETE ON '+name+".* TO 'ryadom'@'127.0.0.1';")
  }
  writeFileSync('data/mysql-admin.txt',root,{flag:'wx',mode:0o600})
  writeFileSync(init,sql.join('\n')+'\n',{flag:'wx',mode:0o600})
  writeFileSync('.env',['MYSQL_HOST=127.0.0.1','MYSQL_PORT='+port,'MYSQL_USER=ryadom',
    'MYSQL_PASSWORD='+password,'MYSQL_DATABASE=ryadom','MYSQL_TEST_DATABASE=ryadom_test',
    'MYSQL_PUBLIC_KEY=data/mysql-data/public_key.pem',''].join('\n'),{flag:'wx',mode:0o600})
}
async function run(){
  if(!existsSync(exe))throw Error('Распакуйте ZIP MySQL 8.4.13.1 для Windows в data/.')
  if(!existsSync(dir))prepare()
  process.loadEnvFile()
  const first=existsSync(init)
  const args=[...options,'--port='+port,'--bind-address=127.0.0.1','--mysqlx=OFF','--skip-name-resolve']
  if(first)args.push('--init-file='+init)
  const child=spawn(exe,args,{stdio:'inherit',windowsHide:true})
  child.on('exit',code=>{process.exitCode=code||0})
  for(let i=0;i<60&&child.exitCode===null;i++){
    await wait(500)
    try{
      const db=await mysql.createConnection({host:'127.0.0.1',port,user:'ryadom',
        serverPublicKey:readFileSync(join(dir,'public_key.pem')),
        password:process.env.MYSQL_PASSWORD,database:'ryadom',connectTimeout:1000})
      await db.end()
      if(first)unlinkSync(init)
      console.log('MySQL · 127.0.0.1:'+port)
      return child
    }catch{}
  }
  throw Error('Проверьте data/mysql.log и доступность порта 3307.')
}
if(require.main===module)run().catch(err=>{console.error(err.message);process.exitCode=1})
module.exports={run,base,exe,port}
