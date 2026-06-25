import React from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Calendar, LayoutDashboard } from "lucide-react";

interface DashboardHeaderProps {
  weeks: string[];
  selectedWeek: string;
  onWeekChange: (week: string) => void;
  isLoading: boolean;
}

export default function DashboardHeader({ weeks, selectedWeek, onWeekChange, isLoading }: DashboardHeaderProps) {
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
        </div>
      </div>
    </header>
  );
}
