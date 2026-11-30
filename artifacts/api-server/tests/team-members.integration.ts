// Integration test: apply the team_members migration and configure DATABASE_URL + AUTH_DATABASE_URL.
import assert from "node:assert/strict";
import { randomUUID, scryptSync, createHash } from "node:crypto";
import express from "express";
import cookieParser from "cookie-parser";
import router from "../src/routes/team-members";
import { teamAuthPool, closeTeamAuthPool, TEAM_MANAGEMENT_APP } from "../src/lib/team-management-auth";
import { applyTeamMemberScope, filterExcludedPeople } from "../src/lib/team-member-scope";
import { pool } from "@workspace/db";

const app = express();
app.use(express.json(), cookieParser());
app.use((req, _res, next) => { (req as any).log = { error() {} }; next(); });
app.use(router);
const server = app.listen(0, "127.0.0.1");
await new Promise<void>(resolve => server.once("listening", resolve));
const url = `http://127.0.0.1:${(server.address() as {port: number}).port}/admin/team-members`;
const id = "uc-test-" + randomUUID();
const session = randomUUID();
const sessionHash = createHash("sha256").update(session).digest("hex");
const password = randomUUID() + "!";
const passwordHash = "scrypt$testsalt$" + scryptSync(password, "testsalt", 64).toString("hex");
const targetId = "uc-permission-target-" + randomUUID();
const department = "검증용-" + randomUUID();
let cookies = `gugiya_sso_session=${session}`;
const call = (method: string, path = "", body?: unknown, headers: Record<string, string> = {}) => fetch(url + path, {
  method, headers: {"Content-Type":"application/json", Origin: "https://uc.gugiya.net", Cookie: cookies, ...headers},
  ...(body ? {body: JSON.stringify(body)} : {}),
});
const auth = teamAuthPool();
try {
  await auth.query("INSERT INTO auth_users (id, groupware_id, display_name, auth_mode, password_hash, is_active, is_admin) VALUES ($1,$1,'UC 검증','password',$2,true,true)", [id, passwordHash]);
  await auth.query("INSERT INTO auth_sessions (token_hash,user_id,app_key,expires_at) VALUES ($1,$2,'auth',now()+interval '1 hour')", [sessionHash,id]);
  for (const method of ["GET", "POST", "PUT", "DELETE"]) {
    assert.equal((await call(method, ["PUT", "DELETE"].includes(method) ? "/1" : "", undefined, {Cookie:"", Authorization:"Bearer old-pin-token"})).status, 401);
  }
  // Central admin status alone must not grant the explicit app permission.
  assert.equal((await call("GET", "/access")).status, 403);
  await auth.query("INSERT INTO auth_user_apps (user_id,app_key,is_active) VALUES ($1,$2,true)",[id,TEAM_MANAGEMENT_APP]);
  await auth.query("INSERT INTO auth_uc_access (user_id,role) VALUES ($1,'admin')",[id]);
  await auth.query("INSERT INTO auth_user_apps (user_id,app_key,is_active) VALUES ($1,'uc',true)",[id]);
  await auth.query("UPDATE auth_users SET must_change_password=true WHERE id=$1",[id]);
  assert.equal((await call("GET", "/access")).status, 403);
  await auth.query("UPDATE auth_users SET must_change_password=false WHERE id=$1",[id]);
  const identity = await (await call("GET", "/access")).json();
  assert.equal(identity.user.groupwareId,id); assert.equal(identity.verified,false);
  assert.equal((await call("GET")).status, 403);
  assert.equal((await call("GET", "/permissions")).status,403);
  assert.equal((await call("POST", "/access", {password}, {Origin:"https://evil.example"})).status,403);
  assert.equal((await call("POST", "/access", {password:"wrong"})).status,400);
  const verification = await call("POST", "/access", {password});
  assert.equal(verification.status,200);
  const setCookie=verification.headers.get("set-cookie")!;
  assert.match(setCookie,/HttpOnly/); assert.match(setCookie,/SameSite=Strict/);
  cookies += "; " + setCookie.split(";")[0];
  assert.equal((await (await call("GET", "/access")).json()).verified,true);
  await auth.query("INSERT INTO auth_users (id,groupware_id,display_name,password_hash) VALUES ($1,$1,'권한 대상 검증','test')",[targetId]);
  const permissions = await call("GET", "/permissions");
  assert.equal(permissions.status,200);
  assert.ok((await permissions.json()).users.some((user: {id: string})=>user.id===targetId));
  assert.equal((await call("PUT", `/permissions/${targetId}`,{enabled:true,role:"viewer"})).status,200);
  const permission = await auth.query("SELECT c.role,c.department,a.is_active FROM auth_uc_access c JOIN auth_user_apps a ON a.user_id=c.user_id AND a.app_key='uc' WHERE c.user_id=$1",[targetId]);
  assert.deepEqual(permission.rows[0],{role:"viewer",department:null,is_active:true});
  assert.equal((await call("PUT", `/permissions/${targetId}`,{enabled:true,role:"viewer"},{Origin:"https://evil.example"})).status,403);
  assert.equal((await call("PUT", `/permissions/${targetId}`,{enabled:true,role:"invalid"})).status,400);
  assert.equal((await call("PUT", `/permissions/${targetId}`,{enabled:true,role:"leader",department:"not-a-department"})).status,400);
  assert.equal((await call("PUT", `/permissions/${targetId}`,{enabled:false,role:"viewer"})).status,200);
  assert.equal((await auth.query("SELECT is_active FROM auth_user_apps WHERE user_id=$1 AND app_key='uc'",[targetId])).rows[0].is_active,false);
  assert.equal((await call("POST", "", { name: " ", department })).status, 400);
  assert.equal((await call("POST", "", { name: "가".repeat(101), department })).status, 400);
  const created = await call("POST", "", { name: " 검증팀원 ", department });
  assert.equal(created.status, 201);
  const member = await created.json();
  assert.equal(member.name, "검증팀원");
  assert.equal(member.isExcluded, false);
  const personName = "제외검증-" + randomUUID();
  const otherName = "포함검증-" + randomUUID();
  const rows = [{ person: " " + personName + " ", week: "1" }, { person: personName, week: "2" }, { person: otherName, week: "1" }];
  assert.deepEqual(filterExcludedPeople(rows, [personName]), [rows[2]]);
  assert.equal((await call("PUT", `/${member.id}`, {name:personName,department,isExcluded:"true"})).status,400);
  const excluded = await call("PUT", `/${member.id}`, {name:personName,department,isExcluded:true});
  assert.equal((await excluded.json()).isExcluded,true);
  assert.deepEqual(await applyTeamMemberScope(rows),[rows[2]]);
  // Older clients omitting the flag must preserve the exclusion.
  await call("PUT", `/${member.id}`, {name:personName,department});
  assert.deepEqual(await applyTeamMemberScope(rows),[rows[2]]);
  await call("PUT", `/${member.id}`, {name:personName,department,isExcluded:false});
  assert.deepEqual(await applyTeamMemberScope(rows),rows);
  assert.equal((await pool.query("SELECT is_excluded FROM team_members WHERE id=$1",[member.id])).rows[0].is_excluded,false);
  await call("PUT", `/${member.id}`, {name:"검증팀원",department});
  assert.equal((await call("POST", "", {name: "검증팀원", department})).status, 409);
  assert.equal((await call("GET")).status, 200);
  assert.equal((await call("PUT", `/${member.id}`, { name: "수정팀원", department })).status, 200);
  assert.equal((await pool.query("SELECT name FROM team_members WHERE id=$1", [member.id])).rows[0].name,"수정팀원");
  assert.equal((await call("DELETE", `/${member.id}`, undefined, {Origin:"https://evil.example"})).status,403);
  assert.equal((await call("DELETE", `/${member.id}`)).status, 204);
  assert.equal((await call("DELETE", `/${member.id}`)).status, 404);
  assert.equal((await call("DELETE", "/invalid")).status, 400);
  await auth.query("UPDATE auth_user_apps SET is_active=false WHERE user_id=$1 AND app_key=$2",[id,TEAM_MANAGEMENT_APP]);
  assert.equal((await call("GET")).status,403);
  await auth.query("UPDATE auth_user_apps SET is_active=true WHERE user_id=$1 AND app_key=$2",[id,TEAM_MANAGEMENT_APP]);
  await auth.query("UPDATE auth_users SET password_hash=$2 WHERE id=$1",[id,passwordHash+'00']);
  assert.equal((await call("GET")).status,403);
  await auth.query("UPDATE auth_users SET password_hash=$2 WHERE id=$1",[id,passwordHash]);
  // A second SSO session cannot reuse the first session's step-up cookie.
  const secondSession=randomUUID();
  const secondHash=createHash('sha256').update(secondSession).digest('hex');
  await auth.query("INSERT INTO auth_sessions (token_hash,user_id,app_key,expires_at) VALUES ($1,$2,'auth',now()+interval '1 hour')",[secondHash,id]);
  const savedCookies=cookies;
  cookies=cookies.replace(session,secondSession);
  assert.equal((await call("GET")).status,403);
  cookies=savedCookies;
  // Reserve failures before the expensive hash calculation to rate limit parallel guesses.
  const guesses=await Promise.all(Array.from({length:6},()=>call("POST","/access",{password:"incorrect"})));
  assert.equal(guesses.filter(response=>response.status===400).length,5);
  assert.equal(guesses.filter(response=>response.status===429).length,1);
  await auth.query("UPDATE auth_sessions SET expires_at=now()-interval '1 second' WHERE token_hash=$1",[sessionHash]);
  assert.equal((await call("GET")).status,401);
  console.log("PASS: SSO, explicit permission, password confirmation, PIN rejection, CSRF, CRUD, revocation, password changes, session binding, expiry, rate limits and exclusion persistence/filtering/restoration");
} finally {
  await pool.query("DELETE FROM team_members WHERE department=$1", [department]);
  await auth.query("DELETE FROM auth_access_logs WHERE user_id=$1",[id]);
  await auth.query("DELETE FROM auth_users WHERE id=ANY($1::text[])",[[id,targetId]]);
  await new Promise<void>(resolve => server.close(() => resolve()));
  await Promise.all([pool.end(),closeTeamAuthPool()]);
}
