import assert from 'node:assert/strict';
import pg from 'pg';
import {spawn} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';
const source=process.env.DATABASE_URL;
const target=new URL(source);target.pathname='/daynest_restore';
assert.equal(new URL(source).hostname,'localhost');
assert.equal(new URL(source).pathname,'/daynest_test');
const a=new pg.Pool({connectionString:source}),b=new pg.Pool({connectionString:target.href});
let server;
try{
 const tables=(await a.query("SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename")).rows;
 for(const {tablename} of tables){
  const id='"'+tablename.replaceAll('"','""')+'"';
  const sql='SELECT count(*) AS n, md5(COALESCE(string_agg(row_to_json(t)::text, chr(10) ORDER BY row_to_json(t)::text),\'\')) AS digest FROM '+id+' t';
  assert.deepEqual((await a.query(sql)).rows,(await b.query(sql)).rows,tablename);
 }
 server=spawn(process.execPath,['src/server.js'],{env:{...process.env,DATABASE_URL:target.href,PORT:'3001'},stdio:'inherit'});
 let ready=false;for(let i=0;i<60;i++){try{if((await fetch('http://localhost:3001/healthz')).ok){ready=true;break;}}catch{}await delay(500);}assert.ok(ready);
 const login=await fetch('http://localhost:3001/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json','X-Requested-With':'fetch'},body:JSON.stringify({email:'alpha@example.test',password:'test-only-password-123'})});
 assert.equal(login.status,200);
 const cookie=login.headers.get('set-cookie').split(';')[0];
 const res=await fetch('http://localhost:3001/api/lifestyle/daily/2026-12-22',{headers:{Cookie:cookie}});
 assert.equal(res.status,200);assert.equal((await res.json()).daily.water_ml,750);
 console.log('Restored all '+tables.length+' tables and authenticated application access verified');
}finally{server?.kill('SIGTERM');await a.end();await b.end();}
