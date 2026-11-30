import { useDashboardDepartment } from "@/lib/dashboardDepartment";
import React, { useState, useRef, useEffect, useMemo } from "react";
import { useGetProjects, getGetProjectsQueryKey } from "@workspace/api-client-react";
import { Search, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import ProjectSheet from "./ProjectSheet";

interface SearchBarProps {
  week: string;
}

const STATUS_COLOR: Record<string, string> = {
  진행: "bg-blue-100 text-blue-700 border-blue-200",
  완료: "bg-green-100 text-green-700 border-green-200",
  보류: "bg-orange-100 text-orange-700 border-orange-200",
  지연: "bg-red-100 text-red-700 border-red-200",
  대기: "bg-gray-100 text-gray-600 border-gray-200",
};

export default function SearchBar({ week }: SearchBarProps) {
  const { request } = useDashboardDepartment();
  const [query, setQuery] = useState("");
  const [focused, setFocused] = useState(false);
  const [sheetPerson, setSheetPerson] = useState<string | null>(null);
  const [sheetProjectCode, setSheetProjectCode] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const { data: allProjects } = useGetProjects(
    { week },
    { request, query: { enabled: !!week && focused, queryKey: [...getGetProjectsQueryKey({ week }), request.headers ?? {}] } }
  );

  const trimmed = query.trim().toLowerCase();

  const results = useMemo(() => {
    if (!trimmed || !allProjects) return [];
    return allProjects
      .filter(
        (p) =>
          p.customer.toLowerCase().includes(trimmed) ||
          p.person.toLowerCase().includes(trimmed) ||
          p.projectCode.toLowerCase().includes(trimmed)
      )
      .slice(0, 12);
  }, [allProjects, trimmed]);

  const showDropdown = focused && trimmed.length > 0;

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setFocused(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  function handleSelect(person: string, projectCode: string) {
    setSheetPerson(person);
    setSheetProjectCode(projectCode);
    setQuery("");
    setFocused(false);
  }

  return (
    <>
      <div ref={containerRef} className="relative w-full max-w-md">
        <div className={`flex items-center gap-2 px-3 py-2 rounded-xl border bg-background transition-shadow ${focused ? "border-primary shadow-sm ring-1 ring-primary/20" : "border-border"}`}>
          <Search size={15} className="text-muted-foreground shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            placeholder="고객사명, 담당자명, 프로젝트코드 검색"
            className="flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground/60"
            onFocus={() => setFocused(true)}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === "Escape" && setFocused(false)}
          />
          {query && (
            <button onClick={() => setQuery("")} className="text-muted-foreground hover:text-foreground transition-colors">
              <X size={13} />
            </button>
          )}
        </div>

        {showDropdown && (
          <div className="absolute top-full left-0 right-0 mt-1.5 bg-popover border border-border rounded-xl shadow-lg z-50 overflow-hidden">
            {results.length === 0 ? (
              <div className="px-4 py-6 text-sm text-center text-muted-foreground">
                검색 결과가 없습니다
              </div>
            ) : (
              <ul className="max-h-80 overflow-y-auto divide-y divide-border">
                {results.map((p, i) => (
                  <li key={i}>
                    <button
                      className="w-full flex items-center gap-3 px-4 py-3 hover:bg-muted/60 transition-colors text-left"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => handleSelect(p.person, p.projectCode)}
                    >
                      <Badge
                        variant="outline"
                        className={`shrink-0 text-[10px] px-1.5 py-0 ${STATUS_COLOR[p.status] ?? "bg-slate-100 text-slate-600 border-slate-200"}`}
                      >
                        {p.status}
                      </Badge>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-baseline gap-1.5 min-w-0">
                          <span className="font-medium text-sm text-foreground truncate">{p.customer}</span>
                          <span className="text-[11px] text-muted-foreground shrink-0 font-mono">{p.projectCode}</span>
                        </div>
                        <div className="text-xs text-muted-foreground mt-0.5">담당: {p.person}</div>
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <div className="px-3 py-1.5 border-t border-border bg-muted/30">
              <span className="text-[10px] text-muted-foreground">
                {results.length > 0 ? `${results.length}건 · 클릭하면 담당자 상세로 이동` : ""}
              </span>
            </div>
          </div>
        )}
      </div>

      <ProjectSheet
        open={!!sheetPerson}
        person={sheetPerson}
        week={week}
        projectCodeFilter={sheetProjectCode}
        onClose={() => {
          setSheetPerson(null);
          setSheetProjectCode(null);
        }}
      />
    </>
  );
}
