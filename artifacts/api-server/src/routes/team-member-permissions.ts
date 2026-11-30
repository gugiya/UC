import { Router, type IRouter } from "express";
import { pool as memberPool } from "@workspace/db";
import { teamAuthPool } from "../lib/team-management-auth";
const router:IRouter=Router();
router.get("/admin/team-members/permissions",async(req,res)=>{
 res.setHeader("Cache-Control","no-store");
 try{
 const [users,members]=await Promise.all([
 teamAuthPool().query(`SELECT u.id,u.groupware_id AS "groupwareId",u.display_name AS "displayName",u.is_active AS "isActive",
  COALESCE(a.is_active,false) AS enabled,c.role,c.department,c.member_id AS "memberId"
  FROM auth_users u LEFT JOIN auth_user_apps a ON a.user_id=u.id AND a.app_key='uc'
  LEFT JOIN auth_uc_access c ON c.user_id=u.id ORDER BY u.display_name,u.id`),
 memberPool.query('SELECT id,name,department,is_excluded AS "isExcluded" FROM team_members ORDER BY department,name,id')]);
 res.json({users:users.rows,members:members.rows});
 }catch(err){req.log.error({err},"UC access list failed");res.status(503).json({error:"UC 권한 설정을 불러오지 못했습니다."});}
});
router.put("/admin/team-members/permissions/:id",async(req,res)=>{
 if(req.get("origin")!=="https://uc.gugiya.net"){res.status(403).json({error:"팀원 관리 화면에서만 권한을 변경할 수 있습니다."});return;}
 const userId=String(req.params.id);
 const {enabled,role,department,memberId}=req.body??{};
 if(typeof enabled!=="boolean"||!["admin","viewer","leader","user"].includes(role)) {res.status(400).json({error:"사용 권한과 UC 역할을 선택해주세요."});return;}
 // admin: always all departments. viewer: all departments (empty) or one selected department. leader/user: required.
 const dept=role==='admin'?null:typeof department==='string'?department.trim():'';
 const viewerDept=role==='viewer'?(dept||null):dept;
 const member=memberId===null||memberId===undefined||memberId===''?null:Number(memberId);
 if(!['admin','viewer'].includes(role)&&!dept || role==='user'&&(!Number.isSafeInteger(member)||Number(member)<=0) || member!==null&&(!Number.isSafeInteger(member)||member<=0)) {res.status(400).json({error:"조회 부서와 본인 팀원을 정확히 선택해주세요."});return;}
 const client=await teamAuthPool().connect();
 try{
 if(!['admin','viewer'].includes(role)||viewerDept){
 const match=await memberPool.query('SELECT id FROM team_members WHERE department=$1 AND ($2::integer IS NULL OR id=$2)',[viewerDept,['admin','viewer'].includes(role)?null:member]);
 if(!match.rowCount){res.status(400).json({error:"등록된 부서 또는 팀원과 일치하지 않습니다."});return;}
 }
 await client.query('BEGIN');
 // Serialize permission changes, including protecting the final active UC administrator.
 await client.query("SELECT pg_advisory_xact_lock(76361116)");
 const user=await client.query('SELECT id FROM auth_users WHERE id=$1',[userId]);
 if(!user.rowCount){await client.query('ROLLBACK');res.status(404).json({error:"사용자를 찾을 수 없습니다."});return;}
 const previous=await client.query(`SELECT c.role,a.is_active FROM auth_uc_access c JOIN auth_user_apps a ON a.user_id=c.user_id AND a.app_key='uc' WHERE c.user_id=$1`,[userId]);
 if(previous.rows[0]?.role==='admin'&&previous.rows[0]?.is_active&&(!enabled||role!=='admin')){
 const other=await client.query(`SELECT 1 FROM auth_uc_access c JOIN auth_user_apps a ON a.user_id=c.user_id AND a.app_key='uc' AND a.is_active=true JOIN auth_users u ON u.id=c.user_id AND u.is_active=true WHERE c.role='admin' AND c.user_id<>$1 LIMIT 1`,[userId]);
 if(!other.rowCount){await client.query('ROLLBACK');res.status(400).json({error:"마지막 UC 전체 관리자는 해제할 수 없습니다. 다른 전체 관리자를 먼저 지정해주세요."});return;}
 }
 await client.query(`INSERT INTO auth_uc_access (user_id,role,department,member_id) VALUES ($1,$2,$3,$4)
 ON CONFLICT (user_id) DO UPDATE SET role=EXCLUDED.role,department=EXCLUDED.department,member_id=EXCLUDED.member_id,updated_at=now()`,[userId,role,viewerDept,['admin','viewer'].includes(role)?null:member]);
 await client.query(`INSERT INTO auth_user_apps (user_id,app_key,role,is_active) VALUES ($1,'uc',$2,$3)
 ON CONFLICT (user_id,app_key) DO UPDATE SET role=EXCLUDED.role,is_active=EXCLUDED.is_active`,[userId,role,enabled]);
 await client.query(`INSERT INTO auth_access_logs (attempted_id,user_id,app_key,event_type,success,ip_address,user_agent,detail)
 VALUES ('',$1,'uc','permission_update',true,$2,$3,$4)`,[res.locals.teamIdentity.id,req.ip??"",String(req.get("user-agent")??"").slice(0,1000),JSON.stringify({targetUserId:userId,enabled,role,department:viewerDept,memberId:['admin','viewer'].includes(role)?null:member})]);
 await client.query('COMMIT');res.json({message:"UC 권한을 저장했습니다."});
 }catch(err){await client.query('ROLLBACK');req.log.error({err},"UC permission save failed");res.status(500).json({error:"UC 권한을 저장하지 못했습니다."});}
 finally{client.release();}
});
export default router;
