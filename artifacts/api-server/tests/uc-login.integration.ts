import assert from 'node:assert/strict';
import {randomUUID,randomBytes,scryptSync,createHash} from 'node:crypto';
import express from 'express';import cookieParser from 'cookie-parser';
import router from '../src/routes';
import {teamAuthPool,closeTeamAuthPool} from '../src/lib/team-management-auth';
const auth=teamAuthPool();
const id='uc-login-'+randomUUID();const groupwareId=id.toLowerCase();const password='Test-'+randomUUID();
const salt=randomBytes(16).toString('hex');const hash=`scrypt$${salt}$${scryptSync(password,salt,64).toString('hex')}`;
const app=express();app.use(express.json(),cookieParser());app.use((req,_res,next)=>{(req as any).log={error(){},warn(){},info(){}};next();});app.use('/api',router);
const server=app.listen(0,'127.0.0.1');await new Promise<void>(resolve=>server.once('listening',resolve));
const base=`http://127.0.0.1:${(server.address() as {port:number}).port}/api`;
const login=(body:unknown,origin='https://uc.gugiya.net')=>fetch(base+'/uc/login',{method:'POST',headers:{'Content-Type':'application/json',Origin:origin},body:JSON.stringify(body)});
try{
 await auth.query("INSERT INTO auth_users (id,groupware_id,display_name,password_hash) VALUES ($1,$2,'UC login test',$3)",[id,groupwareId,hash]);
 assert.equal((await login({groupwareId,password},'https://evil.example')).status,403);
 assert.equal((await login({groupwareId:'',password})).status,400);
 assert.equal((await login({groupwareId,password:''})).status,400);
 const wrong=await login({groupwareId,password:'nope'});assert.equal(wrong.status,401);assert.equal(wrong.headers.get('set-cookie'),null);
 assert.equal((await login({groupwareId:'missing-'+groupwareId,password})).status,401);
 const ok=await login({groupwareId:'  '+groupwareId.toUpperCase()+' ',password});assert.equal(ok.status,200);
 const cookie=ok.headers.get('set-cookie')??'';assert.match(cookie,/gugiya_sso_session=[^;]+/);assert.match(cookie,/HttpOnly/i);assert.match(cookie,/SameSite=Lax/i);
 const token=/gugiya_sso_session=([^;]+)/.exec(cookie)![1];
 const stored=await auth.query("SELECT user_id,app_key FROM auth_sessions WHERE token_hash=$1",[createHash('sha256').update(token).digest('hex')]);
 assert.equal(stored.rows[0]?.user_id,id);assert.equal(stored.rows[0]?.app_key,'erp');
 // The new SSO session is recognized; without UC access the gate reports a permission error, not a login error.
 const session=await fetch(base+'/uc/session',{headers:{Cookie:`gugiya_sso_session=${token}`}});assert.equal(session.status,403);
 const logs=await auth.query("SELECT success FROM auth_access_logs WHERE attempted_id=$1 AND app_key='uc' ORDER BY id",[groupwareId]);
 assert.deepEqual(logs.rows.map(row=>row.success),[false,true]);
 console.log('uc-login integration: ok');
}finally{
 await auth.query("DELETE FROM auth_access_logs WHERE attempted_id IN ($1,$2)",[groupwareId,'missing-'+groupwareId]);
 await auth.query('DELETE FROM auth_users WHERE id=$1',[id]);
 server.close();await closeTeamAuthPool();
}
