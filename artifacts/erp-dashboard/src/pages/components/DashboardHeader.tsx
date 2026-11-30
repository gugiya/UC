import { useDashboardDepartment } from "@/lib/dashboardDepartment";
import { useUcAccess } from "@/lib/UcAccess";
import React from "react";
import { Link } from "wouter";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Calendar, ShieldCheck, RefreshCw, Users } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import UcSectionTabs from "./UcSectionTabs";

interface DashboardHeaderProps {
  weeks: string[];
  selectedWeek: string;
  onWeekChange: (week: string) => void;
  isLoading: boolean;
  onAdminClick: () => void;
  onRefreshClick: () => void;
  isRefreshing: boolean;
  dataFetchedAt?: string;
  inProgressCount?: number;
}

function formatFetchedAt(iso?: string): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleString("ko-KR", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatWeekLabel(
  week: string,
): string {
  const match = week.match(
    /^(\d{4})\.(\d{2})\.(\d{2})~(?:(\d{4})\.)?(\d{2})\.(\d{2})$/,
  );

  if (!match) {
    return week;
  }

  const [
    ,
    startYear,
    startMonth,
    startDay,
    endYear,
    endMonth,
    endDay,
  ] = match;

  return (
    `${startYear}.${startMonth}.${startDay}` +
    ` ~ ${endYear ?? startYear}.${endMonth}.${endDay}`
  );
}

export default function DashboardHeader({ weeks, selectedWeek, onWeekChange, isLoading, onAdminClick, onRefreshClick, isRefreshing, dataFetchedAt, inProgressCount }: DashboardHeaderProps) {
  const access = useUcAccess();
  const { department, request } = useDashboardDepartment();
  const fetchedLabel = formatFetchedAt(dataFetchedAt);
  // 업무 CAPA 탭 배지: 같은 주차·부서의 평균 CAPA
  const { data: capaAverage } = useQuery({
    queryKey: ["/api/capa/summary", "tab-badge", selectedWeek, department],
    enabled: !!selectedWeek,
    staleTime: 5 * 60 * 1000,
    queryFn: async () => {
      const response = await fetch(`/api/capa/summary?week=${encodeURIComponent(selectedWeek)}`, {
        ...request,
        credentials: "same-origin",
      });
      if (!response.ok) return null;
      const result = (await response.json()) as { persons?: Array<{ capa: number | null }> };
      const persons = result.persons ?? [];
      if (persons.length === 0) return null;
      return persons.reduce((sum, person) => sum + (person.capa ?? 0), 0) / persons.length;
    },
  });
  return (
    <header className="sticky top-0 z-30 w-full border-b bg-card/80 backdrop-blur-md">
      <div className="container mx-auto px-4 pt-2 max-w-7xl border-b border-border/60">
        <UcSectionTabs
          active="build"
          title={department || access?.department || "전체 부서"}
          week={selectedWeek}
          department={department}
          buildBadge={inProgressCount === undefined ? null : `진행 ${inProgressCount}`}
          capaBadge={capaAverage == null ? null : `평균 ${capaAverage.toFixed(1)}%`}
        />
      </div>
      <div className="container mx-auto px-4 py-3 max-w-7xl flex flex-wrap gap-3 items-center justify-between">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <span className="text-sm text-muted-foreground whitespace-nowrap">부서 조회</span>
            <Select value={department || access?.department || "__all_departments__"} disabled={!(access?.canSelectDepartment ?? access?.role === "admin")} onValueChange={value => {
              const url = new URL(window.location.href);
              if(value === "__all_departments__") url.searchParams.delete("department"); else url.searchParams.set("department", value);
              window.location.assign(url.toString());
            }}>
              <SelectTrigger aria-label="조회 부서 선택" title={(access?.canSelectDepartment ?? access?.role === "admin") ? "조회할 부서를 선택하세요" : "계정에 지정된 조회 범위로 고정됩니다"} className="w-[170px] bg-background"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="__all_departments__">전체 부서</SelectItem>
                {(access?.departments ?? []).map(value => <SelectItem key={value} value={value}>{value}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="hidden sm:flex items-center text-sm text-muted-foreground gap-1.5 mr-2">
            <Calendar size={16} />
            <span>기준일 선택</span>
          </div>
          {isLoading ? (
            <Skeleton className="w-[180px] h-10 rounded-md" />
          ) : (
            <Select value={selectedWeek} onValueChange={onWeekChange}>
              <SelectTrigger className="w-[250px] bg-background font-medium tabular-nums">
                <SelectValue placeholder="주차를 선택하세요" />
              </SelectTrigger>
              <SelectContent>
                {weeks.map((week) => (
                  <SelectItem
                    key={week}
                    value={week}
                    className="font-mono"
                  >
                    {formatWeekLabel(week)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          {fetchedLabel && (
            <span className="hidden lg:inline text-xs text-muted-foreground whitespace-nowrap mr-1">
              데이터 기준 {fetchedLabel}
            </span>
          )}
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="outline"
                size="sm"
                onClick={onRefreshClick}
                disabled={isRefreshing}
                className="gap-1.5"
              >
                <RefreshCw size={16} className={isRefreshing ? "animate-spin" : ""} />
                <span className="hidden sm:inline">새로고침</span>
              </Button>
            </TooltipTrigger>
            <TooltipContent>
              <p>원본데이터를 새로고침하겠습니다</p>
            </TooltipContent>
          </Tooltip>
          {access?.role === "admin" && <Button variant="outline" size="sm" asChild><Link href="/admin/team-members"><Users size={16} className="mr-1.5" /><span className="hidden sm:inline">팀원 관리</span></Link></Button>}
          {access?.role === "admin" && <Button
            variant="outline"
            size="sm"
            onClick={onAdminClick}
            className="gap-1.5"
            title="관리자 모드"
          >
            <ShieldCheck size={16} />
            <span className="hidden sm:inline">관리자 모드</span>
          </Button>}
        </div>
      </div>
    </header>
  );
}
