import { pool } from "@workspace/db";
import { Router, type IRouter } from "express";
import { createHash } from "node:crypto";
import { requireCapaIntegration } from "../lib/capa-integration-auth";
import { requireUcAccess } from "../lib/uc-access";
import dashboardAnalysisRouter from "./dashboard-analysis";
import healthRouter from "./health";
import dashboardRouter from "./dashboard";
import capaRouter from "./capa";
import capaSummaryRouter from "./capa-summary";
import capaSettingsRouter from "./capa-settings";

import teamMembersRouter from "./team-members";
import ucLoginRouter from "./uc-login";

const router: IRouter = Router();

router.use(healthRouter);
router.use(teamMembersRouter);
router.use(ucLoginRouter);
// Only these two POST routes accept the GCMS machine credential.
// All other routes, including CAPA reads, remain behind UC SSO.
router.post(["/capa/import", "/capa/sync-status"], requireCapaIntegration, capaRouter);
router.use(requireUcAccess);
router.get("/uc/session", async (req,res) => {
 try {
 const scope=res.locals.ucScope;
 const departments=scope.canSelectDepartment ? (await pool.query<{department:string}>("SELECT DISTINCT department FROM team_members ORDER BY department")).rows.map(row=>row.department) : (scope.department ? [scope.department] : []);
 res.json({departments,canSelectDepartment:scope.canSelectDepartment,userId:scope.userId,displayName:scope.displayName,role:scope.role,department:scope.department,scopeKey:createHash("sha256").update(JSON.stringify(scope.names===null?null:[...scope.names].sort())).digest("hex")});
 } catch(err) {req.log.error({err},"Failed to load UC departments");res.status(503).json({error:"부서 목록을 불러오지 못했습니다."});}
});
router.use(dashboardAnalysisRouter);
router.use(dashboardRouter);
router.use(capaRouter);
router.use(capaSummaryRouter);
router.use(capaSettingsRouter);

export default router;
