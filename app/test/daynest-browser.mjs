import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';
const base='http://localhost:3000';
const server=spawn(process.execPath,['src/server.js'],{stdio:'inherit'});
let browser;
try{
 let ready=false;for(let i=0;i<60;i++){try{if((await fetch(base+'/healthz')).ok){ready=true;break;}}catch{}await delay(500);}assert.ok(ready);
 browser=await chromium.launch({headless:true});
 for(const viewport of [{width:390,height:844},{width:768,height:1024},{width:1440,height:900}]){
  const context=await browser.newContext({viewport});
  const login=await context.request.post(base+'/api/auth/login',{headers:{'X-Requested-With':'fetch'},data:{email:'alpha@example.test',password:'test-only-password-123'}});
  assert.equal(login.status(),200);
  const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(base+'/#lifestyle');
  await page.getByRole('heading',{name:'My lifestyle',exact:true}).waitFor();
  await page.getByRole('button',{name:'Save daily totals',exact:true}).waitFor();
  await page.getByRole('button',{name:'+250 ml',exact:true}).click();
  await page.getByRole('button',{name:'Save daily totals',exact:true}).click();
  await page.getByText('Saved to your account.',{exact:true}).waitFor();
  await page.getByRole('heading',{name:'My habits',exact:true}).waitFor();
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'Horizontal overflow at '+viewport.width);
  assert.deepEqual(errors,[]);
  await page.screenshot({path:'browser-'+viewport.width+'.png',fullPage:true});
  await context.close();
 }
 console.log('Mobile, tablet and desktop lifestyle browser checks passed');
}finally{await browser?.close();server.kill('SIGTERM');}
