import test from 'node:test';
import assert from 'node:assert/strict';
import {deliverClaimed} from '../src/lib/reminder-delivery.js';
test('failed push retries, successful push suppresses duplicates',async()=>{
 const keys=new Set();let calls=0;
 const deps={claim:async(u,k)=>{if(keys.has(k))return false;keys.add(k);return true;},send:async()=>++calls===1?0:1,release:async(u,k)=>keys.delete(k)};
 assert.equal(await deliverClaimed('u','k',{},deps),false);
 assert.equal(await deliverClaimed('u','k',{},deps),true);
 assert.equal(await deliverClaimed('u','k',{},deps),false);
 assert.equal(calls,2);
});
test('thrown delivery releases claim',async()=>{
 let released=false;
 await assert.rejects(deliverClaimed('u','k',{}, {claim:async()=>true,send:async()=>{throw Error('offline')},release:async()=>{released=true}}),/offline/);
 assert.ok(released);
});
