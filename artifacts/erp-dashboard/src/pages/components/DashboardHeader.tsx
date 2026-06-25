import React from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Calendar, LayoutDashboard, ShieldCheck, RefreshCw } from "lucide-react";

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

export default function DashboardHeader({ weeks, selectedWeek, onWeekChange, isLoading, onAdminClick, onRefreshClick, isRefreshing, dataFetchedAt }: DashboardHeaderProps) {
  const fetchedLabel = formatFetchedAt(dataFetchedAt);
  return (
    <header className="sticky top-0 z-30 w-full border-b bg-card/80 backdrop-blur-md">
      <div className="container mx-auto px-4 h-16 max-w-7xl flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-md bg-primary/10 flex items-center justify-center text-primary">
            <LayoutDashboard size={18} strokeWidth={2.5} />
          </div>
          <h1 className="text-xl font-bold tracking-tight text-foreground">
            UC2Cell 구축현황
          </h1>
        </div>
        
        <div className="flex items-center gap-3">
          <div className="hidden sm:flex items-center text-sm text-muted-foreground gap-1.5 mr-2">
            <Calendar size={16} />
            <span>기준일 선택</span>
          </div>
          {isLoading ? (
            <Skeleton className="w-[180px] h-10 rounded-md" />
          ) : (
            <Select value={selectedWeek} onValueChange={onWeekChange}>
              <SelectTrigger className="w-[200px] bg-background font-medium">
                <SelectValue placeholder="주차를 선택하세요" />
              </SelectTrigger>
              <SelectContent>
                {weeks.map((week) => (
                  <SelectItem key={week} value={week}>
                    {week}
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
          <Button
            variant="outline"
            size="sm"
            onClick={onAdminClick}
            className="gap-1.5"
            title="관리자 모드"
          >
            <ShieldCheck size={16} />
            <span className="hidden sm:inline">관리자 모드</span>
          </Button>
        </div>
      </div>
    </header>
  );
}
