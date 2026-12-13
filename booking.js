const times=['10:00','11:30','13:00','14:30','16:00','17:30']
const weekdays=new Intl.DateTimeFormat('ru-RU',{weekday:'short',timeZone:'UTC'})
const dateLabels=new Intl.DateTimeFormat('ru-RU',{day:'numeric',month:'short',timeZone:'UTC'})
const fullDates=new Intl.DateTimeFormat('ru-RU',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'})
const today=()=>new Date(Date.now()+3*60*60*1000)

function makeDays(booked=[]){
  const now=today()
  const min=now.getTime()+90*60*1000
  const start=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),now.getUTCDate(),12))
  const days=[]
  const reserved=new Set(booked)
  for(let offset=0;offset<18&&days.length<10;offset++){
    const date=new Date(start)
    date.setUTCDate(date.getUTCDate()+offset)
    if(date.getUTCDay()===0)continue
    const dateValue=date.toISOString().slice(0,10)
    const slots=times.filter(time=>{
      const value=dateValue+' '+time
      return Date.parse(value.replace(' ','T')+'+03:00')>=min&&!reserved.has(value)
    })
    if(slots.length)days.push({value:dateValue,label:dateLabels.format(date),weekday:weekdays.format(date).replace('.',''),slots})
  }
  return days
}
function formatMinsk(value){
  const [date,time]=value.split(' ')
  const d=new Date(date+'T12:00:00Z')
  const day=weekdays.format(d).replace('.','')
  const monthDate=fullDates.format(d)
  return day[0].toLocaleUpperCase('ru-RU')+day.slice(1)+', '+monthDate+' · '+time
}
module.exports={makeDays,formatMinsk}
