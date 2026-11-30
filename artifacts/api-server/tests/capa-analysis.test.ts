import { test } from "node:test";
import assert from "node:assert/strict";
import {
  executeCapaAnalysis,
  type CapaAnalysisPerson,
  type CapaAnalysisSummary,
} from "../src/lib/capa-analysis";
import {
  defaultPlan,
  type AnalysisProject,
} from "../src/lib/dashboard-analysis";
const p = (person: string, region = "서울"): AnalysisProject => ({
  week: "week",
  person,
  projectCode: "P",
  customer: "고객",
  region,
  product: "ERP",
  status: "지연",
  contractedHours: 10,
  investedHours: 12,
});
const c = (name: string, capa: number | null): CapaAnalysisPerson => ({
  name,
  capa,
  standardEffort: 8,
  registeredEffort: 9,
  weightedEffort: 10,
  leaveDays: 1,
  isClosed: true,
  unmatchedDistanceCount: 0,
  calculationVersion: { version: 3 },
});
const summary: CapaAnalysisSummary = {
  week: "week",
  batch: { id: 1, fileName: "batch.xlsx", importedAt: "2026-10-22T00:00:00Z" },
  persons: [c("김담당", 125), c("이담당", null)],
};
const plan = {
  ...defaultPlan(),
  source: "combined" as const,
  groupBy: "person" as const,
  sortBy: "capa" as const,
};
test("CAPA joins once per trimmed person, never multiplies weekly CAPA by project count", () => {
  const result = executeCapaAnalysis(
    [p(" 김담당 "), p("김담당", "부산"), p("미등록")],
    summary,
    "week",
    plan,
  );
  assert.equal(result.totalRows, 3);
  const row = result.rows.find((r) => r["담당자"] === "김담당")!;
  assert.equal(row["담당 프로젝트 행 수"], 2);
  assert.equal(row["구축 투입공수"], 24);
  assert.equal(row["가중공수"], 10);
  assert.equal(row["CAPA(%)"], 125);
  assert.equal(row["마감"], "마감");
  assert.equal(row["계산버전"], 3);
  assert.equal(
    result.rows.find((r) => r["담당자"] === "미등록")!["CAPA(%)"],
    null,
  );
});
test("project filters narrow matching persons while preserving their whole-week CAPA", () => {
  const result = executeCapaAnalysis(
    [p("김담당"), p("김담당", "부산")],
    summary,
    "week",
    { ...plan, region: "부산", minCapa: 100 },
  );
  assert.equal(result.rows.length, 1);
  assert.equal(result.rows[0]["구축 투입공수"], 12);
  assert.equal(result.rows[0]["가중공수"], 10);
  assert.match(result.formula, /주차 전체/);
});
test("CAPA nulls are excluded from percentage thresholds and charts, not coerced to zero", () => {
  const result = executeCapaAnalysis([], summary, "week", {
    ...plan,
    source: "capa",
    maxCapa: 100,
  });
  assert.equal(result.rows.length, 0);
  const full = executeCapaAnalysis([], summary, "week", {
    ...plan,
    source: "capa",
  });
  assert.equal(full.rows.length, 2);
  assert.equal(full.chart.length, 1);
});
test("missing CAPA batch is explicit, unmatched project people remain visible, mismatched week rejected", () => {
  const result = executeCapaAnalysis(
    [p("김담당")],
    { ...summary, batch: null, persons: [] },
    "week",
    plan,
  );
  assert.match(result.summary, /アップロード|업로드/);
  assert.equal(result.rows[0]["마감"], "CAPA 미등록");
  assert.throws(() => executeCapaAnalysis([], summary, "other", plan));
});
