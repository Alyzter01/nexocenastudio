import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {createApp} from '../apps/api/src/server.js';
import {parseByteRange} from '../apps/api/src/range.js';

test('intervalos de bytes válidos, ignorados e insatisfatíveis',()=>{
 const part=(start:number,end:number)=>({kind:'range',start,end});
 assert.deepEqual(parseByteRange('bytes=2-4',10),part(2,4));
 assert.deepEqual(parseByteRange('Bytes=0002-0004',10),part(2,4));
 assert.deepEqual(parseByteRange('bytes=7-',10),part(7,9));
 assert.deepEqual(parseByteRange('bytes=-3',10),part(7,9));
 assert.deepEqual(parseByteRange('bytes=-30',10),part(0,9));
 assert.deepEqual(parseByteRange('bytes=2-100',10),part(2,9));
 assert.deepEqual(parseByteRange('bytes=2-999999999999999999999',10),part(2,9));
 assert.deepEqual(parseByteRange('bytes=-999999999999999999999',10),part(0,9));
 for(const value of ['bytes=10-','bytes=-0','bytes=999999999999999999999-'])assert.deepEqual(parseByteRange(value,10),{kind:'unsatisfiable'});
 for(const value of ['bytes=5-3','bytes=','bytes=0-1,3-4','items=0-1','bytes=-'])assert.deepEqual(parseByteRange(value,10),{kind:'ignore'});
 assert.deepEqual(parseByteRange('bytes=0-1',0),{kind:'ignore'});
});

test('mídia privada retorna bytes solicitados sem permitir acesso a outra conta',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'nexo-range-'));
 const app=await createApp(dir,undefined,{NODE_ENV:'test',ACCESS_MODE:'multiuser',REGISTRATION_ENABLED:'true'});
 const headers={'x-nexocena':'1'};
 try{
  async function user(email:string){const r=await app.inject({method:'POST',url:'/api/auth/register',headers,payload:{email,password:'fixture-password-1234'}});assert.equal(r.statusCode,200);return {...headers,cookie:`session=${r.cookies[0].value}`};}
  const owner=await user('owner@example.test'),other=await user('other@example.test');
  const me=(await app.inject({url:'/api/me',headers:owner})).json();
  const db=new DatabaseSync(join(dir,'studio.sqlite'));db.prepare('INSERT INTO media VALUES(?,?,?,?,?,?)').run('fixture',me.id,'test.mp4','video/mp4',10,new Date().toISOString());db.close();
  writeFileSync(join(dir,'media','fixture'),'0123456789');
  const get=(auth:Record<string,string>,range?:string)=>app.inject({url:'/api/media/fixture',headers:{...auth,...(range?{range}:{})}});
  let r=await get(owner);assert.equal(r.statusCode,200);assert.equal(r.body,'0123456789');assert.equal(r.headers['accept-ranges'],'bytes');
  r=await get(owner,'bytes=2-4');assert.equal(r.statusCode,206);assert.equal(r.body,'234');assert.equal(r.headers['content-range'],'bytes 2-4/10');assert.equal(r.headers['content-length'],'3');
  r=await get(owner,'bytes=-3');assert.equal(r.statusCode,206);assert.equal(r.body,'789');
  r=await get(owner,'bytes=10-');assert.equal(r.statusCode,416);assert.equal(r.headers['content-range'],'bytes */10');
  r=await get(owner,'Bytes=0-1');assert.equal(r.statusCode,206);assert.equal(r.body,'01');
  r=await get(owner,'bytes=2-999999999999999999999');assert.equal(r.statusCode,206);assert.equal(r.body,'23456789');
  r=await get(owner,'bytes=-999999999999999999999');assert.equal(r.statusCode,206);assert.equal(r.body,'0123456789');
  for(const range of ['items=0-1','bytes=0-1,4-5','bytes=5-3','bytes=']){r=await get(owner,range);assert.equal(r.statusCode,200,range);assert.equal(r.body,'0123456789');assert.equal(r.headers['content-range'],undefined);}
  r=await app.inject({method:'HEAD',url:'/api/media/fixture',headers:{...owner,range:'bytes=2-4'}});assert.equal(r.statusCode,200);assert.equal(r.body,'');assert.equal(r.headers['content-length'],'10');assert.equal(r.headers['content-range'],undefined);
  r=await app.inject({url:'/api/media/fixture',headers:{...owner,range:'bytes=0-1','if-range':'"stale"'}});assert.equal(r.statusCode,200);assert.equal(r.body,'0123456789');assert.equal(r.headers['content-range'],undefined);
  r=await get(other,'bytes=0-1');assert.equal(r.statusCode,404);
  assert.equal((await app.inject('/api/media/fixture')).statusCode,401);
  const empty=new DatabaseSync(join(dir,'studio.sqlite'));empty.prepare('INSERT INTO media VALUES(?,?,?,?,?,?)').run('empty',me.id,'empty.mp4','video/mp4',0,new Date().toISOString());empty.close();writeFileSync(join(dir,'media','empty'),'');
  r=await app.inject({url:'/api/media/empty',headers:{...owner,range:'bytes=0-1'}});assert.equal(r.statusCode,200);assert.equal(r.body,'');assert.equal(r.headers['content-length'],'0');
 }finally{await app.close();rmSync(dir,{recursive:true,force:true});}
});
