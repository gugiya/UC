import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import express from 'express';import cookieParser from 'cookie-parser';
import router from '../src/routes';
import {pool} from '@workspace/db';
import {teamAuthPool,closeTeamAuthPool} from '../src/lib/team-management-auth';
const fixture=randomUUID();const dept3='검증3-'+fixture,dept4='test-4-'+fixture;
const names=['first-','excluded-','other-','unregistered-'].map(prefix=>prefix+fixture);
const week='2099.01.05~2099.01.11';
(globalThis as any).__ucTestSheet=names.map(name=>{const row=Array(76).fill('');row[0]=week;row[1]=name;row[3]='test customer';row[45]='서울특별시 강남구';row[69]='진행';row[71]='2';row[72]='1';return row;});
delete process.env.OPENAI_API_KEY;
let fixtureBatchId: number | null = null;
const auth=teamAuthPool();const users:string[]=[];const sessions:Record<string,string>={};
const app=express();app.use(express.json(),cookieParser());app.use((req,_res,next)=>{(req as any).log={error(){},warn(){},info(){}};next();});app.use('/api',router);
const server=app.listen(0,'127.0.0.1');await new Promise<void>(resolve=>server.once('listening',resolve));
const call=async(key:string,path:string,method='GET',body?:unknown,extraHeaders:Record<string,string>={})=>{
 const response=await fetch(`http://127.0.0.1:${(server.address() as {port:number}).port}/api${path}`,{method,headers:{Cookie:`gugiya_sso_session=${sessions[key]??''}`,'Content-Type':'application/json',Origin:'https://uc.gugiya.net',...extraHeaders},...(body?{body:JSON.stringify(body)}:{})});
 const json=await response.json();return{status:response.status,json};
};
async function account(key:string,role:string,department:string|null,memberId:number|null){
 const id='uc-scope-'+randomUUID(),token=randomUUID();users.push(id);sessions[key]=token;
 await auth.query("INSERT INTO auth_users (id,groupware_id,display_name,password_hash) VALUES ($1,$1,'Scope test','test')",[id]);
 await auth.query("INSERT INTO auth_user_apps (user_id,app_key,role,is_active) VALUES ($1,'uc',$2,true)",[id,role]);
 await auth.query('INSERT INTO auth_uc_access (user_id,role,department,member_id) VALUES ($1,$2,$3,$4)',[id,role,department,memberId]);
 await auth.query("INSERT INTO auth_sessions (token_hash,user_id,app_key,expires_at) VALUES ($1,$2,'auth',now()+interval '1 hour')",[createHash('sha256').update(token).digest('hex'),id]);return id;
}
try{
 const first=await pool.query('INSERT INTO team_members (name,department) VALUES ($1,$2) RETURNING id',[names[0],dept3]);
 await pool.query('INSERT INTO team_members (name,department,is_excluded) VALUES ($1,$2,true),($3,$4,false)',[names[1],dept3,names[2],dept4]);
 await account('admin','admin',null,null);const viewer=await account('viewer','viewer',null,null);const lead=await account('lead3','leader',dept3,null);await account('lead4','leader',dept4,null);await account('self','user',dept3,first.rows[0].id);
 for(const path of ['/dashboard/summary','/dashboard/projects','/capa/summary','/capa/latest','/uc/session'])assert.equal((await call('none',path)).status,401);
 const admin=await call('admin','/dashboard/summary');assert.equal(admin.status,200);assert.equal(admin.json.totalPersons,3);
 // A historical import timestamp avoids replacing the production latest batch during this test.
 fixtureBatchId=(await pool.query("INSERT INTO capa_import_batches (file_name,file_hash,row_count,date_from,date_to,imported_at) VALUES ('scope-test',$1,3,'2099-01-05','2099-01-11','1900-01-01') RETURNING id",[fixture])).rows[0].id;
 for(let index=0;index<3;index++)await pool.query("INSERT INTO capa_work_entries (batch_id,source_row,customer,work_date,person,effort_md,raw_data) VALUES ($1,$2,'Scope customer','2099-01-06',$3,1,'{}')",[fixtureBatchId,index+1,names[index]]);
 const capaAll=await call('admin','/capa/summary?week='+encodeURIComponent(week));assert.equal(capaAll.status,200);assert.equal(capaAll.json.persons.length,3);
 for(const [department,person] of [[dept3,names[0]],[dept4,names[2]]]){
  for(const query of ['week='+encodeURIComponent(week),'dateFrom=2099-01-05&dateTo=2099-01-11']){
   const scoped=await call('admin','/capa/summary?'+query,'GET',undefined,{'X-UC-Department':encodeURIComponent(department)});
   assert.equal(scoped.status,200);assert.deepEqual(scoped.json.persons.map((value:any)=>value.name),[person]);
  }
 }
 const fixedCapa=await call('lead3','/capa/summary?week='+encodeURIComponent(week),'GET',undefined,{'X-UC-Department':encodeURIComponent(dept4)});
 assert.deepEqual(fixedCapa.json.persons.map((value:any)=>value.name),[names[0]]);
 const capaConcurrent=await Promise.all(Array.from({length:8},(_,index)=>call('admin','/capa/summary?week='+encodeURIComponent(week),'GET',undefined,{'X-UC-Department':encodeURIComponent(index%2?dept3:dept4)})));
 capaConcurrent.forEach((result,index)=>assert.deepEqual(result.json.persons.map((value:any)=>value.name),[index%2?names[0]:names[2]]));
 assert.equal((await call('admin','/capa/summary?department=unregistered-department')).status,400);
 const session=await call('admin','/uc/session');assert.ok(session.json.departments.includes(dept3));
 const leaderSession=await call('lead3','/uc/session');assert.deepEqual(leaderSession.json.departments,[dept3]);
 for(const path of ['/dashboard/summary','/dashboard/by-person','/dashboard/projects','/dashboard/weekly-trend','/dashboard/region-stats']){
  const selected=await call('admin',path,'GET',undefined,{'X-UC-Department':encodeURIComponent(dept3)});assert.equal(selected.status,200);assert.ok(!JSON.stringify(selected.json).includes(names[2]));assert.ok(!JSON.stringify(selected.json).includes(names[3]));
 }
 const chosen=await call('admin','/dashboard/summary?department='+encodeURIComponent(dept4));assert.equal(chosen.json.totalPersons,1);
 assert.equal((await call('admin','/dashboard/summary?department=invalid-department')).status,400);
 const held=await call('lead3','/dashboard/summary','GET',undefined,{'X-UC-Department':encodeURIComponent(dept4)});assert.equal(held.json.totalPersons,1);
 const allViewer=await call('viewer','/dashboard/summary','GET',undefined,{'X-UC-Department':encodeURIComponent(dept4)});assert.equal(allViewer.json.totalPersons,3);
 const selectedParallel=await Promise.all(Array.from({length:12},(_,i)=>call('admin','/dashboard/by-person','GET',undefined,{'X-UC-Department':encodeURIComponent(i%2?dept3:dept4)})));
 selectedParallel.forEach((result,i)=>{assert.equal(result.status,200);assert.equal(result.json.length,1);assert.equal(result.json[0].name??result.json[0].person,i%2?names[0]:names[2]);});
 const viewing=await call('viewer','/dashboard/summary');assert.equal(viewing.status,200);assert.equal(viewing.json.totalPersons,3);
 assert.equal((await call('viewer','/capa/import','POST',{})).status,403);
 assert.equal((await call('viewer','/capa/settings/person','PUT',{})).status,403);
 await auth.query("INSERT INTO auth_user_apps (user_id,app_key,is_active) VALUES ($1,'uc-team-management',true)",[viewer]);
 assert.equal((await call('viewer','/admin/team-members/permissions')).status,403);
 for(const [key,allowed,denied] of [['lead3',names[0],names[2]],['lead4',names[2],names[0]],['self',names[0],names[2]]]){
  const summary=await call(key,'/dashboard/summary');assert.equal(summary.status,200);assert.equal(summary.json.totalPersons,1);
  for(const path of ['/dashboard/by-person','/dashboard/projects','/dashboard/region-stats','/dashboard/weekly-trend']){
   const result=await call(key,path+'?department='+encodeURIComponent(dept4));assert.equal(result.status,200);assert.ok(JSON.stringify(result.json).includes(allowed),path);assert.ok(!JSON.stringify(result.json).includes(denied));assert.ok(!JSON.stringify(result.json).includes(names[1]));
  }
  assert.equal((await call(key,'/dashboard/projects?person='+encodeURIComponent(denied))).status,403);
  assert.equal((await call(key,'/capa/settings/leaves?person='+encodeURIComponent(denied)+'&dateFrom=2099-01-05&dateTo=2099-01-11')).status,403);
  const latest=await call(key,'/capa/latest');assert.equal(latest.status,200);assert.deepEqual(latest.json.rows,[]);
  assert.equal((await call(key,'/capa/import','POST',{})).status,403);
  assert.equal((await call(key,'/capa/settings/person','PUT',{person:denied})).status,403);
  assert.equal((await call(key,'/admin/sheet-access','POST',{password:'old-pin'})).status,403);
 }
 // A single raw source cache is shared, but each concurrent caller gets its own scope.
 const parallel=await Promise.all(Array.from({length:20},(_,i)=>call(i%2?'lead3':'lead4','/dashboard/by-person')));
 parallel.forEach((result,i)=>{assert.equal(result.status,200);assert.equal(result.json.length,1);assert.equal(result.json[0].name??result.json[0].person,i%2?names[0]:names[2]);});
 await auth.query("INSERT INTO auth_user_apps (user_id,app_key,is_active) VALUES ($1,'uc-team-management',true)",[lead]);
 assert.equal((await call('lead3','/admin/team-members')).status,403);
 await auth.query("UPDATE auth_user_apps SET is_active=false WHERE user_id=$1 AND app_key='uc'",[lead]);assert.equal((await call('lead3','/dashboard/summary')).status,403);
 await auth.query("UPDATE auth_user_apps SET is_active=true WHERE user_id=$1 AND app_key='uc'",[lead]);
 await auth.query("UPDATE auth_uc_access SET department=$2 WHERE user_id=$1",[lead,dept4]);
 const moved=await call('lead3','/dashboard/by-person');assert.equal(moved.json[0].name??moved.json[0].person,names[2]);
 console.log('PASS: login required, explicit UC access, admin/team/self scope, all dashboard routes, CAPA raw rows/leaves, exclusions, mutation denial, concurrent cache isolation and immediate permission changes');
}finally{
 if(fixtureBatchId!==null)await pool.query('DELETE FROM capa_import_batches WHERE id=$1',[fixtureBatchId]);
 await pool.query('DELETE FROM team_members WHERE department=ANY($1::text[])',[[dept3,dept4]]);
 await auth.query('DELETE FROM auth_users WHERE id=ANY($1::text[])',[users]);
 await new Promise<void>(resolve=>server.close(()=>resolve()));await Promise.all([pool.end(),closeTeamAuthPool()]);
}
