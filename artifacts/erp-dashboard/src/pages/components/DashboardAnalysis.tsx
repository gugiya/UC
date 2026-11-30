import { useDashboardDepartment } from "@/lib/dashboardDepartment";
import React, { useEffect, useRef, useState } from "react";
import {
  ArrowUp,
  Download,
  Loader2,
  Sparkles,
  RotateCcw,
  BarChart3,
  Table2,
} from "lucide-react";
import { Button } from "@/components/ui/button";

type Plan = {
  source: "projects" | "capa" | "combined";
  minCapa: number | null;
  maxCapa: number | null;
  groupBy: string;
  person: string;
  region: string;
  status: string;
  customer: string;
  product: string;
  overOnly: boolean;
  sortBy: string;
  limit: number;
};
type Result = {
  title: string;
  summary: string;
  rows: Record<string, string | number | null>[];
  chartMetric?: string;
  chart: { label: string; value: number }[];
  totalRows: number;
  truncated: boolean;
  plan: Plan;
  week: string;
  formula: string;
  source: string;
  generatedAt: string;
  mode: "ai" | "guided";
};
type Message = { question: string; result: Result };
const suggestions = [
  "담당자별 투입공수를 비교해줘",
  "계약공수를 초과한 프로젝트를 보여줘",
  "담당자별 구축현황과 CAPA를 함께 비교해줘",
  "CAPA 100% 이상인 담당자를 보여줘",
  "지연 프로젝트 현황을 요약해줘",
];
const api = (path: string) => `/api/dashboard/analysis${path}`;
function ResultView({ result }: { result: Result }) {
  const [view, setView] = useState<"table" | "chart">("table");
  const [exportError, setExportError] = useState("");
  const [exporting, setExporting] = useState(false);
  const columns = Object.keys(result.rows[0] ?? {});
  async function download() {
    setExporting(true);
    setExportError("");
    try {
      const XLSX = await import("xlsx");
      const ws = XLSX.utils.json_to_sheet(result.rows);
      ws["!cols"] = columns.map((c) => ({ wch: Math.max(c.length + 2, 14) }));
      const book = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(book, ws, "분석결과");
      XLSX.utils.book_append_sheet(
        book,
        XLSX.utils.json_to_sheet([
          {
            기준주차: result.week,
            분석조건: JSON.stringify(result.plan),
            계산식: result.formula,
            출처: result.source,
            조회시각: result.generatedAt,
            전체결과: result.totalRows,
            표시결과: result.rows.length,
          },
        ]),
        "분석기준",
      );
      XLSX.writeFile(
        book,
        `구축현황_분석_${result.week.replace(/[\\/:*?"<>|]/g, "_")}.xlsx`,
      );
    } catch {
      setExportError("다운로드에 실패했습니다. 다시 시도해 주세요.");
    } finally {
      setExporting(false);
    }
  }
  const max = Math.max(1, ...result.chart.map((v) => v.value));
  return (
    <div className="space-y-3">
      <h3 className="font-semibold text-sm flex gap-2 items-center">
        <Sparkles size={15} className="text-violet-500" />
        {result.title}
      </h3>
      <p className="text-xs text-muted-foreground leading-relaxed">
        {result.summary}
      </p>
      <div className="flex gap-2 flex-wrap">
        <Button
          type="button"
          size="sm"
          variant={view === "table" ? "secondary" : "outline"}
          onClick={() => setView("table")}
          aria-pressed={view === "table"}
          className="h-7 text-xs gap-1"
        >
          <Table2 size={12} />표
        </Button>
        <Button
          type="button"
          size="sm"
          variant={view === "chart" ? "secondary" : "outline"}
          onClick={() => setView("chart")}
          aria-pressed={view === "chart"}
          className="h-7 text-xs gap-1"
        >
          <BarChart3 size={12} />
          그래프
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => void download()}
          disabled={!result.rows.length || exporting}
          className="h-7 text-xs gap-1"
        >
          <Download size={12} />
          {exporting ? "다운로드 중…" : "결과 엑셀"}
        </Button>
      </div>
      {exportError && (
        <p role="alert" className="text-xs text-destructive">
          {exportError}
        </p>
      )}
      {!result.rows.length ? (
        <p className="py-6 text-center text-sm text-muted-foreground">
          조건에 해당하는 데이터가 없습니다.
        </p>
      ) : view === "table" ? (
        <div className="overflow-auto max-h-80 rounded-lg border">
          <table className="w-full text-xs whitespace-nowrap">
            <thead className="bg-muted sticky top-0">
              <tr>
                {columns.map((c) => (
                  <th
                    key={c}
                    className="text-left font-medium text-muted-foreground px-3 py-2.5"
                  >
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {result.rows.map((row, i) => (
                <tr key={i} className="border-t">
                  {columns.map((c) => (
                    <td
                      key={c}
                      className={`px-3 py-2.5 ${typeof row[c] === "number" ? "text-right tabular-nums" : ""}`}
                    >
                      {row[c] ?? "—"}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div
          className="max-h-80 overflow-auto rounded-lg border p-4 space-y-3"
          role="img"
          aria-label={`${result.chartMetric ?? "투입공수"} 비교 그래프`}
        >
          {result.chart.map((v, i) => (
            <div
              key={i}
              className="grid grid-cols-[minmax(70px,160px)_1fr_70px] items-center gap-3 text-xs"
            >
              <span className="truncate" title={v.label}>
                {v.label}
              </span>
              <div className="h-4 bg-violet-50 rounded overflow-hidden">
                <div
                  className="h-full bg-violet-400 rounded"
                  style={{ width: `${(Math.max(0, v.value) / max) * 100}%` }}
                />
              </div>
              <span className="text-right tabular-nums">{v.value}</span>
            </div>
          ))}
        </div>
      )}
      <div className="text-[10px] text-muted-foreground space-y-1 leading-relaxed">
        <p>
          그래프 지표: {result.chartMetric ?? "투입공수"} · 기준 주차:{" "}
          {result.week} · 조회 시각:{" "}
          {new Date(result.generatedAt).toLocaleString("ko-KR")}
        </p>
        <p>
          필터:{" "}
          {[
            ["담당자", result.plan.person],
            ["지역", result.plan.region],
            ["상태", result.plan.status],
            ["고객사", result.plan.customer],
            ["제품", result.plan.product],
          ]
            .filter(([, v]) => v)
            .map(([k, v]) => `${k}=${v}`)
            .join(" · ") || "전체"}
          {result.plan.overOnly ? " · 공수 초과만" : ""}
          {result.plan.minCapa !== null
            ? ` · CAPA ${result.plan.minCapa}% 이상`
            : ""}
          {result.plan.maxCapa !== null
            ? ` · CAPA ${result.plan.maxCapa}% 이하`
            : ""}
        </p>
        <p>{result.formula}</p>
        <p>{result.source}</p>
        {result.truncated && (
          <p className="text-amber-700">
            전체 {result.totalRows}행 중 상위 {result.rows.length}행 표시 ·
            엑셀에도 표시된 결과만 포함됩니다.
          </p>
        )}
      </div>
    </div>
  );
}
export default function DashboardAnalysis({ week }: { week: string }) {
  const { request } = useDashboardDepartment();
  const [question, setQuestion] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [mode, setMode] = useState<"ai" | "guided" | null>(null);
  const controller = useRef<AbortController | null>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const requestId = useRef(0);
  useEffect(() => {
    const c = new AbortController();
    fetch(api("/config"), { ...request, signal: c.signal })
      .then((r) => {
        if (!r.ok) throw new Error();
        return r.json();
      })
      .then((v) => setMode(v.mode))
      .catch(() => {});
    return () => c.abort();
  }, []);
  useEffect(() => {
    requestId.current++;
    controller.current?.abort();
    controller.current = null;
    setMessages([]);
    setError("");
    setQuestion("");
    setPending(false);
    return () => {
      requestId.current++;
      controller.current?.abort();
    };
  }, [week]);
  async function submit(text: string) {
    if (!text.trim() || controller.current) return;
    const id = ++requestId.current;
    const c = new AbortController();
    controller.current = c;
    setPending(true);
    setError("");
    const timeout = setTimeout(() => c.abort(), 45000);
    try {
      const response = await fetch(api(""), {
        method: "POST",
        headers: { ...request.headers, "Content-Type": "application/json" },
        signal: c.signal,
        body: JSON.stringify({
          question: text.trim(),
          week,
          previous: messages.at(-1)?.result.plan,
        }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "분석에 실패했습니다.");
      if (id !== requestId.current) return;
      setMessages((m) => [
        ...m.slice(-7),
        { question: text.trim(), result: body },
      ]);
      setMode(body.mode);
      setQuestion("");
    } catch (err) {
      if (id === requestId.current)
        setError(
          c.signal.aborted
            ? "분석 시간이 초과되었습니다. 다시 시도해 주세요."
            : err instanceof Error
              ? err.message
              : "분석에 실패했습니다.",
        );
    } finally {
      clearTimeout(timeout);
      if (id === requestId.current) {
        controller.current = null;
        setPending(false);
      }
    }
  }
  function clear() {
    requestId.current++;
    controller.current?.abort();
    controller.current = null;
    setPending(false);
    setMessages([]);
    setQuestion("");
    setError("");
    input.current?.focus();
  }
  return (
    <section
      aria-labelledby="analysis-heading"
      className="mt-5 mb-6 rounded-xl border border-violet-200/80 bg-card shadow-sm overflow-hidden"
    >
      <div className="p-4 sm:p-6 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="rounded-lg bg-violet-50 text-violet-600 p-2">
              <Sparkles size={18} />
            </span>
            <h2
              id="analysis-heading"
              className="text-sm sm:text-base font-semibold"
            >
              데이터에 바로 물어보세요
            </h2>
            <span className="hidden sm:inline text-[10px] bg-violet-50 text-violet-600 rounded px-1.5 py-1">
              {mode === "ai"
                ? "AI 분석"
                : mode === "guided"
                  ? "빠른 분석"
                  : "데이터 분석"}
            </span>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={clear}
            className="text-xs text-muted-foreground gap-1"
          >
            <RotateCcw size={12} />새 대화
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          조회하고, 비교하고, 계산하세요. 선택한 주차의 구축현황과 CAPA 데이터를
          함께 분석합니다.
        </p>
        <p className="text-[11px] text-muted-foreground">
          ● {week} · 구축현황 · 표준공수 · 투입공수 · CAPA
        </p>
        {messages.length > 0 && (
          <div
            className="max-h-[620px] overflow-y-auto space-y-5 pr-1"
            aria-live="polite"
          >
            {messages.map((m, i) => (
              <article key={i} className="border-t pt-4 space-y-4">
                <p className="text-xs bg-violet-50/60 text-violet-900 rounded-lg px-3 py-2 whitespace-pre-wrap">
                  {m.question}
                </p>
                <ResultView result={m.result} />
              </article>
            ))}
          </div>
        )}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submit(question);
          }}
          className="rounded-lg border bg-background focus-within:ring-2 focus-within:ring-violet-100 focus-within:border-violet-300"
        >
          <label htmlFor="analysis-prompt" className="sr-only">
            분석 질문
          </label>
          <textarea
            id="analysis-prompt"
            ref={input}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            maxLength={1500}
            rows={2}
            placeholder={
              messages.length
                ? "결과에 이어서 질문해 보세요. 예: 방금 결과에서 부산만 보여줘"
                : "예: 계약공수보다 투입공수가 많은 프로젝트를 초과율 순으로 보여줘"
            }
            className="w-full resize-y min-h-20 bg-transparent text-sm px-4 pt-3 outline-none placeholder:text-muted-foreground/60"
            onKeyDown={(e) => {
              if (
                e.key === "Enter" &&
                !e.shiftKey &&
                !e.nativeEvent.isComposing
              ) {
                e.preventDefault();
                void submit(question);
              }
            }}
          />
          <div className="flex justify-between items-center px-3 pb-3 gap-2">
            <span className="text-[10px] text-muted-foreground">
              Enter로 분석 · Shift + Enter로 줄바꿈
            </span>
            <Button
              type="submit"
              size="sm"
              disabled={pending || !question.trim()}
              className="gap-3 bg-violet-600 hover:bg-violet-700 text-white"
            >
              {pending ? (
                <>
                  <Loader2 size={14} className="animate-spin" />
                  분석 중…
                </>
              ) : (
                <>
                  분석하기
                  <ArrowUp size={14} />
                </>
              )}
            </Button>
          </div>
        </form>
        {error && (
          <p role="alert" className="text-xs text-destructive leading-relaxed">
            {error}
          </p>
        )}
        <div className="flex flex-wrap gap-2 items-center">
          <span className="text-[10px] text-muted-foreground mr-1">
            추천 질문
          </span>
          {suggestions.map((q) => (
            <button
              type="button"
              key={q}
              disabled={pending}
              onClick={() => void submit(q)}
              className="text-[11px] rounded-md border px-2.5 py-1.5 text-muted-foreground hover:bg-violet-50 hover:text-violet-700 disabled:opacity-50"
            >
              {q} ↗
            </button>
          ))}
        </div>
      </div>
      <div className="px-4 sm:px-6 py-2.5 border-t bg-muted/20 text-[10px] text-muted-foreground">
        {mode === "guided"
          ? "빠른 분석 모드 · 구축현황·CAPA 추천 질문과 담당자·지역·상태 조건을 지원합니다."
          : "선택 주차의 데이터 조회와 집계를 지원합니다."}{" "}
        원본 데이터는 변경하지 않습니다. 화면의 검색·필터와 분석 조건은 별도로
        적용됩니다.
      </div>
    </section>
  );
}
