import { useDashboardDepartment } from "@/lib/dashboardDepartment";
import { useCompletionCounts } from "@/lib/useCompletionCounts";
import React, { useState } from "react";
import { useGetDashboardSummary, getGetDashboardSummaryQueryKey } from "@workspace/api-client-react";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Briefcase, CheckCircle2, Clock, AlertTriangle, AlertCircle, PauseCircle } from "lucide-react";
import ProjectSheet from "./ProjectSheet";

interface DashboardSummarySectionProps {
  week: string;
}

export default function DashboardSummarySection({ week }: DashboardSummarySectionProps) {
  const { request } = useDashboardDepartment();
  const { data: summary, isLoading } = useGetDashboardSummary(
    { week },
    { request, query: { enabled: !!week, queryKey: [...getGetDashboardSummaryQueryKey({ week }), request.headers ?? {}] } }
  );

  const completion = useCompletionCounts(week)?.total;

  const [sheetOpen, setSheetOpen] = useState(false);
  const [sheetStatus, setSheetStatus] = useState<string | null>(null);

const openSheet = (status: string | null) => {
  const filterStatus =
    status && ["신규접수", "대기", "진행", "완료", "지연", "보류"].includes(status)
      ? status === "신규접수"
        ? "신규"
        : status
      : null;

  setSheetStatus(filterStatus);
  setSheetOpen(true);
};
  //수정   setSheetStatus(status && ["대기", "진행", "완료", "지연", "보류"].includes(status) ? status : null);
  //  setSheetOpen(true);
  //};

  if (isLoading || !summary) {
    return (
      <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-4">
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
      status: null as string | null,
      value: totalProjects,
      icon: Briefcase,
      color: "text-slate-700",
      bgColor: "bg-slate-100 dark:bg-slate-800",
    },
    {
      label: "해당주 신규접수",
      status: "신규접수",
      value: summary.weeklyNewCount ?? 0,
      icon: Briefcase,
      color: "text-emerald-600 dark:text-emerald-400",
      bgColor: "bg-emerald-50 dark:bg-emerald-950/50",
    },
    {
      label: "진행",
      status: "진행",
      value: statusCounts["진행"] || 0,
      icon: Clock,
      color: "text-blue-600 dark:text-blue-400",
      bgColor: "bg-blue-50 dark:bg-blue-950/50",
    },
    {
      label: "완료",
      status: "완료",
      value: statusCounts["완료"] || 0,
      icon: CheckCircle2,
      color: "text-green-600 dark:text-green-400",
      bgColor: "bg-green-50 dark:bg-green-950/50",
    },
    {
      label: "지연",
      status: "지연",
      value: statusCounts["지연"] || 0,
      icon: AlertCircle,
      color: "text-red-600 dark:text-red-400",
      bgColor: "bg-red-50 dark:bg-red-950/50",
    },
    {
      label: "보류",
      status: "보류",
      value: statusCounts["보류"] || 0,
      icon: AlertTriangle,
      color: "text-orange-600 dark:text-orange-400",
      bgColor: "bg-orange-50 dark:bg-orange-950/50",
    },
  ];

  return (
    <>
      <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-4">
        {statItems.map((item, i) => (
          <Card
            key={i}
            onClick={() => openSheet(item.status)}
            className="border-border shadow-sm cursor-pointer transition-all hover:shadow-md hover:border-primary/40 hover:-translate-y-0.5"
          >
            <CardContent className="relative flex h-full flex-col px-4 py-4">
              <div className="space-y-1">
                <p className="flex min-h-10 items-end pr-9 text-sm font-medium leading-5 text-muted-foreground">{item.label}</p>
                <div className="text-3xl font-bold tracking-tight text-foreground">
                  {item.value}
                  <span className="text-sm font-medium text-muted-foreground ml-1">건</span>
                </div>
              </div>
              <div className={`absolute right-4 top-4 rounded-full p-2 ${item.bgColor}`}>
                <item.icon className={`size-5 ${item.color}`} strokeWidth={2} />
              </div>
              {item.status === "완료" && (
                <div className="@container mt-2 -mx-1 rounded-md bg-green-100 px-1 py-1.5 text-green-900 tabular-nums dark:bg-green-950/70 dark:text-green-200">
                  <div className="flex items-center justify-center gap-0.5 whitespace-nowrap text-[clamp(8px,7cqw,12px)] leading-4">
                    <span className="whitespace-nowrap">프로젝트 완료 <strong className="text-foreground">{item.value === 0 ? 0 : completion?.construction ?? "—"}</strong></span>
                    <span aria-hidden="true">/</span>
                    <span className="whitespace-nowrap">개인완료 <strong className="text-foreground">{item.value === 0 ? 0 : completion?.personal ?? "—"}</strong></span>
                  </div>
                  {!!completion?.unknown && <span className="block text-center text-xs">구축 상태 미확인 {completion.unknown}건</span>}
                </div>
              )}
            </CardContent>
          </Card>
        ))}
      </div>

      <ProjectSheet
        open={sheetOpen}
        person={null}
        week={week}
        statusFilter={sheetStatus}
        onClose={() => setSheetOpen(false)}
      />
    </>
  );
}
