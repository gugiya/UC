import { useDashboardDepartment } from "@/lib/dashboardDepartment";
import React, { useState } from "react";
import { useGetProjects, getGetProjectsQueryKey } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { FileSpreadsheet } from "lucide-react";

interface ExportButtonProps {
  week: string;
}

const COLUMNS: { key: string; label: string }[] = [
  { key: "week", label: "기준일" },
  { key: "person", label: "담당자" },
  { key: "projectCode", label: "프로젝트코드" },
  { key: "customer", label: "고객사" },
  { key: "pm", label: "PM" },
  { key: "status", label: "구축상태" },
  { key: "product", label: "제품" },
  { key: "module", label: "모듈" },
  { key: "progressStandard", label: "진행기준" },
  { key: "contractAmount", label: "계약금액" },
  { key: "constructionStartDate", label: "구축시작일" },
  { key: "constructionEndDate", label: "구축종료일" },
  { key: "constructionType", label: "구축유형" },
  { key: "region", label: "이동지역" },
  { key: "contractedHours", label: "표준공수" },
  { key: "investedHours", label: "투입공수" },
];

export default function ExportButton({ week }: ExportButtonProps) {
  const { request } = useDashboardDepartment();
  const { data: projects } = useGetProjects(
    { week },
    { request, query: { enabled: !!week, queryKey: [...getGetProjectsQueryKey({ week }), request.headers ?? {}] } }
  );
  const [exporting, setExporting] = useState(false);

  const handleExport = async () => {
    if (!projects || projects.length === 0) return;
    setExporting(true);
    try {
      const XLSX = await import("xlsx");
      const rows = projects.map((p) => {
        const row: Record<string, string | number> = {};
        for (const c of COLUMNS) {
          row[c.label] = (p as unknown as Record<string, string | number>)[c.key] ?? "";
        }
        return row;
      });
      const ws = XLSX.utils.json_to_sheet(rows, { header: COLUMNS.map((c) => c.label) });
      ws["!cols"] = COLUMNS.map((c) => ({ wch: Math.max(c.label.length + 2, 12) }));
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "구축현황");
      const safeWeek = week.replace(/[\\/:*?"<>|]/g, "_");
      XLSX.writeFile(wb, `구축현황_${safeWeek}.xlsx`);
    } finally {
      setExporting(false);
    }
  };

  return (
    <Button
      variant="outline"
      size="sm"
      onClick={handleExport}
      disabled={exporting || !projects || projects.length === 0}
      className="gap-1.5"
      data-testid="button-export-excel"
    >
      <FileSpreadsheet size={16} />
      <span className="hidden sm:inline">엑셀 내보내기</span>
    </Button>
  );
}
