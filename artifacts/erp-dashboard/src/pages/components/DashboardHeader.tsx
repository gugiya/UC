import { useDashboardDepartment } from "@/lib/dashboardDepartment";
import { useUcAccess } from "@/lib/UcAccess";
import React from "react";
import { Link } from "wouter";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Calendar, LayoutDashboard, ShieldCheck, RefreshCw, Gauge, Users } from "lucide-react";

interface DashboardHeaderProps {
  weeks: string[];
  selectedWeek: string;
  onWeekChange: (week: string) => void;
  isLoading: boolean;
  onAdminClick: () => void;
  onRefreshClick: () => void;
  isRefreshing: boolean;
  dataFetchedAt?: string;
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

export default function DashboardHeader({ weeks, selectedWeek, onWeekChange, isLoading, onAdminClick, onRefreshClick, isRefreshing, dataFetchedAt }: DashboardHeaderProps) {
  const access = useUcAccess();
  const { department } = useDashboardDepartment();
  const fetchedLabel = formatFetchedAt(dataFetchedAt);
  return (
    <header className="sticky top-0 z-30 w-full border-b bg-card/80 backdrop-blur-md">
      <div className="container mx-auto px-4 min-h-16 py-3 max-w-7xl flex flex-wrap gap-3 items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-md bg-primary/10 flex items-center justify-center text-primary">
            <LayoutDashboard size={18} strokeWidth={2.5} />
          </div>
          <h1 className="text-xl font-bold tracking-tight text-foreground">
            {department || access?.department || "전체 부서"} 구축현황
          </h1>
        </div>
        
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
          <Link
            href={`/capa?week=${encodeURIComponent(
              selectedWeek,
            )}${department ? `&department=${encodeURIComponent(department)}` : ""}`}
          >
            <Button
              variant="outline"
              size="sm"
              className="gap-1.5"
            >
              <Gauge size={16} />
              <span className="hidden sm:inline">
                업무 CAPA
              </span>
            </Button>
          </Link>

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
