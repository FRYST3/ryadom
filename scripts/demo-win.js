const {createHash}=require('node:crypto')
const {createReadStream,existsSync,mkdirSync}=require('node:fs')
const {execFileSync}=require('node:child_process')
const {createServer}=require('node:net')
const {resolve,basename}=require('node:path')
const {run,base,exe,port}=require('./local-mysql')

async function available(port){
  return new Promise((ok,fail)=>{
    const listener=createServer()
    listener.once('error',()=>fail(Error('Порт '+port+' уже занят. Проверьте, запущена ли демоверсия.')))
    listener.listen(port,'127.0.0.1',()=>listener.close(ok))
  })
}
async function download(){
  const file=basename(base)+'.zip'
  const zip=resolve('data',file)
  mkdirSync('data',{recursive:true})
  if(!existsSync(zip)){
    console.log('Загрузка MySQL Community Server для Windows (268 МБ)…')
    execFileSync('curl.exe',['-fL','--retry','2','https://cdn.mysql.com/Downloads/MySQL-8.4/'+file,'-o',zip],{stdio:'inherit'})
  }
  const sha=createHash('sha256')
  for await(const part of createReadStream(zip))sha.update(part)
  if(sha.digest('hex')!=='b96b13299bd0e74deaf543ae77d7aea5dac57bfae24ae30902d8899912a43382')
    throw Error('Архив повреждён. Уберите '+zip+' и повторите запуск.')
  console.log('Распаковка и настройка базы…')
  execFileSync('tar.exe',['-xf',zip,'-C','data'],{stdio:'inherit'})
}
async function start(){
  if(process.platform!=='win32')throw Error('Для этой системы см. ручной запуск в README.')
  process.env.HOST='127.0.0.1'
  process.env.NODE_ENV='development'
  await available(Number(process.env.PORT||3000))
  await available(port)
  if(!existsSync(exe))await download()
  const mysql=await run()
  const {spawn}=require('node:child_process')
  execFileSync(process.execPath,['scripts/photos.js'],{stdio:'inherit'})
  const site=spawn(process.execPath,['server.js'],{stdio:'inherit',windowsHide:true})
  site.on('exit',code=>{
    if(mysql.exitCode===null)mysql.kill()
    process.exitCode=code||0
  })
  mysql.on('exit',()=>{if(site.exitCode===null)site.kill()})
}
start().catch(err=>{console.error(err.message);process.exitCode=1})
