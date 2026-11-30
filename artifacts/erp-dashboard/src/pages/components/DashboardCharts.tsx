import { useDashboardDepartment } from "@/lib/dashboardDepartment";
import React, { useMemo, useState } from "react";
import {
  useGetDashboardSummary,
  getGetDashboardSummaryQueryKey,
  useGetByPerson,
  getGetByPersonQueryKey,
  useGetWeeklyTrend,
  getGetWeeklyTrendQueryKey,
  useGetProjects,
  getGetProjectsQueryKey,
} from "@workspace/api-client-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  ChartLegend,
  ChartLegendContent,
  type ChartConfig,
} from "@/components/ui/chart";
import {
  Bar,
  BarChart,
  ComposedChart,
  Area,
  AreaChart,
  Pie,
  PieChart,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  LabelList,
  Line,
  LineChart,
} from "recharts";
import { Activity, MapPin, Users, Gauge, TrendingUp } from "lucide-react";
import KoreaRegionMap from "./KoreaRegionMap";
import { provinceColor } from "./regionColors";

interface DashboardChartsProps {
  week: string;
}

const STATUS_KEYS = ["대기", "진행", "완료", "지연", "보류"] as const;

const STATUS_COLORS: Record<string, string> = {
  대기: "#9ca3af",
  진행: "#3b82f6",
  완료: "#22c55e",
  지연: "#ef4444",
  보류: "#f97316",
};

// 이동지역 누적 막대용 색상 팔레트 (지역 수만큼 순환)
const REGION_PALETTE = [
  "#3b82f6", "#22c55e", "#f97316", "#a855f7", "#ec4899",
  "#14b8a6", "#eab308", "#ef4444", "#6366f1", "#06b6d4",
  "#84cc16", "#f43f5e", "#8b5cf6", "#0ea5e9", "#d946ef",
];

const statusChartConfig: ChartConfig = {
  대기: { label: "대기", color: STATUS_COLORS["대기"] },
  진행: { label: "진행", color: STATUS_COLORS["진행"] },
  완료: { label: "완료", color: STATUS_COLORS["완료"] },
  지연: { label: "지연", color: STATUS_COLORS["지연"] },
  보류: { label: "보류", color: STATUS_COLORS["보류"] },
};

export default function DashboardCharts({ week }: DashboardChartsProps) {
  const { request } = useDashboardDepartment();
  const { data: summary, isLoading: summaryLoading } = useGetDashboardSummary(
    { week },
    { request, query: { enabled: !!week, queryKey: [...getGetDashboardSummaryQueryKey({ week }), request.headers ?? {}] } }
  );

  const { data: persons, isLoading: personsLoading } = useGetByPerson(
    { week },
    { request, query: { enabled: !!week, queryKey: [...getGetByPersonQueryKey({ week }), request.headers ?? {}] } }
  );

  const { data: trend } = useGetWeeklyTrend({
    request,
    query: { queryKey: [...getGetWeeklyTrendQueryKey(), request.headers ?? {}] },
  });

  // 세부지역(시군구) 지도용: 해당 주차 전체 프로젝트
  const { data: projects } = useGetProjects(
    { week },
    { request, query: { enabled: !!week, queryKey: [...getGetProjectsQueryKey({ week }), request.headers ?? {}] } }
  );

  // 구축상태별: 전체 상태 분포 (도넛)
  const statusPieData = useMemo(() => {
    if (!summary) return [];
    return STATUS_KEYS.map((s) => ({
      status: s,
      count: summary.statusCounts[s] ?? 0,
      fill: STATUS_COLORS[s],
    })).filter((d) => d.count > 0);
  }, [summary]);

  // 구축상태별: 담당자별 상태 누적 막대 (total = 막대 위 총 건수 표기용)
  const statusByPersonData = useMemo(() => {
    if (!persons) return [];
    return persons.map((p) => ({
      name: p.name,
      대기: p.statusCounts["대기"] ?? 0,
      진행: p.statusCounts["진행"] ?? 0,
      완료: p.statusCounts["완료"] ?? 0,
      지연: p.statusCounts["지연"] ?? 0,
      보류: p.statusCounts["보류"] ?? 0,
      total: p.total,
    }));
  }, [persons]);

  // 이동지역별: 전체 지역 분포 (담당자 topRegions 집계)
  const regionData = useMemo(() => {
    if (!persons) return [];
    const map = new Map<string, number>();
    for (const p of persons) {
      for (const r of p.topRegions) {
        map.set(r.region, (map.get(r.region) ?? 0) + r.count);
      }
    }
    return [...map.entries()]
      .map(([region, count]) => ({ region, count }))
      .sort((a, b) => b.count - a.count);
  }, [persons]);

  // 이동 세부지역(시군구) 분포: 프로젝트의 regionFull "/" 뒷부분 마지막 토큰을 시군구로 사용
  const regionDetailData = useMemo(() => {
    if (!projects) return [];
    const m = new Map<
      string,
      {
        region: string;
        subRegion: string;
        count: number;
        items: { customer: string; person: string }[];
      }
    >();
    for (const p of projects) {
      const full = (p.regionFull ?? "").trim();
      if (!full) continue;
      const sub = full.split(/\s+/).pop() ?? "";
      if (!sub) continue;
      const region = (p.region ?? "").trim();
      const key = `${region}|${sub}`;
      const item = { customer: p.customer ?? "", person: p.person ?? "" };
      const cur = m.get(key);
      if (cur) {
        cur.count += 1;
        cur.items.push(item);
      } else {
        m.set(key, { region, subRegion: sub, count: 1, items: [item] });
      }
    }
    return [...m.values()];
  }, [projects]);

  // 담당자별: 진행률
  const personData = useMemo(() => {
    if (!persons) return [];
    return persons.map((p) => {
      const sc = p.statusCounts as unknown as Record<string, number>;
      const total = Object.values(sc).reduce((a, b) => a + b, 0);
      const contractRate = total > 0 ? Math.round(((sc["진행"] ?? 0) / total) * 100) : 0;
      return {
        name: p.name,
        "표준공수 대비 진행률": p.progressRate,
        "계약 대비 진행률": contractRate,
      };
    });
  }, [persons]);

  // 공수분석: 담당자별 표준공수 vs 투입공수
  const hoursData = useMemo(() => {
    if (!persons) return [];
    return persons.map((p) => ({
      name: p.name,
      표준공수: p.totalContractedHours,
      투입공수: p.totalInvestedHours,
      미투입공수: Math.max(0, p.totalContractedHours - p.totalInvestedHours),
    }));
  }, [persons]);

  // 주차별 추이: 주차별 전체/상태별 건수
  const trendData = useMemo(() => {
    if (!trend) return [];
    return trend.map((t) => ({
      week: t.week.replace(/^\d{4}년\s*/, ""),
      전체: t.total,
      대기: t.statusCounts["대기"] ?? 0,
      진행: t.statusCounts["진행"] ?? 0,
      완료: t.statusCounts["완료"] ?? 0,
      지연: t.statusCounts["지연"] ?? 0,
    }));
  }, [trend]);

  // 데이터가 있는 상태(키)만 라인으로 표기 (모든 주차에서 0이면 숨김)
  const trendActiveKeys = useMemo(
    () => (["대기", "진행", "완료", "지연"] as const).filter((k) => trendData.some((d) => d[k] > 0)),
    [trendData],
  );

  // 담당자별 주차 추이: 담당자마다 주차별 전체/대기/진행/완료 시리즈 (값이 있는 상태만)
  const personTrends = useMemo(() => {
    if (!trend || trend.length === 0) return [];
    const names = trend[0].persons.map((p) => p.name);
    return names.map((name) => {
      const data = trend.map((t) => {
        const pw = t.persons.find((p) => p.name === name);
        return {
          week: t.week.replace(/^\d{4}년\s*/, ""),
          전체: pw?.total ?? 0,
          대기: pw?.statusCounts["대기"] ?? 0,
          진행: pw?.statusCounts["진행"] ?? 0,
          완료: pw?.statusCounts["완료"] ?? 0,
        };
      });
      const activeKeys = (["대기", "진행", "완료"] as const).filter((k) => data.some((d) => d[k] > 0));
      return { name, data, activeKeys };
    });
  }, [trend]);

  // 담당자별 이동지역: 지역별 누적 막대 (total = 막대 위 총 건수 표기용)
  const { personRegionData, regionKeys, regionChartConfig } = useMemo(() => {
    if (!persons) {
      return { personRegionData: [], regionKeys: [] as string[], regionChartConfig: {} as ChartConfig };
    }
    // 전체 지역을 합계 기준 내림차순으로 정렬해 누적 순서/색상 고정
    const totals = new Map<string, number>();
    for (const p of persons) {
      for (const r of p.topRegions) {
        totals.set(r.region, (totals.get(r.region) ?? 0) + r.count);
      }
    }
    const regionKeys = [...totals.entries()].sort((a, b) => b[1] - a[1]).map(([r]) => r);

    const regionChartConfig: ChartConfig = {};
    regionKeys.forEach((r, i) => {
      regionChartConfig[r] = { label: r, color: REGION_PALETTE[i % REGION_PALETTE.length] };
    });

    const personRegionData = persons.map((p) => {
      const row: Record<string, string | number> = { name: p.name, total: p.regionCount };
      for (const k of regionKeys) row[k] = 0;
      for (const r of p.topRegions) row[r.region] = r.count;
      return row;
    });

    return { personRegionData, regionKeys, regionChartConfig };
  }, [persons]);

  // 담당자별 구축방식 비교: 구축구분별 누적 막대
  const { ctData, ctKeys, ctConfig } = useMemo(() => {
    if (!persons) return { ctData: [], ctKeys: [] as string[], ctConfig: {} as ChartConfig };

    const CT_COLORS = ["#6366f1", "#22c55e", "#f59e0b", "#ef4444", "#0ea5e9", "#a855f7"];
    const totals = new Map<string, number>();
    for (const p of persons) {
      for (const ct of p.constructionTypes ?? []) {
        totals.set(ct.type, (totals.get(ct.type) ?? 0) + ct.count);
      }
    }
    const ctKeys = [...totals.entries()].sort((a, b) => b[1] - a[1]).map(([t]) => t);
    const ctConfig: ChartConfig = {};
    ctKeys.forEach((t, i) => {
      ctConfig[t] = { label: t, color: CT_COLORS[i % CT_COLORS.length] };
    });
    const ctData = persons.map((p) => {
      const row: Record<string, string | number> = { name: p.name, total: p.total };
      for (const k of ctKeys) row[k] = 0;
      for (const ct of p.constructionTypes ?? []) row[ct.type] = ct.count;
      return row;
    });
    return { ctData, ctKeys, ctConfig };
  }, [persons]);

  // 담당자별 이동거리 비교: 장거리/중거리/단거리 그룹형 막대
  const DISTANCE_ORDER = ["장거리", "중거리", "단거리"] as const;
  const DISTANCE_COLORS: Record<string, string> = {
    장거리: "#ef4444",
    중거리: "#f59e0b",
    단거리: "#22c55e",
  };
  const { tdData, tdKeys, tdConfig } = useMemo(() => {
    if (!persons) return { tdData: [], tdKeys: [] as string[], tdConfig: {} as ChartConfig };
    const allKeys = new Set<string>();
    for (const p of persons) {
      for (const k of Object.keys(p.travelDistanceCounts ?? {})) allKeys.add(k);
    }
    const tdKeys = DISTANCE_ORDER.filter((k) => allKeys.has(k));
    const tdConfig: ChartConfig = {};
    tdKeys.forEach((k) => { tdConfig[k] = { label: k, color: DISTANCE_COLORS[k] }; });
    const tdData = persons.map((p) => {
      const row: Record<string, string | number> = { name: p.name };
      for (const k of tdKeys) row[k] = (p.travelDistanceCounts ?? {})[k] ?? 0;
      return row;
    });
    return { tdData, tdKeys, tdConfig };
  }, [persons]);

  const isLoading = summaryLoading || personsLoading;

  if (isLoading || !summary || !persons) {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {Array.from({ length: 2 }).map((_, i) => (
          <Skeleton key={i} className="h-80 rounded-xl" />
        ))}
      </div>
    );
  }

  return (
    <Tabs defaultValue="status" className="w-full">
      <TabsList className="mb-6">
        <TabsTrigger value="status" className="gap-1.5">
          <Activity size={15} /> 구축상태별
        </TabsTrigger>
        <TabsTrigger value="person" className="gap-1.5">
          <Users size={15} /> 담당자별
        </TabsTrigger>
        <TabsTrigger value="hours" className="gap-1.5">
          <Gauge size={15} /> 공수분석
        </TabsTrigger>
        <TabsTrigger value="region" className="gap-1.5">
          <MapPin size={15} /> 이동지역별
        </TabsTrigger>
        <TabsTrigger value="trend" className="gap-1.5">
          <TrendingUp size={15} /> 주차별 추이
        </TabsTrigger>
      </TabsList>

      {/* 구축상태별 */}
      <TabsContent value="status" className="mt-0">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Card className="border-border">
            <CardHeader>
              <CardTitle className="text-base">전체 구축상태 분포</CardTitle>
              <CardDescription>총 {summary.totalProjects}건의 상태별 비율</CardDescription>
            </CardHeader>
            <CardContent>
              <ChartContainer config={statusChartConfig} className="mx-auto h-[320px] w-full">
                <PieChart>
                  <ChartTooltip content={<ChartTooltipContent nameKey="status" />} />
                  <Pie
                    data={statusPieData}
                    dataKey="count"
                    nameKey="status"
                    innerRadius={70}
                    outerRadius={110}
                    strokeWidth={2}
                    paddingAngle={2}
                    isAnimationActive={false}
                  >
                    {statusPieData.map((entry) => (
                      <Cell key={entry.status} fill={entry.fill} />
                    ))}
                    <LabelList
                      dataKey="count"
                      fill="#ffffff"
                      stroke="rgba(15,23,42,0.55)"
                      strokeWidth={2.5}
                      fontSize={15}
                      fontWeight={700}
                      style={{ paintOrder: "stroke" }}
                    />
                  </Pie>
                  <ChartLegend content={<ChartLegendContent nameKey="status" />} />
                </PieChart>
              </ChartContainer>
            </CardContent>
          </Card>

          <Card className="border-border">
            <CardHeader>
              <CardTitle className="text-base">담당자별 구축상태</CardTitle>
              <CardDescription>담당자별 상태 누적 건수</CardDescription>
            </CardHeader>
            <CardContent>
              <ChartContainer config={statusChartConfig} className="max-h-[320px] w-full">
                <BarChart data={statusByPersonData} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                  <CartesianGrid vertical={false} strokeDasharray="3 3" />
                  <XAxis dataKey="name" tickLine={false} axisLine={false} tickMargin={8} fontSize={12} />
                  <YAxis tickLine={false} axisLine={false} fontSize={12} allowDecimals={false} />
                  <ChartTooltip content={<ChartTooltipContent />} />
                  <ChartLegend content={<ChartLegendContent />} />
                  {STATUS_KEYS.map((s, i) => (
                    <Bar key={s} dataKey={s} stackId="a" fill={STATUS_COLORS[s]} radius={[0, 0, 0, 0]}>
                      {i === STATUS_KEYS.length - 1 && (
                        <LabelList dataKey="total" position="top" fontSize={12} fontWeight={700} />
                      )}
                    </Bar>
                  ))}
                </BarChart>
              </ChartContainer>
            </CardContent>
          </Card>
        </div>
      </TabsContent>

      {/* 이동지역별 — 그래프(시도)와 세부지역 지도(시군구)를 한 화면에 함께 표시 */}
      <TabsContent value="region" className="mt-0">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Card className="border-border">
            <CardHeader>
              <CardTitle className="text-base">이동지역별 프로젝트 건수</CardTitle>
              <CardDescription>전체 담당자 기준 시도별 합계</CardDescription>
            </CardHeader>
            <CardContent>
              <ChartContainer
                config={{ count: { label: "건수", color: "#3b82f6" } }}
                className="w-full"
                style={{ height: Math.max(regionData.length * 38, 200) }}
              >
                <BarChart
                  data={regionData}
                  layout="vertical"
                  margin={{ top: 4, right: 32, left: 8, bottom: 4 }}
                >
                  <CartesianGrid horizontal={false} strokeDasharray="3 3" />
                  <XAxis type="number" tickLine={false} axisLine={false} fontSize={12} allowDecimals={false} />
                  <YAxis
                    type="category"
                    dataKey="region"
                    tickLine={false}
                    axisLine={false}
                    width={56}
                    fontSize={12}
                  />
                  <ChartTooltip content={<ChartTooltipContent />} />
                  <Bar dataKey="count" radius={[0, 4, 4, 0]}>
                    {regionData.map((entry) => (
                      <Cell key={entry.region} fill={provinceColor(entry.region)} />
                    ))}
                    <LabelList dataKey="count" position="right" fontSize={12} fontWeight={600} />
                  </Bar>
                </BarChart>
              </ChartContainer>
            </CardContent>
          </Card>

          <Card className="border-border">
            <CardHeader>
              <CardTitle className="text-base">세부지역 전국 분포</CardTitle>
              <CardDescription>시군구 단위 이동 건수 분포</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="flex flex-col items-center gap-4 py-2">
                <KoreaRegionMap data={regionDetailData} />
                {/* 범례: 색상=도(시도), 진하기=건수 */}
                <div className="flex flex-col items-center gap-2">
                  <div className="flex flex-wrap justify-center gap-x-3 gap-y-1 text-xs">
                    {regionData.map((r) => (
                      <span key={r.region} className="flex items-center gap-1">
                        <span
                          className="inline-block h-2.5 w-2.5 rounded-sm"
                          style={{ background: provinceColor(r.region) }}
                        />
                        <span className="text-muted-foreground">{r.region}</span>
                      </span>
                    ))}
                  </div>
                  <p className="text-[11px] text-muted-foreground">색상은 도(시도), 진하기는 건수를 나타냅니다</p>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </TabsContent>

      {/* 담당자별 */}
      <TabsContent value="person" className="mt-0">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Card className="border-border">
            <CardHeader>
              <CardTitle className="text-base">담당자별 이동지역 건수</CardTitle>
              <CardDescription>담당자별 지역 누적 건수</CardDescription>
            </CardHeader>
            <CardContent>
              <ChartContainer config={regionChartConfig} className="max-h-[320px] w-full">
                <BarChart data={personRegionData} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                  <CartesianGrid vertical={false} strokeDasharray="3 3" />
                  <XAxis dataKey="name" tickLine={false} axisLine={false} tickMargin={8} fontSize={12} />
                  <YAxis tickLine={false} axisLine={false} fontSize={12} allowDecimals={false} />
                  <ChartTooltip
                    content={({ active, payload, label }) => {
                      if (!active || !payload?.length) return null;
                      // 0건 지역은 숨기고, 건수 많은 지역순으로 정렬
                      const items = payload
                        .filter((p) => typeof p.value === "number" && p.value > 0)
                        .sort((a, b) => (b.value as number) - (a.value as number));
                      if (!items.length) return null;
                      return (
                        <div className="grid min-w-[8rem] gap-1.5 rounded-lg border border-border/50 bg-background px-2.5 py-1.5 text-xs shadow-xl">
                          <div className="font-medium">{label}</div>
                          {items.map((it) => (
                            <div key={String(it.dataKey)} className="flex items-center gap-2">
                              <span
                                className="h-2.5 w-2.5 shrink-0 rounded-[2px]"
                                style={{ background: it.color }}
                              />
                              <span className="text-muted-foreground">{it.name}</span>
                              <span className="ml-auto font-mono font-medium tabular-nums text-foreground">
                                {it.value}
                              </span>
                            </div>
                          ))}
                        </div>
                      );
                    }}
                  />
                  <ChartLegend content={<ChartLegendContent />} />
                  {regionKeys.map((r, i) => (
                    <Bar key={r} dataKey={r} stackId="a" fill={regionChartConfig[r].color as string} radius={[0, 0, 0, 0]}>
                      {i === regionKeys.length - 1 && (
                        <LabelList dataKey="total" position="top" fontSize={12} fontWeight={700} />
                      )}
                    </Bar>
                  ))}
                </BarChart>
              </ChartContainer>
            </CardContent>
          </Card>

          <Card className="border-border">
            <CardHeader>
              <CardTitle className="text-base">담당자별 진행률 비교</CardTitle>
              <CardDescription>표준공수 대비 진행률 vs 계약 대비 진행률 (%)</CardDescription>
            </CardHeader>
            <CardContent>
              <ChartContainer
                config={{
                  "표준공수 대비 진행률": { label: "표준공수 대비 진행률", color: "#22c55e" },
                  "계약 대비 진행률": { label: "계약 대비 진행률", color: "#3b82f6" },
                }}
                className="max-h-[320px] w-full"
              >
                <BarChart data={personData} margin={{ top: 16, right: 8, left: -16, bottom: 0 }}>
                  <CartesianGrid vertical={false} strokeDasharray="3 3" />
                  <XAxis dataKey="name" tickLine={false} axisLine={false} tickMargin={8} fontSize={12} />
                  <YAxis tickLine={false} axisLine={false} fontSize={12} domain={[0, 100]} unit="%" />
                  <ChartTooltip content={<ChartTooltipContent />} />
                  <ChartLegend content={<ChartLegendContent />} />
                  <Bar dataKey="표준공수 대비 진행률" fill="#22c55e" radius={[4, 4, 0, 0]}>
                    <LabelList dataKey="표준공수 대비 진행률" position="top" fontSize={11} fontWeight={600} formatter={(v: number) => `${v}%`} />
                  </Bar>
                  <Bar dataKey="계약 대비 진행률" fill="#3b82f6" radius={[4, 4, 0, 0]}>
                    <LabelList dataKey="계약 대비 진행률" position="top" fontSize={11} fontWeight={600} formatter={(v: number) => `${v}%`} />
                  </Bar>
                </BarChart>
              </ChartContainer>
            </CardContent>
          </Card>
        </div>

        {/* 담당자별 구축방식 비교 */}
        {ctKeys.length > 0 && (
          <Card className="mt-6 border-border">
            <CardHeader>
              <CardTitle className="text-base">담당자별 구축방식 비교</CardTitle>
              <CardDescription>구축구분별 건수 누적 비교</CardDescription>
            </CardHeader>
            <CardContent>
              <ChartContainer config={ctConfig} className="max-h-[320px] w-full">
                <BarChart data={ctData} margin={{ top: 16, right: 8, left: -16, bottom: 0 }}>
                  <CartesianGrid vertical={false} strokeDasharray="3 3" />
                  <XAxis dataKey="name" tickLine={false} axisLine={false} tickMargin={8} fontSize={12} />
                  <YAxis tickLine={false} axisLine={false} fontSize={12} allowDecimals={false} />
                  <ChartTooltip
                    content={({ active, payload, label }) => {
                      if (!active || !payload?.length) return null;
                      const items = payload
                        .filter((p) => typeof p.value === "number" && p.value > 0)
                        .sort((a, b) => (b.value as number) - (a.value as number));
                      if (!items.length) return null;
                      return (
                        <div className="grid min-w-[8rem] gap-1.5 rounded-lg border border-border/50 bg-background px-2.5 py-1.5 text-xs shadow-xl">
                          <div className="font-medium">{label}</div>
                          {items.map((it) => (
                            <div key={String(it.dataKey)} className="flex items-center gap-2">
                              <span className="h-2.5 w-2.5 shrink-0 rounded-[2px]" style={{ background: it.color }} />
                              <span className="text-muted-foreground">{it.name}</span>
                              <span className="ml-auto font-mono font-medium tabular-nums text-foreground">{it.value}</span>
                            </div>
                          ))}
                        </div>
                      );
                    }}
                  />
                  <ChartLegend content={<ChartLegendContent />} />
                  {ctKeys.map((t) => (
                    <Bar key={t} dataKey={t} fill={ctConfig[t].color as string} radius={[3, 3, 0, 0]}>
                      <LabelList dataKey={t} position="top" fontSize={11} fontWeight={600} />
                    </Bar>
                  ))}
                </BarChart>
              </ChartContainer>
            </CardContent>
          </Card>
        )}

        {/* 담당자별 이동거리 비교 */}
        {tdKeys.length > 0 && (
          <Card className="mt-6 border-border">
            <CardHeader>
              <CardTitle className="text-base">담당자별 이동거리 비교</CardTitle>
              <CardDescription>장거리/중거리/단거리 건수 비교</CardDescription>
            </CardHeader>
            <CardContent>
              <ChartContainer config={tdConfig} className="max-h-[320px] w-full">
                <BarChart data={tdData} margin={{ top: 16, right: 8, left: -16, bottom: 0 }}>
                  <CartesianGrid vertical={false} strokeDasharray="3 3" />
                  <XAxis dataKey="name" tickLine={false} axisLine={false} tickMargin={8} fontSize={12} />
                  <YAxis tickLine={false} axisLine={false} fontSize={12} allowDecimals={false} />
                  <ChartTooltip content={<ChartTooltipContent />} />
                  <ChartLegend content={<ChartLegendContent />} />
                  {tdKeys.map((k) => (
                    <Bar key={k} dataKey={k} fill={tdConfig[k].color as string} radius={[3, 3, 0, 0]}>
                      <LabelList dataKey={k} position="top" fontSize={11} fontWeight={600} />
                    </Bar>
                  ))}
                </BarChart>
              </ChartContainer>
            </CardContent>
          </Card>
        )}
      </TabsContent>

      {/* 공수분석 */}
      <TabsContent value="hours" className="mt-0">
        <Card className="border-border">
          <CardHeader>
            <CardTitle className="text-base">담당자별 공수 분석</CardTitle>
            <CardDescription>표준공수 · 투입공수 · 미투입공수 (시간)</CardDescription>
          </CardHeader>
          <CardContent>
            <ChartContainer
              config={{
                표준공수: { label: "표준공수", color: "#94a3b8" },
                투입공수: { label: "투입공수", color: "#6366f1" },
                미투입공수: { label: "미투입공수", color: "#f59e0b" },
              }}
              className="max-h-[360px] w-full"
            >
              <BarChart data={hoursData} margin={{ top: 16, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid vertical={false} strokeDasharray="3 3" />
                <XAxis dataKey="name" tickLine={false} axisLine={false} tickMargin={8} fontSize={12} />
                <YAxis tickLine={false} axisLine={false} fontSize={12} allowDecimals={false} />
                <ChartTooltip content={<ChartTooltipContent />} />
                <ChartLegend content={<ChartLegendContent />} />
                <Bar dataKey="표준공수" fill="#94a3b8" radius={[3, 3, 0, 0]}>
                  <LabelList dataKey="표준공수" position="top" fontSize={11} fontWeight={600} />
                </Bar>
                <Bar dataKey="투입공수" fill="#6366f1" radius={[3, 3, 0, 0]}>
                  <LabelList dataKey="투입공수" position="top" fontSize={11} fontWeight={600} />
                </Bar>
                <Bar dataKey="미투입공수" fill="#f59e0b" radius={[3, 3, 0, 0]}>
                  <LabelList dataKey="미투입공수" position="top" fontSize={11} fontWeight={600} />
                </Bar>
              </BarChart>
            </ChartContainer>
          </CardContent>
        </Card>
      </TabsContent>

      {/* 주차별 추이 */}
      <TabsContent value="trend" className="mt-0">
        <Card className="border-border">
          <CardHeader>
            <CardTitle className="text-base">주차별 구축 추이</CardTitle>
            <CardDescription>상태별 건수가 쌓여 전체 건수를 이루는 누적 영역 차트</CardDescription>
          </CardHeader>
          <CardContent>
            <ChartContainer
              config={{
                대기: { label: "대기", color: STATUS_COLORS["대기"] },
                진행: { label: "진행", color: STATUS_COLORS["진행"] },
                완료: { label: "완료", color: STATUS_COLORS["완료"] },
                지연: { label: "지연", color: STATUS_COLORS["지연"] },
              }}
              className="max-h-[360px] w-full"
            >
              <AreaChart data={trendData} margin={{ top: 16, right: 16, left: -16, bottom: 0 }}>
                <defs>
                  {(["완료", "진행", "대기", "지연"] as const)
                    .filter((k) => trendActiveKeys.includes(k))
                    .map((k) => (
                      <linearGradient key={k} id={`fill-${k}`} x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor={STATUS_COLORS[k]} stopOpacity={0.8} />
                        <stop offset="95%" stopColor={STATUS_COLORS[k]} stopOpacity={0.3} />
                      </linearGradient>
                    ))}
                </defs>
                <CartesianGrid vertical={false} strokeDasharray="3 3" />
                <XAxis dataKey="week" tickLine={false} axisLine={false} tickMargin={8} fontSize={12} />
                <YAxis tickLine={false} axisLine={false} fontSize={12} allowDecimals={false} />
                <ChartTooltip content={<ChartTooltipContent />} />
                <ChartLegend content={<ChartLegendContent />} />
                {(["완료", "진행", "대기", "지연"] as const)
                  .filter((k) => trendActiveKeys.includes(k))
                  .map((k) => (
                    <Area
                      key={k}
                      type="linear"
                      dataKey={k}
                      stackId="a"
                      stroke={STATUS_COLORS[k]}
                      strokeWidth={1.5}
                      fill={`url(#fill-${k})`}
                    />
                  ))}
              </AreaChart>
            </ChartContainer>
          </CardContent>
        </Card>

        {personTrends.length > 0 && (
          <Card className="mt-6 border-border">
            <CardHeader>
              <CardTitle className="text-base">담당자별 주차 추이</CardTitle>
              <CardDescription>담당자별 상태 구성의 주차별 변화 (누적 영역)</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
                {personTrends.map((pt) => (
                  <div key={pt.name} className="rounded-lg border border-border/60 p-3">
                    <div className="mb-1 text-sm font-semibold text-foreground">{pt.name}</div>
                    <ChartContainer
                      config={{
                        대기: { label: "대기", color: STATUS_COLORS["대기"] },
                        진행: { label: "진행", color: STATUS_COLORS["진행"] },
                        완료: { label: "완료", color: STATUS_COLORS["완료"] },
                      }}
                      className="h-[150px] w-full"
                    >
                      <AreaChart data={pt.data} margin={{ top: 8, right: 12, left: -20, bottom: 0 }}>
                        <defs>
                          {(["완료", "진행", "대기"] as const)
                            .filter((k) => pt.activeKeys.includes(k))
                            .map((k) => (
                              <linearGradient key={k} id={`mini-fill-${pt.name}-${k}`} x1="0" y1="0" x2="0" y2="1">
                                <stop offset="5%" stopColor={STATUS_COLORS[k]} stopOpacity={0.8} />
                                <stop offset="95%" stopColor={STATUS_COLORS[k]} stopOpacity={0.2} />
                              </linearGradient>
                            ))}
                        </defs>
                        <CartesianGrid vertical={false} strokeDasharray="3 3" />
                        <XAxis dataKey="week" tickLine={false} axisLine={false} tickMargin={6} fontSize={11} />
                        <YAxis tickLine={false} axisLine={false} fontSize={11} allowDecimals={false} width={28} />
                        <ChartTooltip content={<ChartTooltipContent />} />
                        <ChartLegend content={<ChartLegendContent />} />
                        {(["완료", "진행", "대기"] as const)
                          .filter((k) => pt.activeKeys.includes(k))
                          .map((k) => (
                            <Area
                              key={k}
                              type="linear"
                              dataKey={k}
                              stackId="a"
                              stroke={STATUS_COLORS[k]}
                              strokeWidth={1}
                              fill={`url(#mini-fill-${pt.name}-${k})`}
                            />
                          ))}
                      </AreaChart>
                    </ChartContainer>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        )}
      </TabsContent>
    </Tabs>
  );
}
