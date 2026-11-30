import { createHash, randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { Router, type Request, type Response, type RequestHandler } from "express";
import { createDatabasePool } from "@workspace/db";

export const TEAM_MANAGEMENT_APP = "uc-team-management";
const SSO_COOKIE = "gugiya_sso_session";
const ELEVATED_COOKIE = process.env.NODE_ENV === "production" ? "__Host-uc_team_management" : "uc_team_management";
const TTL = 15 * 60 * 1000;
const scrypt = promisify(scryptCallback);
const digest = (value: string) => createHash("sha256").update(value).digest("hex");
let authPool: ReturnType<typeof createDatabasePool> | undefined;
export function teamAuthPool() {
  if (!process.env.AUTH_DATABASE_URL) throw new Error("AUTH_DATABASE_URL is required");
  return authPool ??= createDatabasePool(process.env.AUTH_DATABASE_URL);
}
export async function closeTeamAuthPool() { await authPool?.end(); authPool = undefined; }
interface Identity { id: string; display_name: string; groupware_id: string; password_hash: string | null; password_changed_at: Date | null; must_change_password: boolean; is_active: boolean; app_active: boolean | null; uc_role: string | null; uc_active: boolean | null; session_hash: string }
const elevated = new Map<string, { session: string; account: string; credential: string; expires: number }>();
const attempts = new Map<string, { count: number; expires: number }>();
function cleanExpired() {
  const now = Date.now();
  for (const [key, value] of elevated) if (value.expires <= now) elevated.delete(key);
  for (const [key, value] of attempts) if (value.expires <= now) attempts.delete(key);
}
const cookieOptions = { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict" as const, path: "/" };
const loginUrl = "https://auth.gugiya.net/?returnTo=" + encodeURIComponent("https://uc.gugiya.net/admin/team-members");

export const requireTeamIdentity: RequestHandler = async (req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  const cookie: unknown = req.cookies?.[SSO_COOKIE];
  if (typeof cookie !== "string" || !cookie || cookie.length > 512) {
    res.status(401).json({ code: "AUTH_REQUIRED", error: "현재 로그인 세션이 없습니다. 인증센터에서 로그인해주세요.", loginUrl }); return;
  }
  try {
    const sessionHash = digest(cookie);
    const result = await teamAuthPool().query<Identity>(`SELECT u.id, u.display_name, u.groupware_id, u.password_hash,
      u.password_changed_at, u.must_change_password, u.is_active, a.is_active AS app_active, c.role AS uc_role, uc.is_active AS uc_active,
      s.token_hash AS session_hash
      FROM auth_sessions s JOIN auth_users u ON u.id=s.user_id
      LEFT JOIN auth_user_apps a ON a.user_id=u.id AND a.app_key=$2
      LEFT JOIN auth_uc_access c ON c.user_id=u.id
      LEFT JOIN auth_user_apps uc ON uc.user_id=u.id AND uc.app_key='uc'
      WHERE s.token_hash=$1 AND s.expires_at > now() LIMIT 1`, [sessionHash, TEAM_MANAGEMENT_APP]);
    const user = result.rows[0];
    if (!user) { res.status(401).json({ code: "AUTH_REQUIRED", error: "로그인이 만료되었습니다. 다시 로그인해주세요.", loginUrl }); return; }
    if (!user.is_active || !user.app_active) { res.status(403).json({ code: "ACCESS_DENIED", error: "UC 팀원 관리 권한이 없습니다. 인증센터 관리자에게 권한을 요청해주세요." }); return; }
    if (user.uc_role !== "admin" || !user.uc_active) { res.status(403).json({ code: "ACCESS_DENIED", error: "팀원 관리는 UC 전체 관리자 중 팀원 관리 권한을 부여받은 계정만 사용할 수 있습니다." }); return; }
    if (user.must_change_password || !user.password_hash) { res.status(403).json({ code: "PASSWORD_CHANGE_REQUIRED", error: "인증센터에서 초기 비밀번호를 변경한 후 이용해주세요.", loginUrl }); return; }
    res.locals.teamIdentity = user;
    next();
  } catch (err) {
    req.log.error({ err }, "Team management SSO lookup failed");
    res.status(503).json({ code: "AUTH_UNAVAILABLE", error: "인증 서버 연결을 확인할 수 없습니다. 잠시 후 다시 시도해주세요." });
  }
};
function isVerified(req: Request, user: Identity) {
  cleanExpired();
  const raw: unknown = req.cookies?.[ELEVATED_COOKIE];
  if (typeof raw !== "string" || raw.length > 512) return false;
  const verification = elevated.get(digest(raw));
  return !!verification && verification.expires > Date.now() && verification.session === user.session_hash && verification.account === user.id && verification.credential === digest(user.password_hash ?? "");
}
export const requireTeamVerification: RequestHandler = (req, res, next) => {
  if (!isVerified(req, res.locals.teamIdentity)) {
    res.status(403).json({ code: "REAUTH_REQUIRED", error: "현재 로그인한 계정의 비밀번호를 다시 입력해주세요." }); return;
  }
  next();
};
export const requireTeamOrigin: RequestHandler = (req, res, next) => {
  if (!["GET", "HEAD", "OPTIONS"].includes(req.method) && req.get("origin") !== "https://uc.gugiya.net") {
    res.status(403).json({ code: "INVALID_ORIGIN", error: "허용되지 않은 요청 출처입니다." }); return;
  }
  next();
};
export const teamAccessRouter = Router();
teamAccessRouter.use(requireTeamIdentity, requireTeamOrigin);
teamAccessRouter.get("/", (req, res) => {
  const user: Identity = res.locals.teamIdentity;
  res.json({ user: { displayName: user.display_name, groupwareId: user.groupware_id }, verified: isVerified(req, user) });
});
teamAccessRouter.post("/", async (req, res) => {
  cleanExpired();
  const user: Identity = res.locals.teamIdentity;
  const attempt = attempts.get(user.id);
  if (attempt && attempt.count >= 5 && attempt.expires > Date.now()) {
    res.setHeader("Retry-After", String(Math.ceil((attempt.expires - Date.now()) / 1000)));
    res.status(429).json({ code: "RATE_LIMITED", error: "비밀번호 확인 시도 횟수를 초과했습니다. 15분 후 다시 시도해주세요." }); return;
  }
  const password: unknown = req.body?.password;
  if (typeof password !== "string" || !password || password.length > 512) { res.status(400).json({ code: "INVALID_PASSWORD", error: "현재 로그인 비밀번호를 입력해주세요." }); return; }
  // Reserve an attempt before scrypt so parallel requests cannot bypass the limit.
  const counter = attempt ?? { count: 0, expires: Date.now() + TTL };
  counter.count++; attempts.set(user.id, counter);
  try {
    const [algorithm, salt, hex] = (user.password_hash ?? "").split("$");
    let valid = false;
    if (algorithm === "scrypt" && salt && /^[a-f0-9]{128}$/i.test(hex ?? "")) {
      const derived = await scrypt(password, salt, 64) as Buffer;
      valid = timingSafeEqual(Buffer.from(hex, "hex"), derived);
    }
    if (!valid) { res.status(400).json({ code: "PASSWORD_MISMATCH", error: "현재 로그인한 계정의 비밀번호와 일치하지 않습니다." }); return; }
    // Recheck session, access and credential after the async password operation.
    const current = await teamAuthPool().query(`SELECT 1 FROM auth_sessions s JOIN auth_users u ON u.id=s.user_id
      JOIN auth_user_apps a ON a.user_id=u.id AND a.app_key=$3 AND a.is_active=true
      JOIN auth_user_apps uc ON uc.user_id=u.id AND uc.app_key='uc' AND uc.is_active=true
      JOIN auth_uc_access c ON c.user_id=u.id AND c.role='admin'
      WHERE s.token_hash=$1 AND s.expires_at > now() AND u.is_active=true AND u.must_change_password=false AND u.password_hash=$2`, [user.session_hash, user.password_hash, TEAM_MANAGEMENT_APP]);
    if (!current.rowCount) { res.status(401).json({ code: "AUTH_REQUIRED", error: "인증 정보가 변경되었습니다. 다시 로그인해주세요.", loginUrl }); return; }
    attempts.delete(user.id);
    const token = randomBytes(32).toString("base64url");
    const previous: unknown = req.cookies?.[ELEVATED_COOKIE];
    if (typeof previous === "string") elevated.delete(digest(previous));
    elevated.set(digest(token), { session: user.session_hash, account: user.id, credential: digest(user.password_hash!), expires: Date.now() + TTL });
    res.cookie(ELEVATED_COOKIE, token, { ...cookieOptions, maxAge: TTL });
    res.json({ verified: true });
  } catch (err) {
    req.log.error({ err }, "Team management password verification failed");
    res.status(503).json({ error: "비밀번호 확인 중 오류가 발생했습니다. 잠시 후 다시 시도해주세요." });
  }
});
