import { createHash, randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { Router, type IRouter } from "express";
import { teamAuthPool } from "../lib/team-management-auth";

// Same SSO cookie, session lifetime and rate limit as the auth center (auth.gugiya.net)
// so a UC login is interchangeable with a central login across gugiya.net apps.
const SSO_COOKIE = "gugiya_sso_session";
const SESSION_APP_KEY = "erp";
const LOG_APP_KEY = "uc";
const SESSION_MAX_AGE = 7 * 24 * 60 * 60 * 1000;
const MAX_FAILED_ATTEMPTS = 10;
const UC_ORIGIN = "https://uc.gugiya.net";
const DUMMY_HASH = "scrypt$" + "0".repeat(32) + "$" + "0".repeat(128);
const scrypt = promisify(scryptCallback);
const digest = (value: string) => createHash("sha256").update(value).digest("hex");

async function verifyPassword(password: string, stored: string | null): Promise<boolean> {
  const [algorithm, salt, hex] = (stored ?? "").split("$");
  if (algorithm !== "scrypt" || !salt || !hex || !/^(?:[a-f0-9]{2})+$/i.test(hex)) return false;
  const expected = Buffer.from(hex, "hex");
  const derived = (await scrypt(password, salt, expected.length)) as Buffer;
  return timingSafeEqual(expected, derived);
}

export function ssoCookieOptions() {
  const production = process.env.NODE_ENV === "production";
  return { httpOnly: true, secure: production, sameSite: "lax" as const, domain: production ? ".gugiya.net" : undefined, path: "/" };
}

const router: IRouter = Router();

router.post("/uc/login", async (req, res): Promise<void> => {
  res.setHeader("Cache-Control", "no-store");
  if (req.get("origin") !== UC_ORIGIN) {
    res.status(403).json({ code: "INVALID_ORIGIN", error: "허용되지 않은 요청 출처입니다." }); return;
  }
  const rawId: unknown = req.body?.groupwareId;
  const password: unknown = req.body?.password;
  const groupwareId = typeof rawId === "string" ? rawId.trim().toLowerCase() : "";
  if (groupwareId.length < 2 || groupwareId.length > 100) {
    res.status(400).json({ code: "INVALID_ID", error: "그룹웨어 ID를 정확히 입력해 주세요." }); return;
  }
  if (typeof password !== "string" || !password || password.length > 512) {
    res.status(400).json({ code: "INVALID_PASSWORD", error: "비밀번호를 입력해 주세요." }); return;
  }
  const ip = req.ip || req.socket.remoteAddress || "";
  const userAgent = String(req.get("user-agent") ?? "").slice(0, 1000);
  const auth = teamAuthPool();
  const fail = async (userId: string | null, detail: string) => {
    await auth.query(`INSERT INTO auth_access_logs (attempted_id,user_id,app_key,event_type,success,ip_address,user_agent,detail)
      VALUES ($1,$2,$3,'login',false,$4,$5,$6)`, [groupwareId, userId, LOG_APP_KEY, ip, userAgent, detail]);
    res.status(401).json({ code: "LOGIN_FAILED", error: "ID 또는 비밀번호가 올바르지 않습니다." });
  };
  try {
    // Failures from the auth center and UC share one per-IP budget.
    const failures = await auth.query<{ count: string }>(`SELECT count(*) FROM auth_access_logs
      WHERE ip_address=$1 AND event_type='login' AND success=false AND app_key IN ('erp','uc')
      AND created_at > now() - interval '10 minutes'`, [ip]);
    if (Number(failures.rows[0]?.count ?? 0) >= MAX_FAILED_ATTEMPTS) {
      res.status(429).json({ code: "TOO_MANY_ATTEMPTS", error: "로그인 시도가 너무 많습니다. 10분 후 다시 시도해 주세요." }); return;
    }
    const found = await auth.query<{ id: string; password_hash: string | null }>(
      "SELECT id,password_hash FROM auth_users WHERE groupware_id=$1 AND is_active=true LIMIT 1", [groupwareId]);
    const user = found.rows[0];
    // Run scrypt for unknown IDs too, so response time does not reveal which IDs exist.
    const valid = await verifyPassword(password, user?.password_hash ?? DUMMY_HASH);
    if (!user) { await fail(null, "등록되지 않았거나 비활성화된 사용자"); return; }
    if (!valid) { await fail(user.id, "비밀번호 불일치"); return; }
    const token = randomBytes(32).toString("base64url");
    const client = await auth.connect();
    try {
      await client.query("BEGIN");
      await client.query(`INSERT INTO auth_sessions (token_hash,user_id,app_key,ip_address,user_agent,expires_at)
        VALUES ($1,$2,$3,$4,$5,$6)`, [digest(token), user.id, SESSION_APP_KEY, ip, userAgent, new Date(Date.now() + SESSION_MAX_AGE)]);
      await client.query(`INSERT INTO auth_access_logs (attempted_id,user_id,app_key,event_type,success,ip_address,user_agent,detail)
        VALUES ($1,$2,$3,'login',true,$4,$5,'UC 로그인 성공')`, [groupwareId, user.id, LOG_APP_KEY, ip, userAgent]);
      await client.query("COMMIT");
    } catch (err) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw err;
    } finally {
      client.release();
    }
    res.cookie(SSO_COOKIE, token, { ...ssoCookieOptions(), maxAge: SESSION_MAX_AGE });
    res.json({ ok: true });
  } catch (err) {
    req.log.error({ err }, "UC login failed");
    res.status(503).json({ code: "LOGIN_ERROR", error: "로그인 처리 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요." });
  }
});

export default router;
