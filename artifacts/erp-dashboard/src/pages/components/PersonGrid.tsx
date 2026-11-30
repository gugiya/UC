import { useDashboardDepartment } from "@/lib/dashboardDepartment";
import { useCompletionCounts } from "@/lib/useCompletionCounts";
import React, { useState } from "react";
import {
  useGetByPerson,
  getGetByPersonQueryKey,
} from "@workspace/api-client-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { MapPin, Navigation, User, ChevronRight, X } from "lucide-react";
import ProjectSheet from "./ProjectSheet";

interface PersonGridProps {
  week: string;
  view?: "cards" | "list";
  status?: string;
  product?: string;
  region?: string;
  hasFilter?: boolean;
  onResetFilters?: () => void;
}

const STATUS_STYLES: Record<string, string> = {
  "신규": "bg-emerald-50 dark:bg-emerald-950/30 border-emerald-100 dark:border-emerald-900/50 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 text-emerald-700 dark:text-emerald-400",
  "대기": "bg-gray-50 dark:bg-gray-950/30 border-gray-100 dark:border-gray-900/50 hover:bg-gray-100 dark:hover:bg-gray-900/50 text-gray-500 dark:text-gray-400",
  진행: "bg-blue-50 dark:bg-blue-950/30 border-blue-100 dark:border-blue-900/50 hover:bg-blue-100 dark:hover:bg-blue-900/50 text-blue-600 dark:text-blue-400",
  완료: "bg-green-50 dark:bg-green-950/30 border-green-100 dark:border-green-900/50 hover:bg-green-100 dark:hover:bg-green-900/50 text-green-600 dark:text-green-400",
  지연: "bg-red-50 dark:bg-red-950/30 border-red-100 dark:border-red-900/50 hover:bg-red-100 dark:hover:bg-red-900/50 text-red-600 dark:text-red-400",
  보류: "bg-orange-50 dark:bg-orange-950/30 border-orange-100 dark:border-orange-900/50 hover:bg-orange-100 dark:hover:bg-orange-900/50 text-orange-600 dark:text-orange-400",
};

const STATUS_ORDER = ["신규", "대기", "진행", "완료", "지연", "보류"] as const;

export default function PersonGrid({ week, view = "cards", status, product, region, hasFilter = false, onResetFilters }: PersonGridProps) {
  const { request } = useDashboardDepartment();
  const params = {
    week,
    ...(status ? { status } : {}),
    ...(product ? { product } : {}),
    ...(region ? { region } : {}),
  };

  const { data: persons, isLoading } = useGetByPerson(params, {
    request,
    query: { enabled: !!week, queryKey: [...getGetByPersonQueryKey(params), request.headers ?? {}] },
  });


  const completion = useCompletionCounts(week, { enabled: view === "cards" && (!status || status === "완료"), product, region });

  const [personSearch, setPersonSearch] = useState("");
  const [sort, setSort] = useState("name");
  const [selectedPerson, setSelectedPerson] = useState<string | null>(null);
  const [selectedStatus, setSelectedStatus] = useState<string | null>(null);
  const [selectedRegion, setSelectedRegion] = useState<string | null>(null);
  const [selectedTravelDistance, setSelectedTravelDistance] = useState<string | null>(null);

  const openAll = (name: string) => {
    setSelectedPerson(name);
    setSelectedStatus(null);
    setSelectedRegion(null);
    setSelectedTravelDistance(null);
  };

  const openByStatus = (name: string, status: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setSelectedPerson(name);
    setSelectedStatus(status);
    setSelectedRegion(null);
    setSelectedTravelDistance(null);
  };

  const openByRegion = (name: string, region: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setSelectedPerson(name);
    setSelectedStatus(null);
    setSelectedRegion(region);
    setSelectedTravelDistance(null);
  };

  const openByTravelDistance = (name: string, distance: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setSelectedPerson(name);
    setSelectedStatus(null);
    setSelectedRegion(null);
    setSelectedTravelDistance(distance);
  };

  const handleClose = () => {
    setSelectedPerson(null);
    setSelectedStatus(null);
    setSelectedRegion(null);
    setSelectedTravelDistance(null);
  };

  if (isLoading || !persons) {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
        {Array.from({ length: 6 }).map((_, i) => (
          <Skeleton key={i} className="h-64 rounded-xl" />
        ))}
      </div>
    );
  }

  const displayedPersons = [...persons]
    .filter((person) => person.name.toLocaleLowerCase().includes(personSearch.trim().toLocaleLowerCase()))
    .sort((a, b) => sort === "total" ? b.total - a.total
      : sort === "progress" ? b.progressRate - a.progressRate
      : sort === "delay" ? (b.statusCounts["지연"] ?? 0) - (a.statusCounts["지연"] ?? 0)
      : a.name.localeCompare(b.name, "ko"));

  return (
    <>
      {view === "list" && (
        <div className="flex flex-wrap items-center gap-3 mb-4">
          <h3 className="font-semibold mr-auto">담당자별 구축현황 <span className="text-sm font-normal text-muted-foreground ml-2">{displayedPersons.length}명 · {displayedPersons.reduce((sum, person) => sum + person.total, 0)}건</span></h3>
          <input aria-label="목록 담당자 검색" placeholder="담당자 검색" value={personSearch} onChange={(e) => setPersonSearch(e.target.value)} className="h-9 w-40 rounded-md border border-input bg-background px-3 text-sm" />
          <select aria-label="목록 정렬" value={sort} onChange={(e) => setSort(e.target.value)} className="h-9 rounded-md border border-input bg-background px-3 text-sm">
            <option value="name">담당자순</option><option value="total">담당 건수순</option><option value="progress">진행률순</option><option value="delay">지연 많은 순</option>
          </select>
        </div>
      )}
      {persons.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 text-center text-muted-foreground border border-dashed border-border rounded-xl">
          <p className="text-sm">선택한 필터에 해당하는 담당자가 없습니다.</p>
          {hasFilter && onResetFilters && (
            <Button variant="outline" size="sm" onClick={onResetFilters} className="mt-3 gap-1">
              <X size={14} /> 필터 초기화
            </Button>
          )}
        </div>
      ) : view === "list" ? (
        <div className="rounded-xl border border-border bg-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm whitespace-nowrap">
              <caption className="sr-only">담당자별 구축 건수, 진행률, 상태, 방문지역 및 이동거리. 건수와 지역을 누르면 프로젝트 상세를 확인할 수 있습니다.</caption>
              <thead className="bg-muted/40 text-muted-foreground text-xs">
                <tr>{["담당자", "전체", "진행률", ...STATUS_ORDER, "방문지역", "이동거리"].map((label) => <th key={label} scope="col" className="px-3 py-4 font-medium text-center first:text-left first:pl-5">{label}</th>)}</tr>
              </thead>
              <tbody>
                {displayedPersons.map((person) => (
                  <tr key={person.name} className="border-t border-border hover:bg-muted/20" data-testid={`row-person-${person.name}`}>
                    <th scope="row" className="pl-5 pr-3 py-4 text-left"><button className="font-semibold hover:text-primary hover:underline" onClick={() => openAll(person.name)}>{person.name}</button></th>
                    <td className="px-3 py-4 text-center"><button className="font-semibold hover:text-primary hover:underline" aria-label={`${person.name} 전체 ${person.total}건 상세`} onClick={() => openAll(person.name)}>{person.total}</button></td>
                    <td className="px-3 py-4"><div className="flex items-center gap-2 min-w-28"><Progress value={person.progressRate} className="h-2 w-16" /><span className="text-primary font-semibold tabular-nums">{Math.round(person.progressRate)}%</span></div></td>
                    {STATUS_ORDER.map((status) => {
                      const count = status === "신규" ? person.pendingNew ?? 0 : status === "대기" ? person.pendingExisting ?? 0 : person.statusCounts[status] ?? 0;
                      return <td key={status} className="px-2 py-4 text-center"><button aria-label={`${person.name} ${status} ${count}건 상세`} className={`rounded-md border px-2.5 py-1 font-semibold tabular-nums ${STATUS_STYLES[status]}`} onClick={(e) => openByStatus(person.name, status, e)}>{count}</button></td>;
                    })}
                    <td className="px-3 py-4"><div className="flex flex-wrap gap-1 max-w-48">{person.topRegions.length ? person.topRegions.map((r) => <button key={r.region} className="rounded bg-muted px-2 py-1 text-xs hover:text-primary" onClick={(e) => openByRegion(person.name, r.region, e)} aria-label={`${person.name} ${r.region} ${r.count}건 상세`}>{r.region} <span className="text-muted-foreground">{r.count}</span></button>) : <span className="text-muted-foreground">—</span>}</div></td>
                    <td className="px-3 py-4"><div className="flex gap-1">{(["장거리", "중거리", "단거리"] as const).map((distance) => <button key={distance} className={`rounded px-2 py-1 text-xs ${distance === "장거리" ? "bg-red-100 text-red-700 dark:bg-red-950/40 dark:text-red-400" : distance === "중거리" ? "bg-amber-100 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400" : "bg-green-100 text-green-700 dark:bg-green-950/40 dark:text-green-400"}`} aria-label={`${person.name} ${distance} ${person.travelDistanceCounts?.[distance] ?? 0}건 상세`} onClick={(e) => openByTravelDistance(person.name, distance, e)}>{distance} {person.travelDistanceCounts?.[distance] ?? 0}</button>)}</div></td>
                  </tr>
                ))}
                {displayedPersons.length === 0 && <tr><td colSpan={11} className="py-12 text-center text-muted-foreground">검색한 담당자가 없습니다. <button className="text-primary underline" onClick={() => setPersonSearch("")}>검색 초기화</button></td></tr>}
              </tbody>
            </table>
          </div>
          <p className="px-5 py-3 text-xs text-muted-foreground border-t border-border">진행률: 표준공수 대비 · 상태별 건수, 지역, 이동거리를 누르면 상세를 확인할 수 있습니다.</p>
        </div>
      ) : (
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
        {persons.map((person) => (
          <Card
            key={person.name}
            className="group border-border overflow-hidden"
            data-testid={`card-person-${person.name}`}
          >
            {/* 헤더: 이름 + 화살표 → 전체 목록 */}
            <CardHeader
              className="pb-3 border-b border-border bg-muted/30 cursor-pointer hover:bg-muted/50 transition-colors"
              onClick={() => openAll(person.name)}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center">
                    <User size={20} className="text-primary" />
                  </div>
                  <div>
                    <CardTitle className="text-lg font-bold">{person.name}</CardTitle>
                    <p className="text-xs text-muted-foreground font-medium mt-0.5">총 {person.total}건 담당</p>
                  </div>
                </div>
                <div className="w-8 h-8 rounded-full flex items-center justify-center text-muted-foreground group-hover:text-primary group-hover:bg-primary/5 transition-colors">
                  <ChevronRight size={18} />
                </div>
              </div>
            </CardHeader>

            <CardContent className="p-5 space-y-5">

              {/* Progress */}
              <div className="space-y-2">
                <div className="flex justify-between text-sm">
                  <span className="font-medium text-foreground">
                    진행률
                    <span className="ml-1 text-[10px] font-normal text-muted-foreground">(표준공수대비 진행률)</span>
                  </span>
                  <span className="font-bold text-primary">{Math.round(person.progressRate)}%</span>
                </div>
                <Progress value={person.progressRate} className="h-2.5 bg-muted" />
              </div>

              {/* Status Counts — 대기 분리: 신규/기존 */}
              <div className="grid grid-cols-6 gap-2">
                {STATUS_ORDER.map((status) => {
                  const count = status === "신규"
                    ? (person.pendingNew ?? 0)
                    : status === "대기"
                      ? (person.pendingExisting ?? 0)
                      : (person.statusCounts[status] ?? 0);
                  return (
                    <button
                      key={status}
                      onClick={(e) => openByStatus(person.name, status, e)}
                      className={`flex flex-col items-center p-2 rounded-lg border cursor-pointer transition-colors ${STATUS_STYLES[status]}`}
                    >
                      <span className="text-[10px] font-semibold mb-1 leading-tight text-center">{status}</span>
                      <span className="text-lg font-bold text-foreground">{count}</span>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={(e) => openByStatus(person.name, "완료", e)}
                className="flex w-full flex-wrap items-center justify-center gap-x-2 gap-y-0.5 rounded-lg border border-green-200 bg-green-100 px-2 py-2 text-xs text-green-900 tabular-nums transition-colors hover:bg-green-200 dark:border-green-800 dark:bg-green-950/70 dark:text-green-200 dark:hover:bg-green-900"
              >
                <span className="whitespace-nowrap font-medium">완료 세부내용 :</span>
                <span className="whitespace-nowrap">
                  프로젝트완료 <strong>{!person.statusCounts["완료"] ? 0 : completion?.byPerson.get(person.name)?.construction ?? "—"}</strong>,
                </span>
                <span className="whitespace-nowrap">
                  개인완료 <strong>{!person.statusCounts["완료"] ? 0 : completion?.byPerson.get(person.name)?.personal ?? "—"}</strong>
                </span>
                {!!completion?.byPerson.get(person.name)?.unknown && (
                  <span className="basis-full text-muted-foreground">구축 상태 미확인 {completion.byPerson.get(person.name)?.unknown}건</span>
                )}
              </button>

              {/* Regions — 항상 2줄 높이 확보 */}
              <div className="pt-4 border-t border-border">
                <div className="flex items-center gap-2 mb-3">
                  <MapPin size={16} className="text-muted-foreground" />
                  <span className="text-sm font-medium text-foreground">이동지역 <span className="text-muted-foreground">({person.regionCount}건)</span></span>
                </div>
                <div className="flex flex-wrap gap-2 min-h-[52px] content-start">
                  {person.topRegions.length > 0 ? (
                    person.topRegions.map((r) => (
                      <Badge
                        key={r.region}
                        variant="secondary"
                        onClick={(e) => openByRegion(person.name, r.region, e)}
                        className="cursor-pointer bg-slate-100 hover:bg-primary hover:text-primary-foreground dark:bg-slate-800 dark:hover:bg-primary dark:hover:text-primary-foreground text-slate-700 dark:text-slate-300 font-medium px-2.5 py-0.5 transition-colors"
                      >
                        {r.region} <span className="ml-1 opacity-60">{r.count}</span>
                      </Badge>
                    ))
                  ) : (
                    <span className="text-sm text-muted-foreground">방문지역 없음</span>
                  )}
                </div>
              </div>

              {/* Travel Distance — 항상 동일 높이 확보 */}
              <div className="pt-4 border-t border-border">
                <div className="flex items-center gap-2 mb-3">
                  <Navigation size={16} className="text-muted-foreground" />
                  <span className="text-sm font-medium text-foreground">이동거리</span>
                </div>
                <div className="flex flex-wrap gap-2 min-h-[28px] content-start">
                  {(["장거리", "중거리", "단거리"] as const).map((dist) => {
                    const cnt = (person.travelDistanceCounts ?? {})[dist];
                    if (!cnt) return null;
                    const COLOR: Record<string, string> = { 장거리: "bg-red-100 text-red-700 dark:bg-red-950/40 dark:text-red-400", 중거리: "bg-amber-100 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400", 단거리: "bg-green-100 text-green-700 dark:bg-green-950/40 dark:text-green-400" };
                    return (
                      <button
                        key={dist}
                        onClick={(e) => openByTravelDistance(person.name, dist, e)}
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium cursor-pointer transition-opacity hover:opacity-80 ${COLOR[dist]}`}
                      >
                        {dist} <span className="opacity-70">{cnt}</span>
                      </button>
                    );
                  })}
                  {Object.keys(person.travelDistanceCounts ?? {}).length === 0 && (
                    <span className="text-sm text-muted-foreground">이동거리 없음</span>
                  )}
                </div>
              </div>

            </CardContent>
          </Card>
        ))}
      </div>
      )}

      <ProjectSheet
        open={!!selectedPerson}
        person={selectedPerson}
        week={week}
        statusFilter={selectedStatus}
        regionFilter={selectedRegion}
        travelDistanceFilter={selectedTravelDistance}
        onClose={handleClose}
      />
    </>
  );
}
