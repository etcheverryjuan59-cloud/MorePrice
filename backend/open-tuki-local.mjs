import { chromium } from 'playwright-core';
import { join } from 'node:path';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';

// El iniciador de Windows entrega la clave por stdin, nunca en la URL o en argumentos.
let input='';process.stdin.setEncoding('utf8');for await(const chunk of process.stdin)input+=chunk;const password=input.trim();
const qa=join(process.env.LOCALAPPDATA,'more-price-qa');
const fixture=JSON.parse((await readFile(join(qa,'tuki-operador.json'),'utf8')).replace(/^\uFEFF/,''));
const executablePath=[process.env['ProgramFiles(x86)'],process.env.ProgramFiles]
 .map(root=>join(root,'Microsoft','Edge','Application','msedge.exe')).find(existsSync);
const verify=process.argv.includes('--verificar');
const browser=await chromium.launch({executablePath,headless:verify});
try {
 const page=await browser.newPage();
 const origin='http://127.0.0.1:18877';
 await page.goto(origin+'/app');
 await page.locator('#login input[name=email]').fill(fixture.email);
 await page.locator('#login input[name=password]').fill(password);
 const [response]=await Promise.all([
   page.waitForResponse(r=>r.url()===origin+'/auth/login' && r.request().method()==='POST'),
   page.locator('#login button[type=submit]').click()
 ]);
 if(response.ok()){
   const dest=new URL('/app',origin);
   dest.searchParams.set('evento',fixture.eventId);
   dest.searchParams.set('vista','venta');
   await page.goto(dest.href);
 }
 if(verify){
   if(!response.ok()) throw new Error('No se pudo ingresar con la cuenta operativa de prueba.');
   await page.locator('.live [data-pay], .live [data-next]').first().waitFor({timeout:6000});
   console.log('Acceso de prelanzamiento al POS verificado.');
 } else {
   await Promise.race([page.waitForEvent('close',{timeout:0}),new Promise(resolve=>browser.once('disconnected',resolve))]);
 }
} finally {await browser.close()}
