import { canReadPerson } from "../lib/uc-access";
import {
  Router,
  type IRouter,
  type NextFunction,
  type Request,
  type Response,
} from "express";
import {
  scrypt as scryptCallback,
  timingSafeEqual,
} from "node:crypto";
import {
  promisify,
} from "node:util";
import {
  and,
  desc,
  eq,
  isNull,
  lte,
  or,
} from "drizzle-orm";
import {
  db,
  capaCalculationSecurity,
  capaCalculationVersions,
  capaPeriodSettings,
  capaPersonLeaves,
  capaHolidays,
  capaPersonSettings,
  capaWorkEntries,
} from "@workspace/db";
import {
  fetchProjects,
} from "./dashboard";

const router: IRouter = Router();

const scrypt =
  promisify(scryptCallback);

const calculationAuthFailures =
  new Map<
    string,
    {
      count: number;
      blockedUntil: number;
    }
  >();

const MAX_AUTH_FAILURES = 5;
const AUTH_BLOCK_MILLISECONDS =
  5 * 60 * 1000;

async function verifyCalculationPassword(
  password: string,
): Promise<boolean> {
  const [security] = await db
    .select()
    .from(capaCalculationSecurity)
    .where(
      eq(
        capaCalculationSecurity.id,
        1,
      ),
    )
    .limit(1);

  if (!security || !password) {
    return false;
  }

  const expected =
    Buffer.from(
      security.passwordHash,
      "hex",
    );

  const derived =
    await scrypt(
      password,
      security.passwordSalt,
      expected.length,
    ) as Buffer;

  return (
    expected.length === derived.length &&
    timingSafeEqual(
      expected,
      derived,
    )
  );
}

async function requireCalculationEditAccess(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const clientKey =
      req.ip || "unknown";

    const now = Date.now();

    const failure =
      calculationAuthFailures.get(
        clientKey,
      );

    if (
      failure &&
      failure.blockedUntil > now
    ) {
      res.status(429).json({
        error:
          "암호 입력 오류가 반복되어 잠시 차단되었습니다. 5분 후 다시 시도해 주세요.",
      });
      return;
    }

    const password =
      String(
        req.header(
          "x-capa-calculation-password",
        ) ?? "",
      );

    if (
      await verifyCalculationPassword(
        password,
      )
    ) {
      calculationAuthFailures.delete(
        clientKey,
      );
      next();
      return;
    }

    const nextCount =
      (
        failure?.blockedUntil &&
        failure.blockedUntil <= now
          ? 0
          : failure?.count ?? 0
      ) + 1;

    calculationAuthFailures.set(
      clientKey,
      {
        count: nextCount,
        blockedUntil:
          nextCount >= MAX_AUTH_FAILURES
            ? now +
              AUTH_BLOCK_MILLISECONDS
            : 0,
      },
    );

    res.status(401).json({
      error:
        "계산방법 관리 암호가 올바르지 않습니다.",
      remainingAttempts:
        Math.max(
          0,
          MAX_AUTH_FAILURES -
            nextCount,
        ),
    });
  } catch (err) {
    req.log.error(
      { err },
      "Failed to verify CAPA calculation password",
    );

    res.status(500).json({
      error:
        "계산방법 관리 암호를 확인하지 못했습니다.",
    });
  }
}

router.post(
  "/capa/calculation-auth/verify",
  requireCalculationEditAccess,
  (_req, res) => {
    res.json({
      ok: true,
    });
  },
);

async function loadCalculationVersion(
  week: string,
) {
  const [version] = await db
    .select()
    .from(capaCalculationVersions)
    .where(
      and(
        eq(
          capaCalculationVersions.isActive,
          true,
        ),
        or(
          isNull(
            capaCalculationVersions
              .effectiveFromWeek,
          ),
          lte(
            capaCalculationVersions
              .effectiveFromWeek,
            week,
          ),
        ),
      ),
    )
    .orderBy(
      desc(capaCalculationVersions.version),
    )
    .limit(1);

  return version;
}

const FORMULA_VARIABLES = {
  standard: new Set([
    "businessDays",
    "dailyStandardEffort",
    "leaveEffort",
  ]),
  registered: new Set([
    "sumIncludedEffort",
  ]),
  weighted: new Set([
    "sumWeightedEffort",
  ]),
  capa: new Set([
    "weightedEffort",
    "registeredEffort",
    "standardEffort",
  ]),
};

function validFormula(
  formula: string,
  allowedVariables: Set<string>,
): boolean {
  if (
    !formula ||
    formula.length > 300 ||
    !/^[A-Za-z0-9_\s+\-*/().]+$/.test(
      formula,
    )
  ) {
    return false;
  }

  const identifiers =
    formula.match(/[A-Za-z_]\w*/g) ?? [];

  if (
    identifiers.some(
      (identifier) =>
        !allowedVariables.has(identifier),
    )
  ) {
    return false;
  }

  let depth = 0;

  for (const character of formula) {
    if (character === "(") {
      depth += 1;
    }

    if (character === ")") {
      depth -= 1;

      if (depth < 0) {
        return false;
      }
    }
  }

  return depth === 0;
}

const CATEGORIES = new Set([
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
]);

async function isWeekClosed(
  week: string,
): Promise<boolean> {
  const [setting] = await db
    .select({
      isClosed:
        capaPeriodSettings.isClosed,
    })
    .from(capaPeriodSettings)
    .where(
      eq(capaPeriodSettings.week, week),
    )
    .limit(1);

  return setting?.isClosed === true;
}

async function isPersonClosed(
  week: string,
  person: string,
): Promise<boolean> {
  const settings = await db
    .select()
    .from(capaPersonSettings)
    .where(
      eq(capaPersonSettings.week, week),
    );

  return settings.some(
    (setting) =>
      setting.person === person &&
      setting.isClosed,
  );
}

router.put(
  "/capa/settings/person-close",
  async (req, res) => {
    try {
      const week =
        String(req.body?.week ?? "").trim();
      const person =
        String(req.body?.person ?? "").trim();
      const isClosed =
        req.body?.isClosed === true;
      const batchId =
        Number(req.body?.batchId);

      if (
        !week ||
        !person ||
        (
          isClosed &&
          (
            !Number.isInteger(batchId) ||
            batchId <= 0
          )
        )
      ) {
        res.status(400).json({
          error:
            "마감할 주차와 담당자를 확인해 주세요.",
        });
        return;
      }

      const now = new Date();

      const calculationVersion =
        isClosed
          ? await loadCalculationVersion(
              week,
            )
          : null;

      if (
        isClosed &&
        !calculationVersion
      ) {
        res.status(409).json({
          error:
            "적용할 CAPA 계산방법이 없습니다.",
        });
        return;
      }

      const [personSetting] = await db
        .insert(capaPersonSettings)
        .values({
          week,
          person,
          isClosed,
          closedAt: isClosed ? now : null,
          closedBatchId:
            isClosed ? batchId : null,
          calculationVersionId:
            isClosed
              ? calculationVersion!.id
              : null,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: [
            capaPersonSettings.week,
            capaPersonSettings.person,
          ],
          set: {
            isClosed,
            closedAt:
              isClosed ? now : null,
            closedBatchId:
              isClosed ? batchId : null,
            calculationVersionId:
              isClosed
                ? calculationVersion!.id
                : null,
            updatedAt: now,
          },
        })
        .returning();

      const [projects, settings] =
        await Promise.all([
          fetchProjects(),
          db
            .select()
            .from(capaPersonSettings)
            .where(
              eq(
                capaPersonSettings.week,
                week,
              ),
            ),
        ]);

      const teamPersons = Array.from(
        new Set(
          projects
            .filter(
              (project) =>
                project.week === week,
            )
            .map(
              (project) =>
                project.person.trim(),
            )
            .filter(Boolean),
        ),
      );

      const closedPersons = new Set(
        settings
          .filter(
            (setting) =>
              setting.isClosed,
          )
          .map(
            (setting) =>
              setting.person,
          ),
      );

      const weekClosed =
        teamPersons.length > 0 &&
        teamPersons.every(
          (name) =>
            closedPersons.has(name),
        );

      await db
        .insert(capaPeriodSettings)
        .values({
          week,
          isClosed: weekClosed,
          closedAt:
            weekClosed ? now : null,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target:
            capaPeriodSettings.week,
          set: {
            isClosed: weekClosed,
            closedAt:
              weekClosed ? now : null,
            updatedAt: now,
          },
        });

      res.json({
        person: personSetting,
        weekClosed,
      });
    } catch (err) {
      req.log.error(
        { err },
        "Failed to change CAPA close status",
      );

      res.status(500).json({
        error:
          "CAPA 마감 상태를 변경하지 못했습니다.",
      });
    }
  },
);

function isIsoDate(
  value: string,
): boolean {
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(
      value,
    )
  ) {
    return false;
  }

  const date = new Date(
    `${value}T00:00:00Z`,
  );

  return (
    !Number.isNaN(date.getTime()) &&
    date.toISOString().slice(0, 10) ===
      value
  );
}

router.get(
  "/capa/settings/leaves",
  async (req, res) => {
    try {
      const person =
        String(
          req.query.person ?? "",
        ).trim();
      const dateFrom =
        String(
          req.query.dateFrom ?? "",
        ).trim();
      const dateTo =
        String(
          req.query.dateTo ?? "",
        ).trim();

      if (
        !person ||
        !isIsoDate(dateFrom) ||
        !isIsoDate(dateTo) ||
        dateFrom > dateTo
      ) {
        res.status(400).json({
          error:
            "담당자와 연차 조회기간을 확인해 주세요.",
        });
        return;
      }

      if (!canReadPerson(person)) { res.status(403).json({ error: "해당 담당자의 조회 권한이 없습니다." }); return; }
      const leaves = await db
        .select()
        .from(capaPersonLeaves)
        .where(
          and(
            eq(
              capaPersonLeaves.person,
              person,
            ),
            lte(
              capaPersonLeaves.leaveDate,
              dateTo,
            ),
            or(
              eq(
                capaPersonLeaves.leaveDate,
                dateFrom,
              ),
              and(
                lte(
                  capaPersonLeaves.leaveDate,
                  dateTo,
                ),
                // dateFrom 이상 조건은
                // 아래 필터에서 보완합니다.
              ),
            ),
          ),
        );

      res.json(
        leaves
          .filter(
            (leave) =>
              leave.leaveDate >=
                dateFrom &&
              leave.leaveDate <= dateTo,
          )
          .sort((a, b) =>
            a.leaveDate.localeCompare(
              b.leaveDate,
            ),
          ),
      );
    } catch (err) {
      req.log.error(
        { err },
        "Failed to load CAPA leaves",
      );

      res.status(500).json({
        error:
          "연차 내역을 불러오지 못했습니다.",
      });
    }
  },
);

router.put(
  "/capa/settings/leaves",
  requireCalculationEditAccess,
  async (req, res) => {
    try {
      const person =
        String(
          req.body?.person ?? "",
        ).trim();
      const leaveDate =
        String(
          req.body?.leaveDate ?? "",
        ).trim();
      const dateFrom = String(req.body?.dateFrom ?? leaveDate).trim();
      const dateTo = String(req.body?.dateTo ?? dateFrom).trim();
      const isRange = req.body?.dateFrom !== undefined || req.body?.dateTo !== undefined;
      const leaveDays = Number(req.body?.leaveDays);

      if (
        !person ||
        !isIsoDate(dateFrom) ||
        !isIsoDate(dateTo) ||
        dateFrom > dateTo ||
        (Date.parse(dateTo) - Date.parse(dateFrom)) / 86400000 > 366 ||
        ![0.5, 1].includes(leaveDays)
      ) {
        res.status(400).json({
          error:
            "연차 사용일과 일수를 확인해 주세요.",
        });
        return;
      }

      const holidays = isRange
        ? new Set((await db.select({ date: capaHolidays.holidayDate }).from(capaHolidays)).map((row) => row.date))
        : new Set<string>();
      const dates: string[] = [];
      const cursor = new Date(`${dateFrom}T00:00:00Z`);
      while (cursor.toISOString().slice(0, 10) <= dateTo) {
        const date = cursor.toISOString().slice(0, 10);
        if (!isRange || (cursor.getUTCDay() !== 0 && cursor.getUTCDay() !== 6 && !holidays.has(date))) dates.push(date);
        cursor.setUTCDate(cursor.getUTCDate() + 1);
      }
      if (dates.length === 0) {
        res.status(400).json({ error: "선택한 기간에 연차를 등록할 평일이 없습니다." });
        return;
      }
      const now = new Date();
      if (!canReadPerson(person)) { res.status(403).json({ error: "해당 담당자의 조회 권한이 없습니다." }); return; }
      const leaves = await db
        .insert(capaPersonLeaves)
        .values(dates.map((date) => ({ person, leaveDate: date, leaveDays: String(leaveDays), updatedAt: now })))
        .onConflictDoUpdate({
          target: [
            capaPersonLeaves.person,
            capaPersonLeaves.leaveDate,
          ],
          set: {
            leaveDays:
              String(leaveDays),
            updatedAt: now,
          },
        })
        .returning();

      res.json(isRange ? { leaves } : leaves[0]);
    } catch (err) {
      req.log.error(
        { err },
        "Failed to save CAPA leave",
      );

      res.status(500).json({
        error:
          "연차 내역을 저장하지 못했습니다.",
      });
    }
  },
);

router.delete(
  "/capa/settings/leaves/:id",
  requireCalculationEditAccess,
  async (req, res) => {
    try {
      const id =
        Number(req.params.id);

      if (
        !Number.isInteger(id) ||
        id <= 0
      ) {
        res.status(400).json({
          error:
            "삭제할 연차 내역을 확인해 주세요.",
        });
        return;
      }

      const [leave] = await db
        .delete(capaPersonLeaves)
        .where(
          eq(
            capaPersonLeaves.id,
            id,
          ),
        )
        .returning();

      if (!leave) {
        res.status(404).json({
          error:
            "연차 내역을 찾지 못했습니다.",
        });
        return;
      }

      res.json({
        ok: true,
        id: leave.id,
      });
    } catch (err) {
      req.log.error(
        { err },
        "Failed to delete CAPA leave",
      );

      res.status(500).json({
        error:
          "연차 내역을 삭제하지 못했습니다.",
      });
    }
  },
);

router.put(
  "/capa/settings/period",
  requireCalculationEditAccess,
  async (req, res) => {
    try {
      const week =
        String(req.body?.week ?? "").trim();

      const businessDays =
        Number(req.body?.businessDays);

      if (
        !week ||
        !Number.isFinite(businessDays) ||
        businessDays < 0 ||
        businessDays > 31
      ) {
        res.status(400).json({
          error:
            "주차와 영업일을 확인해 주세요.",
        });

        return;
      }

      const [setting] = await db
        .insert(capaPeriodSettings)
        .values({
          week,
          businessDays:
            String(businessDays),
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target:
            capaPeriodSettings.week,
          set: {
            businessDays:
              String(businessDays),
            updatedAt: new Date(),
          },
        })
        .returning();

      res.json(setting);
    } catch (err) {
      req.log.error(
        { err },
        "Failed to save CAPA period setting",
      );

      res.status(500).json({
        error:
          "영업일을 저장하지 못했습니다.",
      });
    }
  },
);

router.put(
  "/capa/settings/person",
  async (req, res) => {
    try {
      const week =
        String(req.body?.week ?? "").trim();

      const person =
        String(req.body?.person ?? "").trim();

      const leaveDays =
        Number(req.body?.leaveDays);

      if (
        !week ||
        !person ||
        !Number.isFinite(leaveDays) ||
        leaveDays < 0 ||
        leaveDays > 31
      ) {
        res.status(400).json({
          error:
            "담당자와 연차를 확인해 주세요.",
        });

        return;
      }

      if (
        await isPersonClosed(
          week,
          person,
        )
      ) {
        res.status(409).json({
          error:
            "마감된 담당자는 수정할 수 없습니다.",
        });
        return;
      }

      const [setting] = await db
        .insert(capaPersonSettings)
        .values({
          week,
          person,
          leaveDays:
            String(leaveDays),
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: [
            capaPersonSettings.week,
            capaPersonSettings.person,
          ],
          set: {
            leaveDays:
              String(leaveDays),
            updatedAt: new Date(),
          },
        })
        .returning();

      res.json(setting);
    } catch (err) {
      req.log.error(
        { err },
        "Failed to save CAPA person setting",
      );

      res.status(500).json({
        error:
          "연차를 저장하지 못했습니다.",
      });
    }
  },
);

router.patch(
  "/capa/entries/:id/category",
  async (req, res) => {
    try {
      const id =
        Number(req.params.id);

      const week =
        String(req.body?.week ?? "").trim();

      const requestedCategory =
        req.body?.category;

      const category =
        requestedCategory === null ||
        requestedCategory === ""
          ? null
          : String(
              requestedCategory,
            ).trim();

      if (
        !week ||
        !Number.isInteger(id) ||
        id <= 0 ||
        (
          category !== null &&
          !CATEGORIES.has(category)
        )
      ) {
        res.status(400).json({
          error:
            "분류값을 확인해 주세요.",
        });

        return;
      }

      const [currentEntry] = await db
        .select({
          person: capaWorkEntries.person,
        })
        .from(capaWorkEntries)
        .where(
          eq(capaWorkEntries.id, id),
        )
        .limit(1);

      if (!currentEntry) {
        res.status(404).json({
          error:
            "업무내역을 찾지 못했습니다.",
        });
        return;
      }

      if (
        await isPersonClosed(
          week,
          currentEntry.person,
        )
      ) {
        res.status(409).json({
          error:
            "마감된 담당자는 수정할 수 없습니다.",
        });
        return;
      }

      const [entry] = await db
        .update(capaWorkEntries)
        .set({
          manualCategory: category,
        })
        .where(
          eq(capaWorkEntries.id, id),
        )
        .returning({
          id: capaWorkEntries.id,
          manualCategory:
            capaWorkEntries.manualCategory,
        });

      if (!entry) {
        res.status(404).json({
          error:
            "업무내역을 찾지 못했습니다.",
        });

        return;
      }

      res.json(entry);
    } catch (err) {
      req.log.error(
        { err },
        "Failed to save CAPA category",
      );

      res.status(500).json({
        error:
          "수동분류를 저장하지 못했습니다.",
      });
    }
  },
);

router.delete(
  "/capa/calculation-settings/:id",
  requireCalculationEditAccess,
  async (req, res) => {
    try {
      const id =
        Number(req.params.id);

      if (
        !Number.isInteger(id) ||
        id <= 0
      ) {
        res.status(400).json({
          error:
            "삭제할 계산 버전을 확인해 주세요.",
        });
        return;
      }

      const [version] = await db
        .select()
        .from(capaCalculationVersions)
        .where(
          eq(
            capaCalculationVersions.id,
            id,
          ),
        )
        .limit(1);

      if (!version) {
        res.status(404).json({
          error:
            "계산 버전을 찾지 못했습니다.",
        });
        return;
      }

      if (version.isActive) {
        res.status(409).json({
          error:
            "현재 적용 중인 버전은 삭제할 수 없습니다. 다른 버전을 먼저 적용해 주세요.",
        });
        return;
      }

      const [reference] = await db
        .select({
          id: capaPersonSettings.id,
        })
        .from(capaPersonSettings)
        .where(
          eq(
            capaPersonSettings
              .calculationVersionId,
            id,
          ),
        )
        .limit(1);

      if (reference) {
        res.status(409).json({
          error:
            "마감 자료에서 사용 중인 버전은 삭제할 수 없습니다.",
        });
        return;
      }

      const [deleted] = await db
        .delete(capaCalculationVersions)
        .where(
          eq(
            capaCalculationVersions.id,
            id,
          ),
        )
        .returning();

      res.json({
        ok: true,
        deleted,
      });
    } catch (err) {
      req.log.error(
        { err },
        "Failed to delete CAPA calculation version",
      );

      res.status(500).json({
        error:
          "CAPA 계산 버전을 삭제하지 못했습니다.",
      });
    }
  },
);

router.patch(
  "/capa/calculation-settings/:id/activate",
  requireCalculationEditAccess,
  async (req, res) => {
    try {
      const id =
        Number(req.params.id);

      if (
        !Number.isInteger(id) ||
        id <= 0
      ) {
        res.status(400).json({
          error:
            "적용할 계산 버전을 확인해 주세요.",
        });
        return;
      }

      const [target] = await db
        .select()
        .from(capaCalculationVersions)
        .where(
          eq(
            capaCalculationVersions.id,
            id,
          ),
        )
        .limit(1);

      if (!target) {
        res.status(404).json({
          error:
            "계산 버전을 찾지 못했습니다.",
        });
        return;
      }

      const activated =
        await db.transaction(
          async (transaction) => {
            await transaction
              .update(
                capaCalculationVersions,
              )
              .set({
                isActive: false,
              });

            const [version] =
              await transaction
                .update(
                  capaCalculationVersions,
                )
                .set({
                  isActive: true,
                })
                .where(
                  eq(
                    capaCalculationVersions.id,
                    id,
                  ),
                )
                .returning();

            return version;
          },
        );

      res.json(activated);
    } catch (err) {
      req.log.error(
        { err },
        "Failed to activate CAPA calculation version",
      );

      res.status(500).json({
        error:
          "CAPA 계산 버전을 적용하지 못했습니다.",
      });
    }
  },
);

router.get(
  "/capa/calculation-settings",
  async (req, res) => {
    try {
      const requestedWeek =
        typeof req.query.week === "string"
          ? req.query.week.trim()
          : "";

      const versions = await db
        .select()
        .from(capaCalculationVersions)
        .orderBy(
          desc(
            capaCalculationVersions.version,
          ),
        );

      const current =
        requestedWeek
          ? await loadCalculationVersion(
              requestedWeek,
            )
          : versions.find(
              (version) =>
                version.isActive,
            );

      res.json({
        current: current ?? null,
        versions,
      });
    } catch (err) {
      req.log.error(
        { err },
        "Failed to load CAPA calculation settings",
      );

      res.status(500).json({
        error:
          "CAPA 계산방법을 불러오지 못했습니다.",
      });
    }
  },
);

router.post(
  "/capa/calculation-settings",
  requireCalculationEditAccess,
  async (req, res) => {
    try {
      const effectiveFromWeek =
        String(
          req.body?.effectiveFromWeek ?? "",
        ).trim() || null;

      const dailyStandardEffort =
        Number(
          req.body?.dailyStandardEffort,
        );

      const shortDistanceWeight =
        Number(
          req.body?.shortDistanceWeight,
        );

      const mediumDistanceWeight =
        Number(
          req.body?.mediumDistanceWeight,
        );

      const longDistanceWeight =
        Number(
          req.body?.longDistanceWeight,
        );

      const distanceCategories:
        string[] =
          Array.isArray(
            req.body?.distanceCategories,
          )
            ? [
                ...new Set<string>(
                  req.body
                    .distanceCategories
                    .map(
                      (value: unknown) =>
                        String(value).trim(),
                    )
                    .filter(Boolean),
                ),
              ]
            : [];

      const standardFormula =
        String(
          req.body?.standardFormula ?? "",
        ).trim();

      const registeredFormula =
        String(
          req.body?.registeredFormula ?? "",
        ).trim();

      const weightedFormula =
        String(
          req.body?.weightedFormula ?? "",
        ).trim();

      const capaFormula =
        String(
          req.body?.capaFormula ?? "",
        ).trim();

      const capaDecimalPlaces =
        Number(
          req.body?.capaDecimalPlaces,
        );

      const zeroStandardBehavior =
        String(
          req.body?.zeroStandardBehavior ??
            "zero",
        ).trim();

      const changeReason =
        String(
          req.body?.changeReason ?? "",
        ).trim() || null;

      const numericValues = [
        dailyStandardEffort,
        shortDistanceWeight,
        mediumDistanceWeight,
        longDistanceWeight,
      ];

      const invalid =
        numericValues.some(
          (value) =>
            !Number.isFinite(value) ||
            value < 0 ||
            value > 100,
        ) ||
        !Number.isInteger(
          capaDecimalPlaces,
        ) ||
        capaDecimalPlaces < 0 ||
        capaDecimalPlaces > 4 ||
        ![
          "zero",
          "null",
        ].includes(
          zeroStandardBehavior,
        ) ||
        (
          effectiveFromWeek !== null &&
          !/^\d{4}\.\d{2}\.\d{2}~\d{2}\.\d{2}$/.test(
            effectiveFromWeek,
          )
        ) ||
        distanceCategories.length === 0 ||
        distanceCategories.some(
          (category) =>
            !CATEGORIES.has(category),
        ) ||
        !validFormula(
          standardFormula,
          FORMULA_VARIABLES.standard,
        ) ||
        !validFormula(
          registeredFormula,
          FORMULA_VARIABLES.registered,
        ) ||
        !validFormula(
          weightedFormula,
          FORMULA_VARIABLES.weighted,
        ) ||
        !validFormula(
          capaFormula,
          FORMULA_VARIABLES.capa,
        );

      if (invalid) {
        res.status(400).json({
          error:
            "계산 변수 또는 계산식을 확인해 주세요.",
        });

        return;
      }

      const [latest] = await db
        .select({
          version:
            capaCalculationVersions.version,
        })
        .from(capaCalculationVersions)
        .orderBy(
          desc(
            capaCalculationVersions.version,
          ),
        )
        .limit(1);

      const [created] = await db
        .insert(capaCalculationVersions)
        .values({
          version:
            (latest?.version ?? 0) + 1,
          effectiveFromWeek,
          dailyStandardEffort:
            String(dailyStandardEffort),
          shortDistanceWeight:
            String(shortDistanceWeight),
          mediumDistanceWeight:
            String(mediumDistanceWeight),
          longDistanceWeight:
            String(longDistanceWeight),
          distanceCategories,
          standardFormula,
          registeredFormula,
          weightedFormula,
          capaFormula,
          capaDecimalPlaces,
          zeroStandardBehavior,
          changeReason,
          isActive: true,
        })
        .returning();

      res.status(201).json(created);
    } catch (err) {
      req.log.error(
        { err },
        "Failed to save CAPA calculation settings",
      );

      res.status(500).json({
        error:
          "CAPA 계산방법을 저장하지 못했습니다.",
      });
    }
  },
);

export default router;
