import { createHash, timingSafeEqual } from "node:crypto";
import type { RequestHandler } from "express";

/** Dedicated write-only integration credential; never grants UC reading or administration. */
export const requireCapaIntegration: RequestHandler = (req, res, next) => {
  const authorization = req.get("authorization");
  const bearer = authorization?.match(/^Bearer (.+)$/i)?.[1];
  const supplied: unknown = req.get("x-uc-upload-token") ?? bearer ?? req.query.upload_token;
  // Ordinary browser uploads continue through the existing SSO and administrator checks.
  if (supplied === undefined) { next("route"); return; }
  res.setHeader("Cache-Control", "no-store");
  const expected = process.env.CAPA_UPLOAD_TOKEN;
  if (!expected || expected.length < 32) {
    res.status(503).json({ code: "INTEGRATION_NOT_CONFIGURED", error: "CAPA 자동 업로드 인증키가 설정되지 않았습니다." }); return;
  }
  if (typeof supplied !== "string" || supplied.length < 32 || supplied.length > 512) {
    res.status(401).json({ code: "INVALID_UPLOAD_TOKEN", error: "CAPA 자동 업로드 인증키가 올바르지 않습니다." }); return;
  }
  const digest = (value: string) => createHash("sha256").update(value).digest();
  if (!timingSafeEqual(digest(expected), digest(supplied))) {
    res.status(401).json({ code: "INVALID_UPLOAD_TOKEN", error: "CAPA 자동 업로드 인증키가 올바르지 않습니다." }); return;
  }
  next();
};
