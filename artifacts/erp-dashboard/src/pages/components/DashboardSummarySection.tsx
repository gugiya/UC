import React from "react";
import { useGetDashboardSummary, getGetDashboardSummaryQueryKey } from "@workspace/api-client-react";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Briefcase, CheckCircle2, Clock, AlertTriangle, AlertCircle, PauseCircle } from "lucide-react";

interface DashboardSummarySectionProps {
  week: string;
}

export default function DashboardSummarySection({ week }: DashboardSummarySectionProps) {
  const { data: summary, isLoading } = useGetDashboardSummary(
    { week },
    { query: { enabled: !!week, queryKey: getGetDashboardSummaryQueryKey({ week }) } }
  );

  if (isLoading || !summary) {
    return (
      <div className="grid grid-cols-2 lg:grid-cols-6 gap-4">
        {Array.from({ length: 6 }).map((_, i) => (
          <Skeleton key={i} className="h-28 rounded-xl" />
        ))}
      </div>
    );
  }

  const { totalProjects, statusCounts } = summary;

  const statItems = [
    {
      label: "전체 프로젝트",
      value: totalProjects,
      icon: Briefcase,
      color: "text-slate-700",
      bgColor: "bg-slate-100 dark:bg-slate-800",
    },
    {
      label: "대기",
      value: statusCounts["대기"] || 0,
      icon: PauseCircle,
      color: "text-gray-600 dark:text-gray-400",
      bgColor: "bg-gray-50 dark:bg-gray-950/50",
    },
    {
      label: "진행",
      value: statusCounts["진행"] || 0,
      icon: Clock,
      color: "text-blue-600 dark:text-blue-400",
      bgColor: "bg-blue-50 dark:bg-blue-950/50",
    },
    {
      label: "완료",
      value: statusCounts["완료"] || 0,
      icon: CheckCircle2,
      color: "text-green-600 dark:text-green-400",
      bgColor: "bg-green-50 dark:bg-green-950/50",
    },
    {
      label: "지연",
      value: statusCounts["지연"] || 0,
      icon: AlertCircle,
      color: "text-red-600 dark:text-red-400",
      bgColor: "bg-red-50 dark:bg-red-950/50",
    },
    {
      label: "보류",
      value: statusCounts["보류"] || 0,
      icon: AlertTriangle,
      color: "text-orange-600 dark:text-orange-400",
      bgColor: "bg-orange-50 dark:bg-orange-950/50",
    },
  ];

  return (
    <div className="grid grid-cols-2 lg:grid-cols-6 gap-4">
      {statItems.map((item, i) => (
        <Card key={i} className="border-border shadow-sm">
          <CardContent className="p-5 flex items-center justify-between">
            <div className="space-y-1">
              <p className="text-sm font-medium text-muted-foreground">{item.label}</p>
              <div className="text-3xl font-bold tracking-tight text-foreground">
                {item.value}
                <span className="text-sm font-medium text-muted-foreground ml-1">건</span>
              </div>
            </div>
            <div className={`p-3 rounded-full ${item.bgColor}`}>
              <item.icon className={`w-6 h-6 ${item.color}`} strokeWidth={2} />
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
