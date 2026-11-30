import { useDashboardDepartment } from "@/lib/dashboardDepartment";
import React, { useState, useEffect, useMemo } from "react";
import { useGetProjects, getGetProjectsQueryKey } from "@workspace/api-client-react";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Building2, UserCircle2, Calendar, FileText, Banknote, MapPin, Navigation, ArrowUpDown, ArrowUp, ArrowDown } from "lucide-react";
import { isReceiptInWeek } from "@/lib/weekUtils";

interface ProjectSheetProps {
  open: boolean;
  person: string | null;
  week: string;
  statusFilter?: string | null;
  regionFilter?: string | null;
  travelDistanceFilter?: string | null;
  projectCodeFilter?: string | null;
  onClose: () => void;
}

const STATUS_ORDER = ["전체", "대기", "진행", "완료", "지연", "보류"];

const STATUS_COLOR: Record<string, string> = {
  진행: "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400 border-blue-200 dark:border-blue-800",
  완료: "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400 border-green-200 dark:border-green-800",
  보류: "bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-400 border-orange-200 dark:border-orange-800",
  지연: "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400 border-red-200 dark:border-red-800",
  대기: "bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300 border-gray-200 dark:border-gray-700",
};

const STATUS_ACTIVE: Record<string, string> = {
  전체: "bg-slate-800 text-white border-slate-800 dark:bg-slate-200 dark:text-slate-900",
  대기: "bg-gray-500 text-white border-gray-500",
  진행: "bg-blue-500 text-white border-blue-500",
  완료: "bg-green-500 text-white border-green-500",
  지연: "bg-red-500 text-white border-red-500",
  보류: "bg-orange-500 text-white border-orange-500",
};

const STATUS_INACTIVE: Record<string, string> = {
  전체: "bg-transparent text-slate-600 border-slate-200 hover:bg-slate-50 dark:text-slate-400 dark:border-slate-700 dark:hover:bg-slate-800",
  대기: "bg-transparent text-gray-600 border-gray-200 hover:bg-gray-50 dark:text-gray-400 dark:border-gray-800",
  진행: "bg-transparent text-blue-600 border-blue-200 hover:bg-blue-50 dark:text-blue-400 dark:border-blue-900",
  완료: "bg-transparent text-green-600 border-green-200 hover:bg-green-50 dark:text-green-400 dark:border-green-900",
  지연: "bg-transparent text-red-600 border-red-200 hover:bg-red-50 dark:text-red-400 dark:border-red-900",
  보류: "bg-transparent text-orange-600 border-orange-200 hover:bg-orange-50 dark:text-orange-400 dark:border-orange-900",
};

const getStatusBadgeColor = (status: string) =>
  STATUS_COLOR[status] ?? "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 border-slate-200 dark:border-slate-700";

type SortKey = "status" | "startDate" | "endDate" | "customer";
type SortDir = "asc" | "desc";

const SORT_OPTIONS: { key: SortKey; label: string }[] = [
  { key: "status",    label: "구축상태" },
  { key: "startDate", label: "구축시작일" },
  { key: "endDate",   label: "완료예정일" },
  { key: "customer",  label: "고객사명" },
];

const STATUS_RANK: Record<string, number> = { 대기: 0, 진행: 1, 완료: 2, 지연: 3, 보류: 4 };

export default function ProjectSheet({ open, person, week, statusFilter, regionFilter, travelDistanceFilter, projectCodeFilter, onClose }: ProjectSheetProps) {
  const { request } = useDashboardDepartment();
console.log("DEBUG week =", week);
  const isOpen = open;

  const [activeStatus, setActiveStatus] = useState<string>("전체");
  const [activeRegion, setActiveRegion] = useState<string | null>(null);
  const [activeTravelDistance, setActiveTravelDistance] = useState<string | null>(null);
  const [activeProjectCode, setActiveProjectCode] = useState<string | null>(null);
  const [sortKey, setSortKey] = useState<SortKey>("status");
  const [sortDir, setSortDir] = useState<SortDir>("asc");

  // 외부 필터 변경 시 내부 상태 동기화
  useEffect(() => {
    setActiveStatus(statusFilter ?? "전체");
    setActiveRegion(regionFilter ?? null);
    setActiveTravelDistance(travelDistanceFilter ?? null);
    setActiveProjectCode(projectCodeFilter ?? null);
  }, [statusFilter, regionFilter, travelDistanceFilter, projectCodeFilter, person]);

  // 전체 목록을 한 번에 가져오고 클라이언트에서 필터/정렬
  const queryParams = { person: person || "", week };
  const { data: allProjects, isLoading } = useGetProjects(
    queryParams,
    { request, query: { enabled: isOpen, queryKey: [...getGetProjectsQueryKey(queryParams), request.headers ?? {}] } }
  );

  const displayed = useMemo(() => {
console.log("DEBUG activeStatus =", activeStatus); //추가 
    console.log("DEBUG allProjects =", allProjects); //추가 
console.log(
  "DEBUG JSON first project =",
  JSON.stringify(allProjects?.[0], null, 2)
);

    if (!allProjects) return [];
    let list: typeof allProjects;
    if (activeStatus === "전체") {
      list = [...allProjects];

} else if (activeStatus === "신규") {

  console.log(
    "샘플 데이터",
    allProjects.slice(0, 10).map(p => p.constructionReceiptDate)
  );

console.log("DEBUG allProjects =", allProjects);
console.log("첫번째 프로젝트 키값 =", Object.keys(allProjects?.[0] || {}));

  list = allProjects.filter((p) =>
    isReceiptInWeek(p.constructionReceiptDate ?? "", week)
  );

  console.log("신규 결과 =", list.length);

    } else if (activeStatus === "대기") {
      list = allProjects.filter((p) => p.status === "대기" && !isReceiptInWeek(p.constructionReceiptDate ?? "", week));
    } else {
      list = allProjects.filter((p) => p.status === activeStatus);
    }

    if (activeRegion) {
      list = list.filter((p) => p.region === activeRegion);
    }

    if (activeTravelDistance) {
      list = list.filter((p) => p.travelDistance === activeTravelDistance);
    }

    if (activeProjectCode) {
      list = list.filter((p) => p.projectCode === activeProjectCode);
    }

    list.sort((a, b) => {
      let cmp = 0;
      if (sortKey === "status") {
        cmp = (STATUS_RANK[a.status] ?? 99) - (STATUS_RANK[b.status] ?? 99);
      } else if (sortKey === "startDate") {
        cmp = (a.constructionStartDate || "").localeCompare(b.constructionStartDate || "");
      } else if (sortKey === "endDate") {
        cmp = (a.constructionEndDate || "").localeCompare(b.constructionEndDate || "");
      } else if (sortKey === "customer") {
        cmp = (a.customer || "").localeCompare(b.customer || "", "ko");
      }
      return sortDir === "asc" ? cmp : -cmp;
    });
    return list;
  }, [allProjects, activeStatus, activeRegion, activeTravelDistance, activeProjectCode, sortKey, sortDir, week]);

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir("asc");
    }
  };

  const SortIcon = ({ k }: { k: SortKey }) => {
    if (sortKey !== k) return <ArrowUpDown size={12} className="opacity-40" />;
    return sortDir === "asc" ? <ArrowUp size={12} /> : <ArrowDown size={12} />;
  };

  // 상태별 건수 집계
  const countByStatus = useMemo(() => {
    if (!allProjects) return {} as Record<string, number>;
    return allProjects.reduce<Record<string, number>>((acc, p) => {
      acc[p.status] = (acc[p.status] ?? 0) + 1;
      return acc;
    }, {});
  }, [allProjects]);

  return (
    <Sheet open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="w-full sm:max-w-xl md:max-w-2xl overflow-y-auto p-0 flex flex-col">
        {/* 헤더 */}
        <div className="p-6 border-b bg-card sticky top-0 z-10 space-y-4">
          <SheetHeader>
            <SheetTitle className="text-2xl font-bold">
              {person ? `${person} 담당 프로젝트` : "전체 프로젝트"}
            </SheetTitle>
            <SheetDescription>
              {week} · {displayed.length}건
              {(activeStatus !== "전체" || activeRegion || activeTravelDistance || activeProjectCode) && (
                <span className="text-muted-foreground/70"> / 전체 {allProjects?.length ?? 0}건</span>
              )}
            </SheetDescription>
          </SheetHeader>

          {/* 상태 필터 */}
          <div className="flex flex-wrap gap-1.5">
            {STATUS_ORDER.map((s) => {
              const isActive = activeStatus === s;
              const count = s === "전체" ? (allProjects?.length ?? 0) : (countByStatus[s] ?? 0);
              return (
                <button
                  key={s}
                  onClick={() => setActiveStatus(s)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-xs font-semibold transition-colors ${isActive ? STATUS_ACTIVE[s] : STATUS_INACTIVE[s]}`}
                >
                  {s}
                  <span className={`rounded-full px-1 text-[10px] font-bold ${isActive ? "bg-white/20" : "bg-black/10 dark:bg-white/10"}`}>
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* 활성 지역 필터 */}
          {activeRegion && (
            <div className="flex items-center gap-2">
              <MapPin size={13} className="text-muted-foreground shrink-0" />
              <span className="text-xs text-muted-foreground">지역 필터:</span>
              <button
                onClick={() => setActiveRegion(null)}
                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-primary text-primary-foreground text-xs font-semibold hover:bg-primary/80 transition-colors"
              >
                {activeRegion} <span className="ml-0.5 opacity-70">✕</span>
              </button>
            </div>
          )}

          {/* 활성 이동거리 필터 */}
          {activeTravelDistance && (
            <div className="flex items-center gap-2">
              <Navigation size={13} className="text-muted-foreground shrink-0" />
              <span className="text-xs text-muted-foreground">이동거리 필터:</span>
              <button
                onClick={() => setActiveTravelDistance(null)}
                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-primary text-primary-foreground text-xs font-semibold hover:bg-primary/80 transition-colors"
              >
                {activeTravelDistance} <span className="ml-0.5 opacity-70">✕</span>
              </button>
            </div>
          )}

          {/* 활성 프로젝트 필터 (검색 결과 클릭) */}
          {activeProjectCode && (
            <div className="flex items-center gap-2">
              <FileText size={13} className="text-muted-foreground shrink-0" />
              <span className="text-xs text-muted-foreground">선택한 프로젝트:</span>
              <button
                onClick={() => setActiveProjectCode(null)}
                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-primary text-primary-foreground text-xs font-semibold hover:bg-primary/80 transition-colors font-mono"
              >
                {activeProjectCode} <span className="ml-0.5 opacity-70">✕</span>
              </button>
              <span className="text-[11px] text-muted-foreground">✕ 누르면 담당자 전체 보기</span>
            </div>
          )}

          {/* 정렬 */}
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground shrink-0">정렬:</span>
            <div className="flex gap-1.5 flex-wrap">
              {SORT_OPTIONS.map(({ key, label }) => (
                <button
                  key={key}
                  onClick={() => handleSort(key)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border text-xs font-medium transition-colors ${
                    sortKey === key
                      ? "bg-primary text-primary-foreground border-primary"
                      : "bg-transparent text-muted-foreground border-border hover:bg-muted"
                  }`}
                >
                  {label}
                  <SortIcon k={key} />
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* 목록 */}
        <div className="p-6 flex-1 bg-muted/20">
          {isLoading ? (
            <div className="space-y-4">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className="h-32 w-full rounded-lg" />
              ))}
            </div>
          ) : displayed.length > 0 ? (
            <div className="space-y-4">
              {displayed.map((project, idx) => {
                const showCompletionBadge = Boolean(person) && project.status === "완료";
                const isConstructionComplete = project.constructionStatus === "완료";
                const completionLabel = isConstructionComplete
                  ? "구축완료"
                  : project.constructionStatus ? "개인완료" : "완료";
                const completionColor = completionLabel === "개인완료" ? "진행" : "완료";

                return (
                  <div key={idx} className="bg-card border border-border rounded-xl p-5 shadow-sm hover:shadow-md transition-shadow">
                    <div className="flex justify-between items-start mb-4">
                      <div>
                        <Badge variant="outline" className="font-mono text-xs text-muted-foreground bg-muted/50 border-none mb-1">
                          {project.projectCode}
                        </Badge>
                        <h3 className="text-lg font-bold text-foreground">
                          {project.customer}
                          {showCompletionBadge && (
                            <Badge
                              variant="outline"
                              className={`ml-1.5 align-middle whitespace-nowrap ${getStatusBadgeColor(completionColor)}`}
                            >
                              {completionLabel}
                            </Badge>
                          )}
                          <span className="ml-1.5 text-xs font-normal text-muted-foreground align-middle">
                            (표준공수 {project.contractedHours ?? 0} / 투입공수 {project.investedHours ?? 0})
                          </span>
                        </h3>
                      </div>
                      {!showCompletionBadge && (
                        <Badge variant="outline" className={`px-2.5 py-0.5 shrink-0 ${getStatusBadgeColor(project.status)}`}>
                          {project.status}
                        </Badge>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-y-3 gap-x-4 text-sm">
                      <div className="flex items-center gap-2 text-muted-foreground">
                        <UserCircle2 size={16} />
                        <span>
                          PM: <span className="font-medium text-foreground">{project.pm}</span>
                          {project.person !== project.pm && (
                            <>
                              <span className="mx-1.5 text-border">·</span>
                              담당자: <span className="font-medium text-foreground">{project.person}</span>
                            </>
                          )}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 text-muted-foreground">
                        <Banknote size={16} />
                        <span>수주금액: <span className="font-medium text-foreground">{project.contractAmount}원</span></span>
                      </div>
                      <div className="flex items-center gap-2 text-muted-foreground">
                        <FileText size={16} />
                        <span className="truncate" title={project.constructionType}>
                          구축구분: <span className="font-medium text-foreground">{project.constructionType || "-"}</span>
                        </span>
                      </div>
                      <div className="flex items-center gap-2 text-muted-foreground">
                        <MapPin size={16} />
                        <span>이동지역: <span className="font-medium text-foreground">{project.regionFull || project.region || "-"}</span></span>
                      </div>
                      <div className="flex items-center gap-2 text-muted-foreground">
                        <Calendar size={16} />
                        <span>구축시작일: <span className="font-medium text-foreground">{project.constructionStartDate || "-"}</span></span>
                      </div>
                      <div className="flex items-center gap-2 text-muted-foreground">
                        <Calendar size={16} />
                        <span>완료예정일: <span className="font-medium text-foreground">{project.constructionEndDate || "-"}</span></span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center h-64 text-muted-foreground">
              <Building2 size={48} className="mb-4 opacity-20" />
              <p>해당 조건의 프로젝트가 없습니다.</p>
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
