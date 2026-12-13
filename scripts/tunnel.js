const {spawn,execFileSync}=require('node:child_process')
const {randomBytes}=require('node:crypto')
const {createInterface}=require('node:readline')
const {once}=require('node:events')
const {existsSync}=require('node:fs')

// Keep the app's .env and access key out of the SSH process.
const sshEnv={...process.env}
delete sshEnv.PREVIEW_KEY
const key=randomBytes(32).toString('hex')
let db,mysql,server,ssh,input,timeout,link
let closing=false

function stop(message){
  if(closing)return
  closing=true
  clearTimeout(timeout)
  input?.close()
  if(ssh?.pid && ssh.exitCode===null)ssh.kill()
  server?.close()
  server?.closeAllConnections()
  db?.pool.end().catch(()=>{})
  if(mysql?.exitCode===null)mysql.kill()
  if(message){
    console.error(message)
    process.exitCode=1
  }else console.log('Доступ закрыт.')
}

function readAddress(line){
  const plain=line.replace(/\x1b\[[0-9;?]*[a-z]/gi,'')
  const host=plain.match(/\b([a-z0-9-]+(?:\.app)?\.(?:lhr\.life|localhost\.run))\s+tunneled\b/i)?.[1]
  if(!host||closing)return
  clearTimeout(timeout)
  const url='https://'+host
  if(url===process.env.SITE_ORIGIN)return
  process.env.SITE_ORIGIN=url
  console.log(link?'\nАдрес изменился. Отправьте новую ссылку.':'\nСсылка для просмотра')
  link=url+'/?preview='+key
  console.log(link)
  console.log('\nEnter — скопировать ссылку. Чтобы закрыть доступ, введите 0 и нажмите Enter.')
  console.log('Пока идёт показ, оставьте окно открытым.')
}

async function start(){
  if(process.platform!=='win32')throw Error('Для этой команды нужна Windows.')
  process.env.NODE_ENV='production'
  process.env.PREVIEW_KEY=key
  process.env.SITE_ORIGIN='https://pending.invalid'
  db=require('../db')
  console.log('Подключаемся к MySQL…')
  try{await db.init()}catch(error){
    const local=require('./local-mysql')
    if(error.code!=='ECONNREFUSED'||process.env.MYSQL_HOST!=='127.0.0.1'||
      Number(process.env.MYSQL_PORT)!==local.port||!existsSync('data/mysql-data'))throw error
    mysql=await local.run()
    mysql.once('exit',()=>stop('MySQL остановлен. Запустите показ заново.'))
    await db.init()
  }
  // Only forward the protected instance, never an existing development server.
  server=require('../server').listen(0,'127.0.0.1')
  await once(server,'listening')
  console.log('Получаем временный адрес…')
  ssh=spawn('ssh.exe',['-F','none','-T','-o','BatchMode=yes','-o','StrictHostKeyChecking=accept-new',
    '-o','ExitOnForwardFailure=yes','-o','ServerAliveInterval=30','-o','ConnectTimeout=15',
    '-R','80:127.0.0.1:'+server.address().port,'nokey@localhost.run'],
    {env:sshEnv,windowsHide:true,stdio:['pipe','pipe','pipe']})
  ssh.once('error',()=>stop('Не удалось запустить OpenSSH. Проверьте наличие ssh.exe.'))
  ssh.once('close',()=>stop('Туннель отключён. Проверьте интернет и запустите tunnel.cmd заново.'))
  for(const stream of [ssh.stdout,ssh.stderr]){
    createInterface({input:stream,crlfDelay:Infinity}).on('line',readAddress)
  }
  timeout=setTimeout(()=>stop('Сервис не выдал адрес. Попробуйте снова через минуту.'),45000)
  input=createInterface({input:process.stdin,output:process.stdout})
  input.on('line',value=>{
    if(value.trim()==='0')return stop()
    if(!link||value.trim())return
    try{
      execFileSync('clip.exe',{input:link,windowsHide:true,env:sshEnv})
      console.log('Ссылка скопирована.')
    }catch{console.log('Скопируйте полную ссылку из окна вручную.')}
  })
  input.on('SIGINT',()=>stop())
  input.on('close',()=>stop())
  process.once('SIGINT',()=>stop())
  process.once('SIGTERM',()=>stop())
  process.once('SIGHUP',()=>stop())
}
start().catch(error=>stop('Не удалось запустить показ. '+(error.code||error.message)))
