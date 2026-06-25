import React from "react";
import { useGetProjects, getGetProjectsQueryKey } from "@workspace/api-client-react";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Building2, UserCircle2, Calendar, FileText, Banknote, MapPin } from "lucide-react";

interface ProjectSheetProps {
  person: string | null;
  week: string;
  statusFilter?: string | null;
  onClose: () => void;
}

const STATUS_COLOR: Record<string, string> = {
  진행: "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400 border-blue-200 dark:border-blue-800",
  완료: "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400 border-green-200 dark:border-green-800",
  보류: "bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-400 border-orange-200 dark:border-orange-800",
  지연: "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400 border-red-200 dark:border-red-800",
  대기: "bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300 border-gray-200 dark:border-gray-700",
};

const getStatusColor = (status: string) =>
  STATUS_COLOR[status] ?? "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 border-slate-200 dark:border-slate-700";

export default function ProjectSheet({ person, week, statusFilter, onClose }: ProjectSheetProps) {
  const isOpen = !!person;

  const queryParams = {
    person: person || "",
    week,
    ...(statusFilter ? { status: statusFilter } : {}),
  };

  const { data: projects, isLoading } = useGetProjects(
    queryParams,
    {
      query: {
        enabled: isOpen,
        queryKey: getGetProjectsQueryKey(queryParams),
      },
    }
  );

  const title = statusFilter
    ? `${person} — ${statusFilter} 목록`
    : `${person} 담당 프로젝트`;

  const description = statusFilter
    ? `${week} · '${statusFilter}' 상태 프로젝트만 표시합니다.`
    : `${week} · 해당 주차에 할당된 전체 프로젝트 목록입니다.`;

  return (
    <Sheet open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="w-full sm:max-w-xl md:max-w-2xl overflow-y-auto p-0 flex flex-col">
        <div className="p-6 border-b bg-card sticky top-0 z-10">
          <SheetHeader>
            <SheetTitle className="text-2xl font-bold flex items-center gap-3 flex-wrap">
              {title}
              {statusFilter && (
                <Badge variant="outline" className={`text-xs font-medium ${getStatusColor(statusFilter)}`}>
                  {statusFilter}
                </Badge>
              )}
            </SheetTitle>
            <SheetDescription>{description}</SheetDescription>
          </SheetHeader>
        </div>

        <div className="p-6 flex-1 bg-muted/20">
          {isLoading ? (
            <div className="space-y-4">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className="h-32 w-full rounded-lg" />
              ))}
            </div>
          ) : projects && projects.length > 0 ? (
            <div className="space-y-4">
              {projects.map((project, idx) => (
                <div key={idx} className="bg-card border border-border rounded-xl p-5 shadow-sm hover:shadow-md transition-shadow">
                  <div className="flex justify-between items-start mb-4">
                    <div>
                      <div className="flex items-center gap-2 mb-1">
                        <Badge variant="outline" className="font-mono text-xs text-muted-foreground bg-muted/50 border-none">
                          {project.projectCode}
                        </Badge>
                      </div>
                      <h3 className="text-lg font-bold text-foreground">
                        {project.customer}
                      </h3>
                    </div>
                    <Badge variant="outline" className={`px-2.5 py-0.5 shrink-0 ${getStatusColor(project.status)}`}>
                      {project.status}
                    </Badge>
                  </div>

                  <div className="grid grid-cols-2 gap-y-3 gap-x-4 text-sm mt-5">
                    <div className="flex items-center gap-2 text-muted-foreground">
                      <UserCircle2 size={16} />
                      <span>PM: <span className="font-medium text-foreground">{project.pm}</span></span>
                    </div>
                    <div className="flex items-center gap-2 text-muted-foreground">
                      <Banknote size={16} />
                      <span>수주금액: <span className="font-medium text-foreground">{project.contractAmount}</span></span>
                    </div>
                    <div className="flex items-center gap-2 text-muted-foreground">
                      <FileText size={16} />
                      <span className="truncate" title={project.progressStandard}>
                        증적기준: <span className="font-medium text-foreground">{project.progressStandard}</span>
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-muted-foreground">
                      <MapPin size={16} />
                      <span>이동지역: <span className="font-medium text-foreground">{project.region || "-"}</span></span>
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
              ))}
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
