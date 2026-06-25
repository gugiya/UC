import React, { useState, useEffect } from "react";
import { useGetWeeks } from "@workspace/api-client-react";
import DashboardHeader from "./components/DashboardHeader";
import DashboardSummarySection from "./components/DashboardSummarySection";
import PersonGrid from "./components/PersonGrid";

export default function Dashboard() {
  const { data: weeks, isLoading: isWeeksLoading } = useGetWeeks();
  const [selectedWeek, setSelectedWeek] = useState<string>("");

  useEffect(() => {
    if (weeks && weeks.length > 0 && !selectedWeek) {
      setSelectedWeek(weeks[0]);
    }
  }, [weeks, selectedWeek]);

  return (
    <div className="min-h-[100dvh] bg-background">
      <DashboardHeader
        weeks={weeks || []}
        selectedWeek={selectedWeek}
        onWeekChange={setSelectedWeek}
        isLoading={isWeeksLoading}
      />
      <main className="container mx-auto px-4 py-8 max-w-7xl space-y-8">
        {selectedWeek && (
          <>
            <section aria-labelledby="summary-heading">
              <h2 id="summary-heading" className="sr-only">전체 요약</h2>
              <DashboardSummarySection week={selectedWeek} />
            </section>
            
            <section aria-labelledby="person-heading">
              <div className="flex items-center justify-between mb-4">
                <h2 id="person-heading" className="text-xl font-semibold text-foreground tracking-tight">
                  담당자별 현황
                </h2>
              </div>
              <PersonGrid week={selectedWeek} />
            </section>
          </>
        )}
      </main>
    </div>
  );
}
