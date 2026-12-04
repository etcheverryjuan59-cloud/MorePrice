import {createRequire} from 'node:module';
const {chromium}=createRequire(new URL('../backend/package.json',import.meta.url))('playwright-core');
import {execFileSync} from 'node:child_process';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
const dir=resolve('docs/diseno'), url=process.env.MORE_PRICE_ORIGIN;
const fixture=JSON.parse(await readFile(process.env.MORE_PRICE_QA_FIXTURE,'utf8'));
const id=process.env.MORE_PRICE_REVISION || '01';
const browser=await chromium.launch({executablePath:process.env.MORE_PRICE_CHROMIUM,headless:true});
try {
 await mkdir(dir,{recursive:true});
 const ctx=await browser.newContext({viewport:{width:1672,height:941},deviceScaleFactor:1,locale:'es-UY'});
 const page=await ctx.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
 if(id==='base'){
  await page.route('**/*',async r=>{
   const p=new URL(r.request().url()).pathname;
   const file=p==='/app'?'index.html':p.slice(1);
   if(!['index.html','ui.css','app.js','views.js','icons.js'].includes(file))return r.continue();
   const body=execFileSync('git',['show','50955a4:public/'+file]);
   await r.fulfill({contentType:file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html',body});
  });
 }
 await page.goto(url+'/app',{waitUntil:'domcontentloaded'});
 await page.locator('#login [name=email]').fill(fixture.users.admin.email);
 await page.locator('#login [name=password]').fill(process.env.MORE_PRICE_ADMIN_PASSWORD);
 await page.locator('#login button[type=submit]').click();
 await page.getByRole('heading',{name:'Mis eventos'}).waitFor();
 await page.goto(url+'/app?evento='+fixture.eventId+'&vista=resumen',{waitUntil:'domcontentloaded'});
 await page.locator('.metric').first().waitFor();
 if(id!=='base'){
  const water=page.locator('.pool-pos .product').filter({hasText:'Agua mineral'});
  await water.click();await water.click();
 }
 await page.evaluate(async()=>{await document.fonts.ready;await Promise.all([...document.images].map(i=>i.decode()));});
 await page.screenshot({path:dir+'/'+(id==='base'?'basal':'revision-'+id)+'.png'});
 if(id!=='base'){
  const boxes=await page.evaluate(()=>Object.fromEntries(['.rail','.stage','.pool-pos','.pool-banner','.cards','.upper','.lower','.pool-pos .products','.pool-pos .cart'].map(k=>{const b=document.querySelector(k).getBoundingClientRect();return [k,[b.x,b.y,b.width,b.height].map(Math.round)]})));
  await writeFile(dir+'/geometria-'+id+'.json',JSON.stringify({boxes,errors},null,2));
  for(const [width,height] of [[1440,900],[1366,768],[834,1112],[390,844]]){
   await page.setViewportSize({width,height});await page.screenshot({path:dir+'/adaptacion-'+width+'.png'});
   if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1))throw Error('Desborde horizontal a '+width);
  }
 }
 if(errors.length)throw Error(errors.join('; '));
} finally {await browser.close();}

