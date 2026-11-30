import { Router, type IRouter } from "express";
import { fetchProjects } from "./dashboard";
import { getCapaSummary } from "./capa-summary";
import {
  executeCapaAnalysis,
  type CapaAnalysisSummary,
} from "../lib/capa-analysis";
import {
  defaultPlan,
  executeAnalysis,
  localPlan,
  validatePlan,
  type AnalysisPlan,
  type AnalysisProject,
} from "../lib/dashboard-analysis";
export function createDashboardAnalysisRouter(
  dependencies: {
    fetchProjects: () => Promise<AnalysisProject[]>;
    getCapaSummary: (query: { week: string }) => Promise<CapaAnalysisSummary>;
  } = { fetchProjects, getCapaSummary },
) {
  const router: IRouter = Router();
  const active = new Set<string>();
  const attempts = new Map<string, { start: number; count: number }>();
  router.get("/dashboard/analysis/config", (_req, res) =>
    res.json({ mode: process.env.OPENAI_API_KEY ? "ai" : "guided" }),
  );
  router.post("/dashboard/analysis", async (req, res) => {
    const { question, week, previous } = req.body ?? {};
    if (
      typeof question !== "string" ||
      !question.trim() ||
      question.length > 1500 ||
      typeof week !== "string" ||
      !week ||
      week.length > 100
    ) {
      res
        .status(400)
        .json({ error: "질문(1~1,500자)과 기준 주차를 확인해 주세요." });
      return;
    }
    let previousPlan: AnalysisPlan | undefined;
    try {
      if (previous) previousPlan = validatePlan(previous);
    } catch {
      res.status(400).json({
        error: "이전 분석 조건이 올바르지 않습니다. 새 대화를 시작해 주세요.",
      });
      return;
    }
    const ip = req.ip ?? "unknown",
      now = Date.now();
    for (const [key, v] of attempts)
      if (now - v.start > 60000) attempts.delete(key);
    const a = attempts.get(ip) ?? { start: now, count: 0 };
    if (active.has(ip) || a.count >= 12) {
      res.status(429).json({ error: "잠시 후 다시 분석해 주세요." });
      return;
    }
    a.count++;
    attempts.set(ip, a);
    active.add(ip);
    try {
      const projects = await dependencies.fetchProjects();
      if (!projects.some((p) => p.week === week)) {
        res.status(400).json({ error: "해당 주차의 데이터가 없습니다." });
        return;
      }
      let plan: AnalysisPlan | null = null;
      const mode = process.env.OPENAI_API_KEY ? "ai" : "guided";
      if (mode === "ai") {
        const properties: Record<string, unknown> = {};
        for (const key of Object.keys(defaultPlan()))
          properties[key] =
            key === "source"
              ? { type: "string", enum: ["projects", "capa", "combined"] }
              : key === "minCapa" || key === "maxCapa"
                ? { type: ["number", "null"] }
                : key === "overOnly"
                  ? { type: "boolean" }
                  : key === "limit"
                    ? { type: "integer", minimum: 1, maximum: 200 }
                    : key === "groupBy"
                      ? {
                          type: "string",
                          enum: [
                            "project",
                            "person",
                            "region",
                            "status",
                            "customer",
                          ],
                        }
                      : key === "sortBy"
                        ? {
                            type: "string",
                            enum: ["invested", "overRate", "count", "capa"],
                          }
                        : { type: "string" };
        const response = await fetch("https://api.openai.com/v1/responses", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
            "Content-Type": "application/json",
          },
          signal: AbortSignal.timeout(30000),
          body: JSON.stringify({
            model: process.env.OPENAI_MODEL || "gpt-4.1-mini",
            store: false,
            instructions:
              "Translate Korean requests into a read-only dashboard query plan. Only support selected week project rows, exact person/region/status/customer/product filters, group sums of standard and invested effort, overOnly (invested > standard), descending invested/overRate/count and top limit. Set source=projects for dashboard-only, capa for CAPA-only, combined for linking both by person. For capa/combined groupBy must be person. minCapa/maxCapa are inclusive percentage thresholds or null; only these numeric thresholds are supported. sortBy=capa sorts CAPA descending and is valid only for capa/combined; overRate is valid only for projects. CAPA is full-week per-person and must not be summed with project effort. Set supported=false for simulations, writes, dates or periods other than the selected week, averages, negation, numeric thresholds other than inclusive CAPA bounds, multiple values for the same filter, ascending sort, cross-period comparisons, or any request not exactly representable. Never silently approximate. Previous plan only applies if the user refers to previous results. Use empty strings for no filter. overRate means (invested/standard-1)*100. Do not compute results. Match filter values from the supplied vocabulary exactly.",
            input: JSON.stringify({
              question,
              week,
              previous: previousPlan ?? null,
              vocabulary: Object.fromEntries(
                ["person", "region", "status", "customer", "product"].map(
                  (k) => [
                    k,
                    [
                      ...new Set(
                        projects
                          .filter((p) => p.week === week)
                          .map((p) => p[k as "person"]),
                      ),
                    ],
                  ],
                ),
              ),
            }),
            text: {
              format: {
                type: "json_schema",
                name: "dashboard_analysis",
                strict: true,
                schema: {
                  type: "object",
                  additionalProperties: false,
                  required: ["supported", "plan"],
                  properties: {
                    supported: { type: "boolean" },
                    plan: {
                      type: "object",
                      additionalProperties: false,
                      required: Object.keys(properties),
                      properties,
                    },
                  },
                },
              },
            },
          }),
        });
        if (!response.ok) throw new Error("AI provider request failed");
        const body = (await response.json()) as {
          status?: string;
          output?: { content?: { type: string; text?: string }[] }[];
        };
        if (body.status !== "completed")
          throw new Error("AI response incomplete");
        const text = body.output
          ?.flatMap((o) => o.content ?? [])
          .filter((c) => c.type === "output_text")
          .map((c) => c.text ?? "")
          .join("");
        const result = JSON.parse(text ?? "") as {
          supported: boolean;
          plan: unknown;
        };
        if (result.supported === true) plan = validatePlan(result.plan);
      } else
        plan = localPlan(
          question,
          projects.filter((p) => p.week === week),
          previousPlan,
        );
      if (!plan) {
        res.status(422).json({
          error:
            "현재는 선택 주차의 프로젝트 조회, 담당자·지역·상태·고객사별 공수 합계, 계약공수 초과 조회를 지원합니다. 담당자별 CAPA 및 구축현황 연계, CAPA 100% 이상 같은 조건도 지원합니다. 기간 비교와 가중치 시뮬레이션은 아직 지원하지 않습니다. 추천 질문으로 다시 시도해 주세요.",
        });
        return;
      }
      plan = validatePlan(plan);
      const result =
        plan.source === "projects"
          ? executeAnalysis(projects, week, plan)
          : executeCapaAnalysis(
              projects,
              await dependencies.getCapaSummary({ week }),
              week,
              plan,
            );
      res.json({ ...result, mode });
    } catch (err) {
      req.log?.error({ err }, "Dashboard analysis failed");
      res.status(502).json({
        error: "분석 서비스에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.",
      });
    } finally {
      active.delete(ip);
    }
  });
  return router;
}
export default createDashboardAnalysisRouter();
