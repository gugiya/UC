import assert from 'node:assert/strict';
import { randomBytes, randomUUID, createHash } from 'node:crypto';
import express from 'express';
import cookieParser from 'cookie-parser';
import router from '../src/routes';
import { pool } from '@workspace/db';
import { closeTeamAuthPool } from '../src/lib/team-management-auth';

const key=randomBytes(32).toString('hex');
process.env.CAPA_UPLOAD_TOKEN=key;
const app=express();app.use(express.json(),cookieParser());
app.use((req,_res,next)=>{(req as any).log={error(){},warn(){},info(){}};next();});
app.use('/api',router);
const server=app.listen(0,'127.0.0.1');await new Promise<void>(resolve=>server.once('listening',resolve));
const base=`http://127.0.0.1:${(server.address() as {port:number}).port}/api`;
const payload=Buffer.from('test duplicate payload '+randomUUID());const hash=createHash('sha256').update(payload).digest('hex');let fixture:number|undefined;
const call=(path:string,options:RequestInit={})=>fetch(base+path,options);
try{
 for(const path of ['/capa/import','/capa/sync-status']){
  assert.equal((await call(path,{method:'POST'})).status,401);
  assert.equal((await call(path,{method:'POST',headers:{Authorization:'Bearer incorrect'}})).status,401);
 }
 assert.equal((await call('/capa/import',{method:'POST',headers:{Authorization:`Bearer ${key}`}})).status,400);
 assert.equal((await call('/capa/import?upload_token='+key,{method:'POST'})).status,400);
 assert.equal((await call('/capa/import?upload_token='+key+'&upload_token='+key,{method:'POST'})).status,401);
 for(const method of ['GET','PUT','PATCH','DELETE'])assert.equal((await call('/capa/import?upload_token='+key,{method})).status,401);
 for(const path of ['/capa/latest','/capa/summary','/dashboard/summary','/admin/team-members/permissions'])assert.equal((await call(path+'?upload_token='+key,{headers:{'X-UC-Upload-Token':key}})).status,401);
 assert.equal((await call('/capa/settings/period?upload_token='+key,{method:'PUT',headers:{'X-UC-Upload-Token':key}})).status,401);
 for(const header of [{Authorization:`Bearer ${key}`},{'X-UC-Upload-Token':key}]){
  const result=await call('/capa/sync-status',{method:'POST',headers:{...header,'Content-Type':'application/json'},body:JSON.stringify({state:'started'})});
  assert.equal(result.status,200);assert.equal((await result.json()).state,'started');
 }
 assert.equal((await call('/capa/sync-status?upload_token='+key,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({state:'completed'})})).status,200);
 assert.equal((await call('/capa/sync-status?upload_token='+key,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({state:'invalid'})})).status,400);
 // Historical metadata verifies the real upload handler's duplicate path without replacing any live batch.
 fixture=(await pool.query("INSERT INTO capa_import_batches (file_name,file_hash,row_count,imported_at) VALUES ('integration-credential-test.xlsx',$1,0,'1900-01-01') RETURNING id",[hash])).rows[0].id;
 const form=new FormData();form.set('file',new Blob([payload]),'integration-credential-test.xlsx');
 const uploaded=await call('/capa/import?upload_token='+key,{method:'POST',body:form});assert.equal(uploaded.status,200);const result=await uploaded.json();assert.equal(result.duplicate,true);assert.equal(result.batch.id,fixture);
 process.env.CAPA_UPLOAD_TOKEN=randomBytes(32).toString('hex');assert.equal((await call('/capa/import?upload_token='+key,{method:'POST'})).status,401);
 delete process.env.CAPA_UPLOAD_TOKEN;assert.equal((await call('/capa/import?upload_token='+key,{method:'POST'})).status,503);
 console.log('PASS: machine upload/status authentication, query/header compatibility, duplicate upload, rotation, missing configuration, exact method/path restrictions and denial of data/admin access');
}finally{
 if(fixture!==undefined)await pool.query('DELETE FROM capa_import_batches WHERE id=$1',[fixture]);
 await new Promise<void>(resolve=>server.close(()=>resolve()));await Promise.all([pool.end(),closeTeamAuthPool()]);
}
