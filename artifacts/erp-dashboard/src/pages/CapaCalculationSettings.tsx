import { useUcAccess } from "@/lib/UcAccess";
import {
  useEffect,
  useMemo,
  useState,
} from "react";
import { Link } from "wouter";
import {
  ArrowLeft,
  BookOpen,
  Calculator,
  CheckCircle2,
  Eye,
  History,
  Lock,
  LockKeyhole,
  Pencil,
  Save,
  Trash2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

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
  "기타",
] as const;

interface CalculationVersion {
  id: number;
  version: number;
  effectiveFromWeek: string | null;
  dailyStandardEffort: string;
  shortDistanceWeight: string;
  mediumDistanceWeight: string;
  longDistanceWeight: string;
  distanceCategories: string[];
  standardFormula: string;
  registeredFormula: string;
  weightedFormula: string;
  capaFormula: string;
  capaDecimalPlaces: number;
  zeroStandardBehavior: string;
  changeReason: string | null;
  isActive: boolean;
  createdAt: string;
}

interface CalculationResponse {
  current: CalculationVersion | null;
  versions: CalculationVersion[];
  error?: string;
}

interface FormState {
  effectiveFromWeek: string;
  dailyStandardEffort: number;
  shortDistanceWeight: number;
  mediumDistanceWeight: number;
  longDistanceWeight: number;
  distanceCategories: string[];
  standardFormula: string;
  registeredFormula: string;
  weightedFormula: string;
  capaFormula: string;
  capaDecimalPlaces: number;
  zeroStandardBehavior: string;
  changeReason: string;
}

const INITIAL_FORM: FormState = {
  effectiveFromWeek: "",
  dailyStandardEffort: 2,
  shortDistanceWeight: 1,
  mediumDistanceWeight: 1.5,
  longDistanceWeight: 2,
  distanceCategories: [
    "방문단독",
    "추가",
    "FoEX",
  ],
  standardFormula:
    "businessDays * dailyStandardEffort - leaveEffort",
  registeredFormula:
    "sumIncludedEffort",
  weightedFormula:
    "sumWeightedEffort",
  capaFormula:
    "weightedEffort / standardEffort * 100",
  capaDecimalPlaces: 2,
  zeroStandardBehavior: "zero",
  changeReason: "",
};

function formFromVersion(
  version: CalculationVersion,
): FormState {
  return {
    effectiveFromWeek:
      version.effectiveFromWeek ?? "",
    dailyStandardEffort:
      Number(version.dailyStandardEffort),
    shortDistanceWeight:
      Number(version.shortDistanceWeight),
    mediumDistanceWeight:
      Number(version.mediumDistanceWeight),
    longDistanceWeight:
      Number(version.longDistanceWeight),
    distanceCategories:
      version.distanceCategories,
    standardFormula:
      version.standardFormula,
    registeredFormula:
      version.registeredFormula,
    weightedFormula:
      version.weightedFormula,
    capaFormula:
      version.capaFormula,
    capaDecimalPlaces:
      version.capaDecimalPlaces,
    zeroStandardBehavior:
      version.zeroStandardBehavior,
    changeReason: "",
  };
}

function evaluateFormula(
  formula: string,
  variables: Record<string, number>,
): number {
  const tokens =
    formula.match(
      /[A-Za-z_]\w*|\d+(?:\.\d+)?|[()+\-*/]/g,
    ) ?? [];

  if (
    tokens.join("") !==
    formula.replace(/\s/g, "")
  ) {
    throw new Error("지원하지 않는 계산식");
  }

  let position = 0;

  function expression(): number {
    let value = term();

    while (
      tokens[position] === "+" ||
      tokens[position] === "-"
    ) {
      const operator = tokens[position++];
      const right = term();

      value =
        operator === "+"
          ? value + right
          : value - right;
    }

    return value;
  }

  function term(): number {
    let value = factor();

    while (
      tokens[position] === "*" ||
      tokens[position] === "/"
    ) {
      const operator = tokens[position++];
      const right = factor();

      if (operator === "/" && right === 0) {
        return 0;
      }

      value =
        operator === "*"
          ? value * right
          : value / right;
    }

    return value;
  }

  function factor(): number {
    const token = tokens[position++];

    if (token === undefined) {
      throw new Error("계산식 미완성");
    }

    if (token === "+") {
      return factor();
    }

    if (token === "-") {
      return -factor();
    }

    if (token === "(") {
      const value = expression();

      if (tokens[position++] !== ")") {
        throw new Error("괄호 오류");
      }

      return value;
    }

    if (/^\d/.test(token)) {
      return Number(token);
    }

    if (
      Object.prototype.hasOwnProperty.call(
        variables,
        token,
      )
    ) {
      return variables[token];
    }

    throw new Error(`알 수 없는 변수: ${token}`);
  }

  const result = expression();

  if (position !== tokens.length) {
    throw new Error("계산식 형식 오류");
  }

  return result;
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat(
    "ko-KR",
    {
      dateStyle: "medium",
      timeStyle: "short",
    },
  ).format(new Date(value));
}

export default function CapaCalculationSettings() {
  const readOnly = useUcAccess()?.role !== "admin";
  const [data, setData] =
    useState<CalculationResponse | null>(null);

  const [form, setForm] =
    useState<FormState>(INITIAL_FORM);

  const [loading, setLoading] =
    useState(true);

  const [saving, setSaving] =
    useState(false);

  const [error, setError] =
    useState("");

  const [message, setMessage] =
    useState("");

  const [isEditMode, setIsEditMode] =
    useState(false);

  const [
    passwordDialogOpen,
    setPasswordDialogOpen,
  ] = useState(false);

  const [
    definitionDialogOpen,
    setDefinitionDialogOpen,
  ] = useState(false);

  const [adminPassword, setAdminPassword] =
    useState("");

  const [authenticating, setAuthenticating] =
    useState(false);

  const [previewBusinessDays, setPreviewBusinessDays] =
    useState(5);

  const [previewLeaveEffort, setPreviewLeaveEffort] =
    useState(0);

  const [previewRegistered, setPreviewRegistered] =
    useState(8);

  const [previewWeighted, setPreviewWeighted] =
    useState(10);

  async function loadSettings() {
    setLoading(true);
    setError("");

    try {
      const response = await fetch(
        "/api/capa/calculation-settings",
      );

      const result =
        (await response.json()) as CalculationResponse;

      if (!response.ok) {
        throw new Error(
          result.error ??
            "계산방법을 불러오지 못했습니다.",
        );
      }

      setData(result);

      if (result.current) {
        setForm(
          formFromVersion(result.current),
        );
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "계산방법을 불러오지 못했습니다.",
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadSettings();
  }, []);

  const preview = useMemo(() => {
    try {
      const registeredEffort =
        evaluateFormula(
          form.registeredFormula,
          {
            sumIncludedEffort:
              previewRegistered,
          },
        );

      const weightedEffort =
        evaluateFormula(
          form.weightedFormula,
          {
            sumWeightedEffort:
              previewWeighted,
          },
        );

      const standardEffort =
        evaluateFormula(
          form.standardFormula,
          {
            businessDays:
              previewBusinessDays,
            dailyStandardEffort:
              form.dailyStandardEffort,
            leaveEffort:
              previewLeaveEffort,
          },
        );

      // 전체 영업일을 연차로 사용한 경우 CAPA 100%
      // 백엔드 CAPA 계산과 동일한 예외 규칙
      const isFullLeave =
        previewBusinessDays > 0 &&
        previewLeaveEffort >= previewBusinessDays;

      const capa =
        isFullLeave
          ? 100
          : standardEffort > 0
            ? evaluateFormula(
                form.capaFormula,
                {
                  registeredEffort,
                  weightedEffort,
                  standardEffort,
                },
              )
            : 0;

      return {
        ok: true,
        standardEffort,
        registeredEffort,
        weightedEffort,
        capa:
          Number(
            capa.toFixed(
              form.capaDecimalPlaces,
            ),
          ),
      };
    } catch (err) {
      return {
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : "계산식 오류",
      };
    }
  }, [
    form,
    previewBusinessDays,
    previewLeaveEffort,
    previewRegistered,
    previewWeighted,
  ]);

  function updateNumber(
    key:
      | "dailyStandardEffort"
      | "shortDistanceWeight"
      | "mediumDistanceWeight"
      | "longDistanceWeight"
      | "capaDecimalPlaces",
    value: string,
  ) {
    setForm((previous) => ({
      ...previous,
      [key]: Number(value),
    }));
  }

  function toggleCategory(
    category: string,
    checked: boolean,
  ) {
    setForm((previous) => ({
      ...previous,
      distanceCategories: checked
        ? [
            ...previous.distanceCategories,
            category,
          ]
        : previous.distanceCategories.filter(
            (item) => item !== category,
          ),
    }));
  }

  async function unlockEditMode() {
    if (!adminPassword) {
      setError(
        "관리 암호를 입력해 주세요.",
      );
      return;
    }

    setAuthenticating(true);
    setError("");

    try {
      const response = await fetch(
        "/api/capa/calculation-auth/verify",
        {
          method: "POST",
          headers: {
            "x-capa-calculation-password":
              adminPassword,
          },
        },
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(
          result.error ??
            "관리 암호를 확인하지 못했습니다.",
        );
      }

      setIsEditMode(true);
      setPasswordDialogOpen(false);
      setMessage(
        "수정모드로 전환되었습니다.",
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "관리 암호를 확인하지 못했습니다.",
      );
    } finally {
      setAuthenticating(false);
    }
  }

  function lockEditMode() {
    setIsEditMode(false);
    setAdminPassword("");
    setMessage(
      "조회모드로 전환되었습니다.",
    );
  }

  function editVersion(
    version: CalculationVersion,
  ) {
    setForm(
      formFromVersion(version),
    );
    setError("");
    setMessage(
      `v${version.version} 내용을 불러왔습니다. 수정 후 새 버전으로 저장하세요.`,
    );

    window.scrollTo({
      top: 0,
      behavior: "smooth",
    });
  }

  async function activateVersion(
    version: CalculationVersion,
  ) {
    if (version.isActive) {
      return;
    }

    if (
      !window.confirm(
        `v${version.version}을 현재 기본 계산방식으로 적용하시겠습니까?\n기존 마감 자료의 계산 버전은 변경되지 않습니다.`,
      )
    ) {
      return;
    }

    setError("");
    setMessage("");

    try {
      const response = await fetch(
        `/api/capa/calculation-settings/${version.id}/activate`,
        {
          method: "PATCH",
          headers: {
            "x-capa-calculation-password":
              adminPassword,
          },
        },
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(
          result.error ??
            "계산 버전을 적용하지 못했습니다.",
        );
      }

      await loadSettings();

      setMessage(
        `계산방법 v${version.version}이 기본 버전으로 적용되었습니다.`,
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "계산 버전을 적용하지 못했습니다.",
      );
    }
  }

  async function deleteVersion(
    version: CalculationVersion,
  ) {
    if (
      !window.confirm(
        `계산방법 v${version.version}을 삭제하시겠습니까?`,
      )
    ) {
      return;
    }

    setError("");
    setMessage("");

    try {
      const response = await fetch(
        `/api/capa/calculation-settings/${version.id}`,
        {
          method: "DELETE",
          headers: {
            "x-capa-calculation-password":
              adminPassword,
          },
        },
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(
          result.error ??
            "계산 버전을 삭제하지 못했습니다.",
        );
      }

      await loadSettings();

      setMessage(
        `계산방법 v${version.version}이 삭제되었습니다.`,
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "계산 버전을 삭제하지 못했습니다.",
      );
    }
  }

  async function saveVersion() {
    if (!form.changeReason.trim()) {
      setError(
        "새 버전의 변경 사유를 입력해 주세요.",
      );
      return;
    }

    if (
      !window.confirm(
        "현재 설정을 새 계산 버전으로 등록하시겠습니까?\n기존 버전은 변경되지 않습니다.",
      )
    ) {
      return;
    }

    setSaving(true);
    setError("");
    setMessage("");

    try {
      const response = await fetch(
        "/api/capa/calculation-settings",
        {
          method: "POST",
          headers: {
            "content-type":
              "application/json",
            "x-capa-calculation-password":
              adminPassword,
          },
          body: JSON.stringify(form),
        },
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(
          result.error ??
            "계산방법을 저장하지 못했습니다.",
        );
      }

      setMessage(
        `계산방법 v${result.version}이 등록되었습니다.`,
      );

      await loadSettings();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "계산방법을 저장하지 못했습니다.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="min-h-[100dvh] bg-background">
      <header className="sticky top-0 z-30 border-b bg-card/90 backdrop-blur-md">
        <div className="container mx-auto flex min-h-16 max-w-[1600px] flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-3">
            <Link href={`/capa${window.location.search}`}>
              <Button
                variant="ghost"
                size="icon"
                title="CAPA 분석으로 돌아가기"
              >
                <ArrowLeft size={18} />
              </Button>
            </Link>

            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <Calculator size={19} />
            </div>

            <div>
              <h1 className="text-lg font-bold">
                CAPA 계산방법
              </h1>
              <p className="text-xs text-muted-foreground">
                계산 변수와 수식을 버전별로 관리합니다.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              onClick={() =>
                setDefinitionDialogOpen(
                  true,
                )
              }
              className="gap-2"
            >
              <BookOpen size={16} />
              변수 정의
            </Button>

            <span
              className={
                isEditMode
                  ? "inline-flex h-9 items-center gap-1.5 rounded-full bg-amber-100 px-3 text-xs font-semibold text-amber-700"
                  : "inline-flex h-9 items-center gap-1.5 rounded-full bg-muted px-3 text-xs font-semibold text-muted-foreground"
              }
            >
              {isEditMode ? (
                <LockKeyhole size={14} />
              ) : (
                <Eye size={14} />
              )}
              {isEditMode
                ? "수정모드"
                : "조회모드"}
            </span>

            {isEditMode ? (
              <Button
                variant="outline"
                onClick={lockEditMode}
                className="gap-2"
              >
                <Lock size={16} />
                수정 종료
              </Button>
            ) : (
              <Button
                variant="outline"
                disabled={readOnly}
                onClick={() => {
                  setError("");
                  setAdminPassword("");
                  setPasswordDialogOpen(true);
                }}
                className="gap-2"
              >
                <LockKeyhole size={16} />
                수정모드
              </Button>
            )}

            <Button
              onClick={() =>
                void saveVersion()
              }
              disabled={
                readOnly || !isEditMode ||
                loading ||
                saving
              }
              className="gap-2"
            >
              <Save size={16} />
              {saving
                ? "저장 중"
                : "새 버전으로 저장"}
            </Button>
          </div>
        </div>
      </header>

      <main className="container mx-auto max-w-[1600px] space-y-6 px-4 py-6">
        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        )}

        {message && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
            {message}
          </div>
        )}

        <fieldset
          disabled={readOnly || !isEditMode}
          className="m-0 min-w-0 border-0 p-0 disabled:opacity-75"
        >
          <div className="grid gap-6 xl:grid-cols-[1fr_360px]">
          <div className="space-y-6">
            <Card className="p-5">
              <div className="mb-5">
                <h2 className="font-semibold">
                  기본 변수
                </h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  현재 버전 v
                  {data?.current?.version ?? "-"}을
                  기준으로 새 버전을 작성합니다.
                </p>
              </div>

              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
                <div className="space-y-2">
                  <Label>적용 시작 주차</Label>
                  <Input
                    value={form.effectiveFromWeek}
                    placeholder="즉시 적용"
                    onChange={(event) =>
                      setForm((previous) => ({
                        ...previous,
                        effectiveFromWeek:
                          event.target.value,
                      }))
                    }
                  />
                </div>

                {[
                  [
                    "dailyStandardEffort",
                    "일일 표준공수",
                  ],
                  [
                    "shortDistanceWeight",
                    "단거리 가중치",
                  ],
                  [
                    "mediumDistanceWeight",
                    "중거리 가중치",
                  ],
                  [
                    "longDistanceWeight",
                    "장거리 가중치",
                  ],
                ].map(([key, label]) => (
                  <div
                    key={key}
                    className="space-y-2"
                  >
                    <Label>{label}</Label>
                    <Input
                      type="number"
                      min={0}
                      step={0.1}
                      value={
                        form[
                          key as keyof FormState
                        ] as number
                      }
                      onChange={(event) =>
                        updateNumber(
                          key as
                            | "dailyStandardEffort"
                            | "shortDistanceWeight"
                            | "mediumDistanceWeight"
                            | "longDistanceWeight",
                          event.target.value,
                        )
                      }
                    />
                  </div>
                ))}
              </div>
            </Card>

            <Card className="p-5">
              <h2 className="font-semibold">
                거리 가중치 적용 분류
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                선택한 업무분류에만 거리 가중치를 적용합니다.
              </p>

              <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {CATEGORIES.map(
                  (category) => {
                    const checked =
                      form.distanceCategories.includes(
                        category,
                      );

                    return (
                      <label
                        key={category}
                        className="flex cursor-pointer items-center gap-3 rounded-md border px-3 py-3 text-sm"
                      >
                        <Checkbox
                          checked={checked}
                          onCheckedChange={(value) =>
                            toggleCategory(
                              category,
                              value === true,
                            )
                          }
                        />
                        {category ===
                        "AS방문 구축동행"
                          ? "AS방문/구축동행"
                          : category}
                      </label>
                    );
                  },
                )}
              </div>
            </Card>

            <Card className="p-5">
              <h2 className="font-semibold">
                계산식
              </h2>

              <div className="mt-4 grid gap-5">
                <div className="space-y-2">
                  <Label>표준공수</Label>
                  <Input
                    value={form.standardFormula}
                    onChange={(event) =>
                      setForm((previous) => ({
                        ...previous,
                        standardFormula:
                          event.target.value,
                      }))
                    }
                  />
                  <p className="text-xs text-muted-foreground">
                    사용 가능: businessDays,
                    dailyStandardEffort, leaveEffort
                  </p>
                </div>

                <div className="space-y-2">
                  <Label>등록공수</Label>
                  <Input
                    value={form.registeredFormula}
                    onChange={(event) =>
                      setForm((previous) => ({
                        ...previous,
                        registeredFormula:
                          event.target.value,
                      }))
                    }
                  />
                  <p className="text-xs text-muted-foreground">
                    사용 가능: sumIncludedEffort
                  </p>
                </div>

                <div className="space-y-2">
                  <Label>환산공수</Label>
                  <Input
                    value={form.weightedFormula}
                    onChange={(event) =>
                      setForm((previous) => ({
                        ...previous,
                        weightedFormula:
                          event.target.value,
                      }))
                    }
                  />
                  <p className="text-xs text-muted-foreground">
                    사용 가능: sumWeightedEffort
                  </p>
                </div>

                <div className="space-y-2">
                  <Label>CAPA</Label>
                  <Input
                    value={form.capaFormula}
                    onChange={(event) =>
                      setForm((previous) => ({
                        ...previous,
                        capaFormula:
                          event.target.value,
                      }))
                    }
                  />
                  <p className="text-xs text-muted-foreground">
                    사용 가능: weightedEffort,
                    registeredEffort, standardEffort
                  </p>
                </div>

                <div className="grid gap-4 md:grid-cols-2">
                  <div className="space-y-2">
                    <Label>CAPA 소수점 자리</Label>
                    <Input
                      type="number"
                      min={0}
                      max={4}
                      value={
                        form.capaDecimalPlaces
                      }
                      onChange={(event) =>
                        updateNumber(
                          "capaDecimalPlaces",
                          event.target.value,
                        )
                      }
                    />
                  </div>

                  <div className="space-y-2">
                    <Label>
                      표준공수가 0일 때
                    </Label>
                    <Select
                      value={
                        form.zeroStandardBehavior
                      }
                      onValueChange={(value) =>
                        setForm((previous) => ({
                          ...previous,
                          zeroStandardBehavior:
                            value,
                        }))
                      }
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="zero">
                          CAPA 0으로 표시
                        </SelectItem>
                        <SelectItem value="null">
                          CAPA 미표시
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="space-y-2">
                  <Label>변경 사유</Label>
                  <Textarea
                    value={form.changeReason}
                    placeholder="새 계산 버전을 등록하는 이유를 입력하세요."
                    onChange={(event) =>
                      setForm((previous) => ({
                        ...previous,
                        changeReason:
                          event.target.value,
                      }))
                    }
                  />
                </div>
              </div>
            </Card>
          </div>

          <div className="space-y-6">
            <Card className="p-5">
              <h2 className="font-semibold">
                계산 미리보기
              </h2>

              <div className="mt-4 grid grid-cols-2 gap-3">
                {[
                  [
                    "영업일",
                    previewBusinessDays,
                    setPreviewBusinessDays,
                  ],
                  [
                    "연차공수",
                    previewLeaveEffort,
                    setPreviewLeaveEffort,
                  ],
                  [
                    "포함공수 합계",
                    previewRegistered,
                    setPreviewRegistered,
                  ],
                  [
                    "가중공수 합계",
                    previewWeighted,
                    setPreviewWeighted,
                  ],
                ].map(
                  ([label, value, setter]) => (
                    <div
                      key={label as string}
                      className="space-y-2"
                    >
                      <Label>
                        {label as string}
                      </Label>
                      <Input
                        type="number"
                        step={0.5}
                        value={value as number}
                        onChange={(event) =>
                          (
                            setter as (
                              value: number,
                            ) => void
                          )(
                            Number(
                              event.target.value,
                            ),
                          )
                        }
                      />
                    </div>
                  ),
                )}
              </div>

              {preview.ok ? (
                <div className="mt-5 grid grid-cols-2 gap-3">
                  {[
                    [
                      "표준공수",
                      preview.standardEffort,
                    ],
                    [
                      "등록공수",
                      preview.registeredEffort,
                    ],
                    [
                      "환산공수",
                      preview.weightedEffort,
                    ],
                    [
                      "CAPA",
                      `${preview.capa}%`,
                    ],
                  ].map(([label, value]) => (
                    <div
                      key={label}
                      className="rounded-lg bg-muted p-3"
                    >
                      <p className="text-xs text-muted-foreground">
                        {label}
                      </p>
                      <strong className="mt-1 block text-lg">
                        {value}
                      </strong>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="mt-5 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
                  {preview.error}
                </div>
              )}
            </Card>

            <Card className="p-5">
              <div className="flex items-center gap-2">
                <History size={17} />
                <h2 className="font-semibold">
                  버전 이력
                </h2>
              </div>

              <div className="mt-4 space-y-3">
                {(data?.versions ?? []).map(
                  (version) => (
                    <div
                      key={version.id}
                      className={
                        version.isActive
                          ? "rounded-lg border border-primary/40 bg-primary/5 p-3"
                          : "rounded-lg border p-3"
                      }
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <strong>
                            v{version.version}
                          </strong>

                          {version.isActive && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-primary px-2 py-0.5 text-[11px] font-medium text-primary-foreground">
                              <CheckCircle2
                                size={11}
                              />
                              적용 중
                            </span>
                          )}
                        </div>

                        <span className="text-xs text-muted-foreground">
                          {formatDate(
                            version.createdAt,
                          )}
                        </span>
                      </div>

                      <p className="mt-2 text-sm">
                        {version.changeReason ??
                          "변경 사유 없음"}
                      </p>

                      <p className="mt-1 text-xs text-muted-foreground">
                        적용 시작:{" "}
                        {version.effectiveFromWeek ??
                          "전체 기간"}
                      </p>

                      <div className="mt-3 grid grid-cols-3 gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant={
                            version.isActive
                              ? "secondary"
                              : "default"
                          }
                          disabled={
                            readOnly || version.isActive
                          }
                          onClick={() =>
                            void activateVersion(
                              version,
                            )
                          }
                          className="gap-1 px-2"
                        >
                          <CheckCircle2
                            size={14}
                          />
                          {version.isActive
                            ? "적용 중"
                            : "적용"}
                        </Button>

                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={readOnly}
                          onClick={() =>
                            editVersion(version)
                          }
                          className="gap-1 px-2"
                        >
                          <Pencil size={14} />
                          수정
                        </Button>

                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={
                            readOnly || version.isActive
                          }
                          onClick={() =>
                            void deleteVersion(
                              version,
                            )
                          }
                          className="gap-1 px-2 text-red-600 hover:text-red-700"
                        >
                          <Trash2 size={14} />
                          삭제
                        </Button>
                      </div>
                    </div>
                  ),
                )}
              </div>
            </Card>
          </div>
        </div>
        </fieldset>
      </main>
      {definitionDialogOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="capa-definition-title"
          onMouseDown={(event) => {
            if (
              event.target ===
              event.currentTarget
            ) {
              setDefinitionDialogOpen(
                false,
              );
            }
          }}
        >
          <div className="max-h-[85vh] w-full max-w-3xl overflow-y-auto rounded-xl border bg-card p-5 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2
                  id="capa-definition-title"
                  className="text-lg font-bold"
                >
                  계산식 변수 정의
                </h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  계산식에는 아래 영문 변수명과 숫자, 괄호 및 사칙연산을 사용할 수 있습니다.
                </p>
              </div>

              <Button
                variant="ghost"
                size="icon"
                onClick={() =>
                  setDefinitionDialogOpen(
                    false,
                  )
                }
                aria-label="닫기"
              >
                <X size={17} />
              </Button>
            </div>

            <div className="mt-5 overflow-hidden rounded-lg border">
              <table className="w-full text-sm">
                <thead className="bg-muted/70 text-left">
                  <tr>
                    <th className="px-3 py-3">
                      영문 변수명
                    </th>
                    <th className="px-3 py-3">
                      한글명
                    </th>
                    <th className="px-3 py-3">
                      정의
                    </th>
                    <th className="px-3 py-3">
                      사용 계산식
                    </th>
                  </tr>
                </thead>

                <tbody className="divide-y">
                  {[
                    [
                      "businessDays",
                      "영업일",
                      "선택 기간의 평일에서 등록된 공휴일을 제외한 일수",
                      "표준공수",
                    ],
                    [
                      "dailyStandardEffort",
                      "일일 표준공수",
                      "영업일 하루 동안 채워야 하는 기준 공수",
                      "표준공수",
                    ],
                    [
                      "leaveEffort",
                      "연차",
                      "담당자별로 입력한 연차 값",
                      "표준공수",
                    ],
                    [
                      "sumIncludedEffort",
                      "포함공수 합계",
                      "제외 분류를 뺀 GCMS 공수(M/D) 합계",
                      "등록공수",
                    ],
                    [
                      "sumWeightedEffort",
                      "가중공수 합계",
                      "업무분류와 거리 가중치를 반영한 공수 합계",
                      "환산공수",
                    ],
                    [
                      "standardEffort",
                      "표준공수",
                      "표준공수 계산식으로 산출된 최종 값",
                      "CAPA",
                    ],
                    [
                      "registeredEffort",
                      "등록공수",
                      "등록공수 계산식으로 산출된 최종 값",
                      "CAPA",
                    ],
                    [
                      "weightedEffort",
                      "환산공수",
                      "환산공수 계산식으로 산출된 최종 값",
                      "CAPA",
                    ],
                  ].map(
                    ([
                      variable,
                      label,
                      definition,
                      formula,
                    ]) => (
                      <tr key={variable}>
                        <td className="px-3 py-3">
                          <code className="rounded bg-muted px-1.5 py-1 text-xs text-primary">
                            {variable}
                          </code>
                        </td>
                        <td className="px-3 py-3 font-medium">
                          {label}
                        </td>
                        <td className="px-3 py-3 text-muted-foreground">
                          {definition}
                        </td>
                        <td className="px-3 py-3 text-muted-foreground">
                          {formula}
                        </td>
                      </tr>
                    ),
                  )}
                </tbody>
              </table>
            </div>

            <div className="mt-4 rounded-lg bg-muted/60 px-4 py-3 text-sm">
              <strong>v2 표준공수 예시</strong>
              <div className="mt-2 font-mono text-xs text-primary">
                businessDays × dailyStandardEffort − leaveEffort × 2
              </div>
              <p className="mt-2 text-muted-foreground">
                영업일 5일, 일일 표준공수 2, 연차 4.5라면 표준공수는 1입니다.
              </p>
            </div>

            <div className="mt-5 flex justify-end">
              <Button
                onClick={() =>
                  setDefinitionDialogOpen(
                    false,
                  )
                }
              >
                확인
              </Button>
            </div>
          </div>
        </div>
      )}

      {passwordDialogOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="capa-password-title"
          onMouseDown={(event) => {
            if (
              event.target ===
              event.currentTarget
            ) {
              setPasswordDialogOpen(
                false,
              );
            }
          }}
        >
          <div className="w-full max-w-md rounded-xl border bg-card p-5 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2
                  id="capa-password-title"
                  className="text-lg font-bold"
                >
                  수정모드 전환
                </h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  계산방법 관리 암호를 입력해 주세요.
                </p>
              </div>

              <Button
                variant="ghost"
                size="icon"
                onClick={() =>
                  setPasswordDialogOpen(
                    false,
                  )
                }
                aria-label="닫기"
              >
                <X size={17} />
              </Button>
            </div>

            <form
              className="mt-5 space-y-4"
              onSubmit={(event) => {
                event.preventDefault();
                void unlockEditMode();
              }}
            >
              <div className="space-y-2">
                <Label htmlFor="capa-admin-password">
                  관리 암호
                </Label>
                <Input
                  id="capa-admin-password"
                  type="password"
                  autoFocus
                  autoComplete="current-password"
                  value={adminPassword}
                  onChange={(event) =>
                    setAdminPassword(
                      event.target.value,
                    )
                  }
                  placeholder="암호 입력"
                />
              </div>

              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() =>
                    setPasswordDialogOpen(
                      false,
                    )
                  }
                >
                  취소
                </Button>

                <Button
                  type="submit"
                  disabled={
                    authenticating ||
                    !adminPassword
                  }
                >
                  {authenticating
                    ? "확인 중"
                    : "수정모드 전환"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
