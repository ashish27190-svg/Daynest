import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';
const base='http://localhost:3000';
const server=spawn(process.execPath,['src/server.js'],{stdio:'inherit'});
async function call(path,method='GET',body,cookie='',expected=200){
 const res=await fetch(base+'/api'+path,{method,headers:{'Content-Type':'application/json','X-Requested-With':'fetch',Origin:base,Cookie:cookie},body:body===undefined?undefined:JSON.stringify(body)});
 const data=await res.json();assert.equal(res.status,expected,method+' '+path+' '+JSON.stringify(data));return {data,cookie:res.headers.get('set-cookie')?.split(';')[0]};
}
try{
 let ready=false;for(let i=0;i<60;i++){try{if((await fetch(base+'/healthz')).ok){ready=true;break;}}catch{}await delay(500);}assert.ok(ready);
 const csrf=await fetch(base+'/api/auth/register',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:'csrf@example.test',name:'CSRF',password:'test-only-password-123'})});assert.equal(csrf.status,403);
 const a=await call('/auth/register','POST',{email:'alpha@example.test',name:'Alpha',password:'test-only-password-123'},'',201);
 assert.ok(a.cookie);assert.equal(a.data.user.isAdmin,true);
 await call('/auth/register','POST',{email:'closed@example.test',name:'Closed',password:'test-only-password-123'},'',403);
 await call('/admin/users','POST',{email:'beta@example.test',name:'Beta',password:'test-only-password-123'},a.cookie,201);
 const b=await call('/auth/login','POST',{email:'beta@example.test',password:'test-only-password-123'});
 const day='2026-12-22',daily='/lifestyle/daily/'+day;
 const denied=await fetch(base+'/api'+daily);assert.ok([401,403].includes(denied.status));
 assert.equal((await call(daily,'GET',undefined,a.cookie)).data.daily.water_ml,null);
 await call(daily,'PUT',{water_ml:750,reading_minutes:null},a.cookie);
 await call('/lifestyle/wellbeing/'+day,'PUT',{sleep_minutes:420,mood:4},a.cookie);
 const d=(await call(daily,'GET',undefined,a.cookie)).data.daily;assert.equal(d.water_ml,750);assert.equal(d.reading_minutes,null);assert.equal(d.sleep_minutes,420);
 assert.equal((await call(daily,'GET',undefined,b.cookie)).data.daily.water_ml,null);
 await call(daily,'PUT',{water_ml:-1,reading_minutes:0},a.cookie,400);
 await call('/lifestyle/goals','PUT',{water_ml:2000,reading_minutes:20},a.cookie);
 assert.equal((await call('/lifestyle/goals','GET',undefined,a.cookie)).data.goals.water_ml,2000);
 assert.equal((await call('/lifestyle/week/'+day,'GET',undefined,a.cookie)).data.days[0].day,day);
 const h=(await call('/lifestyle/habits','POST',{name:'Read'},a.cookie,201)).data.habit;
 await call('/lifestyle/habits/'+h.id+'/'+day,'PUT',{done:true},a.cookie);
 await call('/lifestyle/habits/'+h.id+'/'+day,'PUT',{done:true},b.cookie,404);
 assert.deepEqual((await call('/lifestyle/habits/'+day,'GET',undefined,a.cookie)).data.habits[0].completed,[day]);
 await call('/lifestyle/habits/'+h.id,'PATCH',{name:'Read',archived:true},a.cookie);
 await call('/lifestyle/habits/'+h.id+'/'+day,'PUT',{done:false},a.cookie,404);
 await call('/lifestyle/habits/'+h.id,'PATCH',{name:'Read daily',archived:false},a.cookie);
 await call('/lifestyle/habits/'+h.id+'/'+day,'PUT',{done:false},a.cookie);
 assert.deepEqual((await call('/lifestyle/habits/'+day,'GET',undefined,a.cookie)).data.habits[0].completed,[]);
 await call('/lifestyle/habits/'+h.id+'/schedule','PUT',{weekdays:[1,3,5]},a.cookie);
 assert.deepEqual((await call('/lifestyle/habits/'+day,'GET',undefined,a.cookie)).data.habits[0].weekdays,[1,3,5]);
 await call('/lifestyle/habits/'+h.id+'/schedule','PUT',{weekdays:[1]},b.cookie,404);
 await call('/lifestyle/journal/'+day,'PUT',{body:'Synthetic private reflection'},a.cookie);
 assert.equal((await call('/lifestyle/journal/'+day,'GET',undefined,a.cookie)).data.body,'Synthetic private reflection');
 assert.equal((await call('/lifestyle/journal/'+day,'GET',undefined,b.cookie)).data.body,'');
 const v=(await call('/lifestyle/vision','POST',{title:'Test goal',detail:'Synthetic'},a.cookie,201)).data.item;
 await call('/lifestyle/vision/'+v.id,'PATCH',{done:true},b.cookie,404);
 await call('/lifestyle/vision/'+v.id,'PATCH',{done:true},a.cookie);
 assert.equal((await call('/lifestyle/vision','GET',undefined,a.cookie)).data.items[0].done,true);
 assert.deepEqual((await call('/lifestyle/vision','GET',undefined,b.cookie)).data.items,[]);
 await call('/lifestyle/reset/2026-12-21','PUT',{wins:'Test',adjustment:'Test',priority:'Test'},a.cookie);
 assert.equal((await call('/lifestyle/reset/2026-12-21','GET',undefined,b.cookie)).data.reset.wins,'');
 assert.equal((await call('/lifestyle/year/'+day,'GET',undefined,a.cookie)).data.months[0].water_days,1);
 assert.deepEqual((await call('/lifestyle/year/'+day,'GET',undefined,b.cookie)).data.months,[]);
 const display=(await call('/displays','POST',{name:'Test wall display',settings:{allowEditing:false}},a.cookie,201)).data;
 const headers={Authorization:'Display '+display.token};
 assert.equal((await fetch(base+'/api/display/session',{headers})).status,200);
 for(const path of [daily,'/lifestyle/goals','/lifestyle/week/'+day,'/lifestyle/habits/'+day,'/lifestyle/journal/'+day,'/lifestyle/vision','/lifestyle/year/'+day,'/lifestyle/reset/2026-12-21']){
   assert.equal((await fetch(base+'/api'+path,{headers})).status,403,'Display must not read '+path);
 }
 await call('/displays/'+display.display.id,'DELETE',undefined,a.cookie);
 assert.equal((await fetch(base+'/api/display/session',{headers})).status,401);
 console.log('DayNest functional and privacy smoke checks passed');
}finally{server.kill('SIGTERM');}
