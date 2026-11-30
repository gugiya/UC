import { test } from "node:test";
import assert from "node:assert/strict";
import {
  defaultPlan,
  executeAnalysis,
  localPlan,
  validatePlan,
  type AnalysisProject,
} from "../src/lib/dashboard-analysis";
const row = (p: Partial<AnalysisProject>): AnalysisProject => ({
  week: "current",
  projectCode: "P1",
  person: "김담당",
  customer: "고객A",
  region: "서울",
  status: "진행",
  product: "ERP",
  contractedHours: 10,
  investedHours: 12,
  ...p,
});
const rows = [
  row({}),
  row({ projectCode: "P2", region: "부산", investedHours: 8 }),
  row({
    person: "이담당",
    projectCode: "P3",
    region: "부산",
    contractedHours: 0,
    investedHours: 5,
  }),
  row({ week: "old", investedHours: 999 }),
];
test("supported recommended questions parse, unknown filters and unsupported computations fail closed", () => {
  for (const q of [
    "담당자별 투입공수를 비교해줘",
    "계약공수를 초과한 프로젝트를 보여줘",
    "지역별 공수를 합산해줘",
    "지연 프로젝트 현황을 요약해줘",
    "계약공수보다 투입공수가 많은 프로젝트를 초과율 순으로 보여줘",
  ])
    assert.ok(localPlan(q, [...rows, row({ status: "지연" })]), q);
  for (const q of [
    "CAPA 가중치를 변경해줘",
    "지난달과 비교해줘",
    "제주 프로젝트만 보여줘",
    "부산이 아닌 프로젝트",
    "평균 공수",
    "투입공수가 10 이상인 프로젝트",
    "프로젝트를 투입공수 오름차순으로 보여줘",
  ])
    assert.equal(localPlan(q, rows), null, q);
});
test("grouping uses only selected snapshot and maintains existing person/project row semantics", () => {
  const result = executeAnalysis(rows, "current", {
    ...defaultPlan(),
    groupBy: "person",
  });
  assert.equal(result.totalRows, 2);
  assert.equal(result.rows[0]["투입공수"], 20);
  assert.equal(result.rows[0]["표준공수"], 20);
  assert.equal(result.rows[0]["담당 프로젝트 행 수"], 2);
});
test("zero denominator stays null, no NaN/Infinity in result and empty filters stay empty", () => {
  const result = executeAnalysis(rows, "current", {
    ...defaultPlan(),
    overOnly: true,
    sortBy: "overRate",
  });
  assert.equal(result.rows.length, 2);
  assert.equal(result.rows[0]["초과율(%)"], 20);
  assert.equal(result.rows[1]["초과율(%)"], null);
  assert.doesNotMatch(JSON.stringify(result), /NaN|Infinity/);
  assert.equal(
    executeAnalysis(rows, "current", { ...defaultPlan(), region: "제주" }).rows
      .length,
    0,
  );
});
test("follow-up preserves prior filters and ignores prior plan for new standalone questions", () => {
  const previous = localPlan("계약공수를 초과한 프로젝트를 보여줘", rows)!;
  const follow = localPlan("방금 결과에서 부산만 보여줘", rows, previous)!;
  assert.equal(follow.overOnly, true);
  assert.equal(follow.region, "부산");
  assert.equal(executeAnalysis(rows, "current", follow).rows.length, 1);
  assert.equal(
    localPlan("지역별 공수를 합산해줘", rows, previous)!.overOnly,
    false,
  );
  assert.equal(localPlan("방금 결과에서 부산만 보여줘", rows), null);
});
test("plan validation rejects arbitrary execution, invalid limits and filter types; caps displayed results", () => {
  for (const change of [
    { groupBy: "sql" },
    { sortBy: "eval" },
    { limit: 201 },
    { limit: 1.5 },
    { region: [] },
    { overOnly: "yes" },
  ])
    assert.throws(() => validatePlan({ ...defaultPlan(), ...change }));
  const result = executeAnalysis(rows, "current", {
    ...defaultPlan(),
    limit: 1,
  });
  assert.equal(result.totalRows, 3);
  assert.equal(result.rows.length, 1);
  assert.equal(result.truncated, true);
});

test("CAPA and combined requests preserve source and thresholds in follow-up", () => {
  const p = localPlan("담당자별 구축현황과 CAPA를 함께 비교해줘", rows)!;
  assert.equal(p.source, "combined");
  assert.equal(p.groupBy, "person");
  const c = localPlan("CAPA 100% 이상인 담당자를 보여줘", rows)!;
  assert.equal(c.source, "capa");
  assert.equal(c.minCapa, 100);
  assert.equal(c.maxCapa, null);
  const follow = localPlan("방금 결과에서 부산만 보여줘", rows, c)!;
  assert.equal(follow.source, "capa");
  assert.equal(follow.minCapa, 100);
  assert.equal(follow.region, "부산");
  assert.equal(localPlan("CAPA 가중치를 변경해줘", rows), null);
  assert.equal(localPlan("CAPA 낮은 순으로 보여줘", rows), null);
  assert.equal(localPlan("방금 CAPA 결과에서 부산만 보여줘", rows), null);
});

test("adding CAPA to a previous project query retains the selected region", () => {
  const previous = localPlan("부산 프로젝트 현황", rows)!;
  const plan = localPlan("방금 결과에 CAPA도 같이 보여줘", rows, previous)!;
  assert.equal(plan.source, "combined");
  assert.equal(plan.region, "부산");
});
