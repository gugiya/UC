import React, { useState, useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useGetWeeks, useRefreshDashboard } from "@workspace/api-client-react";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { LayoutGrid, BarChart3, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import DashboardHeader from "./components/DashboardHeader";
import DashboardSummarySection from "./components/DashboardSummarySection";
import PersonGrid from "./components/PersonGrid";
import DashboardCharts from "./components/DashboardCharts";
import AdminAccessDialog from "./components/AdminAccessDialog";
import SearchBar from "./components/SearchBar";

export default function Dashboard() {
  const { data: weeks, isLoading: isWeeksLoading } = useGetWeeks();
  const [selectedWeek, setSelectedWeek] = useState<string>("");
  const [adminOpen, setAdminOpen] = useState(false);
  const queryClient = useQueryClient();
  const { mutate: refresh, isPending: isRefreshing } = useRefreshDashboard();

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
      setSelectedWeek(weeks[weeks.length - 1]);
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
      />
      <AdminAccessDialog open={adminOpen} onOpenChange={setAdminOpen} />
      <main className="container mx-auto px-4 py-8 max-w-7xl space-y-8">
        {selectedWeek && (
          <>
            <section aria-labelledby="summary-heading">
              <h2 id="summary-heading" className="sr-only">전체 요약</h2>
              <DashboardSummarySection week={selectedWeek} />
            </section>

            <Tabs defaultValue="cards" className="w-full">
              <div className="flex items-center justify-between gap-4">
                <TabsList>
                  <TabsTrigger value="cards" className="gap-1.5">
                    <LayoutGrid size={15} /> 현황
                  </TabsTrigger>
                  <TabsTrigger value="charts" className="gap-1.5">
                    <BarChart3 size={15} /> 그래프
                  </TabsTrigger>
                </TabsList>
                <div className="flex items-center gap-2">
                  <SearchBar week={selectedWeek} />
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleRefresh}
                    disabled={isRefreshing}
                    className="gap-1.5 shrink-0"
                    title="원본데이터를 다시 불러옵니다"
                  >
                    <RefreshCw size={14} className={isRefreshing ? "animate-spin" : ""} />
                    새로고침
                  </Button>
                </div>
              </div>

              <TabsContent value="cards" className="mt-6">
                <section aria-labelledby="person-heading">
                  <div className="flex items-center justify-between mb-4">
                    <h2 id="person-heading" className="text-xl font-semibold text-foreground tracking-tight">
                      담당자별 현황
                    </h2>
                  </div>
                  <PersonGrid week={selectedWeek} />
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
