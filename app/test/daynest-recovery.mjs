import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';
const base='http://localhost:3000';
assert.equal(process.env.NODE_ENV,'test');
assert.equal(new URL(process.env.DATABASE_URL).hostname,'localhost');
const server=spawn(process.execPath,['src/server.js'],{stdio:'inherit'});
async function call(path,method='GET',body,cookie='',expected=200){
 const r=await fetch(base+'/api'+path,{method,headers:{'Content-Type':'application/json','X-Requested-With':'fetch',Origin:base,Cookie:cookie},body:body===undefined?undefined:JSON.stringify(body)});
 assert.equal(r.status,expected,path);return {data:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]};
}
try{
 let ready=false;for(let i=0;i<60;i++){try{if((await fetch(base+'/healthz')).ok){ready=true;break;}}catch{}await delay(500);}assert.ok(ready);
 const login=email=>call('/auth/login','POST',{email,password:'test-only-password-123'});
 const a=(await login('alpha@example.test')).cookie,b=(await login('beta@example.test')).cookie;
 assert.ok(a&&b);
 const day='2026-12-22',get=(path,cookie=a)=>call(path,'GET',undefined,cookie);
 assert.equal((await get('/lifestyle/daily/'+day)).data.daily.water_ml,750);
 assert.equal((await get('/lifestyle/daily/'+day)).data.daily.sleep_minutes,420);
 assert.equal((await get('/lifestyle/daily/'+day,b)).data.daily.water_ml,null);
 assert.deepEqual((await get('/lifestyle/habits/'+day)).data.habits[0].weekdays,[1,3,5]);
 assert.equal((await get('/lifestyle/journal/'+day)).data.body,'Synthetic private reflection');
 assert.equal((await get('/lifestyle/journal/'+day,b)).data.body,'');
 assert.equal((await get('/lifestyle/vision')).data.items[0].done,true);
 assert.deepEqual((await get('/lifestyle/vision',b)).data.items,[]);
 assert.equal((await get('/lifestyle/reset/2026-12-21')).data.reset.wins,'Test');
 assert.equal((await get('/lifestyle/reset/2026-12-21',b)).data.reset.wins,'');
 console.log('Restored application data and account isolation verified');
}finally{server.kill('SIGTERM');}
