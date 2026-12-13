const assert=require('node:assert/strict')
const {chromium}=require('playwright')
process.env.DB_PATH=':memory:'
process.env.NODE_ENV='test'
delete process.env.SITE_ORIGIN
const server=require('../server').listen(0,'127.0.0.1',async()=>{
  let browser
  try{
    browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined})
    const baseURL='http://127.0.0.1:'+server.address().port
    const page=await browser.newPage({baseURL})
    page.setDefaultTimeout(4500)
    const errors=[]
    page.on('pageerror',err=>errors.push(err.message))
    for(const width of [320,390,768,1024,1280,1440]){
      await page.setViewportSize({width,height:850})
      for(const path of ['/','/login','/register','/psychologists','/psychologists/mitrich','/services','/how','/privacy','/faq','/favorites']){
        await page.goto(path)
        await page.evaluate(()=>document.fonts.ready)
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Горизонтальная прокрутка '+path+' '+width)
      }
    }
    await page.goto('/')
    await page.click('[data-open]')
    await page.selectOption('[name=price]','3000')
    await page.selectOption('[name=topic]','loss')
    await page.click('dialog [type=submit]')
    assert.equal(await page.locator('.card:visible').count(),1)
    await page.click('.card:visible .save')
    await page.click('.bookmark')
    assert.equal(await page.locator('.card:visible').count(),1)
    await page.click('.card:visible .save')
    assert.ok(await page.locator('.empty').isVisible())
    await page.goto('/')
    await page.click('.more')
    assert.equal(await page.locator('.card:visible').count(),8)
    await page.click('[data-next]')
    await page.click('summary >> nth=0')
    assert.ok(await page.locator('details[open]').isVisible())
    await page.setViewportSize({width:375,height:760})
    await page.click('.menu')
    await page.click('#nav a[href="/services"]')
    await page.click('.subjectLinks a >> nth=0')
    await page.click('.topicPage .btn')
    assert.ok(await page.locator('[data-topic=anxiety][aria-pressed=true]').isVisible())
    await page.goto('/register')
    await page.fill('input[name=name]','Тест')
    await page.fill('input[name=email]','demo@example.org')
    await page.fill('input[name=password]','testing1234')
    await page.check('[name=consent]')
    await page.click('form .btn')
    await page.waitForURL('**/account')
    await page.reload()
    assert.ok(await page.locator('.identity').isVisible())
    await page.click('form[action="/logout"] button')
    await page.waitForURL(baseURL+'/')
    assert.deepEqual(errors,[])
    console.log('OK: 60 проверок ширины и основные пользовательские сценарии')
  }catch(err){console.error(err);process.exitCode=1}
  finally{await browser?.close();server.close()}
})
