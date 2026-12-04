import assert from 'node:assert/strict';
import {mkdir,readFile} from 'node:fs/promises';
import {chromium} from 'playwright-core';

const origin=process.env.MORE_PRICE_ORIGIN;
const fixture=JSON.parse(await readFile(process.env.MORE_PRICE_QA_FIXTURE,'utf8'));
const baseline=process.argv.includes('--baseline');
const evidence='docs/evidencia/acceso-selector';
const browser=await chromium.launch({executablePath:process.env.MORE_PRICE_CHROMIUM,headless:true});
try {
  if(!baseline)await mkdir(evidence,{recursive:true});
  for(const [size,width,height] of [['escritorio',1440,900],['tableta',834,1112],['movil',390,844]]){
    const context=await browser.newContext({viewport:{width,height},locale:'es-UY'});
    const page=await context.newPage();
    await page.goto(origin+'/app');
    const form=page.locator('#login'), submit=form.locator(baseline?'button':'[type=submit]');
    await form.waitFor();
    if(!baseline){
      assert.equal(await page.locator('.mp-orbit').evaluate(e=>getComputedStyle(e).animationDuration),'24s');
      await page.emulateMedia({reducedMotion:'reduce'});
      await page.screenshot({path:evidence+'/login-'+size+'.png',timeout:90000});
      await submit.click();
      assert.equal(await form.locator('[aria-invalid=true]').count(),2);
      await page.getByRole('button',{name:'Mostrar contraseña'}).click();
      assert.equal(await form.locator('[name=password]').getAttribute('type'),'text');
      await page.getByRole('button',{name:'Ocultar contraseña'}).click();
      assert.equal(await page.locator('.mp-orbit').evaluate(e=>getComputedStyle(e).animationName),'none');
    }
    await form.locator('[name=email]').fill(fixture.users.admin.email);
    await form.locator('[name=password]').fill(process.env.MORE_PRICE_ADMIN_PASSWORD);
    const response=page.waitForResponse(r=>new URL(r.url()).pathname==='/auth/login');
    const start=performance.now();
    await submit.click();
    assert.equal((await response).status(),200);
    await page.getByRole('heading',{name:'Mis eventos'}).waitFor();
    console.log(size,Math.round(performance.now()-start)+' ms');
    if(!baseline){
      await page.screenshot({path:evidence+'/selector-'+size+'.png'});
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
      const card=page.locator('.mp-card').filter({hasText:'Noche en la Rambla'}).first();
      assert.match(await card.innerText(),/Fecha por definir/);
      await card.focus();await page.keyboard.press('Enter');
      await page.locator('.layout').waitFor();
      assert(new URL(page.url()).searchParams.has('evento'));
      await page.reload();await page.locator('.layout').waitFor();
      if(size==='movil'){
        await page.setViewportSize({width:320,height:700});await page.goto(origin+'/app');
        assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
        await page.locator('[data-logout]').click();await form.waitFor();
        assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
      }
    }
    await context.close();
  }
}finally{await browser.close();}
