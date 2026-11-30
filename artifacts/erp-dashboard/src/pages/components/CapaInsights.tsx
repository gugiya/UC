import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Copy, Download } from "lucide-react";
import { useState, type ReactNode } from "react";

export type DistanceKey = "long" | "medium" | "short";

export interface DistanceCounts {
  long: number;
  medium: number;
  short: number;
  longMd: number;
  mediumMd: number;
  shortMd: number;
  unmatched: number;
}

export interface InsightDetail {
  workDate: string | null;
  customer: string;
  category: string;
  distance: string;
  weight: number;
  effortMd: string | null;
}

export interface InsightPerson {
  name: string;
  capa: number;
  registeredEffort: number;
  weightedEffort: number;
  leave: number;
  categories: Record<string, number>;
  details: InsightDetail[];
}

export interface InsightTrendPoint {
  week: string;
  averageCapa: number;
  persons: Array<{
    name: string;
    capa: number;
    distance?: DistanceCounts;
  }>;
}

export const DISTANCES: Array<{
  key: DistanceKey;
  label: string;
  short: string;
  pill: string;
  bar: string;
  text: string;
}> = [
  {
    key: "long",
    label: "장거리",
    short: "장",
    pill: "bg-red-100 text-red-700",
    bar: "bg-red-500",
    text: "text-red-600",
  },
  {
    key: "medium",
    label: "중거리",
    short: "중",
    pill: "bg-amber-100 text-amber-700",
    bar: "bg-amber-500",
    text: "text-amber-600",
  },
  {
    key: "short",
    label: "단거리",
    short: "단",
    pill: "bg-emerald-100 text-emerald-700",
    bar: "bg-emerald-500",
    text: "text-emerald-600",
  },
];

const DONUT_COLORS: Record<DistanceKey, string> = {
  long: "#ef4444",
  medium: "#f59e0b",
  short: "#10b981",
};

export function emptyDistance(): DistanceCounts {
  return {
    long: 0,
    medium: 0,
    short: 0,
    longMd: 0,
    mediumMd: 0,
    shortMd: 0,
    unmatched: 0,
  };
}

function distanceKey(distance: string): DistanceKey | null {
  if (distance === "장거리") return "long";
  if (distance === "중거리") return "medium";
  if (distance === "단거리") return "short";
  return null;
}

/** 상세 내역에서 거리별 방문 건수/공수를 집계합니다. ("제외" 업무는 제외) */
export function countDistances(details: InsightDetail[]): DistanceCounts {
  const result = emptyDistance();

  for (const detail of details) {
    if (detail.category === "제외") continue;

    const key = distanceKey(detail.distance);
    const md = Number(detail.effortMd ?? 0) || 0;

    if (!key) {
      result.unmatched += 1;
      continue;
    }

    result[key] += 1;
    result[`${key}Md` as const] += md;
  }

  return result;
}

export function sumDistances(list: Array<DistanceCounts | undefined>): DistanceCounts {
  const result = emptyDistance();

  for (const item of list) {
    if (!item) continue;
    result.long += item.long;
    result.medium += item.medium;
    result.short += item.short;
    result.longMd += item.longMd;
    result.mediumMd += item.mediumMd;
    result.shortMd += item.shortMd;
    result.unmatched += item.unmatched;
  }

  return result;
}

export function totalTrips(counts: DistanceCounts): number {
  return counts.long + counts.medium + counts.short;
}

/** 상세 내역에 실린 거리별 가중치 (계산방식 기준) */
export function distanceWeights(persons: InsightPerson[]): Partial<Record<DistanceKey, number>> {
  const weights: Partial<Record<DistanceKey, number>> = {};

  for (const person of persons) {
    for (const detail of person.details) {
      const key = distanceKey(detail.distance);
      if (key && weights[key] === undefined && detail.weight) {
        weights[key] = detail.weight;
      }
    }
  }

  return weights;
}

export function capaStatus(capa: number): { label: string; className: string } {
  if (capa >= 100) return { label: "과부하", className: "bg-red-100 text-red-700" };
  if (capa >= 50) return { label: "적정", className: "bg-blue-100 text-blue-700" };
  return { label: "여유", className: "bg-slate-100 text-slate-600" };
}

export function topCategory(categories: Record<string, number>): string {
  const entries = Object.entries(categories)
    .filter(([name, value]) => name !== "제외" && Number(value) > 0)
    .sort((left, right) => Number(right[1]) - Number(left[1]));

  if (entries.length === 0) return "-";

  return entries[0][0] === "AS방문 구축동행" ? "AS방문/구축동행" : entries[0][0];
}

export function DeltaText({ value, unit = "%p" }: { value: number | null; unit?: string }) {
  if (value === null || !Number.isFinite(value)) {
    return <span className="text-muted-foreground">-</span>;
  }

  if (Math.abs(value) < 0.05) {
    return <span className="text-muted-foreground">변동 없음</span>;
  }

  return value > 0 ? (
    <span className="font-semibold text-red-600">▲ {value.toFixed(1)}{unit}</span>
  ) : (
    <span className="font-semibold text-blue-600">▼ {Math.abs(value).toFixed(1)}{unit}</span>
  );
}

function CountDelta({ value }: { value: number | null }) {
  if (value === null) return null;
  if (value === 0) return <span className="text-xs text-muted-foreground">-</span>;

  return value > 0 ? (
    <span className="text-xs font-semibold text-red-600">▲{value}</span>
  ) : (
    <span className="text-xs font-semibold text-blue-600">▼{Math.abs(value)}</span>
  );
}

export function DistancePills({ counts, size = "sm" }: { counts: DistanceCounts; size?: "sm" | "xs" }) {
  return (
    <span className="inline-flex flex-wrap gap-1">
      {DISTANCES.map((item) => (
        <span
          key={item.key}
          className={`rounded-full px-2 py-0.5 font-semibold ${item.pill} ${size === "xs" ? "text-[11px]" : "text-xs"}`}
        >
          {item.short} {counts[item.key]}
        </span>
      ))}
    </span>
  );
}

function DistanceStack({ counts, widthPercent }: { counts: DistanceCounts; widthPercent: number }) {
  const total = totalTrips(counts);

  if (total === 0) {
    return <span className="text-xs text-muted-foreground">이동 내역 없음</span>;
  }

  return (
    <div style={{ width: `${Math.max(widthPercent, 8)}%` }}>
      <div className="flex h-6 overflow-hidden rounded-md bg-muted">
        {DISTANCES.map((item) =>
          counts[item.key] > 0 ? (
            <div
              key={item.key}
              className={`flex items-center justify-center text-[11px] font-bold text-white ${item.bar}`}
              style={{ flex: counts[item.key] }}
              title={`${item.label} ${counts[item.key]}건`}
            >
              {item.short} {counts[item.key]}
            </div>
          ) : null,
        )}
      </div>
    </div>
  );
}

function Donut({ counts }: { counts: DistanceCounts }) {
  const total = totalTrips(counts);
  const radius = 62;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;

  return (
    <svg width="170" height="170" viewBox="0 0 170 170" className="shrink-0" role="img" aria-label="이동거리 구성">
      <circle cx="85" cy="85" r={radius} fill="none" strokeWidth="22" className="stroke-muted" />
      <g transform="rotate(-90 85 85)">
        {total > 0 &&
          DISTANCES.map((item) => {
            const length = (counts[item.key] / total) * circumference;
            const element = (
              <circle
                key={item.key}
                cx="85"
                cy="85"
                r={radius}
                fill="none"
                stroke={DONUT_COLORS[item.key]}
                strokeWidth="22"
                strokeDasharray={`${length} ${circumference - length}`}
                strokeDashoffset={-offset}
              />
            );
            offset += length;
            return element;
          })}
      </g>
      <text x="85" y="78" textAnchor="middle" fontSize="12" className="fill-muted-foreground">
        총 방문
      </text>
      <text x="85" y="104" textAnchor="middle" fontSize="24" fontWeight="800" className="fill-foreground">
        {total}건
      </text>
    </svg>
  );
}

export function DistanceCompositionCard({
  counts,
  previous,
  weights,
  extraEffort,
  scopeLabel,
}: {
  counts: DistanceCounts;
  previous: DistanceCounts | null;
  weights: Partial<Record<DistanceKey, number>>;
  extraEffort: number;
  scopeLabel: string;
}) {
  return (
    <Card className="h-full overflow-hidden">
      <div className="border-b px-5 py-4">
        <h2 className="font-semibold">이동거리 구성</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {scopeLabel} · 방문 건수 기준{previous ? " · 전주 대비" : ""}
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-5 p-5">
        <Donut counts={counts} />

        <div className="flex min-w-[180px] flex-1 flex-col gap-3">
          {DISTANCES.map((item) => (
            <div key={item.key} className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5">
                <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${item.pill}`}>
                  {item.label}
                </span>
                {weights[item.key] !== undefined && (
                  <span className="text-xs text-muted-foreground">×{weights[item.key]}</span>
                )}
              </span>
              <span className="flex items-baseline gap-1.5">
                <strong className="text-base">{counts[item.key]}</strong>
                <span className="text-xs text-muted-foreground">
                  건 · {counts[`${item.key}Md` as const].toFixed(1)} M/D
                </span>
                <CountDelta value={previous ? counts[item.key] - previous[item.key] : null} />
              </span>
            </div>
          ))}

          <div className="flex items-center justify-between border-t pt-3 text-sm">
            <span className="text-muted-foreground">거리 가산공수 (환산-등록)</span>
            <strong className="text-violet-600">
              {extraEffort >= 0 ? "+" : ""}
              {extraEffort.toFixed(1)} M/D
            </strong>
          </div>

          {counts.unmatched > 0 && (
            <p className="text-xs text-muted-foreground">거리 미분류 {counts.unmatched}건</p>
          )}
        </div>
      </div>
    </Card>
  );
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement("textarea");
    area.value = text;
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(area);
    return ok;
  }
}

export interface ReportLine {
  icon: string;
  tone: "blue" | "red" | "slate" | "amber" | "violet" | "emerald" | "orange";
  content: ReactNode;
  text: string;
}

const TONES: Record<ReportLine["tone"], string> = {
  blue: "bg-blue-100 text-blue-700",
  red: "bg-red-100 text-red-700",
  slate: "bg-slate-100 text-slate-600",
  amber: "bg-amber-100 text-amber-700",
  violet: "bg-violet-100 text-violet-700",
  emerald: "bg-emerald-100 text-emerald-700",
  orange: "bg-orange-100 text-orange-700",
};

export function SummaryReportCard({
  title,
  subtitle,
  lines,
}: {
  title: string;
  subtitle: string;
  lines: ReportLine[];
}) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    const text = [`[${title}] ${subtitle}`, ...lines.map((line) => `- ${line.text}`)].join("\n");
    if (await copyText(text)) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    }
  }

  return (
    <Card className="overflow-hidden border-blue-200 bg-gradient-to-b from-blue-50/70 to-card">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-blue-100 px-5 py-4">
        <div>
          <h2 className="font-semibold">{title}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={() => void handleCopy()}>
          <Copy size={14} />
          {copied ? "복사됨" : "리포트 텍스트 복사"}
        </Button>
      </div>

      <ul className="grid gap-x-7 gap-y-2.5 p-5 lg:grid-cols-2">
        {lines.map((line, index) => (
          <li key={index} className="flex gap-2.5 text-sm leading-relaxed">
            <span
              className={`grid h-[22px] w-[22px] shrink-0 place-items-center rounded-md text-xs font-bold ${TONES[line.tone]}`}
            >
              {line.icon}
            </span>
            <span>{line.content}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

export interface MemberRow {
  name: string;
  capa: number;
  previousCapa: number | null;
  registeredEffort: number;
  weightedEffort: number;
  leave: number;
  distance: DistanceCounts;
  topCategory: string;
}

export function MemberDistanceCard({
  rows,
  onSelect,
}: {
  rows: MemberRow[];
  onSelect: (name: string) => void;
}) {
  const maximum = Math.max(1, ...rows.map((row) => totalTrips(row.distance)));
  const sorted = [...rows].sort(
    (left, right) =>
      right.distance.long - left.distance.long ||
      right.distance.medium - left.distance.medium ||
      totalTrips(right.distance) - totalTrips(left.distance),
  );

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-start justify-between gap-2 border-b px-5 py-4">
        <div>
          <h2 className="font-semibold">팀원별 이동거리 현황</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            장거리 많은 순 · 이름을 누르면 개인 보기로 전환됩니다.
          </p>
        </div>
        <div className="flex gap-3 text-xs text-muted-foreground">
          {DISTANCES.map((item) => (
            <span key={item.key} className="inline-flex items-center gap-1.5">
              <span className={`h-2.5 w-2.5 rounded-sm ${item.bar}`} />
              {item.label}
            </span>
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-2.5 p-5">
        {sorted.map((row) => {
          const trips = totalTrips(row.distance);
          const extra = row.weightedEffort - row.registeredEffort;

          return (
            <div key={row.name} className="grid grid-cols-[84px_1fr_auto] items-center gap-3">
              <button
                type="button"
                className="truncate text-left text-sm font-semibold text-primary underline-offset-2 hover:underline"
                onClick={() => onSelect(row.name)}
              >
                {row.name}
              </button>
              <DistanceStack counts={row.distance} widthPercent={(trips / maximum) * 100} />
              <span className="whitespace-nowrap text-right text-sm">
                <strong>{trips}건</strong>
                <span className="text-muted-foreground"> · 가산 </span>
                <strong className={extra > 0 ? "text-violet-600" : "text-muted-foreground"}>
                  +{Math.max(0, extra).toFixed(1)}
                </strong>
                <span className="text-muted-foreground"> M/D</span>
              </span>
            </div>
          );
        })}
      </div>
    </Card>
  );
}

function downloadCsv(fileName: string, rows: string[][]) {
  const csv = rows
    .map((row) => row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(","))
    .join("\r\n");
  const blob = new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
}

export function MemberSummaryTable({
  rows,
  periodLabel,
  showPrevious,
  onSelect,
}: {
  rows: MemberRow[];
  periodLabel: string;
  showPrevious: boolean;
  onSelect: (name: string) => void;
}) {
  const sorted = [...rows].sort((left, right) => right.capa - left.capa);
  const total = sumDistances(rows.map((row) => row.distance));
  const average = rows.length > 0 ? rows.reduce((sum, row) => sum + row.capa, 0) / rows.length : 0;
  const previousRows = rows.filter((row) => row.previousCapa !== null);
  const previousAverage =
    previousRows.length > 0
      ? previousRows.reduce((sum, row) => sum + (row.previousCapa ?? 0), 0) / previousRows.length
      : null;
  const registered = rows.reduce((sum, row) => sum + row.registeredEffort, 0);
  const weighted = rows.reduce((sum, row) => sum + row.weightedEffort, 0);
  const leave = rows.reduce((sum, row) => sum + row.leave, 0);

  function exportCsv() {
    const header = ["담당자", "상태", "CAPA(%)", ...(showPrevious ? ["전주 CAPA(%)"] : []), "등록공수", "환산공수", "장거리", "중거리", "단거리", "휴가", "주요 업무유형"];
    const body = sorted.map((row) => [
      row.name,
      capaStatus(row.capa).label,
      row.capa.toFixed(1),
      ...(showPrevious ? [row.previousCapa === null ? "" : row.previousCapa.toFixed(1)] : []),
      row.registeredEffort.toFixed(1),
      row.weightedEffort.toFixed(1),
      String(row.distance.long),
      String(row.distance.medium),
      String(row.distance.short),
      String(row.leave),
      row.topCategory,
    ]);
    downloadCsv(`CAPA_팀원요약_${periodLabel}.csv`, [header, ...body]);
  }

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-start justify-between gap-2 border-b px-5 py-4">
        <div>
          <h2 className="font-semibold">팀원별 요약 리포트</h2>
          <p className="mt-1 text-sm text-muted-foreground">CAPA 높은 순 · {periodLabel}</p>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={exportCsv}>
          <Download size={14} />
          엑셀(CSV)
        </Button>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[860px] text-sm">
          <thead className="bg-muted/50 text-xs text-muted-foreground">
            <tr>
              <th className="px-3 py-2.5 text-left font-semibold">담당자</th>
              <th className="px-3 py-2.5 text-center font-semibold">상태</th>
              <th className="px-3 py-2.5 text-right font-semibold">CAPA</th>
              {showPrevious && <th className="px-3 py-2.5 text-right font-semibold">전주 대비</th>}
              <th className="px-3 py-2.5 text-right font-semibold">등록공수</th>
              <th className="px-3 py-2.5 text-right font-semibold">환산공수</th>
              {DISTANCES.map((item) => (
                <th key={item.key} className="px-3 py-2.5 text-center font-semibold">
                  {item.label}
                </th>
              ))}
              <th className="px-3 py-2.5 text-right font-semibold">휴가</th>
              <th className="px-3 py-2.5 text-left font-semibold">주요 업무유형</th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((row) => {
              const status = capaStatus(row.capa);
              return (
                <tr key={row.name} className="border-b last:border-b-0 hover:bg-muted/30">
                  <td className="px-3 py-2.5">
                    <button
                      type="button"
                      className="font-semibold hover:text-primary hover:underline"
                      onClick={() => onSelect(row.name)}
                    >
                      {row.name}
                    </button>
                  </td>
                  <td className="px-3 py-2.5 text-center">
                    <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${status.className}`}>
                      {status.label}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 text-right font-bold">{row.capa.toFixed(1)}%</td>
                  {showPrevious && (
                    <td className="px-3 py-2.5 text-right text-xs">
                      <DeltaText value={row.previousCapa === null ? null : row.capa - row.previousCapa} />
                    </td>
                  )}
                  <td className="px-3 py-2.5 text-right">{row.registeredEffort.toFixed(1)}</td>
                  <td className="px-3 py-2.5 text-right">{row.weightedEffort.toFixed(1)}</td>
                  {DISTANCES.map((item) => (
                    <td key={item.key} className="px-3 py-2.5 text-center">
                      {row.distance[item.key] > 0 ? (
                        <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${item.pill}`}>
                          {row.distance[item.key]}
                        </span>
                      ) : (
                        <span className="text-muted-foreground">-</span>
                      )}
                    </td>
                  ))}
                  <td className="px-3 py-2.5 text-right">{row.leave > 0 ? `${row.leave}일` : "-"}</td>
                  <td className="px-3 py-2.5">{row.topCategory}</td>
                </tr>
              );
            })}
            <tr className="bg-muted/40 font-bold">
              <td className="px-3 py-2.5">팀 합계</td>
              <td />
              <td className="px-3 py-2.5 text-right">{average.toFixed(1)}%</td>
              {showPrevious && (
                <td className="px-3 py-2.5 text-right text-xs">
                  <DeltaText value={previousAverage === null ? null : average - previousAverage} />
                </td>
              )}
              <td className="px-3 py-2.5 text-right">{registered.toFixed(1)}</td>
              <td className="px-3 py-2.5 text-right">{weighted.toFixed(1)}</td>
              {DISTANCES.map((item) => (
                <td key={item.key} className="px-3 py-2.5 text-center">
                  {total[item.key]}
                </td>
              ))}
              <td className="px-3 py-2.5 text-right">{leave > 0 ? `${leave}일` : "-"}</td>
              <td />
            </tr>
          </tbody>
        </table>
      </div>
    </Card>
  );
}

export function PersonWeeklyDistanceCard({
  name,
  points,
}: {
  name: string;
  points: Array<{ week: string; mine: DistanceCounts; teamAverage: number }>;
}) {
  const maximum = Math.max(1, ...points.map((point) => totalTrips(point.mine)));

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-start justify-between gap-2 border-b px-5 py-4">
        <div>
          <h2 className="font-semibold">주차별 이동거리 추이</h2>
          <p className="mt-1 text-sm text-muted-foreground">{name} · 팀원 1인 평균 방문 건수 대비</p>
        </div>
        <div className="flex gap-3 text-xs text-muted-foreground">
          {DISTANCES.map((item) => (
            <span key={item.key} className="inline-flex items-center gap-1.5">
              <span className={`h-2.5 w-2.5 rounded-sm ${item.bar}`} />
              {item.short}
            </span>
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-2.5 p-5">
        {points.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">표시할 추이자료가 없습니다.</p>
        ) : (
          points.map((point) => (
            <div key={point.week} className="grid grid-cols-[96px_1fr_auto] items-center gap-3">
              <span className="text-xs text-muted-foreground">{point.week.slice(5)}</span>
              <DistanceStack counts={point.mine} widthPercent={(totalTrips(point.mine) / maximum) * 100} />
              <span className="whitespace-nowrap text-right text-xs">
                <strong>{totalTrips(point.mine)}건</strong>
                <span className="text-muted-foreground"> / 팀평균 {point.teamAverage.toFixed(1)}</span>
              </span>
            </div>
          ))
        )}
      </div>
    </Card>
  );
}

export function PersonVisitListCard({
  details,
}: {
  details: InsightDetail[];
}) {
  const visits = details
    .filter((detail) => detail.category !== "제외")
    .sort((left, right) => String(left.workDate ?? "").localeCompare(String(right.workDate ?? "")));
  const totalMd = visits.reduce((sum, detail) => sum + (Number(detail.effortMd ?? 0) || 0), 0);
  const totalWeighted = visits.reduce(
    (sum, detail) => sum + (Number(detail.effortMd ?? 0) || 0) * (detail.weight || 1),
    0,
  );

  return (
    <Card className="overflow-hidden">
      <div className="border-b px-5 py-4">
        <h2 className="font-semibold">방문 내역</h2>
        <p className="mt-1 text-sm text-muted-foreground">조회기간 · 거리별 가중치 반영 내역</p>
      </div>

      <div className="max-h-[360px] overflow-auto">
        <table className="w-full text-sm">
          <thead className="sticky top-0 bg-muted text-xs text-muted-foreground">
            <tr>
              <th className="px-3 py-2.5 text-left font-semibold">일자</th>
              <th className="px-3 py-2.5 text-left font-semibold">고객사</th>
              <th className="px-3 py-2.5 text-left font-semibold">업무유형</th>
              <th className="px-3 py-2.5 text-center font-semibold">거리</th>
              <th className="px-3 py-2.5 text-right font-semibold">공수</th>
              <th className="px-3 py-2.5 text-right font-semibold">환산</th>
            </tr>
          </thead>
          <tbody>
            {visits.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-8 text-center text-muted-foreground">
                  방문 내역이 없습니다.
                </td>
              </tr>
            ) : (
              visits.map((detail, index) => {
                const meta = DISTANCES.find((item) => item.label === detail.distance);
                const md = Number(detail.effortMd ?? 0) || 0;
                return (
                  <tr key={index} className="border-b last:border-b-0">
                    <td className="whitespace-nowrap px-3 py-2 text-xs">{detail.workDate ?? "-"}</td>
                    <td className="px-3 py-2">{detail.customer}</td>
                    <td className="px-3 py-2">
                      {detail.category === "AS방문 구축동행" ? "AS방문/구축동행" : detail.category}
                    </td>
                    <td className="px-3 py-2 text-center">
                      <span
                        className={`rounded-full px-2 py-0.5 text-xs font-semibold ${meta?.pill ?? "bg-slate-100 text-slate-600"}`}
                      >
                        {detail.distance || "미분류"}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right">{md.toFixed(1)}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-right">
                      <strong>{(md * (detail.weight || 1)).toFixed(1)}</strong>
                      <span className="text-xs text-muted-foreground"> ×{detail.weight || 1}</span>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
          {visits.length > 0 && (
            <tfoot>
              <tr className="bg-muted/40 font-bold">
                <td className="px-3 py-2.5" colSpan={4}>
                  합계 {visits.length}건
                </td>
                <td className="px-3 py-2.5 text-right">{totalMd.toFixed(1)}</td>
                <td className="px-3 py-2.5 text-right">{totalWeighted.toFixed(1)}</td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </Card>
  );
}
