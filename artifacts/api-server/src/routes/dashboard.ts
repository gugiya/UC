import { Router, type IRouter } from "express";
import { ReplitConnectors } from "@replit/connectors-sdk";
import {
  GetDashboardSummaryQueryParams,
  GetByPersonQueryParams,
  GetProjectsQueryParams,
  GetRegionStatsQueryParams,
} from "@workspace/api-zod";

const router: IRouter = Router();

const SPREADSHEET_ID = "1otI3nSrCXhyfvMvI_0PcP42YoWvCleb_D83c0YdrYNM";

interface CacheEntry<T> {
  data: T;
  fetchedAt: number;
}
const cache = new Map<string, CacheEntry<unknown>>();
const CACHE_TTL_MS = 5 * 60 * 1000;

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

interface SheetRow {
  week: string;
  person: string;
  projectCode: string;
  customer: string;
  pm: string;
  status: string;
  product: string;
  module: string;
  progressStandard: string;
  contractAmount: string;
  orderDate: string;
  constructionType: string;
}

interface DistanceRow {
  week: string;
  person: string;
  region: string;
}

async function fetchSheetData(): Promise<{ projects: SheetRow[]; distances: DistanceRow[] }> {
  return getCached("sheet_all", async () => {
    const connectors = new ReplitConnectors();

    const [projRes, distRes] = await Promise.all([
      connectors.proxy(
        "google-sheet",
        `/v4/spreadsheets/${SPREADSHEET_ID}/values/${encodeURIComponent("원본데이터!A1:Z500")}`,
        { method: "GET" }
      ),
      connectors.proxy(
        "google-sheet",
        `/v4/spreadsheets/${SPREADSHEET_ID}/values/${encodeURIComponent("거리!A1:C500")}`,
        { method: "GET" }
      ),
    ]);

    const [projData, distData] = (await Promise.all([
      projRes.json(),
      distRes.json(),
    ])) as [SheetValuesResponse, SheetValuesResponse];

    const projRows = (projData.values ?? []).slice(1).filter((r) => r[0]);
    const distRows = (distData.values ?? []).slice(1).filter((r) => r[0]);

    const projects: SheetRow[] = projRows.map((r) => ({
      week: r[0] ?? "",
      person: r[1] ?? "",
      projectCode: r[2] ?? "",
      customer: r[3] ?? "",
      pm: r[12] ?? "",
      status: r[13] ?? "",
      product: r[7] ?? "",
      module: r[10] ?? "",
      progressStandard: r[24] ?? "",
      contractAmount: r[15] ?? "",
      orderDate: r[14] ?? "",
      constructionType: r[25] ?? "",
    }));

    const distances: DistanceRow[] = distRows.map((r) => ({
      week: r[0] ?? "",
      person: r[1] ?? "",
      region: r[2] ?? "",
    }));

    return { projects, distances };
  });
}

// GET /api/dashboard/weeks
router.get("/dashboard/weeks", async (req, res) => {
  try {
    const { projects } = await fetchSheetData();
    const weeks = [...new Set(projects.map((p) => p.week))].filter(Boolean).sort();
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

    const { projects } = await fetchSheetData();
    const filtered = week ? projects.filter((p) => p.week === week) : projects;
    const weeks = [...new Set(projects.map((p) => p.week))].filter(Boolean).sort();

    const statusCounts = { 진행: 0, 완료: 0, 보류: 0, 지연: 0 };
    for (const p of filtered) {
      if (p.status in statusCounts) {
        statusCounts[p.status as keyof typeof statusCounts]++;
      }
    }

    const persons = [...new Set(filtered.map((p) => p.person))].filter(Boolean);

    res.json({ totalProjects: filtered.length, statusCounts, totalPersons: persons.length, weeks });
  } catch (err) {
    req.log.error({ err }, "Failed to fetch summary");
    res.status(500).json({ error: "Failed to fetch data" });
  }
});

// GET /api/dashboard/by-person
router.get("/dashboard/by-person", async (req, res) => {
  try {
    const parsed = GetByPersonQueryParams.safeParse(req.query);
    const week = parsed.success ? parsed.data.week : undefined;

    const { projects, distances } = await fetchSheetData();
    const filteredProjects = week ? projects.filter((p) => p.week === week) : projects;
    const filteredDistances = week ? distances.filter((d) => d.week === week) : distances;

    const persons = [...new Set(filteredProjects.map((p) => p.person))].filter(Boolean).sort();

    const result = persons.map((name) => {
      const myProjects = filteredProjects.filter((p) => p.person === name);
      const myDistances = filteredDistances.filter((d) => d.person === name);

      const statusCounts = { 진행: 0, 완료: 0, 보류: 0, 지연: 0 };
      for (const p of myProjects) {
        if (p.status in statusCounts) {
          statusCounts[p.status as keyof typeof statusCounts]++;
        }
      }

      const progressRate =
        myProjects.length > 0
          ? Math.round((statusCounts["완료"] / myProjects.length) * 100)
          : 0;

      const regionMap = new Map<string, number>();
      for (const d of myDistances) {
        regionMap.set(d.region, (regionMap.get(d.region) ?? 0) + 1);
      }
      const topRegions = [...regionMap.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5)
        .map(([region, count]) => ({ region, count }));

      return { name, total: myProjects.length, statusCounts, progressRate, regionCount: myDistances.length, topRegions };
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

    const { projects } = await fetchSheetData();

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
      product: p.product,
      module: p.module,
      progressStandard: p.progressStandard,
      contractAmount: p.contractAmount,
      orderDate: p.orderDate,
      constructionType: p.constructionType,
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

    const { distances } = await fetchSheetData();

    let filtered = distances;
    if (week) filtered = filtered.filter((d) => d.week === week);
    if (person) filtered = filtered.filter((d) => d.person === person);

    const map = new Map<string, number>();
    for (const d of filtered) {
      const key = `${d.person}||${d.region}`;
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

export default router;
