import { departmentBenchmarkScope, ucContext } from "../lib/uc-access";
import {
  Router,
  type IRouter,
} from "express";
import {
  and,
  desc,
  eq,
  gte,
  inArray,
  lte,
} from "drizzle-orm";
import {
  db,
  capaCalculationVersions,
  capaHolidays,
  capaImportBatches,
  capaWorkEntries,
  capaPeriodSettings,
  capaPersonLeaves,
  capaPersonSettings,
} from "@workspace/db";
import {
  fetchProjects,
} from "./dashboard";

const router: IRouter = Router();

const CATEGORY_NAMES = [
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

type CategoryName =
  (typeof CATEGORY_NAMES)[number];

type RawData =
  Record<string, unknown>;

function textValue(
  value: unknown,
): string {
  return String(value ?? "").trim();
}

function joinKey(
  person: string,
  customer: string,
): string {
  return [
    person.trim(),
    customer.trim(),
  ].join("|||");
}

function categoryOf(
  rawData: RawData,
): CategoryName {
  const customer = textValue(
    rawData["고객사"],
  );

  const projectType = textValue(
    rawData["프로젝트구분"],
  );

  const constructionType = textValue(
    rawData["구축유형"],
  );

  const inputType = textValue(
    rawData["투입구분"],
  );

  const detail = textValue(
    rawData["진행내용"],
  );

  if (
    inputType.includes("마이그레이션")
  ) {
    return "마이그";
  }

  if (
    inputType.includes("영업지원")
  ) {
    return "영업지원";
  }

  if (
    inputType.includes("추가진행") ||
    projectType === "추가"
  ) {
    return "추가";
  }

  if (
    detail.includes("구축동행")
  ) {
    return "AS방문 구축동행";
  }

  if (
    constructionType.includes(
      "방문구축",
    )
  ) {
    return "방문단독";
  }

  if (
    customer === "FoEX강의" ||
    inputType
      .toUpperCase()
      .includes("FOEX") ||
    constructionType
      .toUpperCase()
      .includes("FOEX")
  ) {
    return "FoEX";
  }

  if (
    inputType.includes("업무지원") &&
    (
      detail.includes("양식 제작") ||
      detail.includes("양식제작") ||
      detail.includes("편집")
    )
  ) {
    return "커스텀";
  }

  if (
    customer === "업무지원" ||
    constructionType === "기타업무"
  ) {
    return "원격지원";
  }

  return "기타";
}

function distanceWeight(
  distance: string,
  weights: {
    short: number;
    medium: number;
    long: number;
  },
): number {
  if (distance === "장거리") {
    return weights.long;
  }

  if (distance === "중거리") {
    return weights.medium;
  }

  return weights.short;
}

function evaluateFormula(
  formula: string,
  variables: Record<string, number>,
): number {
  const tokens =
    formula.match(
      /[A-Za-z_]\w*|\d+(?:\.\d+)?|[()+\-*/]/g,
    ) ?? [];

  const compact =
    formula.replace(/\s/g, "");

  if (tokens.join("") !== compact) {
    throw new Error(
      `지원하지 않는 계산식입니다: ${formula}`,
    );
  }

  let position = 0;

  function expression(): number {
    let value = term();

    while (
      tokens[position] === "+" ||
      tokens[position] === "-"
    ) {
      const operator =
        tokens[position++];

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
      const operator =
        tokens[position++];

      const right = factor();

      if (
        operator === "/" &&
        right === 0
      ) {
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
    const token =
      tokens[position++];

    if (token === undefined) {
      throw new Error(
        `계산식이 완전하지 않습니다: ${formula}`,
      );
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
        throw new Error(
          `계산식 괄호를 확인해 주세요: ${formula}`,
        );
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

    throw new Error(
      `알 수 없는 계산 변수입니다: ${token}`,
    );
  }

  const result = expression();

  if (position !== tokens.length) {
    throw new Error(
      `계산식 형식을 확인해 주세요: ${formula}`,
    );
  }

  return Number.isFinite(result)
    ? result
    : 0;
}

function roundValue(
  value: number,
  decimalPlaces: number,
): number {
  const places = Math.min(
    4,
    Math.max(
      0,
      Math.trunc(decimalPlaces),
    ),
  );

  const unit = 10 ** places;

  return Math.round(value * unit) / unit;
}

function batchWeek(
  dateFrom: string | null,
  dateTo: string | null,
): string {
  if (!dateFrom || !dateTo) {
    return "";
  }

  const from = dateFrom.replaceAll(
    "-",
    ".",
  );

  const to = dateTo
    .slice(5)
    .replaceAll("-", ".");

  return `${from}~${to}`;
}

function isIsoDate(
  value: string,
): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(
    value,
  );
}

function countBusinessDays(
  dateFrom: string,
  dateTo: string,
  holidays =
    new Set<string>(),
): number {
  const current = new Date(
    `${dateFrom}T00:00:00`,
  );

  const end = new Date(
    `${dateTo}T00:00:00`,
  );

  let count = 0;

  while (current <= end) {
    const day = current.getDay();

    const currentDate = [
      current.getFullYear(),
      String(
        current.getMonth() + 1,
      ).padStart(2, "0"),
      String(
        current.getDate(),
      ).padStart(2, "0"),
    ].join("-");

    if (
      day !== 0 &&
      day !== 6 &&
      !holidays.has(currentDate)
    ) {
      count += 1;
    }

    current.setDate(
      current.getDate() + 1,
    );
  }

  return count;
}

function weekDateRange(
  week: string,
): {
  dateFrom: string;
  dateTo: string;
} | null {
  const match = week.match(
    /^(\d{4})\.(\d{2})\.(\d{2})~(\d{2})\.(\d{2})$/,
  );

  if (!match) {
    return null;
  }

  const [
    ,
    year,
    fromMonth,
    fromDay,
    toMonth,
    toDay,
  ] = match;

  return {
    dateFrom:
      `${year}-${fromMonth}-${fromDay}`,
    dateTo:
      `${year}-${toMonth}-${toDay}`,
  };
}

export class CapaQueryError extends Error {}

// Shared read-only service: dashboard analysis and the CAPA page use identical
// batch selection, closure snapshots, leave settings and calculation versions.
export async function getCapaSummary(query: { week?: unknown; dateFrom?: unknown; dateTo?: unknown; businessDays?: unknown }) {
      const requestedWeek =
        typeof query.week === "string"
          ? query.week
          : "";

      const requestedDateFrom =
        typeof query.dateFrom ===
        "string"
          ? query.dateFrom
          : "";

      const requestedDateTo =
        typeof query.dateTo ===
        "string"
          ? query.dateTo
          : "";

      const hasDateQuery =
        Boolean(
          requestedDateFrom ||
          requestedDateTo,
        );

      const isDateRange =
        isIsoDate(requestedDateFrom) &&
        isIsoDate(requestedDateTo) &&
        requestedDateFrom <=
          requestedDateTo;

      if (hasDateQuery && !isDateRange) {
        throw new CapaQueryError("조회 시작일과 종료일을 확인해 주세요.");

      }

      const requestedBusinessDays =
        Number(query.businessDays);

      let businessDays =
        isDateRange
          ? countBusinessDays(
              requestedDateFrom,
              requestedDateTo,
            )
          : Number.isFinite(
                requestedBusinessDays,
              ) &&
              requestedBusinessDays >= 0
            ? requestedBusinessDays
            : 5;

      const [
        batches,
        allProjects,
        holidayRows,
      ] = await Promise.all([
        db
          .select()
          .from(capaImportBatches)
          .orderBy(
            desc(
              capaImportBatches.importedAt,
            ),
            desc(
              capaImportBatches.id,
            ),
          ),
        fetchProjects(),
        db
          .select({
            holidayDate:
              capaHolidays.holidayDate,
          })
          .from(capaHolidays)
          .where(
            eq(
              capaHolidays.isActive,
              true,
            ),
          ),
      ]);

      if (isDateRange) {
        businessDays =
          countBusinessDays(
            requestedDateFrom,
            requestedDateTo,
            new Set(
              holidayRows.map(
                (holiday) =>
                  holiday.holidayDate,
              ),
            ),
          );
      }

      const availableWeeks = [
        ...new Set(
          allProjects
            .map(
              (project) =>
                project.week.trim(),
            )
            .filter(Boolean),
        ),
      ].sort((a, b) =>
        b.localeCompare(a, "ko"),
      );

      const week =
        requestedWeek ||
        availableWeeks[0] ||
        "";

      const selectedWeekRange =
        weekDateRange(week);

      const filterDateFrom =
        isDateRange
          ? requestedDateFrom
          : selectedWeekRange
              ?.dateFrom ?? "";

      const filterDateTo =
        isDateRange
          ? requestedDateTo
          : selectedWeekRange
              ?.dateTo ?? "";

      const batch =
        filterDateFrom &&
        filterDateTo
          ? batches.find(
              (item) =>
                Boolean(
                  item.dateFrom &&
                  item.dateTo &&
                  (
                    isDateRange
                      ? (
                          item.dateFrom <=
                            filterDateTo &&
                          item.dateTo >=
                            filterDateFrom
                        )
                      : (
                          item.dateFrom <=
                            filterDateFrom &&
                          item.dateTo >=
                            filterDateTo
                        )
                  ),
                ),
            )
          : batches[0];

      if (
        isDateRange &&
        batch?.dateFrom &&
        batch.dateTo
      ) {
        const effectiveDateFrom =
          requestedDateFrom <
          batch.dateFrom
            ? batch.dateFrom
            : requestedDateFrom;

        const effectiveDateTo =
          requestedDateTo >
          batch.dateTo
            ? batch.dateTo
            : requestedDateTo;

        businessDays =
          countBusinessDays(
            effectiveDateFrom,
            effectiveDateTo,
            new Set(
              holidayRows.map(
                (holiday) =>
                  holiday.holidayDate,
              ),
            ),
          );
      }

      if (!batch) {
        return {
          batch: null,
          week,
          businessDays,
          isClosed: false,
          closedAt: null,
          availableWeeks,
          queryMode:
            isDateRange
              ? "date"
              : "week",
          dateFrom:
            isDateRange
              ? requestedDateFrom
              : null,
          dateTo:
            isDateRange
              ? requestedDateTo
              : null,
          persons: [],
        };
      }

      const [
        periodSetting,
        personSettings,
        personLeaves,
      ] = await Promise.all([
        db
          .select()
          .from(capaPeriodSettings)
          .where(
            eq(
              capaPeriodSettings.week,
              week,
            ),
          )
          .limit(1)
          .then(
            (rows) => rows[0],
          ),
        db
          .select()
          .from(capaPersonSettings)
          .where(
            eq(
              capaPersonSettings.week,
              week,
            ),
          ),
        filterDateFrom && filterDateTo
          ? db
              .select()
              .from(capaPersonLeaves)
              .where(
                and(
                  gte(
                    capaPersonLeaves.leaveDate,
                    filterDateFrom,
                  ),
                  lte(
                    capaPersonLeaves.leaveDate,
                    filterDateTo,
                  ),
                ),
              )
          : Promise.resolve([]),
      ]);

      const calculationVersions =
        await db
          .select()
          .from(capaCalculationVersions)
          .orderBy(
            desc(
              capaCalculationVersions.version,
            ),
          );

      const currentCalculationVersion =
        calculationVersions.find(
          (version) =>
            version.isActive &&
            (
              isDateRange ||
              !version.effectiveFromWeek ||
              version.effectiveFromWeek <=
                week
            ),
        );

      if (!currentCalculationVersion) {
        throw new Error(
          "적용 가능한 CAPA 계산방법이 없습니다.",
        );
      }

      const calculationVersionMap =
        new Map(
          calculationVersions.map(
            (version) => [
              version.id,
              version,
            ],
          ),
        );

      if (
        !isDateRange &&
        !Number.isFinite(
          requestedBusinessDays,
        ) &&
        periodSetting
      ) {
        businessDays = Number(
          periodSetting.businessDays,
        );
      }

      const leaveDaysMap =
        new Map(
          personSettings.map(
            (setting) => [
              setting.person,
              Number(
                setting.leaveDays,
              ),
            ],
          ),
        );

      const datedLeaveDaysMap =
        new Map<string, number>();

      for (const leave of personLeaves) {
        datedLeaveDaysMap.set(
          leave.person,
          (
            datedLeaveDaysMap.get(
              leave.person,
            ) ?? 0
          ) + Number(leave.leaveDays),
        );
      }

      const closedMap =
        new Map(
          personSettings.map(
            (setting) => [
              setting.person,
              {
                isClosed:
                  setting.isClosed,
                closedAt:
                  setting.closedAt,
                closedBatchId:
                  setting.closedBatchId,
                calculationVersionId:
                  setting.calculationVersionId,
              },
            ],
          ),
        );

      const entryBatchIds = [
        ...new Set([
          batch.id,
          ...personSettings
            .filter(
              (setting) =>
                setting.isClosed &&
                setting.closedBatchId,
            )
            .map(
              (setting) =>
                setting.closedBatchId!,
            ),
        ]),
      ];

      const entries = await db
        .select()
        .from(capaWorkEntries)
        .where(
          inArray(
            capaWorkEntries.batchId,
            entryBatchIds,
          ),
        )
        .orderBy(
          capaWorkEntries.sourceRow,
        );

      const weekProjects =
        allProjects.filter(
          (project) =>
            project.week === week,
        );

      const teamNames = [
        ...new Set(
          weekProjects
            .map(
              (project) =>
                project.person.trim(),
            )
            .filter(Boolean),
        ),
      ].sort((a, b) =>
        a.localeCompare(b, "ko"),
      );

      const distanceMap =
        new Map<string, string>();

      const distanceProjects = [
        ...allProjects,
      ].sort((a, b) =>
        a.week.localeCompare(
          b.week,
          "ko",
        ),
      );

      for (
        const project of distanceProjects
      ) {
        if (
          project.person &&
          project.customer &&
          project.travelDistance
        ) {
          distanceMap.set(
            joinKey(
              project.person,
              project.customer,
            ),
            project.travelDistance,
          );
        }
      }

      const persons = teamNames.map(
        (name) => {
          const myProjects =
            weekProjects.filter(
              (project) =>
                project.person === name,
            );

          const weekCustomerCount =
            new Set(
              myProjects
                .map(
                  (project) =>
                    project.customer.trim(),
                )
                .filter(Boolean),
            ).size;

          const closeSetting =
            closedMap.get(name);

          const calculationVersion =
            !isDateRange &&
            closeSetting?.isClosed &&
            closeSetting.calculationVersionId
              ? (
                  calculationVersionMap.get(
                    closeSetting
                      .calculationVersionId,
                  ) ??
                  currentCalculationVersion
                )
              : currentCalculationVersion;

          const distanceCategories =
            new Set<string>(
              Array.isArray(
                calculationVersion
                  .distanceCategories,
              )
                ? calculationVersion
                    .distanceCategories
                    .filter(
                      (category) =>
                        typeof category ===
                        "string",
                    )
                : [],
            );

          const weights = {
            short:
              Number(
                calculationVersion
                  .shortDistanceWeight,
              ),
            medium:
              Number(
                calculationVersion
                  .mediumDistanceWeight,
              ),
            long:
              Number(
                calculationVersion
                  .longDistanceWeight,
              ),
          };

          const selectedBatchId =
            !isDateRange &&
            closeSetting?.isClosed &&
            closeSetting.closedBatchId
              ? closeSetting.closedBatchId
              : batch.id;

          const myEntries =
            entries.filter(
              (entry) =>
                entry.person === name &&
                entry.batchId ===
                  selectedBatchId &&
                (
                  !filterDateFrom ||
                  !filterDateTo ||
                  Boolean(
                    entry.workDate &&
                    entry.workDate >=
                      filterDateFrom &&
                    entry.workDate <=
                      filterDateTo,
                  )
                ),
            );

          const customerCount =
            isDateRange
              ? new Set(
                  myEntries
                    .map(
                      (entry) =>
                        entry.customer.trim(),
                    )
                    .filter(Boolean),
                ).size
              : weekCustomerCount;

          const latestEntries =
            entries.filter(
              (entry) =>
                entry.person === name &&
                entry.batchId ===
                  batch.id &&
                (
                  !filterDateFrom ||
                  !filterDateTo ||
                  Boolean(
                    entry.workDate &&
                    entry.workDate >=
                      filterDateFrom &&
                    entry.workDate <=
                      filterDateTo,
                  )
                ),
            );

          const entrySignature = (
            entry:
              typeof capaWorkEntries
                .$inferSelect,
          ) =>
            JSON.stringify([
              entry.projectCode,
              entry.customer,
              entry.workDate,
              entry.constructionType,
              entry.inputType,
              entry.module,
              entry.workDetail,
              entry.effortMd,
            ]);

          const countSignatures = (
            targetEntries:
              typeof myEntries,
          ) => {
            const counts =
              new Map<string, number>();

            for (
              const entry of
                targetEntries
            ) {
              const signature =
                entrySignature(entry);

              counts.set(
                signature,
                (
                  counts.get(
                    signature,
                  ) ?? 0
                ) + 1,
              );
            }

            return counts;
          };

          const closedCounts =
            countSignatures(myEntries);

          const latestCounts =
            countSignatures(
              latestEntries,
            );

          let gcmsAddedCount = 0;
          let gcmsRemovedCount = 0;

          if (
            closeSetting?.isClosed &&
            selectedBatchId !== batch.id
          ) {
            for (
              const [
                signature,
                count,
              ] of latestCounts
            ) {
              gcmsAddedCount +=
                Math.max(
                  0,
                  count -
                    (
                      closedCounts.get(
                        signature,
                      ) ?? 0
                    ),
                );
            }

            for (
              const [
                signature,
                count,
              ] of closedCounts
            ) {
              gcmsRemovedCount +=
                Math.max(
                  0,
                  count -
                    (
                      latestCounts.get(
                        signature,
                      ) ?? 0
                    ),
                );
            }
          }

          const gcmsChangeCount =
            Math.max(
              gcmsAddedCount,
              gcmsRemovedCount,
            );

          const categories =
            Object.fromEntries(
              CATEGORY_NAMES.map(
                (category) => [
                  category,
                  0,
                ],
              ),
            ) as Record<
              CategoryName,
              number
            >;

          let registeredEffort = 0;
          let weightedEffort = 0;
          let unmatchedDistanceCount = 0;

          const details =
            myEntries.map((entry) => {
              const rawData =
                entry.rawData as RawData;

              const autoCategory =
                categoryOf(rawData);

              const category =
                (
                  entry.manualCategory ||
                  autoCategory
                ) as CategoryName;

              const effortMdRaw =
                Number(entry.effortMd);

              const effortMd =
                Number.isFinite(
                  effortMdRaw,
                )
                  ? effortMdRaw
                  : 0;

              categories[category] +=
                effortMd;

              const isExcluded =
                category === "제외";

              if (!isExcluded) {
                registeredEffort +=
                  effortMd;
              }

              const distance =
                distanceMap.get(
                  joinKey(
                    name,
                    entry.customer,
                  ),
                ) ?? "";

              const usesDistance =
                distanceCategories.has(
                  category,
                );

              if (
                !isExcluded &&
                usesDistance &&
                entry.customer !==
                  "업무지원" &&
                entry.customer !==
                  "FoEX강의" &&
                entry.customer !==
                  "인바운드" &&
                !distance
              ) {
                unmatchedDistanceCount += 1;
              }

              const weight =
                isExcluded
                  ? 0
                  : usesDistance
                    ? distanceWeight(
                        distance,
                        weights,
                      )
                    : 1;

              weightedEffort +=
                effortMd * weight;

              return {
                id: entry.id,
                sourceRow:
                  entry.sourceRow,
                workDate:
                  entry.workDate,
                customer:
                  entry.customer,
                projectCode:
                  entry.projectCode,
                constructionType:
                  entry.constructionType,
                inputType:
                  entry.inputType,
                module: entry.module,
                workDetail:
                  entry.workDetail,
                effortMd:
                  entry.effortMd,
                category,
                autoCategory,
                manualCategory:
                  entry.manualCategory,
                distance:
                  isExcluded
                    ? "제외"
                    : usesDistance
                      ? (
                          distance ||
                          "미분류"
                        )
                      : "미적용",
                weight,
              };
            });

          const hasDatedLeaves =
            datedLeaveDaysMap.has(name);

          const leaveDays =
            isDateRange ||
            hasDatedLeaves
              ? datedLeaveDaysMap.get(
                  name,
                ) ?? 0
              : leaveDaysMap.get(name) ??
                0;

          registeredEffort =
            evaluateFormula(
              calculationVersion
                .registeredFormula,
              {
                sumIncludedEffort:
                  registeredEffort,
              },
            );

          weightedEffort =
            evaluateFormula(
              calculationVersion
                .weightedFormula,
              {
                sumWeightedEffort:
                  weightedEffort,
              },
            );

          const standardEffort =
            evaluateFormula(
              calculationVersion
                .standardFormula,
              {
                businessDays,
                dailyStandardEffort:
                  Number(
                    calculationVersion
                      .dailyStandardEffort,
                  ),
                leaveEffort:
                  leaveDays,
              },
            );

          // 전체 영업일을 연차로 사용한 경우 CAPA 100%
          const isFullLeave =
            businessDays > 0 &&
            leaveDays >= businessDays;

          const capaRaw =
            isFullLeave
              ? 100
              : standardEffort > 0
                ? evaluateFormula(
                  calculationVersion
                    .capaFormula,
                  {
                    weightedEffort,
                    registeredEffort,
                    standardEffort,
                  },
                )
              : 0;

          const capa =
            !isFullLeave &&
            standardEffort <= 0 &&
            calculationVersion
              .zeroStandardBehavior ===
              "null"
              ? null
              : roundValue(
                  capaRaw,
                  calculationVersion
                    .capaDecimalPlaces,
                );

          return {
            name,
            customerCount,
            businessDays,
            leaveDays,
            isClosed:
              closeSetting?.isClosed ??
              false,
            closedAt:
              closeSetting?.closedAt ??
              null,
            hasGcmsChanges:
              gcmsChangeCount > 0,
            gcmsChangeCount,
            gcmsAddedCount,
            gcmsRemovedCount,
            calculationVersion: {
              id:
                calculationVersion.id,
              version:
                calculationVersion.version,
            },
            standardEffort:
              roundValue(
                standardEffort,
                2,
              ),
            registeredEffort:
              roundValue(
                registeredEffort,
                2,
              ),
            excludedEffort:
              Math.round(
                (
                  categories["제외"] ??
                  0
                ) * 100,
              ) / 100,
            weightedEffort:
              roundValue(
                weightedEffort,
                2,
              ),
            capa,
            unmatchedDistanceCount,
            categories,
            details,
          };
        },
      );

      return {
        batch: ucContext.getStore() && (ucContext.getStore()?.role !== "admin" || ucContext.getStore()?.names !== null)
          ? { ...batch, fileName: "CAPA 자료", rowCount: persons.reduce((count, person) => count + person.details.length, 0), fileHash: undefined }
          : batch,
        week,
        businessDays,
        isClosed:
          periodSetting?.isClosed ?? false,
        closedAt:
          periodSetting?.closedAt ?? null,
        availableWeeks,
        queryMode:
          isDateRange
            ? "date"
            : "week",
        dateFrom:
          isDateRange
            ? requestedDateFrom
            : null,
        dateTo:
          isDateRange
            ? requestedDateTo
            : null,
        calculationVersion: {
          id:
            currentCalculationVersion.id,
          version:
            currentCalculationVersion.version,
        },
        persons,
      };

}

router.get("/capa/summary", async (req, res) => {
  try {
    res.json(await getCapaSummary(req.query));
  } catch (err) {
    req.log.error({ err }, "Failed to load CAPA summary");
    res.status(err instanceof CapaQueryError ? 400 : 500).json({
      error: err instanceof CapaQueryError ? err.message : "CAPA 집계자료를 불러오지 못했습니다.",
    });
  }
});

// 일반 사용자(본인 데이터만 조회)용 팀 비교 집계. 개별 팀원 정보 없이 평균·인원·본인 순위만 응답한다.
router.get("/capa/team-benchmark", async (req, res) => {
  try {
    const scope = ucContext.getStore();
    const teamScope = await departmentBenchmarkScope(scope);
    const selfName = scope?.names && scope.names.size === 1 ? [...scope.names][0] : null;

    if (!teamScope || !selfName) {
      res.json({ available: false });
      return;
    }

    const summary = await ucContext.run(teamScope, () => getCapaSummary(req.query));
    const persons = summary.persons as Array<{
      name: string;
      capa: number | null;
      registeredEffort: number;
      weightedEffort: number;
      details: Array<{ category: string; distance: string }>;
    }>;

    if (persons.length === 0) {
      res.json({ available: false });
      return;
    }

    const capaOf = (person: (typeof persons)[number]) => person.capa ?? 0;
    const sorted = [...persons].sort((left, right) => capaOf(right) - capaOf(left));
    const selfIndex = sorted.findIndex((person) => person.name.trim() === selfName);

    const distance = { long: 0, medium: 0, short: 0 };
    for (const person of persons) {
      for (const detail of person.details) {
        if (detail.category === "제외") continue;
        if (detail.distance === "장거리") distance.long += 1;
        else if (detail.distance === "중거리") distance.medium += 1;
        else if (detail.distance === "단거리") distance.short += 1;
      }
    }

    const count = persons.length;
    const sum = (pick: (person: (typeof persons)[number]) => number) =>
      persons.reduce((total, person) => total + pick(person), 0);

    res.json({
      available: true,
      department: teamScope.department,
      week: summary.week,
      memberCount: count,
      averageCapa: roundValue(sum(capaOf) / count, 2),
      averageRegistered: roundValue(sum((person) => person.registeredEffort) / count, 2),
      averageWeighted: roundValue(sum((person) => person.weightedEffort) / count, 2),
      averageTrips: roundValue((distance.long + distance.medium + distance.short) / count, 2),
      averageDistance: {
        long: roundValue(distance.long / count, 2),
        medium: roundValue(distance.medium / count, 2),
        short: roundValue(distance.short / count, 2),
      },
      rank: selfIndex >= 0 ? selfIndex + 1 : null,
    });
  } catch (err) {
    req.log.error({ err }, "Failed to load CAPA team benchmark");
    res.status(err instanceof CapaQueryError ? 400 : 500).json({
      error: err instanceof CapaQueryError ? err.message : "팀 비교 자료를 불러오지 못했습니다.",
    });
  }
});

export default router;
