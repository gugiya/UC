import { useDashboardDepartment } from "@/lib/dashboardDepartment";
import { useUcAccess } from "@/lib/UcAccess";
import {
  Fragment,
  useEffect,
  useMemo,
  useState,
} from "react";
import { Link } from "wouter";
import {
  getGetDashboardSummaryQueryKey,
  useGetDashboardSummary,
} from "@workspace/api-client-react";
import UcSectionTabs from "./components/UcSectionTabs";
import FloatingPanel from "./components/FloatingPanel";
import {
  CalendarDays,
  Calculator,
  ChevronDown,
  ChevronUp,
  Database,
  Download,
  FileSpreadsheet,
  Loader2,
  Lock,
  MapPin,
  RefreshCw,
  Trash2,
  Unlock,
  Users,
  ListChecks,
  BarChart3,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DISTANCES,
  DeltaText,
  DistanceCompositionCard,
  DistancePills,
  MemberDistanceCard,
  MemberSummaryTable,
  PersonVisitListCard,
  PersonWeeklyDistanceCard,
  SummaryReportCard,
  capaStatus,
  countDistances,
  distanceWeights,
  sumDistances,
  topCategory,
  totalTrips,
  type DistanceCounts,
  type MemberRow,
  type ReportLine,
} from "./components/CapaInsights";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

interface CapaLeave {
  id: number;
  person: string;
  leaveDate: string;
  leaveDays: string;
  createdAt: string;
  updatedAt: string;
}

interface CapaDetail {
  id: number;
  sourceRow: number;
  workDate: string | null;
  customer: string;
  projectCode: string | null;
  constructionType: string | null;
  inputType: string | null;
  module: string | null;
  workDetail: string | null;
  effortMd: string | null;
  category: string;
  autoCategory: string;
  manualCategory: string | null;
  distance: string;
  weight: number;
}

interface CapaPerson {
  name: string;
  customerCount: number;
  leaveDays: number;
  isClosed: boolean;
  closedAt: string | null;
  hasGcmsChanges: boolean;
  gcmsChangeCount: number;
  gcmsAddedCount: number;
  gcmsRemovedCount: number;
  calculationVersion: {
    id: number;
    version: number;
  };
  standardEffort: number;
  registeredEffort: number;
  weightedEffort: number;
  capa: number | null;
  unmatchedDistanceCount: number;
  categories: Record<string, number>;
  details: CapaDetail[];
}

interface TeamBenchmark {
  available: boolean;
  memberCount?: number;
  averageCapa?: number;
  averageRegistered?: number;
  averageWeighted?: number;
  averageTrips?: number;
  rank?: number | null;
}

interface CapaTrendPoint {
  week: string;
  averageCapa: number;
  /** 일반 사용자: 팀 1인 평균 방문 건수(서버 집계) */
  teamTripsAverage: number | undefined;
  persons: Array<{
    name: string;
    leaveDays: number;
    standardEffort: number;
    registeredEffort: number;
    weightedEffort: number;
    capa: number;
    distance: DistanceCounts;
  }>;
}

interface CapaSyncStatus {
  isSyncing: boolean;
  startedAt: string | null;
  lastSyncedAt: string | null;
  error: string | null;
}

interface CapaResponse {
  batch: {
    id: number;
    fileName: string;
    rowCount: number;
    dateFrom: string | null;
    dateTo: string | null;
    importedAt: string;
  } | null;
  week: string;
  businessDays: number;
  isClosed: boolean;
  closedAt: string | null;
  availableWeeks: string[];
  queryMode: "week" | "date";
  dateFrom: string | null;
  dateTo: string | null;
  persons: CapaPerson[];
  error?: string;
}

const CATEGORIES = [
  "방문단독",
  "추가",
  "FoEX",
  "영업지원",
  "AS방문 구축동행",
  "마이그",
  "원격지원",
  "커스텀",
  "제외",
] as const;

function categoryDisplayName(
  category: string,
): string {
  return category ===
    "AS방문 구축동행"
    ? "AS방문/구축동행"
    : category;
}

function capaColor(value: number) {
  if (value >= 100) {
    return "bg-red-100 text-red-700";
  }

  if (value >= 80) {
    return "bg-amber-100 text-amber-700";
  }

  return "bg-emerald-100 text-emerald-700";
}

function formatWeekLabel(
  week: string,
): string {
  const match = week.match(
    /^(\d{4})\.(\d{2})\.(\d{2})~(?:(\d{4})\.)?(\d{2})\.(\d{2})$/,
  );

  if (!match) {
    return week;
  }

  const [
    ,
    startYear,
    startMonth,
    startDay,
    endYear,
    endMonth,
    endDay,
  ] = match;

  return (
    `${startYear}.${startMonth}.${startDay}` +
    ` ~ ${endYear ?? startYear}.${endMonth}.${endDay}`
  );
}

function weekDateRange(
  week: string,
): {
  dateFrom: string;
  dateTo: string;
} | null {
  const match = week.match(
    /^(\d{4})\.(\d{2})\.(\d{2})~(?:(\d{4})\.)?(\d{2})\.(\d{2})$/,
  );

  if (!match) {
    return null;
  }

  const [
    ,
    startYear,
    startMonth,
    startDay,
    explicitEndYear,
    endMonth,
    endDay,
  ] = match;

  let endYear =
    explicitEndYear ?? startYear;

  if (
    !explicitEndYear &&
    Number(endMonth) <
      Number(startMonth)
  ) {
    endYear = String(
      Number(startYear) + 1,
    );
  }

  return {
    dateFrom:
      `${startYear}-${startMonth}-${startDay}`,
    dateTo:
      `${endYear}-${endMonth}-${endDay}`,
  };
}

function formatSyncTime(
  iso: string | null | undefined,
): string {
  if (!iso) {
    return "동기화 이력 없음";
  }

  const date = new Date(iso);

  if (Number.isNaN(date.getTime())) {
    return "동기화 이력 없음";
  }

  return date.toLocaleString(
    "ko-KR",
    {
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    },
  );
}

function distanceColor(distance: string) {
  if (distance === "장거리") {
    return "bg-red-100 text-red-700";
  }

  if (distance === "중거리") {
    return "bg-amber-100 text-amber-700";
  }

  if (distance === "단거리") {
    return "bg-emerald-100 text-emerald-700";
  }

  return "bg-slate-100 text-slate-600";
}

export default function Capa() {
  const access = useUcAccess();
  const initialQuery = new URLSearchParams(window.location.search);
  const initialFrom = initialQuery.get("dateFrom") ?? "";
  const initialTo = initialQuery.get("dateTo") ?? "";
  const initialMode: "week" | "date" | "month" =
    ["date","month"].includes(initialQuery.get("mode") ?? "") && /^\d{4}-\d{2}-\d{2}$/.test(initialFrom) && /^\d{4}-\d{2}-\d{2}$/.test(initialTo) && initialFrom <= initialTo
      ? initialQuery.get("mode") as "date" | "month" : "week";
  const { department, request: departmentRequest } = useDashboardDepartment();
  const departmentQuery = department ? `?department=${encodeURIComponent(department)}` : "";

  const fetchCapa = (input: string, options: RequestInit = {}) => {
    const headers = new Headers(departmentRequest.headers);
    new Headers(options.headers).forEach((value,key) => headers.set(key,value));
    return fetch(input, { ...options, headers, credentials: "same-origin" });
  };
  const readOnly = access?.role !== "admin";
  const [data, setData] =
    useState<CapaResponse | null>(null);

  const [loading, setLoading] =
    useState(true);

  const [error, setError] =
    useState("");

  const [syncStatus, setSyncStatus] =
    useState<CapaSyncStatus | null>(
      null,
    );

  const [businessDays, setBusinessDays] =
    useState(5);

  const [
    businessDaysUnlocked,
    setBusinessDaysUnlocked,
  ] = useState(false);

  const [
    businessDaysPassword,
    setBusinessDaysPassword,
  ] = useState("");

  const [selectedWeek, setSelectedWeek] =
    useState(
      () =>
        new URLSearchParams(
          window.location.search,
        ).get("week") ?? "",
    );

  const [queryMode, setQueryMode] =
    useState<
      "week" | "date" | "month"
    >(initialMode);

  const [selectedMonth, setSelectedMonth] =
    useState(
      initialMode === "month" ? initialFrom.slice(0,7) : new Date()
        .toISOString()
        .slice(0, 7),
    );

  const [dateFrom, setDateFrom] =
    useState(initialMode === "week" ? "" : initialFrom);

  const [dateTo, setDateTo] =
    useState(initialMode === "week" ? "" : initialTo);

  const [leaveDays, setLeaveDays] =
    useState<Record<string, number>>({});

  const [leaveDialogOpen, setLeaveDialogOpen] =
    useState(false);

  const [leaveDialogPerson, setLeaveDialogPerson] =
    useState("");

  const [personLeaves, setPersonLeaves] =
    useState<CapaLeave[]>([]);

  const [leaveDate, setLeaveDate] =
    useState("");

  const [leaveEndDate, setLeaveEndDate] = useState("");

  const [leaveAmount, setLeaveAmount] =
    useState("1");

  const [leaveLoading, setLeaveLoading] =
    useState(false);

  const [leavePassword, setLeavePassword] =
    useState("");

  const [selectedPerson, setSelectedPerson] =
    useState<string | null>(null);

  const [activeTab, setActiveTab] =
    useState<"people" | "dashboard">(
      "people",
    );

  const [
    selectedDashboardCategory,
    setSelectedDashboardCategory,
  ] = useState<string | null>(null);

  const [
    selectedDashboardPerson,
    setSelectedDashboardPerson,
  ] = useState("all");

  const [trendData, setTrendData] =
    useState<CapaTrendPoint[]>([]);

  const [trendLoading, setTrendLoading] =
    useState(false);

  // 본인 데이터만 보는 일반 사용자는 팀 비교값을 서버 집계(평균·인원·순위)로 받아온다.
  const isSelfOnly = access?.role === "user";

  const [teamBenchmark, setTeamBenchmark] =
    useState<TeamBenchmark | null>(null);

  // 구축현황 탭 배지: 같은 주차·부서의 진행 건수
  const { data: buildSummary } = useGetDashboardSummary(
    { week: selectedWeek },
    {
      request: departmentRequest,
      query: {
        enabled: !!selectedWeek,
        queryKey: [
          ...getGetDashboardSummaryQueryKey({ week: selectedWeek }),
          departmentRequest.headers ?? {},
        ],
        retry: false,
      },
    },
  );
  async function loadSummary(
    week = "",
    range?: {
      dateFrom: string;
      dateTo: string;
    },
    displayMode?:
      | "week"
      | "date"
      | "month",
  ) {
    setLoading(true);
    setError("");

    try {
      const params =
        new URLSearchParams();

      if (week) {
        params.set("week", week);
      }

      if (range) {
        params.set(
          "dateFrom",
          range.dateFrom,
        );
        params.set(
          "dateTo",
          range.dateTo,
        );
      }

      const query =
        params.size > 0
          ? `?${params.toString()}`
          : "";

      const response = await fetchCapa(
        `/api/capa/summary${query}`,
      );

      const result =
        (await response.json()) as CapaResponse;

      if (!response.ok) {
        throw new Error(
          result.error ??
            "CAPA 자료를 불러오지 못했습니다.",
        );
      }

      setData(result);
      setSelectedWeek(result.week);
      setQueryMode(
        displayMode ??
          result.queryMode,
      );
      setDateFrom(result.dateFrom ?? "");
      setDateTo(result.dateTo ?? "");
      setBusinessDays(
        result.businessDays,
      );
      setLeaveDays(
        Object.fromEntries(
          result.persons.map(
            (person) => [
              person.name,
              person.leaveDays,
            ],
          ),
        ),
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "CAPA 자료를 불러오지 못했습니다.",
      );
    } finally {
      setLoading(false);
    }
  }

  async function reloadSummary() {
    const range =
      (
        queryMode === "date" ||
        queryMode === "month"
      ) &&
      dateFrom &&
      dateTo
        ? {
            dateFrom,
            dateTo,
          }
        : undefined;

    await loadSummary(
      data?.week ?? selectedWeek,
      range,
      queryMode,
    );
  }

  useEffect(() => {
    void loadSummary(selectedWeek, initialMode === "week" ? undefined : { dateFrom: initialFrom, dateTo: initialTo }, initialMode);
  }, []);

  useEffect(() => {
    let active = true;

    async function loadSyncStatus() {
      try {
        const response = await fetchCapa(
          "/api/capa/sync-status",
        );

        if (!response.ok) {
          return;
        }

        const result =
          (await response.json()) as
            CapaSyncStatus;

        if (active) {
          setSyncStatus(result);
        }
      } catch {
        // 일시적인 상태 조회 실패는
        // CAPA 화면 이용을 막지 않습니다.
      }
    }

    void loadSyncStatus();

    const timer = window.setInterval(
      () => {
        void loadSyncStatus();
      },
      5000,
    );

    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    if (
      !data ||
      (
        activeTab !== "dashboard" &&
        queryMode !== "month"
      )
    ) {
      return;
    }

    let active = true;

    const currentData = data;

    function formatIsoDate(
      date: Date,
    ): string {
      return [
        date.getFullYear(),
        String(
          date.getMonth() + 1,
        ).padStart(2, "0"),
        String(
          date.getDate(),
        ).padStart(2, "0"),
      ].join("-");
    }

    function addDays(
      iso: string,
      days: number,
    ): string {
      const date = new Date(
        `${iso}T00:00:00`,
      );

      date.setDate(
        date.getDate() + days,
      );

      return formatIsoDate(date);
    }

    function rangeLabel(
      from: string,
      to: string,
    ): string {
      return (
        from.replaceAll("-", ".") +
        "~" +
        to
          .slice(5)
          .replaceAll("-", ".")
      );
    }

    function makeDateRanges(
      from: string,
      to: string,
    ) {
      const ranges: Array<{
        label: string;
        dateFrom: string;
        dateTo: string;
      }> = [];

      let current = from;

      while (current <= to) {
        const currentDate =
          new Date(
            `${current}T00:00:00`,
          );

        const day =
          currentDate.getDay();

        if (day === 6) {
          current =
            addDays(current, 2);
          continue;
        }

        if (day === 0) {
          current =
            addDays(current, 1);
          continue;
        }

        const daysToFriday =
          5 - day;

        const friday =
          addDays(
            current,
            daysToFriday,
          );

        const rangeTo =
          friday < to
            ? friday
            : to;

        ranges.push({
          label:
            rangeLabel(
              current,
              rangeTo,
            ),
          dateFrom: current,
          dateTo: rangeTo,
        });

        current =
          addDays(rangeTo, 1);
      }

      return ranges;
    }

    async function loadTrend() {
      setTrendLoading(true);

      try {
        const trendRequests:
          Array<{
            label: string;
            query: string;
          }> = [];

        if (queryMode === "week") {
          const weekIndex =
            currentData.availableWeeks.indexOf(
              selectedWeek,
            );

          const weeks =
            (
              weekIndex >= 0
                ? currentData.availableWeeks.slice(
                    weekIndex,
                    weekIndex + 5,
                  )
                : [selectedWeek]
            )
              .filter(Boolean)
              .reverse();

          for (const week of weeks) {
            const params =
              new URLSearchParams({
                week,
              });

            trendRequests.push({
              label: week,
              query:
                params.toString(),
            });
          }
        } else if (
          dateFrom &&
          dateTo
        ) {
          const ranges =
            makeDateRanges(
              dateFrom,
              dateTo,
            );

          for (const range of ranges) {
            const matchingWeek =
              currentData.availableWeeks.find(
                (week) =>
                  week ===
                  range.label,
              );

            const params =
              matchingWeek
                ? new URLSearchParams({
                    week:
                      matchingWeek,
                  })
                : new URLSearchParams({
                    dateFrom:
                      range.dateFrom,
                    dateTo:
                      range.dateTo,
                  });

            trendRequests.push({
              label: range.label,
              query:
                params.toString(),
            });
          }
        }

        const results =
          await Promise.all(
            trendRequests.map(
              async (request) => {
                const response =
                  await fetchCapa(
                    `/api/capa/summary?${request.query}`,
                  );

                if (!response.ok) {
                  return null;
                }

                const summary =
                  (await response.json()) as
                    CapaResponse;

                const summaryPersons =
                  summary.persons.map(
                    (person) => ({
                      name:
                        person.name,
                      leaveDays:
                        person.leaveDays,
                      standardEffort:
                        person.standardEffort,
                      registeredEffort:
                        person.registeredEffort,
                      weightedEffort:
                        person.weightedEffort,
                      capa:
                        person.capa ??
                        0,
                      distance:
                        countDistances(
                          person.details,
                        ),
                    }),
                  );

                if (
                  !summary.batch ||
                  summaryPersons.length ===
                    0 ||
                  summary.businessDays <=
                    0
                ) {
                  return null;
                }

                const average =
                  summaryPersons.reduce(
                    (sum, person) =>
                      sum +
                      person.capa,
                    0,
                  ) /
                  summaryPersons.length;

                let teamAverageCapa = average;
                let teamTripsAverage: number | undefined;

                if (isSelfOnly) {
                  const benchmarkResponse =
                    await fetchCapa(
                      `/api/capa/team-benchmark?${request.query}`,
                    );

                  if (benchmarkResponse.ok) {
                    const benchmark =
                      (await benchmarkResponse.json()) as TeamBenchmark;

                    if (benchmark.available) {
                      teamAverageCapa =
                        benchmark.averageCapa ?? average;
                      teamTripsAverage =
                        benchmark.averageTrips;
                    }
                  }
                }

                return {
                  week:
                    request.label,
                  averageCapa:
                    teamAverageCapa,
                  teamTripsAverage,
                  persons:
                    summaryPersons,
                };
              },
            ),
          );

        if (active) {
          setTrendData(
            results.filter(
              (
                item,
              ): item is CapaTrendPoint =>
                item !== null,
            ),
          );
        }
      } catch {
        if (active) {
          setTrendData([]);
        }
      } finally {
        if (active) {
          setTrendLoading(false);
        }
      }
    }

    void loadTrend();

    return () => {
      active = false;
    };
  }, [
    activeTab,
    data,
    queryMode,
    selectedWeek,
    dateFrom,
    dateTo,
  ]);

  useEffect(() => {
    if (!isSelfOnly || !data) {
      setTeamBenchmark(null);
      return;
    }

    let active = true;
    const params = new URLSearchParams();

    if (data.queryMode === "date" && data.dateFrom && data.dateTo) {
      params.set("dateFrom", data.dateFrom);
      params.set("dateTo", data.dateTo);
    } else if (data.week) {
      params.set("week", data.week);
    }

    void (async () => {
      try {
        const response = await fetchCapa(
          `/api/capa/team-benchmark?${params.toString()}`,
        );
        const result = response.ok
          ? ((await response.json()) as TeamBenchmark)
          : null;
        if (active) {
          setTeamBenchmark(result?.available ? result : null);
        }
      } catch {
        if (active) setTeamBenchmark(null);
      }
    })();

    return () => {
      active = false;
    };
  }, [isSelfOnly, data]);

  // 일반 사용자는 본인 1명만 보이므로 분석 대시보드를 개인 보기로 시작한다.
  useEffect(() => {
    if (
      isSelfOnly &&
      selectedDashboardPerson === "all" &&
      data?.persons.length === 1
    ) {
      setSelectedDashboardPerson(
        data.persons[0].name,
      );
    }
  }, [isSelfOnly, data, selectedDashboardPerson]);

  async function unlockBusinessDays() {
    if (readOnly) return;
    if (
      queryMode !== "week" ||
      data?.isClosed === true
    ) {
      return;
    }

    if (businessDaysUnlocked) {
      return;
    }

    const password =
      window.prompt(
        "영업일을 수정하려면 관리 암호를 입력해 주세요.",
      );

    if (password === null) {
      return;
    }

    if (!password) {
      setError(
        "관리 암호를 입력해 주세요.",
      );
      return;
    }

    setError("");

    try {
      const response = await fetchCapa(
        "/api/capa/calculation-auth/verify",
        {
          method: "POST",
          headers: {
            "x-capa-calculation-password":
              password,
          },
        },
      );

      const result =
        await response.json();

      if (!response.ok) {
        throw new Error(
          result.error ??
            "관리 암호를 확인하지 못했습니다.",
        );
      }

      setBusinessDaysPassword(
        password,
      );
      setBusinessDaysUnlocked(
        true,
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "관리 암호를 확인하지 못했습니다.",
      );
    }
  }

  async function savePeriod() {
    if (readOnly) return;
    if (
      !data?.week ||
      !businessDaysUnlocked ||
      !businessDaysPassword
    ) {
      return;
    }

    const response = await fetchCapa(
      "/api/capa/settings/period",
      {
        method: "PUT",
        headers: {
          "content-type":
            "application/json",
          "x-capa-calculation-password":
            businessDaysPassword,
        },
        body: JSON.stringify({
          week: data.week,
          businessDays,
        }),
      },
    );

    if (!response.ok) {
      const result =
        await response.json();

      setError(
        result.error ??
          "영업일을 저장하지 못했습니다.",
      );

      return;
    }

    await reloadSummary();
  }

  function currentLeaveRange(): {
    dateFrom: string;
    dateTo: string;
  } | null {
    if (dateFrom && dateTo) {
      return {
        dateFrom,
        dateTo,
      };
    }

    return weekDateRange(
      data?.week ?? selectedWeek,
    );
  }

  async function loadPersonLeaves(
    person: string,
  ) {
    const range =
      currentLeaveRange();

    if (!range) {
      setError(
        "연차 조회기간을 확인하지 못했습니다.",
      );
      return;
    }

    setLeaveLoading(true);

    try {
      const params =
        new URLSearchParams({
          person,
          dateFrom:
            range.dateFrom,
          dateTo:
            range.dateTo,
        });

      const response = await fetchCapa(
        `/api/capa/settings/leaves?${params.toString()}`,
      );

      const result =
        await response.json();

      if (!response.ok) {
        throw new Error(
          result.error ??
            "연차 내역을 불러오지 못했습니다.",
        );
      }

      setPersonLeaves(
        result as CapaLeave[],
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "연차 내역을 불러오지 못했습니다.",
      );
    } finally {
      setLeaveLoading(false);
    }
  }

  async function openLeaveDialog(
    person: CapaPerson,
  ) {
    const range =
      currentLeaveRange();

    if (!range) {
      setError(
        "연차 입력기간을 확인하지 못했습니다.",
      );
      return;
    }

    setLeaveDialogPerson(
      person.name,
    );
    setLeaveDate(
      range.dateFrom,
    );
    setLeaveEndDate(range.dateFrom);
    setLeaveAmount("1");
    setLeavePassword(
      businessDaysPassword,
    );
    setPersonLeaves([]);
    setLeaveDialogOpen(true);

    await loadPersonLeaves(
      person.name,
    );
  }

  async function saveDatedLeave() {
    if (readOnly) return;
    const range =
      currentLeaveRange();

    if (
      !leaveDialogPerson ||
      !range ||
      !leaveDate ||
      !leaveEndDate ||
      !leavePassword
    ) {
      setError(
        "연차 시작일, 종료일과 관리 암호를 입력해 주세요.",
      );
      return;
    }

    if (
      leaveDate < range.dateFrom ||
      leaveEndDate > range.dateTo ||
      leaveDate > leaveEndDate
    ) {
      setError(
        "현재 조회기간 안에서 시작일과 종료일을 순서대로 선택해 주세요.",
      );
      return;
    }

    setLeaveLoading(true);
    setError("");

    try {
      const response = await fetchCapa(
        "/api/capa/settings/leaves",
        {
          method: "PUT",
          headers: {
            "content-type":
              "application/json",
            "x-capa-calculation-password":
              leavePassword,
          },
          body: JSON.stringify({
            person:
              leaveDialogPerson,
            dateFrom: leaveDate,
            dateTo: leaveEndDate,
            leaveDays:
              Number(leaveAmount),
          }),
        },
      );

      const result =
        await response.json();

      if (!response.ok) {
        throw new Error(
          result.error ??
            "연차 내역을 저장하지 못했습니다.",
        );
      }

      await loadPersonLeaves(
        leaveDialogPerson,
      );
      await reloadSummary();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "연차 내역을 저장하지 못했습니다.",
      );
    } finally {
      setLeaveLoading(false);
    }
  }

  async function deleteDatedLeave(
    id: number,
  ) {
    if (!leavePassword) {
      setError(
        "관리 암호를 입력해 주세요.",
      );
      return;
    }

    if (
      !window.confirm(
        "이 연차 내역을 삭제하시겠습니까?",
      )
    ) {
      return;
    }

    setLeaveLoading(true);
    setError("");

    try {
      const response = await fetchCapa(
        `/api/capa/settings/leaves/${id}`,
        {
          method: "DELETE",
          headers: {
            "x-capa-calculation-password":
              leavePassword,
          },
        },
      );

      const result =
        await response.json();

      if (!response.ok) {
        throw new Error(
          result.error ??
            "연차 내역을 삭제하지 못했습니다.",
        );
      }

      await loadPersonLeaves(
        leaveDialogPerson,
      );
      await reloadSummary();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "연차 내역을 삭제하지 못했습니다.",
      );
    } finally {
      setLeaveLoading(false);
    }
  }

  async function saveCategory(
    entryId: number,
    category: string,
  ) {
    const response = await fetchCapa(
      `/api/capa/entries/${entryId}/category`,
      {
        method: "PATCH",
        headers: {
          "content-type":
            "application/json",
        },
        body: JSON.stringify({
          week: data?.week,
          category,
        }),
      },
    );

    if (!response.ok) {
      const result =
        await response.json();

      setError(
        result.error ??
          "분류를 저장하지 못했습니다.",
      );

      return;
    }

    await reloadSummary();
  }

  async function changeCloseStatus(
    person: CapaPerson,
  ) {
    if (!data?.week) {
      return;
    }

    const nextClosed =
      !person.isClosed;

    const message = nextClosed
      ? `${person.name} 담당자의 CAPA를 마감하시겠습니까?`
      : `${person.name} 담당자의 마감을 해제하시겠습니까?`;

    if (!window.confirm(message)) {
      return;
    }

    setError("");

    const response = await fetchCapa(
      "/api/capa/settings/person-close",
      {
        method: "PUT",
        headers: {
          "content-type":
            "application/json",
        },
        body: JSON.stringify({
          week: data.week,
          person: person.name,
          isClosed: nextClosed,
          batchId: data.batch?.id,
        }),
      },
    );

    if (!response.ok) {
      const result =
        await response.json();

      setError(
        result.error ??
          "마감 상태를 변경하지 못했습니다.",
      );

      return;
    }

    await reloadSummary();
  }


  const persons = useMemo(
    () =>
      (data?.persons ?? []).map(
        (person) => {
          const monthlyEntries =
            queryMode === "month"
              ? trendData
                  .flatMap(
                    (point) =>
                      point.persons,
                  )
                  .filter(
                    (item) =>
                      item.name ===
                      person.name,
                  )
              : [];

          const hasMonthlySummary =
            monthlyEntries.length > 0;

          const monthlyLeave =
            monthlyEntries.reduce(
              (sum, item) =>
                sum +
                item.leaveDays,
              0,
            );

          const monthlyStandard =
            monthlyEntries.reduce(
              (sum, item) =>
                sum +
                item.standardEffort,
              0,
            );

          const monthlyRegistered =
            monthlyEntries.reduce(
              (sum, item) =>
                sum +
                item.registeredEffort,
              0,
            );

          const monthlyWeighted =
            monthlyEntries.reduce(
              (sum, item) =>
                sum +
                item.weightedEffort,
              0,
            );

          const monthlyCapa =
            monthlyStandard > 0
              ? Math.round(
                  (
                    monthlyWeighted /
                    monthlyStandard
                  ) *
                    10000,
                ) / 100
              : 0;

          return {
            ...person,
            leave:
              hasMonthlySummary
                ? monthlyLeave
                : (
                    leaveDays[
                      person.name
                    ] ?? 0
                  ),
            standardEffort:
              hasMonthlySummary
                ? monthlyStandard
                : person.standardEffort,
            registeredEffort:
              hasMonthlySummary
                ? monthlyRegistered
                : person.registeredEffort,
            weightedEffort:
              hasMonthlySummary
                ? monthlyWeighted
                : person.weightedEffort,
            standard:
              hasMonthlySummary
                ? monthlyStandard
                : person.standardEffort,
            capa:
              hasMonthlySummary
                ? monthlyCapa
                : person.capa ?? 0,
          };
        },
      ),
    [
      data,
      leaveDays,
      queryMode,
      trendData,
    ],
  );

  const totalRegistered =
    persons.reduce(
      (sum, person) =>
        sum + person.registeredEffort,
      0,
    );

  const totalWeighted =
    persons.reduce(
      (sum, person) =>
        sum + person.weightedEffort,
      0,
    );

  const averageCapa =
    persons.length > 0
      ? persons.reduce(
          (sum, person) =>
            sum + person.capa,
          0,
        ) / persons.length
      : 0;

  const dashboardPersons =
    selectedDashboardPerson === "all"
      ? persons
      : persons.filter(
          (person) =>
            person.name ===
            selectedDashboardPerson,
        );

  const monthlyPersonMap =
    new Map<
      string,
      {
        name: string;
        standardEffort: number;
        registeredEffort: number;
        weightedEffort: number;
        capa: number;
      }
    >();

  if (queryMode === "month") {
    for (const point of trendData) {
      for (
        const person of point.persons
      ) {
        const current =
          monthlyPersonMap.get(
            person.name,
          ) ?? {
            name: person.name,
            standardEffort: 0,
            registeredEffort: 0,
            weightedEffort: 0,
            capa: 0,
          };

        current.standardEffort +=
          person.standardEffort;

        current.registeredEffort +=
          person.registeredEffort;

        current.weightedEffort +=
          person.weightedEffort;

        monthlyPersonMap.set(
          person.name,
          current,
        );
      }
    }
  }

  const monthlyPersons = [
    ...monthlyPersonMap.values(),
  ].map((person) => ({
    ...person,
    capa:
      person.standardEffort > 0
        ? (
            person.weightedEffort /
            person.standardEffort
          ) *
          100
        : 0,
  }));

  const filteredMonthlyPersons =
    selectedDashboardPerson === "all"
      ? monthlyPersons
      : monthlyPersons.filter(
          (person) =>
            person.name ===
            selectedDashboardPerson,
        );

  const dashboardMetricPersons =
    queryMode === "month" &&
    filteredMonthlyPersons.length > 0
      ? filteredMonthlyPersons
      : dashboardPersons;

  const dashboardRegistered =
    dashboardMetricPersons.reduce(
      (sum, person) =>
        sum +
        person.registeredEffort,
      0,
    );

  const dashboardWeighted =
    dashboardMetricPersons.reduce(
      (sum, person) =>
        sum +
        person.weightedEffort,
      0,
    );

  const dashboardAverageCapa =
    dashboardMetricPersons.length > 0
      ? dashboardMetricPersons.reduce(
          (sum, person) =>
            sum + person.capa,
          0,
        ) /
        dashboardMetricPersons.length
      : 0;

  const dashboardCategories =
    CATEGORIES.map((category) => ({
      category,
      label:
        categoryDisplayName(category),
      effort:
        dashboardPersons.reduce(
          (sum, person) =>
            sum +
            Number(
              person.categories[
                category
              ] ?? 0,
            ),
          0,
        ),
    })).sort(
      (left, right) =>
        right.effort - left.effort,
    );

  const selectedCategorySummary =
    selectedDashboardCategory
      ? dashboardCategories.find(
          (item) =>
            item.category ===
            selectedDashboardCategory,
        )
      : null;

  const selectedCategoryPersons =
    selectedDashboardCategory
      ? dashboardPersons
          .map((person) => ({
            name: person.name,
            effort: Number(
              person.categories[
                selectedDashboardCategory
              ] ?? 0,
            ),
          }))
          .filter(
            (item) =>
              item.effort > 0,
          )
          .sort(
            (left, right) =>
              right.effort -
              left.effort,
          )
      : [];

  const selectedCategoryDetails =
    selectedDashboardCategory
      ? dashboardPersons
          .flatMap((person) =>
            person.details
              .filter(
                (detail) =>
                  detail.category ===
                  selectedDashboardCategory,
              )
              .map((detail) => ({
                ...detail,
                personName:
                  person.name,
              })),
          )
          .sort((left, right) =>
            String(
              right.workDate ?? "",
            ).localeCompare(
              String(
                left.workDate ?? "",
              ),
            ),
          )
      : [];

  const maximumCategoryEffort =
    Math.max(
      1,
      ...dashboardCategories.map(
        (item) => item.effort,
      ),
    );

  const maximumPersonEffort =
    Math.max(
      1,
      ...selectedCategoryPersons.map(
        (item) => item.effort,
      ),
    );

  const teamTrendValues =
    trendData.map(
      (point) =>
        point.averageCapa,
    );

  const trendPersonNames = [
    ...new Set(
      trendData.flatMap(
        (point) =>
          point.persons.map(
            (person) =>
              person.name,
          ),
      ),
    ),
  ].sort((left, right) =>
    left.localeCompare(
      right,
      "ko",
    ),
  );

  const visibleTrendPersonNames =
    selectedDashboardPerson === "all"
      ? trendPersonNames
      : trendPersonNames.filter(
          (name) =>
            name ===
            selectedDashboardPerson,
        );

  const personTrendSeries =
    visibleTrendPersonNames.map(
      (name) => ({
        name,
        values: trendData.map(
          (point) =>
            point.persons.find(
              (person) =>
                person.name === name,
            )?.capa ?? 0,
        ),
      }),
    );

  const allTrendValues = [
    ...teamTrendValues,
    ...personTrendSeries.flatMap(
      (series) =>
        series.values,
    ),
  ];

  const trendMaximum =
    Math.max(
      100,
      Math.ceil(
        Math.max(
          0,
          ...allTrendValues,
        ) / 25,
      ) * 25,
    );

  const trendTicks =
    Array.from(
      {
        length:
          trendMaximum / 25 + 1,
      },
      (_, index) =>
        index * 25,
    );

  function makeTrendPoints(
    values: number[],
  ): string {
    return values
      .map((value, index) => {
        const x =
          values.length <= 1
            ? 625
            : 90 +
              (
                index /
                (
                  values.length -
                  1
                )
              ) *
                1070;

        const y =
          250 -
          (
            value /
            trendMaximum
          ) *
            210;

        return `${x},${y}`;
      })
      .join(" ");
  }

  const teamTrendPoints =
    makeTrendPoints(
      teamTrendValues,
    );

  // ── 이동거리 · 요약 리포트 집계 ─────────────────────────
  const isPersonView =
    selectedDashboardPerson !== "all";

  const lastTrendPoint =
    trendData[trendData.length - 1];

  const previousTrendPoint =
    queryMode === "week" &&
    trendData.length >= 2 &&
    lastTrendPoint?.week === data?.week
      ? trendData[trendData.length - 2]
      : null;

  const periodLabel =
    queryMode === "week"
      ? (data?.week ?? selectedWeek)
      : `${dateFrom}~${dateTo}`;

  const memberRows: MemberRow[] =
    persons.map((person) => ({
      name: person.name,
      capa: person.capa,
      previousCapa:
        previousTrendPoint?.persons.find(
          (item) =>
            item.name === person.name,
        )?.capa ?? null,
      registeredEffort:
        person.registeredEffort,
      weightedEffort:
        person.weightedEffort,
      leave: person.leave,
      distance: countDistances(
        person.details,
      ),
      topCategory: topCategory(
        person.categories,
      ),
    }));

  const selectedMemberRow =
    isPersonView
      ? memberRows.find(
          (row) =>
            row.name ===
            selectedDashboardPerson,
        ) ?? null
      : null;

  const selectedPersonData =
    isPersonView
      ? persons.find(
          (person) =>
            person.name ===
            selectedDashboardPerson,
        ) ?? null
      : null;

  const dashboardDistance =
    sumDistances(
      (isPersonView
        ? memberRows.filter(
            (row) =>
              row.name ===
              selectedDashboardPerson,
          )
        : memberRows
      ).map((row) => row.distance),
    );

  function trendPointDistance(
    point: CapaTrendPoint,
  ): DistanceCounts {
    return sumDistances(
      point.persons
        .filter(
          (person) =>
            !isPersonView ||
            person.name ===
              selectedDashboardPerson,
        )
        .map(
          (person) =>
            person.distance,
        ),
    );
  }

  const previousDistance =
    previousTrendPoint
      ? trendPointDistance(
          previousTrendPoint,
        )
      : null;

  const trendDistanceLabels =
    trendData.map(trendPointDistance);

  const cumulativeDistance =
    sumDistances(trendDistanceLabels);

  const distanceWeightMap =
    distanceWeights(persons);

  const dashboardExtraEffort =
    dashboardWeighted -
    dashboardRegistered;

  const overloadedRows = memberRows
    .filter((row) => row.capa >= 100)
    .sort(
      (left, right) =>
        right.capa - left.capa,
    );

  const relaxedRows = memberRows
    .filter((row) => row.capa < 50)
    .sort(
      (left, right) =>
        left.capa - right.capa,
    );

  const rankedRows = [...memberRows].sort(
    (left, right) =>
      right.capa - left.capa,
  );

  // 팀 비교 기준값: 일반 사용자는 서버 팀 집계, 그 외는 조회된 팀원 데이터
  const teamAverageCapa =
    teamBenchmark?.averageCapa ?? averageCapa;

  const teamMemberCount =
    teamBenchmark?.memberCount ?? memberRows.length;

  const teamAverageRegistered =
    teamBenchmark?.averageRegistered ??
    (memberRows.length > 0
      ? totalRegistered / memberRows.length
      : 0);

  function teamRankOf(name: string): number {
    if (teamBenchmark?.rank) {
      return teamBenchmark.rank;
    }

    return (
      rankedRows.findIndex(
        (row) => row.name === name,
      ) + 1
    );
  }

  const totalCategoryEffort =
    dashboardCategories.reduce(
      (sum, item) =>
        item.category === "제외"
          ? sum
          : sum + item.effort,
      0,
    );

  const categoryLine =
    dashboardCategories
      .filter(
        (item) =>
          item.category !== "제외" &&
          item.effort > 0,
      )
      .slice(0, 3)
      .map(
        (item) =>
          `${item.label} ${item.effort.toFixed(1)} M/D(${
            totalCategoryEffort > 0
              ? (
                  (item.effort /
                    totalCategoryEffort) *
                  100
                ).toFixed(0)
              : 0
          }%)`,
      )
      .join(", ") || "등록된 업무 없음";

  const distanceLine = `장거리 ${dashboardDistance.long}건 · 중거리 ${dashboardDistance.medium}건 · 단거리 ${dashboardDistance.short}건`;

  const extraShare =
    dashboardWeighted > 0
      ? (dashboardExtraEffort /
          dashboardWeighted) *
        100
      : 0;

  const teamReportLines: ReportLine[] =
    [];

  const personReportLines: ReportLine[] =
    [];

  if (!isPersonView) {
    const previousAverage =
      previousTrendPoint?.averageCapa ??
      null;

    const averageDelta =
      previousAverage === null
        ? ""
        : ` — 전주(${previousAverage.toFixed(1)}%) 대비 ${
            dashboardAverageCapa -
              previousAverage >=
            0
              ? "▲"
              : "▼"
          } ${Math.abs(
            dashboardAverageCapa -
              previousAverage,
          ).toFixed(1)}%p`;

    const trendMax =
      teamTrendValues.length >= 3 &&
      lastTrendPoint &&
      lastTrendPoint.averageCapa >=
        Math.max(...teamTrendValues)
        ? `, 최근 ${teamTrendValues.length}주 중 최고치`
        : "";

    teamReportLines.push({
      icon: "C",
      tone: "blue",
      text: `팀 평균 CAPA ${dashboardAverageCapa.toFixed(1)}%${averageDelta}${trendMax}`,
      content: (
        <>
          팀 평균 CAPA{" "}
          <b>
            {dashboardAverageCapa.toFixed(1)}%
          </b>
          {averageDelta}
          {trendMax}
        </>
      ),
    });

    const overText =
      overloadedRows.length === 0
        ? "과부하(100%↑) 인원 없음"
        : `과부하(100%↑) ${overloadedRows.length}명: ${overloadedRows
            .map(
              (row) =>
                `${row.name} ${row.capa.toFixed(1)}%${
                  row.distance.long > 0
                    ? `(장거리 ${row.distance.long}건)`
                    : ""
                }`,
            )
            .join(", ")}`;

    teamReportLines.push({
      icon: "!",
      tone: "red",
      text: overText,
      content: <>{overText}</>,
    });

    const relaxedText =
      relaxedRows.length === 0
        ? "여유(50%↓) 인원 없음"
        : `여유(50%↓) ${relaxedRows.length}명: ${relaxedRows
            .map(
              (row) =>
                `${row.name}${
                  row.leave > 0
                    ? `(휴가 ${row.leave}일)`
                    : ""
                }`,
            )
            .join(", ")} — 업무 재배분 여지 확인`;

    teamReportLines.push({
      icon: "↓",
      tone: "slate",
      text: relaxedText,
      content: <>{relaxedText}</>,
    });

    const travelText = `이동: ${distanceLine} → 거리 가산 +${dashboardExtraEffort.toFixed(1)} M/D (환산공수의 ${extraShare.toFixed(0)}%)`;

    teamReportLines.push({
      icon: "⇢",
      tone: "amber",
      text: travelText,
      content: (
        <>
          이동:{" "}
          <b className="text-red-600">
            장거리{" "}
            {dashboardDistance.long}건
          </b>{" "}
          ·{" "}
          <b className="text-amber-600">
            중거리{" "}
            {dashboardDistance.medium}건
          </b>{" "}
          ·{" "}
          <b className="text-emerald-600">
            단거리{" "}
            {dashboardDistance.short}건
          </b>{" "}
          → 거리 가산{" "}
          <b>
            +
            {dashboardExtraEffort.toFixed(
              1,
            )}{" "}
            M/D
          </b>{" "}
          (환산공수의{" "}
          {extraShare.toFixed(0)}%)
        </>
      ),
    });

    teamReportLines.push({
      icon: "≡",
      tone: "violet",
      text: `업무유형: ${categoryLine}`,
      content: (
        <>업무유형: {categoryLine}</>
      ),
    });

    const longRows = memberRows
      .filter(
        (row) => row.distance.long > 0,
      )
      .sort(
        (left, right) =>
          right.distance.long -
          left.distance.long,
      );

    const longText =
      longRows.length === 0
        ? "조회기간 장거리 이동 없음"
        : `장거리 이동: ${longRows
            .slice(0, 4)
            .map(
              (row) =>
                `${row.name}(${row.distance.long})`,
            )
            .join(" · ")}${
            longRows.length === 1 ||
            (longRows[0].distance.long >=
              2 &&
              longRows[0].distance.long >
                (longRows[1]?.distance
                  .long ?? 0))
              ? ` — ${longRows[0].name}에 집중, 다음 배정 시 분산 검토`
              : ""
          }`;

    teamReportLines.push({
      icon: "✓",
      tone: "emerald",
      text: longText,
      content: <>{longText}</>,
    });
  } else if (selectedMemberRow) {
    const rank = teamRankOf(
      selectedMemberRow.name,
    );

    const capaText = `CAPA ${selectedMemberRow.capa.toFixed(1)}% — 팀 평균(${teamAverageCapa.toFixed(1)}%) 대비 ${
      selectedMemberRow.capa -
        teamAverageCapa >=
      0
        ? "+"
        : ""
    }${(
      selectedMemberRow.capa -
      teamAverageCapa
    ).toFixed(1)}%p, 팀 내 ${rank}위 / ${teamMemberCount}명 (${capaStatus(selectedMemberRow.capa).label})`;

    personReportLines.push({
      icon: "C",
      tone: "orange",
      text: capaText,
      content: <>{capaText}</>,
    });

    const series =
      personTrendSeries[0]?.values ?? [];

    if (series.length >= 2) {
      let streak = 0;
      for (
        let index = series.length - 1;
        index > 0 &&
        series[index] > series[index - 1];
        index -= 1
      ) {
        streak += 1;
      }

      const trendText = `최근 ${series.length}주 CAPA ${series[0].toFixed(1)}% → ${series[
        series.length - 1
      ].toFixed(1)}%${
        streak >= 2
          ? `, ${streak}주 연속 상승`
          : ""
      }`;

      personReportLines.push({
        icon: "↗",
        tone: "blue",
        text: trendText,
        content: <>{trendText}</>,
      });
    }

    const longVisits = (
      selectedPersonData?.details ?? []
    )
      .filter(
        (detail) =>
          detail.category !== "제외" &&
          detail.distance === "장거리",
      )
      .slice(0, 2)
      .map(
        (detail) =>
          `${detail.customer}${
            detail.workDate
              ? ` ${detail.workDate.slice(5).replace("-", ".")}`
              : ""
          }`,
      );

    const travelText = `이동: ${distanceLine}${
      longVisits.length > 0
        ? ` (장거리: ${longVisits.join(", ")})`
        : ""
    } → 거리 가산 +${dashboardExtraEffort.toFixed(1)} M/D`;

    personReportLines.push({
      icon: "⇢",
      tone: "amber",
      text: travelText,
      content: <>{travelText}</>,
    });

    personReportLines.push({
      icon: "≡",
      tone: "violet",
      text: `업무유형: ${categoryLine}`,
      content: (
        <>업무유형: {categoryLine}</>
      ),
    });
  }

  const personWeeklyPoints =
    isPersonView
      ? trendData.map((point) => ({
          week: point.week,
          mine: trendPointDistance(point),
          teamAverage:
            point.teamTripsAverage ??
            (point.persons.length > 0
              ? totalTrips(
                  sumDistances(
                    point.persons.map(
                      (person) =>
                        person.distance,
                    ),
                  ),
                ) / point.persons.length
              : 0),
        }))
      : [];

  function selectDashboardPerson(
    name: string,
  ) {
    setSelectedDashboardPerson(name);
    setSelectedDashboardCategory(null);
    window.scrollTo({
      top: 0,
      behavior: "smooth",
    });
  }

  const trendStyles = [
    {
      stroke: "stroke-red-500",
      fill: "fill-red-500",
      dot: "bg-red-500",
    },
    {
      stroke: "stroke-orange-500",
      fill: "fill-orange-500",
      dot: "bg-orange-500",
    },
    {
      stroke: "stroke-emerald-500",
      fill: "fill-emerald-500",
      dot: "bg-emerald-500",
    },
    {
      stroke: "stroke-violet-500",
      fill: "fill-violet-500",
      dot: "bg-violet-500",
    },
    {
      stroke: "stroke-cyan-500",
      fill: "fill-cyan-500",
      dot: "bg-cyan-500",
    },
    {
      stroke: "stroke-pink-500",
      fill: "fill-pink-500",
      dot: "bg-pink-500",
    },
    {
      stroke: "stroke-lime-600",
      fill: "fill-lime-600",
      dot: "bg-lime-600",
    },
    {
      stroke: "stroke-slate-500",
      fill: "fill-slate-500",
      dot: "bg-slate-500",
    },
  ];

  return (
    <div className="min-h-[100dvh] bg-background">
      <header className="sticky top-0 z-30 border-b bg-card/90 backdrop-blur-md">
        <div className="container mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-3 px-4 pb-3">
          <div className="w-full border-b border-border/60 pt-2">
            <UcSectionTabs
              active="capa"
              title={department || access?.department || "전체 부서"}
              week={data?.week ?? selectedWeek}
              department={department}
              buildBadge={buildSummary ? `진행 ${buildSummary.statusCounts["진행"] || 0}` : null}
              capaBadge={persons.length > 0 ? `${isSelfOnly ? "내 CAPA" : "평균"} ${averageCapa.toFixed(1)}%` : null}
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-2">
              <span className="text-sm text-muted-foreground whitespace-nowrap">부서 조회</span>
              <Select value={department || access?.department || "__all_departments__"} disabled={!(access?.canSelectDepartment ?? access?.role === "admin")} onValueChange={value => {
                const url = new URL(window.location.href);
                if(value === "__all_departments__") url.searchParams.delete("department"); else url.searchParams.set("department",value);
                if(selectedWeek) url.searchParams.set("week",selectedWeek);
                if(queryMode !== "week" && dateFrom && dateTo) {
                  url.searchParams.set("mode",queryMode);url.searchParams.set("dateFrom",dateFrom);url.searchParams.set("dateTo",dateTo);
                } else {
                  url.searchParams.delete("mode");url.searchParams.delete("dateFrom");url.searchParams.delete("dateTo");
                }
                window.location.assign(url.toString());
              }}>
                <SelectTrigger aria-label="CAPA 조회 부서 선택" title={(access?.canSelectDepartment ?? access?.role === "admin") ? "조회할 부서를 선택하세요" : "계정에 지정된 조회 범위로 고정됩니다"} className="h-10 w-[170px] bg-background"><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="__all_departments__">전체 부서</SelectItem>{(access?.departments ?? []).map(value=><SelectItem key={value} value={value}>{value}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="flex h-10 items-center gap-2 rounded-md border bg-background px-3 text-sm">
              <RefreshCw
                size={16}
                className={
                  syncStatus?.isSyncing
                    ? "animate-pulse text-primary"
                    : "text-muted-foreground"
                }
              />
              <span
                className={
                  syncStatus?.isSyncing
                    ? "font-medium text-primary"
                    : "text-muted-foreground"
                }
              >
                {syncStatus?.isSyncing
                  ? "GCMS 동기화 중"
                  : `최근 동기화 ${formatSyncTime(
                      syncStatus?.lastSyncedAt,
                    )}`}
              </span>
            </div>

            <Button
              variant="outline"
              className="h-10 gap-2"
              disabled={loading}
              title="현재 조회조건으로 새로고침"
              onClick={() =>
                void reloadSummary()
              }
            >
              <RefreshCw
                size={16}
                className={
                  loading
                    ? "animate-spin"
                    : ""
                }
              />
              새로고침
            </Button>

            <Select
              value={queryMode}
              onValueChange={(value) => {
                const mode =
                  value as
                    | "week"
                    | "date"
                    | "month";

                setQueryMode(mode);
                setSelectedPerson(null);
                setSelectedDashboardCategory(
                  null,
                );
                setBusinessDaysUnlocked(
                  false,
                );
                setBusinessDaysPassword(
                  "",
                );

                if (mode === "week") {
                  void loadSummary(
                    selectedWeek,
                    undefined,
                    "week",
                  );
                  return;
                }

                if (mode === "month") {
                  const baseDate =
                    data?.dateTo ||
                    data?.batch?.dateTo ||
                    new Date()
                      .toISOString()
                      .slice(0, 10);

                  setSelectedMonth(
                    baseDate.slice(0, 7),
                  );
                  return;
                }

                setDateFrom(
                  data?.batch?.dateFrom ??
                    "",
                );
                setDateTo(
                  data?.batch?.dateTo ??
                    "",
                );
              }}
              disabled={loading}
            >
              <SelectTrigger className="h-10 w-32 bg-background">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="week">
                  주차별
                </SelectItem>
                <SelectItem value="date">
                  날짜 지정
                </SelectItem>
                <SelectItem value="month">
                  월별
                </SelectItem>
              </SelectContent>
            </Select>

            {queryMode === "week" ? (
              <Select
                value={selectedWeek}
                onValueChange={(week) => {
                  setSelectedWeek(week);
                  setSelectedPerson(null);
                  setBusinessDaysUnlocked(
                    false,
                  );
                  setBusinessDaysPassword(
                    "",
                  );
                  void loadSummary(week);
                }}
                disabled={loading}
              >
                <SelectTrigger className="h-10 w-[250px] bg-background tabular-nums">
                  <SelectValue placeholder="주차 선택" />
                </SelectTrigger>
                <SelectContent>
                  {(data?.availableWeeks ?? []).map(
                    (week) => (
                      <SelectItem
                        key={week}
                        value={week}
                        className="font-mono"
                      >
                        {formatWeekLabel(
                          week,
                        )}
                      </SelectItem>
                    ),
                  )}
                </SelectContent>
              </Select>
            ) : queryMode === "month" ? (
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  type="month"
                  value={selectedMonth}
                  onChange={(event) =>
                    setSelectedMonth(
                      event.target.value,
                    )
                  }
                  className="h-10 w-40 bg-background"
                />

                <Button
                  variant="outline"
                  disabled={
                    loading ||
                    !selectedMonth
                  }
                  onClick={() => {
                    const [
                      yearText,
                      monthText,
                    ] =
                      selectedMonth.split(
                        "-",
                      );

                    const year =
                      Number(yearText);

                    const month =
                      Number(monthText);

                    const lastDay =
                      new Date(
                        year,
                        month,
                        0,
                      ).getDate();

                    const from =
                      `${selectedMonth}-01`;

                    const to =
                      `${selectedMonth}-${String(
                        lastDay,
                      ).padStart(2, "0")}`;

                    setDateFrom(from);
                    setDateTo(to);
                    setSelectedPerson(null);
                    setSelectedDashboardCategory(
                      null,
                    );

                    void loadSummary(
                      "",
                      {
                        dateFrom: from,
                        dateTo: to,
                      },
                      "month",
                    );
                  }}
                >
                  조회
                </Button>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  type="date"
                  value={dateFrom}
                  onChange={(event) =>
                    setDateFrom(
                      event.target.value,
                    )
                  }
                  className="h-10 w-40 bg-background"
                />
                <span className="text-sm text-muted-foreground">
                  ~
                </span>
                <Input
                  type="date"
                  value={dateTo}
                  onChange={(event) =>
                    setDateTo(
                      event.target.value,
                    )
                  }
                  className="h-10 w-40 bg-background"
                />
                <Button
                  variant="outline"
                  disabled={
                    loading ||
                    !dateFrom ||
                    !dateTo
                  }
                  onClick={() => {
                    setSelectedPerson(null);
                    void loadSummary(
                      selectedWeek,
                      {
                        dateFrom,
                        dateTo,
                      },
                      "date",
                    );
                  }}
                >
                  조회
                </Button>
              </div>
            )}

            <div
              className={`flex h-10 items-center gap-2 rounded-md border bg-background px-3 ${
                queryMode === "week" &&
                data?.isClosed !== true &&
                !businessDaysUnlocked
                  ? "cursor-pointer hover:border-primary"
                  : ""
              }`}
              title={
                queryMode !== "week"
                  ? "날짜·월별 조회는 영업일이 자동 계산됩니다."
                  : data?.isClosed === true
                    ? "마감된 주차는 영업일을 수정할 수 없습니다."
                    : businessDaysUnlocked
                      ? "영업일 수정모드"
                      : "클릭하여 영업일 수정 잠금 해제"
              }
              onClick={() =>
                void unlockBusinessDays()
              }
            >
              <CalendarDays
                size={16}
                className="text-muted-foreground"
              />

              <span className="text-sm text-muted-foreground">
                영업일
              </span>

              <Input
                type="number"
                min={0}
                step={0.5}
                value={businessDays}
                onClick={(event) =>
                  event.stopPropagation()
                }
                onChange={(event) =>
                  setBusinessDays(
                    Number(
                      event.target.value,
                    ),
                  )
                }
                onBlur={() =>
                  void savePeriod()
                }
                disabled={
                  readOnly || queryMode !== "week" ||
                  data?.isClosed === true ||
                  !businessDaysUnlocked
                }
                className="h-7 w-16 border-0 px-1 text-center font-semibold shadow-none"
              />

              {queryMode === "week" &&
                data?.isClosed !== true &&
                (
                  businessDaysUnlocked
                    ? (
                      <Unlock
                        size={14}
                        className="text-primary"
                      />
                    )
                    : (
                      <Lock
                        size={14}
                        className="text-muted-foreground"
                      />
                    )
                )}
            </div>

            <Link href={`/capa/calculation-settings${departmentQuery}`}>
              <Button
                variant="outline"
                className="h-10 gap-2"
              >
                <Calculator size={16} />
                {readOnly ? "계산방식 조회" : "계산방식 조회/등록"}
              </Button>
            </Link>

          </div>
        </div>
      </header>

      <main className="container mx-auto max-w-[1600px] space-y-6 px-4 py-6">
        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        )}

        <nav aria-label="업무 CAPA 메뉴" className="grid gap-3 sm:grid-cols-2">
          {(
            [
              {
                key: "people",
                label: "담당자별 CAPA",
                description: "담당자별 공수·연차·마감 관리, 상세내역 확인",
                icon: ListChecks,
                chip: `${persons.length}명`,
              },
              {
                key: "dashboard",
                label: "분석 대시보드",
                description: "팀/개인 요약 리포트 · 이동거리 · 업무유형 분석",
                icon: BarChart3,
                chip: persons.length > 0 ? `${isSelfOnly ? "내 CAPA" : "평균"} ${averageCapa.toFixed(1)}%` : null,
              },
            ] as const
          ).map((tab) => {
            const isActive = activeTab === tab.key;
            const Icon = tab.icon;
            return (
              <button
                key={tab.key}
                type="button"
                aria-pressed={isActive}
                onClick={() => setActiveTab(tab.key)}
                className={`relative flex items-center gap-4 rounded-xl border-2 px-5 py-4 text-left transition-all ${
                  isActive
                    ? "border-primary bg-gradient-to-b from-primary/10 to-card shadow-md shadow-primary/15"
                    : "border-border bg-card hover:border-primary/40 hover:bg-muted/30"
                }`}
              >
                <span
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${
                    isActive ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"
                  }`}
                >
                  <Icon size={21} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className={`block text-[17px] font-extrabold ${isActive ? "text-primary" : "text-foreground"}`}>
                    {tab.label}
                  </span>
                  <span className="mt-0.5 block truncate text-xs text-muted-foreground sm:text-[13px]">
                    {tab.description}
                  </span>
                </span>
                {tab.chip && (
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-bold ${
                      isActive ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"
                    }`}
                  >
                    {tab.chip}
                  </span>
                )}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute -bottom-[9px] left-1/2 hidden h-4 w-4 -translate-x-1/2 rotate-45 border-b-2 border-r-2 border-primary bg-card sm:block"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {activeTab === "dashboard" && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-semibold">
                  CAPA 분석 대시보드
                </h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  현재 조회조건을 기준으로 집계합니다.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 print:hidden">
              <div className="inline-flex rounded-lg border bg-background p-1">
                <button
                  type="button"
                  className={`rounded-md px-3.5 py-1.5 text-sm ${
                    !isPersonView
                      ? "bg-foreground font-semibold text-background"
                      : "text-muted-foreground"
                  } disabled:cursor-not-allowed disabled:opacity-50`}
                  disabled={isSelfOnly}
                  title={
                    isSelfOnly
                      ? "본인 데이터만 조회할 수 있어 팀 비교는 개인 리포트에 반영됩니다"
                      : undefined
                  }
                  onClick={() => {
                    setSelectedDashboardPerson(
                      "all",
                    );
                    setSelectedDashboardCategory(
                      null,
                    );
                  }}
                >
                  팀 전체
                </button>
                <button
                  type="button"
                  className={`rounded-md px-3.5 py-1.5 text-sm ${
                    isPersonView
                      ? "bg-foreground font-semibold text-background"
                      : "text-muted-foreground"
                  }`}
                  disabled={
                    persons.length === 0
                  }
                  onClick={() => {
                    if (
                      !isPersonView &&
                      persons[0]
                    ) {
                      setSelectedDashboardPerson(
                        persons[0].name,
                      );
                      setSelectedDashboardCategory(
                        null,
                      );
                    }
                  }}
                >
                  개인
                </button>
              </div>

              <Select
                value={
                  selectedDashboardPerson
                }
                onValueChange={(value) => {
                  setSelectedDashboardPerson(
                    value,
                  );
                  setSelectedDashboardCategory(
                    null,
                  );
                }}
              >
                <SelectTrigger className="h-10 w-44 bg-background">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">
                    전체 담당자
                  </SelectItem>

                  {persons.map((person) => (
                    <SelectItem
                      key={person.name}
                      value={person.name}
                    >
                      {person.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Button
                type="button"
                variant="outline"
                onClick={() =>
                  window.print()
                }
              >
                <Download size={15} />
                리포트 저장(PDF)
              </Button>
              </div>
            </div>

            {persons.length > 0 &&
              (isPersonView ? (
                selectedMemberRow && (
                  <SummaryReportCard
                    title={`${selectedMemberRow.name} 님 요약`}
                    subtitle={`${periodLabel} · 영업일 ${businessDays}일 · 휴가 ${selectedMemberRow.leave}일`}
                    lines={
                      personReportLines
                    }
                  />
                )
              ) : (
                <SummaryReportCard
                  title="팀 요약 리포트"
                  subtitle={`${periodLabel} · 팀원 ${memberRows.length}명 · 조회조건 기준 자동 생성`}
                  lines={teamReportLines}
                />
              ))}

            <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <Card className="p-5">
                <p className="text-sm text-muted-foreground">
                  {isPersonView ? "CAPA" : "평균 CAPA"}
                </p>
                <div className="mt-2 flex items-center justify-between">
                  <strong className="text-2xl">
                    {dashboardAverageCapa.toFixed(
                      1,
                    )}%
                  </strong>
                  <Database
                    size={27}
                    className="text-primary"
                  />
                </div>
                <p className="mt-2 text-xs text-muted-foreground">
                  {isPersonView && selectedMemberRow
                    ? `팀 내 ${teamRankOf(
                        selectedMemberRow.name,
                      )}위 / ${teamMemberCount}명 · `
                    : ""}
                  {previousTrendPoint ? (
                    <>
                      전주 대비{" "}
                      <DeltaText
                        value={
                          isPersonView
                            ? selectedMemberRow?.previousCapa ==
                              null
                              ? null
                              : selectedMemberRow.capa -
                                selectedMemberRow.previousCapa
                            : dashboardAverageCapa -
                              previousTrendPoint.averageCapa
                        }
                      />
                    </>
                  ) : (
                    isPersonView ? `팀 평균 ${teamAverageCapa.toFixed(1)}%` : `팀원 ${memberRows.length}명`
                  )}
                </p>
              </Card>

              <Card className="p-5">
                <p className="text-sm text-muted-foreground">
                  GCMS 등록공수
                </p>
                <div className="mt-2 flex items-center justify-between">
                  <strong className="text-2xl">
                    {dashboardRegistered.toFixed(
                      1,
                    )} M/D
                  </strong>
                  <FileSpreadsheet
                    size={27}
                    className="text-primary"
                  />
                </div>
                <p className="mt-2 text-xs text-muted-foreground">
                  {isPersonView
                    ? `팀 1인 평균 ${teamAverageRegistered.toFixed(1)} M/D`
                    : "팀원 합계"}
                </p>
              </Card>

              <Card className="p-5">
                <p className="text-sm text-muted-foreground">
                  거리 환산공수
                </p>
                <div className="mt-2 flex items-center justify-between">
                  <strong className="text-2xl">
                    {dashboardWeighted.toFixed(
                      1,
                    )} M/D
                  </strong>
                  <MapPin
                    size={27}
                    className="text-primary"
                  />
                </div>
                <p className="mt-2 text-xs text-muted-foreground">
                  거리 가산{" "}
                  <b className="text-violet-600">
                    +
                    {dashboardExtraEffort.toFixed(
                      1,
                    )}{" "}
                    M/D
                  </b>
                </p>
              </Card>

              <Card className="p-5">
                <p className="text-sm text-muted-foreground">
                  방문 건수 (거리별)
                </p>
                <div className="mt-2 flex items-center justify-between">
                  <strong className="text-2xl">
                    {totalTrips(
                      dashboardDistance,
                    )}건
                  </strong>
                  <MapPin
                    size={27}
                    className="text-primary"
                  />
                </div>
                <div className="mt-2">
                  <DistancePills
                    counts={
                      dashboardDistance
                    }
                  />
                </div>
              </Card>

              {isPersonView ? (
                <Card className="p-5">
                  <p className="text-sm text-muted-foreground">
                    최근 {trendData.length}주 누적 이동
                  </p>
                  <div className="mt-2 flex items-center justify-between">
                    <strong className="text-2xl">
                      {totalTrips(
                        cumulativeDistance,
                      )}건
                    </strong>
                    <CalendarDays
                      size={27}
                      className="text-primary"
                    />
                  </div>
                  <div className="mt-2">
                    <DistancePills
                      counts={
                        cumulativeDistance
                      }
                    />
                  </div>
                </Card>
              ) : (
                <Card className="p-5">
                  <p className="text-sm text-muted-foreground">
                    부하 현황
                  </p>
                  <div className="mt-2 flex items-center justify-between">
                    <strong className="text-2xl">
                      {memberRows.length}명
                    </strong>
                    <Users
                      size={27}
                      className="text-primary"
                    />
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1 text-xs font-semibold">
                    <span className="rounded-full bg-red-100 px-2 py-0.5 text-red-700">
                      과부하 {overloadedRows.length}
                    </span>
                    <span className="rounded-full bg-blue-100 px-2 py-0.5 text-blue-700">
                      적정{" "}
                      {memberRows.length -
                        overloadedRows.length -
                        relaxedRows.length}
                    </span>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-600">
                      여유 {relaxedRows.length}
                    </span>
                  </div>
                </Card>
              )}
            </section>

            <div className="grid gap-4 xl:grid-cols-[1.7fr_0.9fr]">
            <Card className="overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b px-5 py-4">
                <div>
                  <h2 className="font-semibold">
                    주차별 CAPA 추이
                  </h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {selectedDashboardPerson ===
                    "all"
                      ? "팀 평균과 전체 담당자 CAPA"
                      : `팀 평균과 ${selectedDashboardPerson} 담당자 비교`}
                  </p>
                </div>

                <span className="text-sm text-muted-foreground">
                  최근 {trendData.length}주
                </span>
              </div>

              <div className="p-5">
                {trendLoading ? (
                  <div className="flex h-56 items-center justify-center gap-2 text-muted-foreground">
                    <Loader2
                      size={18}
                      className="animate-spin"
                    />
                    추이자료를 불러오는 중입니다.
                  </div>
                ) : trendData.length === 0 ? (
                  <div className="flex h-56 items-center justify-center text-muted-foreground">
                    표시할 추이자료가 없습니다.
                  </div>
                ) : (
                  <div>
                    <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
                      <span className="inline-flex items-center gap-1.5 font-semibold">
                        <span className="h-0.5 w-6 bg-primary" />
                        팀 평균
                      </span>

                      {personTrendSeries.map(
                        (series, index) => {
                          const style =
                            selectedDashboardPerson ===
                            "all"
                              ? trendStyles[
                                  index %
                                    trendStyles.length
                                ]
                              : trendStyles[1];

                          return (
                            <span
                              key={series.name}
                              className="inline-flex items-center gap-1.5 text-muted-foreground"
                            >
                              <span
                                className={`h-2.5 w-2.5 rounded-full ${style.dot}`}
                              />
                              {series.name}
                            </span>
                          );
                        },
                      )}
                    </div>

                    <svg
                      viewBox="0 0 1250 372"
                      preserveAspectRatio="xMidYMid meet"
                      className="h-80 w-full"
                      role="img"
                      aria-label="팀 평균과 담당자별 주차 CAPA 추이"
                    >
                      {trendTicks.map(
                        (value) => {
                          const y =
                            250 -
                            (
                              value /
                              trendMaximum
                            ) *
                              210;

                          return (
                            <g key={value}>
                              <line
                                x1="90"
                                x2="1160"
                                y1={y}
                                y2={y}
                                vectorEffect="non-scaling-stroke"
                                className={
                                  value === 100
                                    ? "stroke-amber-400"
                                    : "stroke-border"
                                }
                                strokeDasharray={
                                  value === 100
                                    ? "5 4"
                                    : undefined
                                }
                              />

                              <text
                                x="72"
                                y={y + 4}
                                textAnchor="end"
                                fontSize="12"
                                className="fill-muted-foreground"
                              >
                                {value}%
                              </text>
                            </g>
                          );
                        },
                      )}

                      {personTrendSeries.map(
                        (series, seriesIndex) => {
                          const style =
                            selectedDashboardPerson ===
                            "all"
                              ? trendStyles[
                                  seriesIndex %
                                    trendStyles.length
                                ]
                              : trendStyles[1];

                          const points =
                            makeTrendPoints(
                              series.values,
                            );

                          return (
                            <g
                              key={series.name}
                              opacity={
                                selectedDashboardPerson ===
                                "all"
                                  ? 0.65
                                  : 1
                              }
                            >
                              <polyline
                                points={points}
                                fill="none"
                                vectorEffect="non-scaling-stroke"
                                className={
                                  style.stroke
                                }
                                strokeWidth={
                                  selectedDashboardPerson ===
                                  "all"
                                    ? 1.5
                                    : 3
                                }
                                strokeLinejoin="round"
                                strokeLinecap="round"
                              />

                              {series.values.map(
                                (
                                  value,
                                  pointIndex,
                                ) => {
                                  const x =
                                    series
                                      .values
                                      .length <= 1
                                      ? 625
                                      : 90 +
                                        (
                                          pointIndex /
                                          (
                                            series
                                              .values
                                              .length -
                                            1
                                          )
                                        ) *
                                          1070;

                                  const y =
                                    250 -
                                    (
                                      value /
                                      trendMaximum
                                    ) *
                                      210;

                                  return (
                                    <circle
                                      key={
                                        trendData[
                                          pointIndex
                                        ].week
                                      }
                                      cx={x}
                                      cy={y}
                                      r={
                                        selectedDashboardPerson ===
                                        "all"
                                          ? 3.5
                                          : 6
                                      }
                                      vectorEffect="non-scaling-stroke"
                                      className={`${style.fill} stroke-background`}
                                      strokeWidth="2"
                                    >
                                      <title>
                                        {series.name} ·{" "}
                                        {
                                          trendData[
                                            pointIndex
                                          ].week
                                        }{" "}
                                        ·{" "}
                                        {value.toFixed(
                                          1,
                                        )}
                                        %
                                      </title>
                                    </circle>
                                  );
                                },
                              )}
                            </g>
                          );
                        },
                      )}

                      <polyline
                        points={teamTrendPoints}
                        fill="none"
                        vectorEffect="non-scaling-stroke"
                        className="stroke-primary"
                        strokeWidth="4"
                        strokeLinejoin="round"
                        strokeLinecap="round"
                      />

                      {trendData.map(
                        (point, index) => {
                          const x =
                            trendData.length <= 1
                              ? 625
                              : 90 +
                                (
                                  index /
                                  (
                                    trendData.length -
                                    1
                                  )
                                ) *
                                  1070;

                          const teamValue =
                            teamTrendValues[
                              index
                            ];

                          const teamY =
                            250 -
                            (
                              teamValue /
                              trendMaximum
                            ) *
                              210;

                          const selectedSeries =
                            personTrendSeries[0];

                          const selectedValue =
                            selectedDashboardPerson ===
                              "all" ||
                            !selectedSeries
                              ? null
                              : selectedSeries
                                  .values[index];

                          return (
                            <g key={point.week}>
                              <circle
                                cx={x}
                                cy={teamY}
                                r="6"
                                vectorEffect="non-scaling-stroke"
                                className="fill-primary stroke-background"
                                strokeWidth="3"
                              >
                                <title>
                                  팀 평균 ·{" "}
                                  {point.week} ·{" "}
                                  {teamValue.toFixed(
                                    1,
                                  )}
                                  %
                                </title>
                              </circle>

                              <text
                                x={x}
                                y="282"
                                textAnchor="middle"
                                fontSize="12"
                                className="fill-muted-foreground"
                              >
                                {point.week.slice(
                                  5,
                                )}
                              </text>

                              <text
                                x={x}
                                y="305"
                                textAnchor="middle"
                                fontSize="12"
                                fontWeight="600"
                                className="fill-primary"
                              >
                                평균{" "}
                                {teamValue.toFixed(
                                  1,
                                )}
                                %
                              </text>

                              {selectedValue !==
                                null && (
                                <text
                                  x={x}
                                  y="327"
                                  textAnchor="middle"
                                  fontSize="12"
                                  fontWeight="600"
                                  className="fill-orange-500"
                                >
                                  개인{" "}
                                  {selectedValue.toFixed(
                                    1,
                                  )}
                                  %
                                </text>
                              )}

                              {trendDistanceLabels[
                                index
                              ] && (
                                <text
                                  x={x}
                                  y={
                                    selectedValue !==
                                    null
                                      ? 352
                                      : 330
                                  }
                                  textAnchor="middle"
                                  fontSize="12"
                                  fontWeight="700"
                                >
                                  {DISTANCES.map(
                                    (
                                      item,
                                      itemIndex,
                                    ) => (
                                      <tspan
                                        key={
                                          item.key
                                        }
                                        className={
                                          item.key ===
                                          "long"
                                            ? "fill-red-500"
                                            : item.key ===
                                                "medium"
                                              ? "fill-amber-500"
                                              : "fill-emerald-600"
                                        }
                                      >
                                        {itemIndex >
                                        0
                                          ? " · "
                                          : ""}
                                        {item.short}
                                        {
                                          trendDistanceLabels[
                                            index
                                          ][
                                            item.key
                                          ]
                                        }
                                      </tspan>
                                    ),
                                  )}
                                </text>
                              )}
                            </g>
                          );
                        },
                      )}
                    </svg>
                  </div>
                )}
              </div>
            </Card>


              <DistanceCompositionCard
                counts={dashboardDistance}
                previous={previousDistance}
                weights={distanceWeightMap}
                extraEffort={
                  dashboardExtraEffort
                }
                scopeLabel={
                  isPersonView
                    ? `${selectedDashboardPerson} 개인`
                    : "팀 전체"
                }
              />
            </div>

            {persons.length > 0 &&
              (isPersonView ? (
                <div className="grid gap-4 xl:grid-cols-2">
                  <PersonWeeklyDistanceCard
                    name={
                      selectedDashboardPerson
                    }
                    points={
                      personWeeklyPoints
                    }
                  />
                  <PersonVisitListCard
                    details={
                      selectedPersonData?.details ??
                      []
                    }
                  />
                </div>
              ) : (
                <>
                  <MemberDistanceCard
                    rows={memberRows}
                    onSelect={
                      selectDashboardPerson
                    }
                  />
                  <MemberSummaryTable
                    rows={memberRows}
                    periodLabel={periodLabel}
                    showPrevious={
                      previousTrendPoint !==
                      null
                    }
                    onSelect={
                      selectDashboardPerson
                    }
                  />
                </>
              ))}

            <div className="grid gap-4 xl:grid-cols-[1.2fr_0.8fr]">
              <Card className="overflow-hidden">
                <div className="border-b px-5 py-4">
                  <h2 className="font-semibold">
                    업무유형 구성
                  </h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    업무유형을 선택하면 팝업으로 상세현황을 확인할 수 있습니다.
                  </p>
                </div>

                <div className="grid gap-3 p-5 sm:grid-cols-2 lg:grid-cols-3">
                  {dashboardCategories.map(
                    (item) => {
                      const isSelected =
                        selectedDashboardCategory ===
                        item.category;

                      const ratio =
                        dashboardRegistered > 0
                          ? (
                              item.effort /
                              dashboardRegistered
                            ) *
                            100
                          : 0;

                      return (
                        <button
                          type="button"
                          key={item.category}
                          onClick={() =>
                            setSelectedDashboardCategory(
                              isSelected
                                ? null
                                : item.category,
                            )
                          }
                          className={`rounded-lg border p-4 text-left transition-colors ${
                            isSelected
                              ? "border-primary bg-primary/5"
                              : "hover:border-primary/50 hover:bg-muted/40"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-medium">
                              {item.label}
                            </span>
                            <strong>
                              {item.effort.toFixed(
                                1,
                              )}
                            </strong>
                          </div>

                          <div className="mt-3 h-2 overflow-hidden rounded-full bg-muted">
                            <div
                              className="h-full rounded-full bg-primary"
                              style={{
                                width:
                                  `${Math.min(
                                    100,
                                    (
                                      item.effort /
                                      maximumCategoryEffort
                                    ) *
                                      100,
                                  )}%`,
                              }}
                            />
                          </div>

                          <p className="mt-2 text-xs text-muted-foreground">
                            전체 등록공수의{" "}
                            {ratio.toFixed(1)}%
                          </p>
                        </button>
                      );
                    },
                  )}
                </div>
              </Card>

              <Card className="overflow-hidden">
                <div className="border-b px-5 py-4">
                  <h2 className="font-semibold">
                    담당자별 CAPA 순위
                  </h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    현재 조회기간 평균
                  </p>
                </div>

                <div className="space-y-4 p-5">
                  {[...dashboardMetricPersons]
                    .sort(
                      (left, right) =>
                        right.capa -
                        left.capa,
                    )
                    .map((person) => (
                      <div
                        key={person.name}
                        className="grid grid-cols-[64px_1fr_64px] items-center gap-3"
                      >
                        <span className="text-sm font-medium">
                          {person.name}
                        </span>

                        <div className="h-2 overflow-hidden rounded-full bg-muted">
                          <div
                            className="h-full rounded-full bg-primary"
                            style={{
                              width:
                                `${Math.min(
                                  100,
                                  person.capa,
                                )}%`,
                            }}
                          />
                        </div>

                        <strong className="text-right text-sm">
                          {person.capa.toFixed(
                            1,
                          )}
                          %
                        </strong>
                      </div>
                    ))}
                </div>
              </Card>
            </div>

            <FloatingPanel
              open={!!selectedCategorySummary}
              onClose={() =>
                setSelectedDashboardCategory(null)
              }
              title={`${selectedCategorySummary?.label ?? ""} 상세현황`}
              subtitle={
                selectedCategorySummary
                  ? `총 ${selectedCategorySummary.effort.toFixed(1)} M/D · ${selectedCategoryDetails.length}건`
                  : undefined
              }
            >
                {selectedCategorySummary && (
                <>

                <div className="grid gap-6 p-5 lg:grid-cols-[0.75fr_1.25fr]">
                  <div>
                    <h3 className="mb-4 text-sm font-semibold">
                      담당자별 공수
                    </h3>

                    <div className="space-y-4">
                      {selectedCategoryPersons.map(
                        (item) => (
                          <div
                            key={item.name}
                            className="grid grid-cols-[64px_1fr_56px] items-center gap-3"
                          >
                            <span className="text-sm">
                              {item.name}
                            </span>

                            <div className="h-2 overflow-hidden rounded-full bg-muted">
                              <div
                                className="h-full rounded-full bg-primary"
                                style={{
                                  width:
                                    `${(
                                      item.effort /
                                      maximumPersonEffort
                                    ) *
                                    100}%`,
                                }}
                              />
                            </div>

                            <strong className="text-right text-sm">
                              {item.effort.toFixed(
                                1,
                              )}
                            </strong>
                          </div>
                        ),
                      )}
                    </div>
                  </div>

                  <div className="min-w-0">
                    <h3 className="mb-3 text-sm font-semibold">
                      업무내역{" "}
                      <span className="font-normal text-muted-foreground">
                        ({selectedCategoryDetails.length}건 · 최근 순)
                      </span>
                    </h3>

                    <table className="w-full table-fixed break-words text-sm">
                      <thead className="bg-muted/60 text-muted-foreground">
                        <tr>
                          <th className="w-[104px] px-3 py-2 text-left">
                            투입일
                          </th>
                          <th className="w-[72px] px-3 py-2 text-left">
                            담당자
                          </th>
                          <th className="px-3 py-2 text-left">
                            고객사
                          </th>
                          <th className="px-3 py-2 text-left">
                            진행내용
                          </th>
                          <th className="w-[56px] px-3 py-2 text-center">
                            공수
                          </th>
                        </tr>
                      </thead>

                      <tbody>
                        {selectedCategoryDetails
                          .map((detail) => (
                            <tr
                              key={
                                detail.id
                              }
                              className="border-t"
                            >
                              <td className="whitespace-nowrap px-3 py-2">
                                {
                                  detail.workDate
                                }
                              </td>
                              <td className="px-3 py-2">
                                {
                                  detail.personName
                                }
                              </td>
                              <td className="px-3 py-2">
                                {
                                  detail.customer
                                }
                              </td>
                              <td className="max-w-xs px-3 py-2">
                                {
                                  detail.workDetail
                                }
                              </td>
                              <td className="px-3 py-2 text-center font-semibold">
                                {Number(
                                  detail.effortMd ??
                                    0,
                                ).toFixed(
                                  1,
                                )}
                              </td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                </div>
                </>
                )}
            </FloatingPanel>

          </>
        )}

        {activeTab === "people" && (
          <>
        <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Card className="p-5">
            <p className="text-sm text-muted-foreground">
              {department || access?.department || "전체 부서"}
            </p>
            <div className="mt-2 flex items-center justify-between">
              <strong className="text-2xl">
                {persons.length}명
              </strong>
              <Users className="text-primary" />
            </div>
          </Card>

          <Card className="p-5">
            <p className="text-sm text-muted-foreground">
              GCMS 등록공수
            </p>
            <div className="mt-2 flex items-center justify-between">
              <strong className="text-2xl">
                {totalRegistered.toFixed(1)} M/D
              </strong>
              <FileSpreadsheet className="text-primary" />
            </div>
          </Card>

          <Card className="p-5">
            <p className="text-sm text-muted-foreground">
              거리 환산공수
            </p>
            <div className="mt-2 flex items-center justify-between">
              <strong className="text-2xl">
                {totalWeighted.toFixed(1)}
              </strong>
              <MapPin className="text-primary" />
            </div>
          </Card>

          <Card className="p-5">
            <p className="text-sm text-muted-foreground">
              평균 CAPA
            </p>
            <div className="mt-2 flex items-center justify-between">
              <strong className="text-2xl">
                {averageCapa.toFixed(1)}%
              </strong>
              <Database className="text-primary" />
            </div>
          </Card>
        </section>

        <Card className="overflow-hidden">
          <div className="border-b px-5 py-4">
            <h2 className="font-semibold">
              담당자별 CAPA 현황
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              행을 선택하면 아래에서 상세내역을 확인할 수 있습니다.
            </p>

            {persons.some(
              (person) =>
                person.hasGcmsChanges,
            ) && (
              <div className="mt-3 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-medium text-amber-800">
                마감 이후 GCMS 데이터 변경이 감지되었습니다.
                해당 담당자의 마감을 해제한 후 다시 동기화해 주세요.
              </div>
            )}
          </div>

          {loading ? (
            <div className="flex items-center justify-center gap-2 py-20 text-muted-foreground">
              <Loader2
                className="animate-spin"
                size={20}
              />
              자료를 불러오는 중입니다.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1450px] border-collapse text-sm">
                <thead className="bg-muted/60 text-muted-foreground">
                  <tr>
                    <th className="px-3 py-3 text-left">
                      담당자
                    </th>
                    <th className="px-3 py-3">
                      영업일
                    </th>
                    <th className="px-3 py-3">
                      고객사
                    </th>

                    {CATEGORIES.map(
                      (category) => (
                        <th
                          key={category}
                          className="px-3 py-3"
                        >
                          {categoryDisplayName(
                            category,
                          )}
                        </th>
                      ),
                    )}

                    <th className="px-3 py-3">
                      연차
                    </th>
                    <th className="px-3 py-3">
                      표준공수
                    </th>
                    <th className="px-3 py-3">
                      등록공수
                    </th>
                    <th className="px-3 py-3">
                      환산공수
                    </th>
                    <th className="px-3 py-3">
                      CAPA
                    </th>
                    <th className="px-3 py-3">
                      마감
                    </th>
                    <th className="w-10" />
                  </tr>
                </thead>

                <tbody>
                  {persons.map((person) => {
                    const isSelected =
                      selectedPerson ===
                      person.name;

                    return (
                      <Fragment key={person.name}>
                      <tr
                        onClick={() =>
                          setSelectedPerson(
                            isSelected
                              ? null
                              : person.name,
                          )
                        }
                        className={`cursor-pointer border-t transition-colors hover:bg-muted/40 ${
                          isSelected
                            ? "bg-primary/5 [&>td:first-child]:shadow-[inset_4px_0_0_hsl(var(--primary))]"
                            : ""
                        }`}
                      >
                        <td className="px-3 py-3 text-left font-semibold">
                          <div className="flex flex-col items-start gap-1">
                            <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                              {person.name}
                              <span
                                className="inline-flex h-4 min-w-6 items-center justify-center rounded bg-blue-100 px-1 text-[10px] font-bold leading-none text-blue-700"
                                title={`적용 계산방식 v${person.calculationVersion.version}`}
                              >
                                v
                                {
                                  person
                                    .calculationVersion
                                    .version
                                }
                              </span>
                            </span>

                            {person.hasGcmsChanges && (
                              <span
                                className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-bold text-red-700"
                                title={`추가 ${person.gcmsAddedCount}건 · 삭제 또는 변경 ${person.gcmsRemovedCount}건`}
                              >
                                GCMS 변경{" "}
                                {person.gcmsChangeCount}건
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-3 py-3 text-center">
                          {businessDays}
                        </td>
                        <td className="px-3 py-3 text-center font-semibold text-primary">
                          {person.customerCount}
                        </td>

                        {CATEGORIES.map(
                          (category) => (
                            <td
                              key={category}
                              className="px-3 py-3 text-center"
                            >
                              {Number(
                                person.categories[
                                  category
                                ] ?? 0,
                              ).toFixed(1)}
                            </td>
                          ),
                        )}

                        <td
                          className="px-2 py-2"
                          onClick={(event) =>
                            event.stopPropagation()
                          }
                        >
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="mx-auto h-8 min-w-16 gap-1 px-2 tabular-nums"
                            title="날짜별 연차 내역 보기"
                            onClick={() =>
                              void openLeaveDialog(
                                person,
                              )
                            }
                          >
                            <CalendarDays
                              size={13}
                              className="text-muted-foreground"
                            />
                            {Number(
                              person.leave,
                            ).toFixed(1)}
                          </Button>
                        </td>

                        <td className="px-3 py-3 text-center font-semibold">
                          {person.standard.toFixed(
                            1,
                          )}
                        </td>

                        <td className="px-3 py-3 text-center">
                          {person.registeredEffort.toFixed(
                            1,
                          )}
                        </td>

                        <td className="px-3 py-3 text-center font-semibold text-primary">
                          {person.weightedEffort.toFixed(
                            1,
                          )}
                        </td>

                        <td className="px-3 py-3 text-center">
                          <span
                            className={`inline-flex min-w-20 justify-center rounded-full px-3 py-1 font-bold ${capaColor(
                              person.capa,
                            )}`}
                          >
                            {person.capa.toFixed(2)}%
                          </span>
                        </td>

                        <td
                          className="px-3 py-3 text-center"
                          onClick={(event) =>
                            event.stopPropagation()
                          }
                        >
                          <Button
                            type="button"
                            size="sm"
                            variant={
                              person.isClosed
                                ? "outline"
                                : "default"
                            }
                            onClick={() =>
                              void changeCloseStatus(
                                person,
                              )
                            }
                            disabled={readOnly}
                            className="min-w-20"
                          >
                            {person.isClosed
                              ? "마감 해제"
                              : "마감"}
                          </Button>
                        </td>

                        <td className="px-3 py-3 text-center">
                          {isSelected ? (
                            <ChevronUp
                              size={17}
                            />
                          ) : (
                            <ChevronDown
                              size={17}
                            />
                          )}
                        </td>
                      </tr>

                      {isSelected && (
                        <tr className="cursor-default bg-muted/20">
                          <td
                            colSpan={
                              CATEGORIES.length +
                              10
                            }
                            className="px-4 pb-4 pt-0"
                          >
                            <div className="overflow-hidden rounded-lg border border-blue-200 border-l-4 border-l-primary bg-card text-left shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
              <div>
                <h2 className="font-semibold">
                  {person.name} 상세내역
                </h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  총 {person.details.length}건
                  {` · 등록 ${person.registeredEffort.toFixed(1)} M/D → 환산 ${person.weightedEffort.toFixed(1)} M/D`}
                  {person.unmatchedDistanceCount >
                    0 &&
                    ` · 거리 미분류 ${person.unmatchedDistanceCount}건`}
                </p>
                <div className="mt-2">
                  <DistancePills
                    counts={countDistances(
                      person.details,
                    )}
                    size="xs"
                  />
                </div>
              </div>

              <Button
                variant="ghost"
                size="sm"
                onClick={() =>
                  setSelectedPerson(null)
                }
              >
                접기
                <ChevronUp size={15} />
              </Button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[1100px] text-sm">
                <thead className="bg-muted/60 text-muted-foreground">
                  <tr>
                    <th className="px-3 py-3 text-left">
                      투입일
                    </th>
                    <th className="px-3 py-3 text-left">
                      고객사
                    </th>
                    <th className="px-3 py-3 text-left">
                      분류
                    </th>
                    <th className="px-3 py-3 text-left">
                      투입구분
                    </th>
                    <th className="px-3 py-3 text-left">
                      모듈
                    </th>
                    <th className="px-3 py-3 text-left">
                      진행내용
                    </th>
                    <th className="px-3 py-3 text-center">
                      공수(M/D)
                    </th>
                    <th className="px-3 py-3 text-center">
                      거리
                    </th>
                    <th className="px-3 py-3 text-center">
                      가중치
                    </th>
                  </tr>
                </thead>

                <tbody>
                  {person.details.map(
                    (detail) => (
                      <tr
                        key={detail.id}
                        className="border-t"
                      >
                        <td className="whitespace-nowrap px-3 py-3">
                          {detail.workDate}
                        </td>
                        <td className="px-3 py-3 font-medium">
                          {detail.customer}
                        </td>
                        <td className="px-3 py-3">
                          <div className="flex items-center gap-1.5 whitespace-nowrap">
                            <Select
                              disabled={
                                readOnly || person.isClosed
                              }
                              value={
                                detail.category
                              }
                              onValueChange={(
                                value,
                              ) =>
                                void saveCategory(
                                  detail.id,
                                  value,
                                )
                              }
                            >
                              <SelectTrigger className="h-8 w-32">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                {[
                                  ...CATEGORIES,
                                  "기타",
                                ].map(
                                  (category) => (
                                    <SelectItem
                                      key={
                                        category
                                      }
                                      value={
                                        category
                                      }
                                    >
                                      {categoryDisplayName(
                                        category,
                                      )}
                                    </SelectItem>
                                  ),
                                )}
                              </SelectContent>
                            </Select>

                            {detail.manualCategory && (
                              <span
                                className="inline-flex h-4 items-center rounded-full bg-blue-100 px-1.5 text-[10px] font-semibold leading-none text-blue-700"
                                title="수동으로 변경한 분류"
                              >
                                수동
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-3 py-3">
                          {detail.inputType}
                        </td>
                        <td className="px-3 py-3">
                          {detail.module}
                        </td>
                        <td className="max-w-md px-3 py-3">
                          {detail.workDetail}
                        </td>
                        <td className="whitespace-nowrap px-3 py-3 text-center font-semibold">
                          {Number(
                            detail.effortMd ??
                              0,
                          ).toFixed(1)}
                        </td>
                        <td className="px-3 py-3 text-center">
                          <span
                            className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${distanceColor(
                              detail.distance,
                            )}`}
                          >
                            {detail.distance}
                          </span>
                        </td>
                        <td className="px-3 py-3 text-center font-semibold">
                          × {detail.weight}
                        </td>
                      </tr>
                    ),
                  )}
                </tbody>
              </table>
            </div>
                            </div>
                          </td>
                        </tr>
                      )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
          </>
        )}
        <Dialog
          open={leaveDialogOpen}
          onOpenChange={
            setLeaveDialogOpen
          }
        >
          <DialogContent className="sm:max-w-lg">
            <DialogHeader>
              <DialogTitle>
                {leaveDialogPerson} 연차 내역
              </DialogTitle>
              <DialogDescription>
                {currentLeaveRange()
                  ? `${currentLeaveRange()!.dateFrom} ~ ${currentLeaveRange()!.dateTo}`
                  : "조회기간 없음"}
                {" · "}
                시작일과 종료일을 포함한 평일에 등록합니다.
                주말과 등록된 공휴일은 제외하며, 기존 날짜는 선택한 일수로 변경됩니다.
                하루만 사용하는 경우 시작일과 종료일을 같게 선택하세요.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4">
              <div className="max-h-56 overflow-y-auto rounded-md border">
                {leaveLoading &&
                personLeaves.length === 0 ? (
                  <div className="flex h-24 items-center justify-center text-sm text-muted-foreground">
                    <Loader2
                      size={18}
                      className="mr-2 animate-spin"
                    />
                    연차 내역을 불러오는 중
                  </div>
                ) : personLeaves.length ===
                  0 ? (
                  <div className="flex h-24 items-center justify-center text-sm text-muted-foreground">
                    등록된 날짜별 연차가
                    없습니다.
                  </div>
                ) : (
                  <div className="divide-y">
                    {personLeaves.map(
                      (leave) => (
                        <div
                          key={leave.id}
                          className="flex items-center justify-between px-4 py-3"
                        >
                          <div className="flex items-center gap-3">
                            <CalendarDays
                              size={16}
                              className="text-primary"
                            />
                            <span className="font-medium tabular-nums">
                              {leave.leaveDate}
                            </span>
                            <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">
                              {Number(
                                leave.leaveDays,
                              ).toFixed(1)}
                              일
                            </span>
                          </div>

                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            title="연차 삭제"
                            disabled={readOnly ||
                              leaveLoading ||
                              data?.persons.find(
                                (person) =>
                                  person.name ===
                                  leaveDialogPerson,
                              )?.isClosed ===
                                true
                            }
                            onClick={() =>
                              void deleteDatedLeave(
                                leave.id,
                              )
                            }
                            className="h-8 w-8 text-red-600 hover:text-red-700"
                          >
                            <Trash2 size={15} />
                          </Button>
                        </div>
                      ),
                    )}
                  </div>
                )}
              </div>

              {personLeaves.length === 0 &&
                Number(
                  leaveDays[
                    leaveDialogPerson
                  ] ?? 0,
                ) > 0 && (
                  <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
                    기존 주차 합계 연차{" "}
                    <strong>
                      {Number(
                        leaveDays[
                          leaveDialogPerson
                        ] ?? 0,
                      ).toFixed(1)}
                      일
                    </strong>
                    이 있습니다. 실제 사용일로
                    다시 등록하면 날짜별 관리로
                    전환됩니다.
                  </div>
                )}

              <div className="grid gap-3 sm:grid-cols-[1fr_1fr_110px]">
                <div className="space-y-1.5">
                  <label className="text-sm font-medium">
                    시작일
                  </label>
                  <Input
                    type="date"
                    value={leaveDate}
                    min={
                      currentLeaveRange()
                        ?.dateFrom
                    }
                    max={
                      currentLeaveRange()
                        ?.dateTo
                    }
                    disabled={readOnly ||
                      leaveLoading ||
                      data?.persons.find(
                        (person) =>
                          person.name ===
                          leaveDialogPerson,
                      )?.isClosed === true
                    }
                    onChange={(event) =>
                      { const value = event.target.value;
                        setLeaveDate(value);
                        if (value > leaveEndDate) setLeaveEndDate(value);
                      }
                    }
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-sm font-medium" htmlFor="leave-end-date">종료일</label>
                  <Input id="leave-end-date" type="date" value={leaveEndDate}
                    min={leaveDate || currentLeaveRange()?.dateFrom}
                    max={currentLeaveRange()?.dateTo}
                    disabled={readOnly || leaveLoading || data?.persons.find((person) => person.name === leaveDialogPerson)?.isClosed === true}
                    onChange={(event) => setLeaveEndDate(event.target.value)} />
                </div>

                <div className="space-y-1.5">
                  <label className="text-sm font-medium">
                    하루당 일수
                  </label>
                  <Select
                    value={leaveAmount}
                    onValueChange={
                      setLeaveAmount
                    }
                    disabled={readOnly ||
                      leaveLoading ||
                      data?.persons.find(
                        (person) =>
                          person.name ===
                          leaveDialogPerson,
                      )?.isClosed === true
                    }
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="0.5">
                        0.5일
                      </SelectItem>
                      <SelectItem value="1">
                        1.0일
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-sm font-medium">
                  관리 암호
                </label>
                <Input
                  type="password"
                  value={leavePassword}
                  placeholder="계산방법 관리 암호"
                  autoComplete="current-password"
                  disabled={readOnly ||
                    leaveLoading ||
                    data?.persons.find(
                      (person) =>
                        person.name ===
                        leaveDialogPerson,
                    )?.isClosed === true
                  }
                  onChange={(event) =>
                    setLeavePassword(
                      event.target.value,
                    )
                  }
                  onKeyDown={(event) => {
                    if (
                      event.key === "Enter"
                    ) {
                      void saveDatedLeave();
                    }
                  }}
                />
              </div>

              <div className="flex items-center justify-between rounded-md bg-muted/50 px-3 py-2 text-sm">
                <span className="text-muted-foreground">
                  조회기간 합계
                </span>
                <strong className="tabular-nums">
                  {personLeaves
                    .reduce(
                      (sum, leave) =>
                        sum +
                        Number(
                          leave.leaveDays,
                        ),
                      0,
                    )
                    .toFixed(1)}
                  일
                </strong>
              </div>

              {data?.persons.find(
                (person) =>
                  person.name ===
                  leaveDialogPerson,
              )?.isClosed === true && (
                <p className="text-sm text-amber-700">
                  마감된 담당자는 연차를
                  수정할 수 없습니다.
                </p>
              )}
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() =>
                  setLeaveDialogOpen(false)
                }
              >
                닫기
              </Button>
              <Button
                type="button"
                disabled={readOnly ||
                  leaveLoading ||
                  !leaveDate ||
                  !leavePassword ||
                  data?.persons.find(
                    (person) =>
                      person.name ===
                      leaveDialogPerson,
                  )?.isClosed === true
                }
                onClick={() =>
                  void saveDatedLeave()
                }
              >
                {leaveLoading && (
                  <Loader2
                    size={15}
                    className="mr-2 animate-spin"
                  />
                )}
                연차 추가
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </main>
    </div>
  );
}
