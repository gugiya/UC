export type AnalysisProject = {
  week: string;
  projectCode: string;
  customer: string;
  person: string;
  region: string;
  status: string;
  product: string;
  contractedHours: number;
  investedHours: number;
};
export type AnalysisPlan = {
  source: "projects" | "capa" | "combined";
  minCapa: number | null;
  maxCapa: number | null;
  groupBy: "project" | "person" | "region" | "status" | "customer";
  person: string;
  region: string;
  status: string;
  customer: string;
  product: string;
  overOnly: boolean;
  sortBy: "invested" | "overRate" | "count" | "capa";
  limit: number;
};
export const defaultPlan = (): AnalysisPlan => ({
  source: "projects",
  minCapa: null,
  maxCapa: null,
  groupBy: "project",
  person: "",
  region: "",
  status: "",
  customer: "",
  product: "",
  overOnly: false,
  sortBy: "invested",
  limit: 100,
});
export function validatePlan(value: unknown): AnalysisPlan {
  if (!value || typeof value !== "object")
    throw new Error("분석 조건이 올바르지 않습니다.");
  const p = value as Record<string, unknown>;
  if (
    typeof p.source !== "string" ||
    !["projects", "capa", "combined"].includes(String(p.source)) ||
    ![p.minCapa, p.maxCapa].every(
      (v) =>
        v === null ||
        (typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 10000),
    ) ||
    (typeof p.minCapa === "number" &&
      typeof p.maxCapa === "number" &&
      p.minCapa > p.maxCapa) ||
    (p.source !== "projects" &&
      (p.groupBy !== "person" || p.sortBy === "overRate")) ||
    (p.source === "projects" &&
      (p.minCapa !== null || p.maxCapa !== null || p.sortBy === "capa")) ||
    typeof p.groupBy !== "string" ||
    typeof p.sortBy !== "string" ||
    !["project", "person", "region", "status", "customer"].includes(
      String(p.groupBy),
    ) ||
    !["invested", "overRate", "count", "capa"].includes(String(p.sortBy)) ||
    typeof p.overOnly !== "boolean" ||
    !Number.isInteger(p.limit) ||
    Number(p.limit) < 1 ||
    Number(p.limit) > 200
  )
    throw new Error("지원하지 않는 분석 조건입니다.");
  for (const k of ["person", "region", "status", "customer", "product"])
    if (typeof p[k] !== "string" || (p[k] as string).length > 100)
      throw new Error("필터 조건이 올바르지 않습니다.");
  return Object.fromEntries(
    Object.keys(defaultPlan()).map((k) => [k, p[k]]),
  ) as AnalysisPlan;
}
export function localPlan(
  question: string,
  projects: AnalysisProject[],
  previous?: AnalysisPlan,
): AnalysisPlan | null {
  const followsCapa =
    !!previous &&
    (previous.source !== "projects" || /capa/i.test(question)) &&
    /방금|그중|그 중|이 중|여기서|앞선|이어서/.test(question);
  if (/capa/i.test(question) || followsCapa) {
    if (
      /가중치|시뮬|수정|삭제|변경|평균|지난|전주|전월|이번\s*달|\d+\s*월|미만|초과|오름차순|하위|낮은|제외|아닌|프로젝트를/.test(
        question,
      )
    )
      return null;
    const min = question.match(/(\d+(?:\.\d+)?)\s*%?\s*이상/),
      max = question.match(/(\d+(?:\.\d+)?)\s*%?\s*이하/);
    const cleaned = question
      .replace(/capa/gi, "")
      .replace(/\d+(?:\.\d+)?\s*%?\s*(?:이상|이하)/g, "")
      .replace(/구축현황|연계|함께|같이|높은|낮은/g, "")
      .replace(/담당자(?=의|만|를|을|\s|$)/g, "담당자별");
    const base = localPlan(
      cleaned + " 현황",
      projects,
      followsCapa
        ? {
            ...previous!,
            source: "projects",
            minCapa: null,
            maxCapa: null,
            sortBy: "invested",
          }
        : undefined,
    );
    if (!base) return null;
    const combined = /구축|프로젝트|지연|계약|표준|투입/.test(question);
    return {
      ...base,
      source: /capa\s*만/i.test(question)
        ? "capa"
        : combined || (followsCapa && previous!.source === "projects")
          ? "combined"
          : followsCapa
            ? previous!.source
            : "capa",
      groupBy: "person",
      sortBy: "capa",
      minCapa: min ? Number(min[1]) : followsCapa ? previous!.minCapa : null,
      maxCapa: max ? Number(max[1]) : followsCapa ? previous!.maxCapa : null,
    };
  }
  // Reject operations and time scopes that this executor cannot faithfully perform.
  if (
    /CAPA|가중치|시뮬|지난|이번\s*달|월별|월간|연간|작년|전년|전주|전월|다음|\d+\s*월|\d{4}[./-]|수정|삭제|변경|저장|제외|빼고|아닌|이하|미만|이상|적은|낮은|평균|중앙값|비율|완료율|추이|오름차순|하위|적게|작은|최소/i.test(
      question,
    )
  )
    return null;
  const follow = /방금|그중|그 중|이 중|여기서|앞선|이어서/.test(question);
  if (follow && !previous) return null;
  const plan = follow ? { ...previous! } : defaultPlan();
  let recognized = /프로젝트|현황|요약|전체/.test(question);
  for (const k of [
    "person",
    "region",
    "status",
    "customer",
    "product",
  ] as const) {
    const matches = [
      ...new Set(
        k === "status"
          ? ["대기", "진행", "완료", "지연", "보류"]
          : projects.map((p) => p[k]).filter(Boolean),
      ),
    ].filter((v) => question.includes(v));
    if (matches.length > 1) return null;
    if (matches.length) {
      plan[k] = matches[0];
      recognized = true;
    }
  }
  if (/담당자별|담당자.*(?:비교|합|순)/.test(question)) {
    plan.groupBy = "person";
    recognized = true;
  } else if (/지역별/.test(question)) {
    plan.groupBy = "region";
    recognized = true;
  } else if (/상태별/.test(question)) {
    plan.groupBy = "status";
    recognized = true;
  } else if (/고객사별/.test(question)) {
    plan.groupBy = "customer";
    recognized = true;
  }
  if (/초과/.test(question)) {
    plan.overOnly = true;
    plan.sortBy = "overRate";
    recognized = true;
  }
  if (/건수|많은/.test(question) && !/공수/.test(question))
    plan.sortBy = "count";
  // Unknown terms must not silently turn a requested filter into an all-data query.
  let remaining = question;
  const vocabulary = [
    ...new Set([
      "대기",
      "진행",
      "완료",
      "지연",
      "보류",
      ...projects
        .flatMap((p) => [p.person, p.region, p.status, p.customer, p.product])
        .filter(Boolean),
    ]),
  ].sort((a, b) => b.length - a.length);
  for (const value of vocabulary) remaining = remaining.split(value).join(" ");
  remaining = remaining.replace(
    /담당자별|지역별|상태별|고객사별|프로젝트|표준공수|계약공수|투입공수|공수|담당자|고객사|지역|상태|제품|비교|합산|합계|초과율|초과|현황|요약|전체|건수|많은|높은|내림차순|상위|최대|정렬|방금|그중|그 중|이 중|여기서|앞선|이어서|결과|보여줘|알려줘|찾아줘|찾아서|보여주세요|알려주세요|계산해줘|해줘|보다|많이|순으로|순|으로|에서|까지|만|별|를|을|의|에|이|가|은|는|한|인|과|와|로|도|해|줘|[\d\s.,?!~·]/g,
    "",
  );
  if (remaining.trim()) return null;
  const top = question.match(/(?:상위|최대)\s*(\d+)/);
  if (top) plan.limit = Math.min(200, Math.max(1, Number(top[1])));
  return recognized ? plan : null;
}
const rounded = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;
export function executeAnalysis(
  projects: AnalysisProject[],
  week: string,
  plan: AnalysisPlan,
) {
  const filtered = projects.filter(
    (p) =>
      p.week === week &&
      (["person", "region", "status", "customer", "product"] as const).every(
        (k) => !plan[k] || p[k] === plan[k],
      ) &&
      (!plan.overOnly || p.investedHours > p.contractedHours),
  );
  // Preserve the dashboard's person/project row semantics; don't combine cumulative snapshots across weeks.
  const groups = new Map<
    string,
    {
      label: string;
      count: number;
      contract: number;
      invested: number;
      project?: AnalysisProject;
    }
  >();
  filtered.forEach((p, i) => {
    const label =
      plan.groupBy === "project"
        ? `${p.customer} · ${p.person}`
        : p[plan.groupBy] || "미지정";
    const key = plan.groupBy === "project" ? String(i) : label;
    const g = groups.get(key) ?? {
      label,
      count: 0,
      contract: 0,
      invested: 0,
      project: p,
    };
    g.count++;
    g.contract += p.contractedHours;
    g.invested += p.investedHours;
    groups.set(key, g);
  });
  const rate = (g: { contract: number; invested: number }) =>
    g.contract > 0 ? (g.invested / g.contract - 1) * 100 : null;
  const sorted = [...groups.values()].sort((a, b) =>
    plan.sortBy === "overRate"
      ? (rate(b) ?? -Infinity) - (rate(a) ?? -Infinity)
      : plan.sortBy === "count"
        ? b.count - a.count
        : b.invested - a.invested,
  );
  const names = {
    project: "프로젝트",
    person: "담당자",
    region: "지역",
    status: "상태",
    customer: "고객사",
  };
  const displayed = sorted.slice(0, plan.limit);
  const rows = displayed.map((g) =>
    plan.groupBy === "project"
      ? {
          프로젝트코드: g.project!.projectCode,
          고객사: g.project!.customer,
          담당자: g.project!.person,
          지역: g.project!.region,
          상태: g.project!.status,
          표준공수: rounded(g.contract),
          투입공수: rounded(g.invested),
          "초과율(%)": rate(g) === null ? null : rounded(rate(g)!),
        }
      : {
          [names[plan.groupBy]]: g.label,
          "담당 프로젝트 행 수": g.count,
          표준공수: rounded(g.contract),
          투입공수: rounded(g.invested),
          "초과율(%)": rate(g) === null ? null : rounded(rate(g)!),
        },
  );
  return {
    title: `${names[plan.groupBy]}별 ${plan.overOnly ? "공수 초과 " : ""}분석`,
    summary: `선택 주차의 담당 프로젝트 ${filtered.length}행 · 표준공수 ${rounded(filtered.reduce((n, p) => n + p.contractedHours, 0))} · 투입공수 ${rounded(filtered.reduce((n, p) => n + p.investedHours, 0))}`,
    rows,
    chart: displayed.map((g) => ({
      label: g.label,
      value: rounded(g.invested),
    })),
    totalRows: sorted.length,
    truncated: sorted.length > plan.limit,
    plan,
    week,
    formula:
      "초과율 = (투입공수 ÷ 표준공수 − 1) × 100. 표준공수 0은 초과율을 표시하지 않습니다.",
    source:
      "Google Sheets 원본데이터(최대 5분 캐시) · 선택 주차의 담당 프로젝트 행 기준 · 공수 단위는 기존 대시보드와 동일",
    generatedAt: new Date().toISOString(),
  };
}
