import permissionsRouter from "./team-member-permissions";
import { Router, type IRouter } from "express";
import { pool } from "@workspace/db";
import { requireTeamIdentity, requireTeamVerification, requireTeamOrigin, teamAccessRouter } from "../lib/team-management-auth";

const router: IRouter = Router();
router.use("/admin/team-members/access", teamAccessRouter);
router.use("/admin/team-members", requireTeamIdentity, requireTeamOrigin, requireTeamVerification);

router.use(permissionsRouter);

router.get("/admin/team-members", async (req, res) => {
  try {
    const result = await pool.query('SELECT id, name, department, is_excluded AS "isExcluded" FROM team_members ORDER BY department, name, id');
    res.json(result.rows);
  } catch (err) {
    req.log.error({ err }, "Failed to list team members");
    res.status(500).json({ error: "팀원 목록을 불러오지 못했습니다." });
  }
});

for (const method of ["post", "put"] as const) {
  router[method](method === "post" ? "/admin/team-members" : "/admin/team-members/:id", async (req, res) => {
    const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
    const department = typeof req.body?.department === "string" ? req.body.department.trim() : "";
    const isExcluded = req.body?.isExcluded;
    if (isExcluded !== undefined && typeof isExcluded !== "boolean") {
      res.status(400).json({ error: "적용 제외 여부를 올바르게 선택해주세요." }); return;
    }
    const id = Number((req.params as { id?: string }).id);
    if (!name || !department || name.length > 100 || department.length > 100) {
      res.status(400).json({ error: "성명과 부서명을 각각 1~100자로 입력해주세요." });
      return;
    }
    if (method === "put" && (!Number.isSafeInteger(id) || id <= 0)) {
      res.status(400).json({ error: "올바른 팀원 번호가 아닙니다." });
      return;
    }
    try {
      const result = method === "post"
        ? await pool.query('INSERT INTO team_members (name, department, is_excluded) VALUES ($1, $2, $3) RETURNING id, name, department, is_excluded AS "isExcluded"', [name, department, isExcluded ?? false])
        : await pool.query('UPDATE team_members SET name=$1, department=$2, is_excluded=COALESCE($4, is_excluded), updated_at=now() WHERE id=$3 RETURNING id, name, department, is_excluded AS "isExcluded"', [name, department, id, isExcluded ?? null]);
      if (!result.rows.length) { res.status(404).json({ error: "팀원을 찾을 수 없습니다." }); return; }
      res.status(method === "post" ? 201 : 200).json(result.rows[0]);
    } catch (err) {
      if ((err as { code?: string }).code === "23505") {
        res.status(409).json({ error: "같은 부서에 동일한 성명의 팀원이 이미 등록되어 있습니다." });
        return;
      }
      req.log.error({ err }, "Failed to save team member");
      res.status(500).json({ error: "팀원을 저장하지 못했습니다." });
    }
  });
}
router.delete("/admin/team-members/:id", async (req, res) => {
  const id = Number((req.params as { id?: string }).id);
  if (!Number.isSafeInteger(id) || id <= 0) { res.status(400).json({ error: "올바른 팀원 번호가 아닙니다." }); return; }
  try {
    const result = await pool.query('DELETE FROM team_members WHERE id=$1 RETURNING id', [id]);
    if (!result.rows.length) { res.status(404).json({ error: "팀원을 찾을 수 없습니다." }); return; }
    res.status(204).end();
  } catch (err) {
    req.log.error({ err }, "Failed to delete team member");
    res.status(500).json({ error: "팀원을 삭제하지 못했습니다." });
  }
});
export default router;
