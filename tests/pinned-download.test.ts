import {test} from 'node:test';
import assert from 'node:assert/strict';
import {publicOutputTarget} from '../apps/api/src/security.js';
import {pinnedLookup} from '../apps/api/src/pinned-download.js';

test('DNS validado fica fixado mesmo se resolução futura mudar',async()=>{
 let calls=0;
 const resolve=async()=>{calls++;return [{address:calls===1?'1.1.1.1':'127.0.0.1',family:4}];};
 const target=await publicOutputTarget('https://cdn.example.com/video.mp4',['cdn.example.com'],resolve);
 const lookup=pinnedLookup(target.address);
 await new Promise<void>((done,reject)=>lookup('cdn.example.com',{family:4,all:false},(err,address,family)=>{try{assert.ifError(err);assert.equal(address,'1.1.1.1');assert.equal(family,4);done();}catch(e){reject(e);}}));
 await new Promise<void>((done,reject)=>lookup('cdn.example.com',{all:true},(err,address)=>{try{assert.ifError(err);assert.deepEqual(address,[{address:'1.1.1.1',family:4}]);done();}catch(e){reject(e);}}));
 assert.equal(calls,1);assert.equal(target.url.hostname,'cdn.example.com');
 await assert.rejects(publicOutputTarget('https://cdn.example.com/video.mp4',['cdn.example.com'],resolve));
 await assert.rejects(publicOutputTarget('https://cdn.example.com/video.mp4',['cdn.example.com'],async()=>[{address:'1.1.1.1',family:6}]));
});
