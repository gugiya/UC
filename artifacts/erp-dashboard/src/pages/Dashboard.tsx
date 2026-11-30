import { useDashboardDepartment } from "@/lib/dashboardDepartment";
import React, { useState, useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  useGetWeeks,
  getGetWeeksQueryKey,
  useRefreshDashboard,
  useGetDashboardSummary,
  getGetDashboardSummaryQueryKey,
} from "@workspace/api-client-react";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { LayoutGrid, List, BarChart3, X } from "lucide-react";
import DashboardHeader from "./components/DashboardHeader";
import DashboardSummarySection from "./components/DashboardSummarySection";
import PersonGrid from "./components/PersonGrid";
import DashboardCharts from "./components/DashboardCharts";
import AdminAccessDialog from "./components/AdminAccessDialog";
import SearchBar from "./components/SearchBar";
import ExportButton from "./components/ExportButton";
import ViewCardTabs from "./components/ViewCardTabs";

const ALL = "__all__";
const STATUS_OPTIONS = ["대기", "진행", "완료", "지연", "보류"] as const;

export default function Dashboard() {
  const { request } = useDashboardDepartment();
  const { data: weeks, isLoading: isWeeksLoading } = useGetWeeks({ request, query: { queryKey: [...getGetWeeksQueryKey(), request.headers ?? {}] } });
  const [selectedWeek, setSelectedWeek] = useState<string>("");
  const [adminOpen, setAdminOpen] = useState(false);
  const queryClient = useQueryClient();
  const { mutate: refresh, isPending: isRefreshing } = useRefreshDashboard();

  const [activeTab, setActiveTab] = useState<string>("cards");
  const [statusFilter, setStatusFilter] = useState<string>(ALL);
  const [productFilter, setProductFilter] = useState<string>(ALL);
  const [regionFilter, setRegionFilter] = useState<string>(ALL);

  const { data: summary } = useGetDashboardSummary(
    { week: selectedWeek },
    { request, query: { enabled: !!selectedWeek, queryKey: [...getGetDashboardSummaryQueryKey({ week: selectedWeek }), request.headers ?? {}] } }
  );

  const hasFilter = statusFilter !== ALL || productFilter !== ALL || regionFilter !== ALL;
  const resetFilters = () => {
    setStatusFilter(ALL);
    setProductFilter(ALL);
    setRegionFilter(ALL);
  };

  const handleRefresh = () => {
    refresh(undefined, {
      onSuccess: () => {
        queryClient.invalidateQueries({
          predicate: (q) => {
            const key = q.queryKey[0];
            return typeof key === "string" && key.includes("/dashboard/");
          },
        });
      },
    });
  };

  useEffect(() => {
    if (weeks && weeks.length > 0 && !selectedWeek) {
      // 업무 CAPA 탭에서 넘어온 주차가 있으면 그대로 이어서 조회
      const requested = new URLSearchParams(window.location.search).get("week") ?? "";
      setSelectedWeek(weeks.includes(requested) ? requested : weeks[weeks.length - 1]);
    }
  }, [weeks, selectedWeek]);

  return (
    <div className="min-h-[100dvh] bg-background">
      <DashboardHeader
        weeks={weeks || []}
        selectedWeek={selectedWeek}
        onWeekChange={setSelectedWeek}
        isLoading={isWeeksLoading}
        onAdminClick={() => setAdminOpen(true)}
        onRefreshClick={handleRefresh}
        isRefreshing={isRefreshing}
        dataFetchedAt={summary?.dataFetchedAt}
        inProgressCount={summary ? (summary.statusCounts["진행"] || 0) : undefined}
      />
      <AdminAccessDialog open={adminOpen} onOpenChange={setAdminOpen} onSynced={(week) => {
        setSelectedWeek(week);
        void queryClient.invalidateQueries({ predicate: (q) => {
          const key = q.queryKey[0];
          return typeof key === "string" && (key.includes("/dashboard/") || key.includes("/capa"));
        } });
      }} />
      <main className="container mx-auto px-4 py-8 max-w-7xl space-y-8">
        {!isWeeksLoading && weeks?.length === 0 && <p role="status" className="rounded-xl border bg-card p-8 text-center text-muted-foreground">선택한 부서의 등록된 구축 데이터가 없습니다.</p>}
        {selectedWeek && (
          <>
            <section aria-labelledby="summary-heading">
              <h2 id="summary-heading" className="sr-only">전체 요약</h2>
              <DashboardSummarySection week={selectedWeek} />
            </section>

            <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
              {/* 화면 전환 카드 탭 */}
              <ViewCardTabs
                ariaLabel="구축현황 보기 전환"
                active={activeTab as "cards" | "list" | "charts"}
                onChange={setActiveTab}
                tabs={[
                  {
                    key: "cards",
                    label: "현황",
                    description: "담당자별 진행률 · 상태 · 이동지역/거리 카드",
                    icon: LayoutGrid,
                    chip: summary ? `담당자 ${summary.totalPersons}명` : null,
                  },
                  {
                    key: "list",
                    label: "목록",
                    description: "프로젝트 전체 목록 · 검색 · 엑셀 내보내기",
                    icon: List,
                    chip: summary ? `${summary.totalProjects}건` : null,
                  },
                  {
                    key: "charts",
                    label: "그래프",
                    description: "상태 · 제품 · 지역별 분포 차트",
                    icon: BarChart3,
                    chip: "차트 보기",
                  },
                ]}
              />

              {/* 검색 · 필터 · 내보내기 툴바 */}
              <div className="mt-5 flex flex-wrap items-center gap-2">
                <div className="w-full sm:w-56 lg:w-64">
                  <SearchBar week={selectedWeek} />
                </div>

                {(activeTab === "cards" || activeTab === "list") && (
                  <>
                    <Select value={statusFilter} onValueChange={setStatusFilter}>
                      <SelectTrigger className="w-[120px] h-9 bg-background" data-testid="select-filter-status">
                        <SelectValue placeholder="구축상태" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={ALL}>전체 상태</SelectItem>
                        {STATUS_OPTIONS.map((s) => (
                          <SelectItem key={s} value={s}>{s}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>

                    <Select value={productFilter} onValueChange={setProductFilter}>
                      <SelectTrigger className="w-[120px] h-9 bg-background" data-testid="select-filter-product">
                        <SelectValue placeholder="제품" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={ALL}>전체 제품</SelectItem>
                        {(summary?.products ?? []).map((p) => (
                          <SelectItem key={p} value={p}>{p}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>

                    <Select value={regionFilter} onValueChange={setRegionFilter}>
                      <SelectTrigger className="w-[120px] h-9 bg-background" data-testid="select-filter-region">
                        <SelectValue placeholder="이동지역" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={ALL}>전체 지역</SelectItem>
                        {(summary?.regions ?? []).map((r) => (
                          <SelectItem key={r} value={r}>{r}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>

                    <ExportButton week={selectedWeek} />

                    {hasFilter && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={resetFilters}
                        className="h-9 gap-1 text-muted-foreground"
                        data-testid="button-reset-filters"
                      >
                        <X size={14} /> 초기화
                      </Button>
                    )}
                  </>
                )}

              </div>

              {/* 프롬프트 분석 UI는 추후 재활성화를 위해 컴포넌트를 보존하고 숨김 처리합니다. */}

              <TabsContent value="cards" className="mt-6">
                <section aria-labelledby="person-heading">
                  <h2 id="person-heading" className="sr-only">담당자별 현황</h2>
                  <PersonGrid
                    week={selectedWeek}
                    status={statusFilter !== ALL ? statusFilter : undefined}
                    product={productFilter !== ALL ? productFilter : undefined}
                    region={regionFilter !== ALL ? regionFilter : undefined}
                    hasFilter={hasFilter}
                    onResetFilters={resetFilters}
                  />
                </section>
              </TabsContent>

              <TabsContent value="list" className="mt-6">
                <section aria-labelledby="person-list-heading">
                  <h2 id="person-list-heading" className="sr-only">담당자별 현황 목록</h2>
                  <PersonGrid
                    week={selectedWeek}
                    view="list"
                    status={statusFilter !== ALL ? statusFilter : undefined}
                    product={productFilter !== ALL ? productFilter : undefined}
                    region={regionFilter !== ALL ? regionFilter : undefined}
                    hasFilter={hasFilter}
                    onResetFilters={resetFilters}
                  />
                </section>
              </TabsContent>

              <TabsContent value="charts" className="mt-6">
                <DashboardCharts week={selectedWeek} />
              </TabsContent>
            </Tabs>
          </>
        )}
      </main>
    </div>
  );
}
