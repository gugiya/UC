import { ucContext } from "../lib/uc-access";
import { applyTeamMemberScope } from "../lib/team-member-scope";
import crypto from "node:crypto";
import { Router, type IRouter } from "express";
import multer from "multer";
import JSZip from "jszip";
import {
  desc,
  eq,
  isNotNull,
} from "drizzle-orm";
import {
  fetchProjects,
  type SheetRow,
} from "./dashboard";
import {
  db,
  capaImportBatches,
  capaWorkEntries,
} from "@workspace/db";

const router: IRouter = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 15 * 1024 * 1024,
  },
});

type RawValue =
  | string
  | number
  | boolean
  | null;

type RawRow = Record<string, RawValue>;

function decodeXml(value: string): string {
  return value
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) =>
      String.fromCodePoint(parseInt(hex, 16)),
    )
    .replace(/&#(\d+);/g, (_, decimal) =>
      String.fromCodePoint(parseInt(decimal, 10)),
    )
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

function xmlText(xml: string): string {
  const values: string[] = [];

  const pattern =
    /<(?:[A-Za-z_][\w.-]*:)?t\b[^>]*>([\s\S]*?)<\/(?:[A-Za-z_][\w.-]*:)?t>/g;

  for (const matched of xml.matchAll(pattern)) {
    values.push(decodeXml(matched[1]));
  }

  return values.join("");
}

function attribute(
  source: string,
  name: string,
): string {
  const matched = source.match(
    new RegExp(
      `(?:^|\\s)${name}="([^"]*)"`,
    ),
  );

  return matched?.[1] ?? "";
}

function columnIndex(cellReference: string): number {
  const letters =
    cellReference.match(/[A-Z]+/)?.[0] ?? "A";

  let result = 0;

  for (const letter of letters) {
    result =
      result * 26 +
      letter.charCodeAt(0) -
      64;
  }

  return result - 1;
}

function valueText(value: RawValue): string {
  return value === null
    ? ""
    : String(value).trim();
}

function excelDate(value: RawValue): string | null {
  if (value === null || value === "") {
    return null;
  }

  if (typeof value === "number") {
    const date = new Date(
      Math.round(
        (value - 25569) *
          86400 *
          1000,
      ),
    );

    return date
      .toISOString()
      .slice(0, 10);
  }

  const text = String(value).trim();

  if (!text) {
    return null;
  }

  const matched = text.match(
    /^(\d{4})[-./](\d{1,2})[-./](\d{1,2})/,
  );

  if (matched) {
    return [
      matched[1],
      matched[2].padStart(2, "0"),
      matched[3].padStart(2, "0"),
    ].join("-");
  }

  const parsed = new Date(text);

  return Number.isNaN(parsed.getTime())
    ? null
    : parsed.toISOString().slice(0, 10);
}

async function parseWorkbook(buffer: Buffer) {
  const zip = await JSZip.loadAsync(buffer);

  const sharedFile = zip.file(
    "xl/sharedStrings.xml",
  );

  const sheetFile = zip.file(
    "xl/worksheets/sheet1.xml",
  );

  if (!sheetFile) {
    throw new Error(
      "첫 번째 워크시트를 찾을 수 없습니다.",
    );
  }

  const sharedStrings: string[] = [];

  if (sharedFile) {
    const sharedXml =
      await sharedFile.async("string");

    const itemPattern =
      /<(?:[A-Za-z_][\w.-]*:)?si\b[^>]*>([\s\S]*?)<\/(?:[A-Za-z_][\w.-]*:)?si>/g;

    for (
      const matched of
      sharedXml.matchAll(itemPattern)
    ) {
      sharedStrings.push(
        xmlText(matched[1]),
      );
    }
  }

  const sheetXml =
    await sheetFile.async("string");

  const matrix: RawValue[][] = [];

  const rowPattern =
    /<(?:[A-Za-z_][\w.-]*:)?row\b[^>]*>([\s\S]*?)<\/(?:[A-Za-z_][\w.-]*:)?row>/g;

  for (
    const rowMatched of
    sheetXml.matchAll(rowPattern)
  ) {
    const values: RawValue[] = [];

    const cellPattern =
      /<(?:[A-Za-z_][\w.-]*:)?c\b([^>]*)>([\s\S]*?)<\/(?:[A-Za-z_][\w.-]*:)?c>/g;

    for (
      const cellMatched of
      rowMatched[1].matchAll(cellPattern)
    ) {
      const attributes = cellMatched[1];
      const contents = cellMatched[2];

      const reference = attribute(
        attributes,
        "r",
      );

      const type = attribute(
        attributes,
        "t",
      );

      const index = columnIndex(reference);

      const rawValue =
        contents.match(
          /<(?:[A-Za-z_][\w.-]*:)?v\b[^>]*>([\s\S]*?)<\/(?:[A-Za-z_][\w.-]*:)?v>/,
        )?.[1] ?? "";

      let value: RawValue = null;

      if (type === "s") {
        value =
          sharedStrings[
            Number(rawValue)
          ] ?? "";
      } else if (type === "inlineStr") {
        value = xmlText(contents);
      } else if (type === "b") {
        value = rawValue === "1";
      } else if (rawValue !== "") {
        const numberValue =
          Number(rawValue);

        value = Number.isNaN(numberValue)
          ? decodeXml(rawValue)
          : numberValue;
      }

      values[index] = value;
    }

    matrix.push(values);
  }

  if (matrix.length < 2) {
    throw new Error(
      "데이터 행이 없습니다.",
    );
  }

  const headers = matrix[0].map(
    (value) => valueText(value),
  );

  const requiredHeaders = [
    "프로젝트코드",
    "고객사",
    "투입일",
    "담당자",
    "구축유형",
    "투입구분",
    "진행내용",
    "공수(M/D)",
  ];

  const missingHeaders =
    requiredHeaders.filter(
      (header) =>
        !headers.includes(header),
    );

  if (missingHeaders.length > 0) {
    throw new Error(
      `필수 열이 없습니다: ${
        missingHeaders.join(", ")
      }`,
    );
  }

  const rows: Array<{
    sourceRow: number;
    rawData: RawRow;
  }> = [];

  for (
    let rowIndex = 1;
    rowIndex < matrix.length;
    rowIndex += 1
  ) {
    const rawData: RawRow = {};

    headers.forEach(
      (header, columnIndexValue) => {
        if (header) {
          rawData[header] =
            matrix[rowIndex][
              columnIndexValue
            ] ?? null;
        }
      },
    );

    const hasValue =
      Object.values(rawData).some(
        (value) =>
          value !== null &&
          value !== "",
      );

    if (hasValue) {
      rows.push({
        sourceRow: rowIndex + 1,
        rawData,
      });
    }
  }

  if (rows.length === 0) {
    throw new Error(
      "데이터 행이 없습니다.",
    );
  }

  return rows;
}

type CapaSyncState =
  | "started"
  | "completed"
  | "failed";

let capaSyncStartedAt:
  Date | null = null;

let capaSyncError:
  string | null = null;

router.get(
  "/capa/sync-status",
  async (req, res) => {
    try {
      const [latestBatch] = await db
        .select({
          importedAt:
            capaImportBatches.importedAt,
        })
        .from(capaImportBatches)
        .orderBy(
          desc(
            capaImportBatches.importedAt,
          ),
          desc(capaImportBatches.id),
        )
        .limit(1);

      const isStale =
        capaSyncStartedAt !== null &&
        Date.now() -
          capaSyncStartedAt.getTime() >
          60 * 60 * 1000;

      if (isStale) {
        capaSyncStartedAt = null;
        capaSyncError =
          "동기화 상태 확인 시간이 초과되었습니다.";
      }

      res.json({
        isSyncing:
          capaSyncStartedAt !== null,
        startedAt:
          capaSyncStartedAt,
        lastSyncedAt:
          latestBatch?.importedAt ??
          null,
        error: capaSyncError,
      });
    } catch (err) {
      req.log.error(
        { err },
        "Failed to load CAPA sync status",
      );

      res.status(500).json({
        error:
          "CAPA 동기화 상태를 불러오지 못했습니다.",
      });
    }
  },
);

router.post(
  "/capa/sync-status",
  (req, res) => {
    const state =
      String(req.body?.state ?? "")
        .trim() as CapaSyncState;

    if (
      state !== "started" &&
      state !== "completed" &&
      state !== "failed"
    ) {
      res.status(400).json({
        error:
          "동기화 상태값을 확인해 주세요.",
      });

      return;
    }

    if (state === "started") {
      capaSyncStartedAt = new Date();
      capaSyncError = null;
    } else {
      capaSyncStartedAt = null;
      capaSyncError =
        state === "failed"
          ? String(
              req.body?.message ??
                "GCMS 동기화에 실패했습니다.",
            )
          : null;
    }

    res.json({
      ok: true,
      state,
      startedAt:
        capaSyncStartedAt,
      error: capaSyncError,
    });
  },
);

router.get("/capa/latest", async (req, res) => {
  try {
    const [batch] = await db
      .select()
      .from(capaImportBatches)
      .orderBy(
        desc(capaImportBatches.importedAt),
        desc(capaImportBatches.id),
      )
      .limit(1);

    if (!batch) {
      res.json({
        batch: null,
        rows: [],
      });

      return;
    }

    const rows = await db
      .select()
      .from(capaWorkEntries)
      .where(eq(capaWorkEntries.batchId, batch.id))
      .orderBy(capaWorkEntries.sourceRow);

    const visibleRows = await applyTeamMemberScope(rows);
    res.json({
      batch: (ucContext.getStore()?.role === "admin" && ucContext.getStore()?.names === null) ? batch : { ...batch, fileName: "CAPA 자료", rowCount: visibleRows.length, fileHash: undefined },
      rows: visibleRows,
    });
  } catch (err) {
    req.log.error(
      { err },
      "Failed to load latest CAPA import",
    );

    res.status(500).json({
      error: "저장된 CAPA 자료를 불러오지 못했습니다.",
    });
  }
});

router.post(
  "/capa/import",
  upload.single("file"),
  async (req, res) => {
    try {
      if (!req.file) {
        res.status(400).json({
          error: "업로드할 엑셀 파일이 없습니다.",
        });

        return;
      }

      const originalName = Buffer.from(
        req.file.originalname,
        "latin1",
      ).toString("utf8");

      if (
        !originalName
          .toLowerCase()
          .endsWith(".xlsx")
      ) {
        res.status(400).json({
          error: ".xlsx 파일만 업로드할 수 있습니다.",
        });

        return;
      }

      const fileHash = crypto
        .createHash("sha256")
        .update(req.file.buffer)
        .digest("hex");

      const [existingBatch] = await db
        .select()
        .from(capaImportBatches)
        .where(
          eq(capaImportBatches.fileHash, fileHash),
        )
        .limit(1);

      if (existingBatch) {
        res.json({
          batch: existingBatch,
          duplicate: true,
        });

        return;
      }

      const parsedRows = await parseWorkbook(
        req.file.buffer,
      );

      const workDates = parsedRows
        .map(({ rawData }) =>
          excelDate(rawData["투입일"]),
        )
        .filter((value): value is string =>
          Boolean(value),
        )
        .sort();

      const manualEntries = await db
        .select()
        .from(capaWorkEntries)
        .where(
          isNotNull(
            capaWorkEntries.manualCategory,
          ),
        );

      const manualKey = (value: {
        person: string;
        customer: string;
        workDate: string | null;
        projectCode: string | null;
        constructionType: string | null;
        inputType: string | null;
        module: string | null;
        workDetail: string | null;
      }) =>
        [
          value.person,
          value.customer,
          value.workDate ?? "",
          value.projectCode ?? "",
          value.constructionType ?? "",
          value.inputType ?? "",
          value.module ?? "",
          value.workDetail ?? "",
        ].join("|||");

      const manualCategoryMap =
        new Map(
          manualEntries.map(
            (entry) => [
              manualKey(entry),
              entry.manualCategory,
            ],
          ),
        );

      const batch = await db.transaction(
        async (transaction) => {
          const [createdBatch] = await transaction
            .insert(capaImportBatches)
            .values({
              fileName: originalName,
              fileHash,
              rowCount: parsedRows.length,
              dateFrom: workDates[0] ?? null,
              dateTo:
                workDates[workDates.length - 1] ?? null,
            })
            .returning();

          const values = parsedRows.map(
            ({ sourceRow, rawData }) => ({
              batchId: createdBatch.id,
              sourceRow,
              projectCode:
                valueText(rawData["프로젝트코드"]) ||
                null,
              customer: valueText(
                rawData["고객사"],
              ),
              workDate: excelDate(
                rawData["투입일"],
              ),
              person: valueText(
                rawData["담당자"],
              ),
              projectType:
                valueText(rawData["프로젝트구분"]) ||
                null,
              constructionType:
                valueText(rawData["구축유형"]) ||
                null,
              inputType:
                valueText(rawData["투입구분"]) ||
                null,
              module:
                valueText(rawData["모듈"]) || null,
              workDetail:
                valueText(rawData["진행내용"]) ||
                null,
              effortMd:
                rawData["공수(M/D)"] === null
                  ? null
                  : String(rawData["공수(M/D)"]),
              manualCategory:
                manualCategoryMap.get(
                  manualKey({
                    person: valueText(
                      rawData["담당자"],
                    ),
                    customer: valueText(
                      rawData["고객사"],
                    ),
                    workDate: excelDate(
                      rawData["투입일"],
                    ),
                    projectCode:
                      valueText(
                        rawData["프로젝트코드"],
                      ) || null,
                    constructionType:
                      valueText(
                        rawData["구축유형"],
                      ) || null,
                    inputType:
                      valueText(
                        rawData["투입구분"],
                      ) || null,
                    module:
                      valueText(
                        rawData["모듈"],
                      ) || null,
                    workDetail:
                      valueText(
                        rawData["진행내용"],
                      ) || null,
                  }),
                ) ?? null,
              rawData,
            }),
          );

          for (
            let index = 0;
            index < values.length;
            index += 200
          ) {
            await transaction
              .insert(capaWorkEntries)
              .values(
                values.slice(index, index + 200),
              );
          }

          return createdBatch;
        },
      );

      res.status(201).json({
        batch,
        duplicate: false,
      });
    } catch (err) {
      req.log.error(
        { err },
        "Failed to import CAPA workbook",
      );

      const message =
        err instanceof Error
          ? err.message
          : "엑셀 데이터를 저장하지 못했습니다.";

      res.status(500).json({
        error: message,
      });
    }
  },
);

export default router;
