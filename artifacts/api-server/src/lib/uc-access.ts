import { AsyncLocalStorage } from "node:async_hooks";
import { createHash } from "node:crypto";
import type { RequestHandler } from "express";
import { pool } from "@workspace/db";
import { teamAuthPool } from "./team-management-auth";
export interface UcScope { userId: string; displayName: string; role: "admin" | "viewer" | "leader" | "user"; department: string | null; names: Set<string> | null; canSelectDepartment: boolean }
export const ucContext = new AsyncLocalStorage<UcScope>();
export const ucLoginUrl = "https://auth.gugiya.net/?returnTo=" + encodeURIComponent("https://uc.gugiya.net/");
export function scopeRows<T extends {person: string}>(rows:T[]):T[] {
 const scope=ucContext.getStore();
 return scope?.names ? rows.filter(row=>scope.names!.has(row.person.trim())) : rows;
}
export function canReadPerson(person:string) {const scope=ucContext.getStore();return !!scope && (scope.names===null || scope.names.has(person.trim()));}
export const requireUcAccess:RequestHandler=async(req,res,next)=>{
 res.setHeader("Cache-Control","no-store");
 const raw:unknown=req.cookies?.gugiya_sso_session;
 if(typeof raw!=="string"||!raw||raw.length>512){res.status(401).json({code:"AUTH_REQUIRED",error:"로그인이 필요합니다.",loginUrl:ucLoginUrl});return;}
 try {
  const hash=createHash("sha256").update(raw).digest("hex");
  const result=await teamAuthPool().query(`SELECT u.id,u.display_name,u.is_active,u.must_change_password,
    a.is_active AS app_active,c.role,c.department,c.member_id FROM auth_sessions s
    JOIN auth_users u ON u.id=s.user_id
    LEFT JOIN auth_user_apps a ON a.user_id=u.id AND a.app_key='uc'
    LEFT JOIN auth_uc_access c ON c.user_id=u.id
    WHERE s.token_hash=$1 AND s.expires_at>now() LIMIT 1`,[hash]);
  const user=result.rows[0];
  if(!user){res.status(401).json({code:"AUTH_REQUIRED",error:"로그인이 만료되었습니다.",loginUrl:ucLoginUrl});return;}
  if(!user.is_active||!user.app_active||!["admin","viewer","leader","user"].includes(user.role)){res.status(403).json({code:"ACCESS_DENIED",error:"UC 조회 권한이 없습니다. 인증센터 관리자에게 요청해주세요."});return;}
  if(user.must_change_password){res.status(403).json({code:"PASSWORD_CHANGE_REQUIRED",error:"인증센터에서 초기 비밀번호를 변경해주세요.",loginUrl:ucLoginUrl});return;}
  let names:Set<string>|null=null;
  // A viewer may be limited to one department (read-only) or left on all departments.
  const departmentScoped = !["admin","viewer"].includes(user.role) || (user.role==="viewer" && !!user.department);
  if(departmentScoped){
   if(!user.department){res.status(403).json({error:"조회 부서가 지정되지 않았습니다."});return;}
   // Project sources identify people by name. Ambiguous names are denied to prevent cross-team disclosure.
   const members=await pool.query<{id:number;name:string;department:string;is_excluded:boolean}>(`SELECT id,name,department,is_excluded FROM team_members t
    WHERE department=$1 AND ($2::integer IS NULL OR id=$2)
    AND NOT EXISTS (SELECT 1 FROM team_members other WHERE btrim(other.name)=btrim(t.name) AND other.department<>t.department)`,[user.department,user.role==="user"?user.member_id:null]);
   if(["leader","viewer"].includes(user.role)&&!members.rows.length){res.status(403).json({error:"조회 부서의 팀원을 확인할 수 없습니다. 인증센터 관리자에게 요청해주세요."});return;}
   if(user.role==="user"&&(!user.member_id||members.rows.length!==1)){res.status(403).json({error:"본인 팀원 연결을 확인할 수 없습니다. 인증센터 관리자에게 요청해주세요."});return;}
   names=new Set(members.rows.filter(member=>!member.is_excluded).map(member=>member.name.trim()));
  }
  let selectedDepartment: string | null = null;
  // Only full administrators and all-department viewers can narrow dashboard/CAPA reads to a selected department.
  // Other roles always keep their server-assigned scope, regardless of query/header values.
  const canSelectDepartment = user.role === "admin" || (user.role === "viewer" && !user.department);
  const scopedRead = ["GET","HEAD"].includes(req.method) || (req.method === "POST" && req.path === "/dashboard/analysis");
  if(canSelectDepartment && scopedRead && (req.path.startsWith("/dashboard/") || req.path.startsWith("/capa/"))) {
   const header = req.get("x-uc-department");
   let requested: unknown = req.query.department;
   if(header) { try { requested = decodeURIComponent(header); } catch { res.status(400).json({error:"부서 선택값이 올바르지 않습니다."}); return; } }
   if(requested !== undefined && typeof requested !== "string") {res.status(400).json({error:"부서를 하나만 선택해주세요."});return;}
   if(typeof requested === "string" && requested.trim()) {
    selectedDepartment = requested.trim();
    const members = await pool.query<{name:string;is_excluded:boolean}>(`SELECT name,is_excluded FROM team_members t WHERE department=$1
     AND NOT EXISTS (SELECT 1 FROM team_members other WHERE btrim(other.name)=btrim(t.name) AND other.department<>t.department)`,[selectedDepartment]);
    const known = await pool.query('SELECT 1 FROM team_members WHERE department=$1 LIMIT 1',[selectedDepartment]);
    if(!known.rowCount) {res.status(400).json({error:"등록된 부서를 선택해주세요."});return;}
    names = new Set(members.rows.filter(member=>!member.is_excluded).map(member=>member.name.trim()));
   }
  }
  const scope:UcScope={userId:user.id,displayName:user.display_name,role:user.role,department:selectedDepartment ?? user.department,names,canSelectDepartment};
  // Ignore client-supplied department selectors. A requested person must also belong to the scope.
  if(typeof req.query.person==="string"&&names&&!names.has(req.query.person.trim())){res.status(403).json({error:"해당 담당자의 조회 권한이 없습니다."});return;}
  const mutation=!["GET","HEAD","OPTIONS"].includes(req.method);
  const analysis=["/dashboard/analysis","/dashboard/refresh"].includes(req.path)&&req.method==="POST";
  if(mutation&&!analysis&&scope.role!=="admin"){res.status(403).json({error:"조회 전용 계정입니다. 변경 작업은 UC 전체 관리자만 가능합니다."});return;}
  if(mutation&&req.get("origin")!=="https://uc.gugiya.net"){res.status(403).json({error:"허용되지 않은 요청 출처입니다."});return;}
  res.locals.ucScope=scope;
  ucContext.run(scope,()=>next());
 }catch(err){req.log.error({err},"UC access verification failed");res.status(503).json({error:"UC 권한을 확인할 수 없습니다. 잠시 후 다시 시도해주세요."});}
};

/**
 * 본인 데이터만 보는 일반 사용자가 팀 비교 리포트를 볼 수 있도록, 같은 부서 팀원 범위를 만든다.
 * 이 범위로 계산한 결과는 반드시 집계값(평균·인원·순위)만 응답해야 한다. 개별 팀원 데이터는 노출 금지.
 */
export async function departmentBenchmarkScope(scope: UcScope | undefined): Promise<UcScope | null> {
 if(!scope || scope.role !== "user" || !scope.department) return null;
 const members = await pool.query<{name:string;is_excluded:boolean}>(`SELECT name,is_excluded FROM team_members t WHERE department=$1
  AND NOT EXISTS (SELECT 1 FROM team_members other WHERE btrim(other.name)=btrim(t.name) AND other.department<>t.department)`,[scope.department]);
 const names = new Set(members.rows.filter(member=>!member.is_excluded).map(member=>member.name.trim()));
 if(!names.size) return null;
 return { ...scope, role: "leader", names, canSelectDepartment: false };
}
