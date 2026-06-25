import React, { useState } from "react";
import { useGetByPerson, getGetByPersonQueryKey } from "@workspace/api-client-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { MapPin, User, ChevronRight } from "lucide-react";
import ProjectSheet from "./ProjectSheet";

interface PersonGridProps {
  week: string;
}

export default function PersonGrid({ week }: PersonGridProps) {
  const { data: persons, isLoading } = useGetByPerson(
    { week },
    { query: { enabled: !!week, queryKey: getGetByPersonQueryKey({ week }) } }
  );
  
  const [selectedPerson, setSelectedPerson] = useState<string | null>(null);

  if (isLoading || !persons) {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
        {Array.from({ length: 6 }).map((_, i) => (
          <Skeleton key={i} className="h-64 rounded-xl" />
        ))}
      </div>
    );
  }

  return (
    <>
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
        {persons.map((person) => (
          <Card 
            key={person.name} 
            className="group cursor-pointer hover:border-primary/50 hover:shadow-md transition-all duration-200 border-border overflow-hidden"
            onClick={() => setSelectedPerson(person.name)}
            data-testid={`card-person-${person.name}`}
          >
            <CardHeader className="pb-3 border-b border-border bg-muted/30">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center">
                    <User size={20} className="text-primary" />
                  </div>
                  <div>
                    <CardTitle className="text-lg font-bold">{person.name}</CardTitle>
                    <p className="text-xs text-muted-foreground font-medium mt-0.5">총 {person.total}건 담당</p>
                  </div>
                </div>
                <div className="w-8 h-8 rounded-full flex items-center justify-center text-muted-foreground group-hover:text-primary group-hover:bg-primary/5 transition-colors">
                  <ChevronRight size={18} />
                </div>
              </div>
            </CardHeader>
            <CardContent className="p-5 space-y-5">
              
              {/* Progress */}
              <div className="space-y-2">
                <div className="flex justify-between text-sm">
                  <span className="font-medium text-foreground">
                    진행률
                    <span className="ml-1 text-[10px] font-normal text-muted-foreground">(표준공수대비 진행률)</span>
                  </span>
                  <span className="font-bold text-primary">{Math.round(person.progressRate)}%</span>
                </div>
                <Progress value={person.progressRate} className="h-2.5 bg-muted" />
              </div>

              {/* Status Counts */}
              <div className="grid grid-cols-5 gap-2">
                <div className="flex flex-col items-center p-2 rounded-lg bg-gray-50 dark:bg-gray-950/30 border border-gray-100 dark:border-gray-900/50">
                  <span className="text-[11px] font-semibold text-gray-600 dark:text-gray-400 mb-1">대기</span>
                  <span className="text-lg font-bold text-foreground">{person.statusCounts["대기"] || 0}</span>
                </div>
                <div className="flex flex-col items-center p-2 rounded-lg bg-blue-50 dark:bg-blue-950/30 border border-blue-100 dark:border-blue-900/50">
                  <span className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 mb-1">진행</span>
                  <span className="text-lg font-bold text-foreground">{person.statusCounts["진행"] || 0}</span>
                </div>
                <div className="flex flex-col items-center p-2 rounded-lg bg-green-50 dark:bg-green-950/30 border border-green-100 dark:border-green-900/50">
                  <span className="text-[11px] font-semibold text-green-600 dark:text-green-400 mb-1">완료</span>
                  <span className="text-lg font-bold text-foreground">{person.statusCounts["완료"] || 0}</span>
                </div>
                <div className="flex flex-col items-center p-2 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-100 dark:border-red-900/50">
                  <span className="text-[11px] font-semibold text-red-600 dark:text-red-400 mb-1">지연</span>
                  <span className="text-lg font-bold text-foreground">{person.statusCounts["지연"] || 0}</span>
                </div>
                <div className="flex flex-col items-center p-2 rounded-lg bg-orange-50 dark:bg-orange-950/30 border border-orange-100 dark:border-orange-900/50">
                  <span className="text-[11px] font-semibold text-orange-600 dark:text-orange-400 mb-1">보류</span>
                  <span className="text-lg font-bold text-foreground">{person.statusCounts["보류"] || 0}</span>
                </div>
              </div>

              {/* Regions */}
              <div className="pt-4 border-t border-border">
                <div className="flex items-center gap-2 mb-3">
                  <MapPin size={16} className="text-muted-foreground" />
                  <span className="text-sm font-medium text-foreground">이동지역 <span className="text-muted-foreground">({person.regionCount}건)</span></span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {person.topRegions.length > 0 ? (
                    person.topRegions.map((r) => (
                      <Badge key={r.region} variant="secondary" className="bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-medium px-2.5 py-0.5">
                        {r.region} <span className="ml-1 opacity-60">{r.count}</span>
                      </Badge>
                    ))
                  ) : (
                    <span className="text-sm text-muted-foreground">방문지역 없음</span>
                  )}
                </div>
              </div>

            </CardContent>
          </Card>
        ))}
      </div>

      <ProjectSheet 
        person={selectedPerson} 
        week={week} 
        onClose={() => setSelectedPerson(null)} 
      />
    </>
  );
}
