import { pool } from "@workspace/db";
import { Router, type IRouter } from "express";
import { applyTeamMemberScope } from "../lib/team-member-scope";
import { google } from "googleapis";
import { randomBytes } from "node:crypto";
import { synchronizeProjects, ProjectSyncValidationError } from "../lib/project-sync";
import {
  GetDashboardSummaryQueryParams,
  GetByPersonQueryParams,
  GetProjectsQueryParams,
  GetRegionStatsQueryParams,
  AdminSheetAccessBody,
} from "@workspace/api-zod";

const router: IRouter = Router();

const SPREADSHEET_ID = "1otI3nSrCXhyfvMvI_0PcP42YoWvCleb_D83c0YdrYNM";
const auth = new google.auth.GoogleAuth({
  keyFile: process.env.GOOGLE_APPLICATION_CREDENTIALS,
  scopes: ["https://www.googleapis.com/auth/spreadsheets"],
});

const sheets = google.sheets({
  version: "v4",
  auth,
});
interface CacheEntry<T> {
  data: T;
  fetchedAt: number;
}
const cache = new Map<string, CacheEntry<unknown>>();
const CACHE_TTL_MS = 5 * 60 * 1000;

// 구글시트 원본데이터를 마지막으로 실제 조회한 시각 (캐시 미스 시 갱신)
let sheetFetchedAt = 0;

async function getCached<T>(key: string, fetcher: () => Promise<T>): Promise<T> {
  const entry = cache.get(key) as CacheEntry<T> | undefined;
  if (entry && Date.now() - entry.fetchedAt < CACHE_TTL_MS) {
    return entry.data;
  }
  const data = await fetcher();
  cache.set(key, { data, fetchedAt: Date.now() });
  return data;
}

interface SheetValuesResponse {
  values?: string[][];
}

export interface SheetRow {
  week: string;
  person: string;
  projectCode: string;
  customer: string;
  pm: string;
  status: string;
  constructionStatus?: string;
  product: string;
  module: string;
  progressStandard: string;
  contractAmount: string;
  constructionStartDate: string; // AC열 index 28
  constructionEndDate: string;   // AE열 index 30
  constructionType: string;
  contractedHours: number;       // AI열 index 34 표준공수(계약공수)
  investedHours: number;         // AK열 index 36 투입공수
  // AT열(index 45): "구축지역" — "부산/부산시 해운대구" 형식에서 "/" 앞 내용만 사용
  region: string;
  // AT열(index 45) "/" 뒷부분 상세 지역 (예: "경남 사천시") — 프로젝트 상세에서만 사용
  regionFull: string;
  // BX열(index 75): 이동거리 (장거리/중거리/단거리)
  travelDistance: string;
  // AA열(index 26): 구축접수일 ("YYYY-MM-DD" 날짜 형식)
  constructionReceiptDate: string;
}

function extractRegion(raw: string): string {
  if (!raw) return "";
  return raw.split("/")[0].trim();
}

// AT열에서 "/" 뒷부분(시·군 등 상세)만 추출. "/"가 없으면 원본 그대로. (예: "경남/경남 사천시" → "경남 사천시")
function extractRegionDetail(raw: string): string {
  if (!raw) return "";
  const idx = raw.indexOf("/");
  return (idx === -1 ? raw : raw.slice(idx + 1)).trim();
}

// "YYYY년 MM월 N주차" → 해당 주차의 월요일~uae08요일 (YYYY-MM-DD)
function getWeekRange(
  weekLabel: string,
): { monday: string; friday: string } | null {

  // 형식1 : 2026.07.20~07.24
  let m = weekLabel.match(
    /^(\d{4})\.(\d{2})\.(\d{2})~(?:(\d{4})\.)?(\d{2})\.(\d{2})$/,
  );

  if (m) {
    return {
      monday: `${m[1]}-${m[2]}-${m[3]}`,
      friday: `${m[4] ?? m[1]}-${m[5]}-${m[6]}`,
    };
  }

  // 형식2 : 2026년 7월 4주차
  m = weekLabel.match(/(\d{4})\s*년\s*(\d{1,2})\s*월\s*(\d{1,2})\s*주차/);

  if (!m) return null;

  const year = Number(m[1]);
  const month = Number(m[2]);
  const weekNum = Number(m[3]);

  const firstDay = new Date(year, month - 1, 1);
  const firstDayWeekday = firstDay.getDay();

  let firstMonday: Date;

  if (firstDayWeekday === 1) {
    firstMonday = firstDay;
  } else if (firstDayWeekday === 0) {
    firstMonday = new Date(year, month - 1, 2);
  } else {
    firstMonday = new Date(year, month - 1, 1 + (8 - firstDayWeekday));
  }

  const monday = new Date(firstMonday);
  monday.setDate(firstMonday.getDate() + (weekNum - 1) * 7);

  const friday = new Date(monday);
  friday.setDate(monday.getDate() + 4);

  const fmt = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

  return {
    monday: fmt(monday),
    friday: fmt(friday),
  };
}

// AA열 YYYY-MM-DD 날짜가 주차 범위(?) 월요일~uae08요일)에 포함되는지
function isReceiptInWeek(receiptDate: string, weekLabel: string): boolean {
  if (!receiptDate || !weekLabel) return false;
  const range = getWeekRange(weekLabel);
  if (!range) return false;
  return receiptDate >= range.monday && receiptDate <= range.friday;
}

// "YYYY년 MM월 N주차" 를 연/월/주차 순으로 비교 (문자열 정렬 시 10주차가 2주차보다 앞서는 문제 방지)
function compareWeeks(a: string, b: string): number {
  const parse = (s: string): [number, number, number] => {
    const m = s.match(/(\d+)\s*년.*?(\d+)\s*월.*?(\d+)\s*주차/);
    return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : [0, 0, 0];
  };
  const [ay, am, aw] = parse(a);
  const [by, bm, bw] = parse(b);
  return ay - by || am - bm || aw - bw || a.localeCompare(b);
}

export async function fetchProjects(): Promise<SheetRow[]> {
  const projects = await getCached("sheet_projects", async () => {
    const response = await sheets.spreadsheets.values.get({
  spreadsheetId: SPREADSHEET_ID,
  range: "원본데이터!A1:BZ",
});

const data = {
  values: response.data.values ?? [],
} as SheetValuesResponse;
    const rows = (data.values ?? []).slice(1).filter((r) => r[0]);
    sheetFetchedAt = Date.now();

    return rows.map((r) => ({
      week: r[0] ?? "",
      person: r[1] ?? "",
      projectCode: r[2] ?? "",
      customer: r[3] ?? "",
      pm: r[12] ?? "",
      status: r[69]?.trim() || "대기",  // BR열 개인진행 (빈값=대기)
      constructionStatus: r[13]?.trim() || undefined, // N열 구축상태
      product: r[7] ?? "",
      module: r[10] ?? "",
      progressStandard: r[24] ?? "",
      contractAmount: r[15] ?? "",
      constructionStartDate: r[28] ?? "",
      constructionEndDate: r[30] ?? "",
      constructionType: r[25] ?? "",
      contractedHours: parseFloat(r[71] ?? "0") || 0,  // BT열 표준공수
      investedHours: parseFloat(r[72] ?? "0") || 0,   // BU열 투입공수
      region: extractRegion(r[45] ?? ""),
      regionFull: extractRegionDetail(r[45] ?? ""),
      travelDistance: r[75]?.trim() ?? "",
      constructionReceiptDate: (r[26] ?? "").trim(),
    }));
  });
  return applyTeamMemberScope(projects);
}

// GET /api/dashboard/weeks
router.get("/dashboard/weeks", async (req, res) => {
  try {
    const projects = await fetchProjects();
    const weeks = [...new Set(projects.map((p) => p.week))].filter(Boolean).sort(compareWeeks);
    res.json(weeks);
  } catch (err) {
    req.log.error({ err }, "Failed to fetch weeks");
    res.status(500).json({ error: "Failed to fetch data" });
  }
});

// GET /api/dashboard/summary
router.get("/dashboard/summary", async (req, res) => {
  try {
    const parsed = GetDashboardSummaryQueryParams.safeParse(req.query);
    const week = parsed.success ? parsed.data.week : undefined;

    const projects = await fetchProjects();
    const filtered = week ? projects.filter((p) => p.week === week) : projects;
    const weeks = [...new Set(projects.map((p) => p.week))].filter(Boolean).sort(compareWeeks);

    const statusCounts = { 대기: 0, 진행: 0, 완료: 0, 지연: 0, 보류: 0 };
    for (const p of filtered) {
      if (p.status in statusCounts) {
        statusCounts[p.status as keyof typeof statusCounts]++;
      }
    }

    const persons = [...new Set(filtered.map((p) => p.person))].filter(Boolean);
    const products = [...new Set(filtered.map((p) => p.product))].filter(Boolean).sort();
    const regions = [...new Set(filtered.map((p) => p.region))].filter(Boolean).sort();
    const weeklyNewCount = week
      ? filtered.filter((p) => isReceiptInWeek(p.constructionReceiptDate, week)).length
      : 0;

    res.json({
      totalProjects: filtered.length,
      statusCounts,
      totalPersons: persons.length,
      weeks,
      products,
      regions,
      weeklyNewCount,
      dataFetchedAt: sheetFetchedAt ? new Date(sheetFetchedAt).toISOString() : undefined,
    });
  } catch (err) {
    req.log.error({ err }, "Failed to fetch summary");
    res.status(500).json({ error: "Failed to fetch data" });
  }
});

// GET /api/dashboard/by-person
router.get("/dashboard/by-person", async (req, res) => {
  try {
    const parsed = GetByPersonQueryParams.safeParse(req.query);
    const { week, status, product, region } = parsed.success
      ? parsed.data
      : { week: undefined, status: undefined, product: undefined, region: undefined };

    const projects = await fetchProjects();
    let filtered = projects;
    if (week) filtered = filtered.filter((p) => p.week === week);
    if (status) filtered = filtered.filter((p) => p.status === status);
    if (product) filtered = filtered.filter((p) => p.product === product);
    if (region) filtered = filtered.filter((p) => p.region === region);

    const persons = [...new Set(filtered.map((p) => p.person))].filter(Boolean).sort();

    const result = persons.map((name) => {
      const myProjects = filtered.filter((p) => p.person === name);

      const statusCounts = { 대기: 0, 진행: 0, 완료: 0, 지연: 0, 보류: 0 };
      for (const p of myProjects) {
        if (p.status in statusCounts) {
          statusCounts[p.status as keyof typeof statusCounts]++;
        }
      }

      const totalContracted = myProjects.reduce((s, p) => s + p.contractedHours, 0);
      const totalInvested = myProjects.reduce((s, p) => s + p.investedHours, 0);
      const progressRate = totalContracted > 0
        ? Math.min(Math.round((totalInvested / totalContracted) * 100), 100)
        : 0;

      // AT열에서 추출한 지역 집계 (빈 지역 제외)
      const regionMap = new Map<string, number>();
      for (const p of myProjects) {
        if (p.region) {
          regionMap.set(p.region, (regionMap.get(p.region) ?? 0) + 1);
        }
      }
      const topRegions = [...regionMap.entries()]
        .sort((a, b) => b[1] - a[1])
        .map(([region, count]) => ({ region, count }));

      const regionCount = myProjects.filter((p) => p.region).length;

      const ctMap = new Map<string, number>();
      for (const p of myProjects) {
        if (p.constructionType) {
          ctMap.set(p.constructionType, (ctMap.get(p.constructionType) ?? 0) + 1);
        }
      }
      const constructionTypes = [...ctMap.entries()]
        .sort((a, b) => b[1] - a[1])
        .map(([type, count]) => ({ type, count }));

      // BX열 이동거리 집계
      const tdMap = new Map<string, number>();
      for (const p of myProjects) {
        if (p.travelDistance) {
          tdMap.set(p.travelDistance, (tdMap.get(p.travelDistance) ?? 0) + 1);
        }
      }
      const travelDistanceCounts = Object.fromEntries(tdMap);

      // AA열 구축접수일 기준 신규/기존 대기 건수 집계
      const pendingNew = myProjects.filter(
        (p) => p.status === "대기" && isReceiptInWeek(p.constructionReceiptDate, week ?? "")
      ).length;
      const pendingExisting = myProjects.filter(
        (p) => p.status === "대기" && !isReceiptInWeek(p.constructionReceiptDate, week ?? "")
      ).length;
      const weeklyNewCount = myProjects.filter(
        (p) => isReceiptInWeek(p.constructionReceiptDate, week ?? "")
      ).length;
      const weeklyNewPendingCount = myProjects.filter(
        (p) => p.status === "대기" && isReceiptInWeek(p.constructionReceiptDate, week ?? "")
      ).length;

      return {
        name,
        total: myProjects.length,
        statusCounts,
        progressRate,
        regionCount,
        topRegions,
        totalContractedHours: Math.round(totalContracted * 10) / 10,
        totalInvestedHours: Math.round(totalInvested * 10) / 10,
        constructionTypes,
        travelDistanceCounts,
        pendingNew,
        pendingExisting,
        weeklyNewCount,
        weeklyNewPendingCount,
      };
    });

    res.json(result);
  } catch (err) {
    req.log.error({ err }, "Failed to fetch by-person");
    res.status(500).json({ error: "Failed to fetch data" });
  }
});

// GET /api/dashboard/projects
router.get("/dashboard/projects", async (req, res) => {
  try {
    const parsed = GetProjectsQueryParams.safeParse(req.query);
    const { week, person, status } = parsed.success
      ? parsed.data
      : { week: undefined, person: undefined, status: undefined };

    const projects = await fetchProjects();

    let filtered = projects;
    if (week) filtered = filtered.filter((p) => p.week === week);
    if (person) filtered = filtered.filter((p) => p.person === person);
    if (status) filtered = filtered.filter((p) => p.status === status);

    const result = filtered.map((p) => ({
      week: p.week,
      person: p.person,
      projectCode: p.projectCode,
      customer: p.customer,
      pm: p.pm,
      status: p.status,
      constructionStatus: p.constructionStatus,
      product: p.product,
      module: p.module,
      progressStandard: p.progressStandard,
      contractAmount: p.contractAmount,
      constructionStartDate: p.constructionStartDate,
      constructionEndDate: p.constructionEndDate,
      constructionType: p.constructionType,
      region: p.region,
      regionFull: p.regionFull,
      contractedHours: p.contractedHours,
      investedHours: p.investedHours,
      travelDistance: p.travelDistance,
      constructionReceiptDate: p.constructionReceiptDate,
    }));

    res.json(result);
  } catch (err) {
    req.log.error({ err }, "Failed to fetch projects");
    res.status(500).json({ error: "Failed to fetch data" });
  }
});

// GET /api/dashboard/region-stats
router.get("/dashboard/region-stats", async (req, res) => {
  try {
    const parsed = GetRegionStatsQueryParams.safeParse(req.query);
    const { week, person } = parsed.success
      ? parsed.data
      : { week: undefined, person: undefined };

    const projects = await fetchProjects();

    let filtered = projects;
    if (week) filtered = filtered.filter((p) => p.week === week);
    if (person) filtered = filtered.filter((p) => p.person === person);

    const map = new Map<string, number>();
    for (const p of filtered) {
      if (!p.region) continue;
      const key = `${p.person}||${p.region}`;
      map.set(key, (map.get(key) ?? 0) + 1);
    }

    const result = [...map.entries()]
      .map(([key, count]) => {
        const [personName, region] = key.split("||");
        return { person: personName, region, count };
      })
      .sort((a, b) => b.count - a.count);

    res.json(result);
  } catch (err) {
    req.log.error({ err }, "Failed to fetch region stats");
    res.status(500).json({ error: "Failed to fetch data" });
  }
});

// GET /api/dashboard/weekly-trend
router.get("/dashboard/weekly-trend", async (req, res) => {
  try {
    const projects = await fetchProjects();
    const weeks = [...new Set(projects.map((p) => p.week))].filter(Boolean).sort(compareWeeks);

    const allPersons = [...new Set(projects.map((p) => p.person))].filter(Boolean).sort();

    const result = weeks.map((week) => {
      const weekProjects = projects.filter((p) => p.week === week);
      const statusCounts = { 대기: 0, 진행: 0, 완료: 0, 지연: 0, 보류: 0 };
      const personStatus = new Map<string, { 대기: number; 진행: number; 완료: number; 지연: number; 보류: number }>();
      for (const p of weekProjects) {
        if (p.status in statusCounts) {
          statusCounts[p.status as keyof typeof statusCounts]++;
        }
        if (p.person) {
          let sc = personStatus.get(p.person);
          if (!sc) {
            sc = { 대기: 0, 진행: 0, 완료: 0, 지연: 0, 보류: 0 };
            personStatus.set(p.person, sc);
          }
          if (p.status in sc) {
            sc[p.status as keyof typeof sc]++;
          }
        }
      }
      const persons = allPersons.map((name) => {
        const sc = personStatus.get(name) ?? { 대기: 0, 진행: 0, 완료: 0, 지연: 0, 보류: 0 };
        const total = sc.대기 + sc.진행 + sc.완료 + sc.지연 + sc.보류;
        return { name, total, statusCounts: sc };
      });
      return { week, total: weekProjects.length, statusCounts, persons };
    });

    res.json(result);
  } catch (err) {
    req.log.error({ err }, "Failed to fetch weekly trend");
    res.status(500).json({ error: "Failed to fetch data" });
  }
});

// 관리자 로그인 무차별 대입 방지: IP별 시도 제한 (15분 윈도우, 5회 초과 시 차단)
const ADMIN_MAX_ATTEMPTS = 5;
const ADMIN_WINDOW_MS = 15 * 60 * 1000;
const adminAttempts = new Map<string, { count: number; firstAt: number }>();

// 새로고침 남용 방지: IP별 최소 간격 제한 (Sheets API 과다 호출/쿼터 소모 방지)
const REFRESH_MIN_INTERVAL_MS = 5 * 1000;
const refreshLastAt = new Map<string, number>();

// POST /api/dashboard/refresh — 인메모리 캐시를 비워 다음 요청 시 구글시트에서 최신 데이터 재조회
router.post("/dashboard/refresh", (req, res) => {
  const ip = req.ip ?? "unknown";
  const now = Date.now();
  const last = refreshLastAt.get(ip);
  if (last && now - last < REFRESH_MIN_INTERVAL_MS) {
    res.status(429).json({ error: "잠시 후 다시 시도해주세요" });
    return;
  }
  refreshLastAt.set(ip, now);
  cache.clear();
  req.log.info("Dashboard cache cleared by refresh request");
  res.json({ ok: true });
});

export const adminSessions = new Map<string, number>();
let syncInProgress = false;

router.get("/admin/sync-targets", async (req,res) => {
  if(res.locals.ucScope?.role !== "admin") {res.status(403).json({error:"UC 전체 관리자만 확인할 수 있습니다."});return;}
  try {
    const result = await pool.query("SELECT count(DISTINCT btrim(name))::integer AS count FROM team_members");
    res.json({count:result.rows[0].count});
  } catch(err) { req.log.error({err},"Sync target lookup failed");res.status(500).json({error:"동기화 대상 인원을 확인하지 못했습니다."}); }
});

router.post("/admin/sync", async (req, res) => {
  const token = req.headers.authorization?.replace(/^Bearer /, "") ?? "";
  if ((adminSessions.get(token) ?? 0) <= Date.now()) {
    adminSessions.delete(token);
    res.status(401).json({ error: "관리자 인증이 만료되었습니다. 다시 인증해주세요." });
    return;
  }
  if (syncInProgress) {
    res.status(409).json({ error: "동기화가 진행 중입니다. 잠시 후 다시 확인해주세요." });
    return;
  }
  syncInProgress = true;
  try {
    const members = (await pool.query<{name:string}>("SELECT DISTINCT btrim(name) AS name FROM team_members ORDER BY name")).rows.map(member=>member.name);
    const result = await synchronizeProjects({
      readExisting: async () => {
        const response = await sheets.spreadsheets.values.get({
          spreadsheetId: SPREADSHEET_ID, range: "'원본데이터'!A1:B",
        });
        return response.data.values ?? [];
      },
      readSource: async (people) => {
        const sourceId = "1gov64x2onIb0n9jlpEqWxKHWTQ_wC21gO-8TmOXbnBQ";
        const metadata = await sheets.spreadsheets.get({spreadsheetId:sourceId,fields:"sheets.properties.title"});
        const titles = new Set(metadata.data.sheets?.map(sheet=>sheet.properties?.title));
        const available = people.filter(person=>titles.has(person));
        if(!available.length) return people.map(()=>null);
        const response = await sheets.spreadsheets.values.batchGet({
          spreadsheetId: sourceId,
          ranges: available.map(person => `'${person.replaceAll("'", "''")}'!A1:BW`),
          valueRenderOption: "FORMATTED_VALUE",
        });
        if(response.data.valueRanges?.length !== available.length) throw new ProjectSyncValidationError("직원별 원본 시트 응답 수가 일치하지 않습니다.");
        const values = new Map(available.map((person,i)=>[person,response.data.valueRanges![i].values ?? []]));
        return people.map(person=>values.get(person) ?? null);
      },
      appendRows: async (rows) => {
        // Append all validated new employees together; RAW never executes source formulas.
        await sheets.spreadsheets.values.append({
          spreadsheetId: SPREADSHEET_ID, range: "'원본데이터'!A:BX",
          valueInputOption: "RAW", insertDataOption: "INSERT_ROWS",
          requestBody: { values: rows },
        });
      },
    }, members);
    cache.clear();
    res.json(result);
  } catch (err) {
    req.log.error({ err }, "Project sync failed");
    if (err instanceof ProjectSyncValidationError) {
      res.status(422).json({ error: err.message });
      return;
    }
    const code = (err as { code?: number }).code;
    res.status(500).json({ error: code === 403
      ? "구글시트 접근 권한이 없습니다. 서버 계정에 원본 시트 조회 권한과 관리용 시트 편집 권한을 설정해주세요."
      : "동기화에 실패했습니다. 시트 접근 권한과 개인 프로젝트 리스트 구성을 확인한 후 다시 시도해주세요." });
  } finally {
    syncInProgress = false;
  }
});

// POST /api/admin/sheet-access
router.post("/admin/sheet-access", (req, res) => {
  // app 에서 'trust proxy' 설정으로 req.ip 가 신뢰 가능한 클라이언트 IP 를 반환
  const ip = req.ip ?? "unknown";
  const now = Date.now();
  const entry = adminAttempts.get(ip);

  if (entry && now - entry.firstAt > ADMIN_WINDOW_MS) {
    adminAttempts.delete(ip);
  }
  const current = adminAttempts.get(ip);
  if (current && current.count >= ADMIN_MAX_ATTEMPTS) {
    res.status(429).json({ error: "시도 횟수를 초과했습니다. 잠시 후 다시 시도해주세요" });
    return;
  }

  const parsed = AdminSheetAccessBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "비밀번호를 입력해주세요" });
    return;
  }

  const expected = process.env.ADMIN_PASSWORD;
  if (!expected) {
    req.log.error("ADMIN_PASSWORD is not configured");
    res.status(500).json({ error: "관리자 비밀번호가 설정되지 않았습니다" });
    return;
  }

  if (parsed.data.password !== expected) {
    const next = current ?? { count: 0, firstAt: now };
    next.count += 1;
    adminAttempts.set(ip, next);
    req.log.warn({ ip, attempts: next.count }, "Admin access failed");
    res.status(401).json({ error: "비밀번호가 일치하지 않습니다" });
    return;
  }

  adminAttempts.delete(ip);
  for (const [token, expiresAt] of adminSessions) {
    if (expiresAt <= now) adminSessions.delete(token);
  }
  const token = randomBytes(32).toString("hex");
  adminSessions.set(token, now + 30 * 60 * 1000);
  res.setHeader("Cache-Control", "no-store");
  res.json({ url: `https://docs.google.com/spreadsheets/d/${SPREADSHEET_ID}/edit?gid=756059077#gid=756059077`, token });
});

export default router;
