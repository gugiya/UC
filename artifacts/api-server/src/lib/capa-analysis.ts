import {
  type AnalysisPlan,
  type AnalysisProject,
  executeAnalysis,
} from "./dashboard-analysis";
export type CapaAnalysisPerson = {
  name: string;
  capa: number | null;
  standardEffort: number;
  registeredEffort: number;
  weightedEffort: number;
  leaveDays: number;
  isClosed: boolean;
  unmatchedDistanceCount: number;
  calculationVersion: { version: number };
};
export type CapaAnalysisSummary = {
  batch: { id: number; fileName: string; importedAt: Date | string } | null;
  week: string;
  persons: CapaAnalysisPerson[];
};
export function executeCapaAnalysis(
  projects: AnalysisProject[],
  summary: CapaAnalysisSummary,
  week: string,
  plan: AnalysisPlan,
) {
  if (summary.week !== week) throw new Error("CAPA 주차가 일치하지 않습니다.");
  const projectResult = executeAnalysis(projects, week, {
    ...plan,
    source: "projects",
    minCapa: null,
    maxCapa: null,
    groupBy: "person",
    limit: 200,
  });
  const relevant = projects.filter(
    (p) =>
      p.week === week &&
      (["person", "region", "status", "customer", "product"] as const).every(
        (k) => !plan[k] || p[k] === plan[k],
      ) &&
      (!plan.overOnly || p.investedHours > p.contractedHours),
  );
  const hasProjectFilter = !!(
    plan.region ||
    plan.status ||
    plan.customer ||
    plan.product ||
    plan.overOnly
  );
  const names = new Set(relevant.map((p) => p.person.trim()));
  const capaMap = new Map(summary.persons.map((p) => [p.name.trim(), p]));
  const selectedNames =
    plan.source === "combined"
      ? [...new Set([...names, ...(!hasProjectFilter ? capaMap.keys() : [])])]
      : [...capaMap.keys()];
  let entries = selectedNames
    .filter(
      (n) =>
        (!plan.person || n === plan.person.trim()) &&
        (!hasProjectFilter || names.has(n)),
    )
    .map((n) => ({
      name: n,
      c: capaMap.get(n),
      p: relevant.filter((p) => p.person.trim() === n),
    }))
    .filter(
      ({ c }) =>
        (plan.minCapa === null ||
          (c?.capa != null && c.capa >= plan.minCapa)) &&
        (plan.maxCapa === null || (c?.capa != null && c.capa <= plan.maxCapa)),
    );
  entries.sort((a, b) =>
    plan.sortBy === "count"
      ? b.p.length - a.p.length
      : plan.sortBy === "invested"
        ? b.p.reduce((n, p) => n + p.investedHours, 0) -
          a.p.reduce((n, p) => n + p.investedHours, 0)
        : (b.c?.capa ?? -Infinity) - (a.c?.capa ?? -Infinity),
  );
  const total = entries.length;
  entries = entries.slice(0, plan.limit);
  const round = (v: number) => Math.round(v * 100) / 100;
  const rows: Record<string, string | number | null>[] = entries.map(
    ({ name, c, p }) => ({
      담당자: name,
      ...(plan.source === "combined"
        ? {
            "담당 프로젝트 행 수": p.length,
            "지연 행 수": p.filter((v) => v.status === "지연").length,
            "구축 표준공수": round(
              p.reduce((n, v) => n + v.contractedHours, 0),
            ),
            "구축 투입공수": round(p.reduce((n, v) => n + v.investedHours, 0)),
          }
        : {}),
      "CAPA(%)": c?.capa ?? null,
      "CAPA 기준공수": c?.standardEffort ?? null,
      등록공수: c?.registeredEffort ?? null,
      가중공수: c?.weightedEffort ?? null,
      연차일수: c?.leaveDays ?? null,
      마감: c ? (c.isClosed ? "마감" : "미마감") : "CAPA 미등록",
      계산버전: c?.calculationVersion.version ?? null,
      "거리 미매칭": c?.unmatchedDistanceCount ?? null,
    }),
  );
  return {
    ...projectResult,
    title:
      plan.source === "combined"
        ? "담당자별 구축현황 · CAPA 통합 분석"
        : "담당자별 CAPA 분석",
    summary: `선택 주차의 담당자 ${total}명${summary.batch ? "" : " · 해당 주차의 CAPA 업로드 자료가 없습니다."}`,
    rows,
    chart: entries
      .filter((e) => e.c?.capa != null)
      .map((e) => ({ label: e.name, value: e.c!.capa! })),
    chartMetric: "CAPA(%)",
    totalRows: total,
    truncated: total > plan.limit,
    formula:
      "CAPA 화면의 영업일·연차·거리 가중치·계산버전·개인 마감 스냅샷을 그대로 적용합니다. 프로젝트 조건은 담당자 선별과 구축 집계에만 적용되며 CAPA는 담당자의 주차 전체 수치입니다.",
    source: `Google Sheets 구축현황(최대 5분 캐시) + PostgreSQL CAPA · 담당자명(trim) 및 주차로 연결 · ${summary.batch ? `CAPA 배치 #${summary.batch.id} (${summary.batch.fileName}), 업로드 ${new Date(summary.batch.importedAt).toISOString()}` : "CAPA 배치 없음"} · 서로 다른 공수 기준이므로 구축 공수와 CAPA 공수를 합산하지 않습니다.`,
    plan,
  };
}
