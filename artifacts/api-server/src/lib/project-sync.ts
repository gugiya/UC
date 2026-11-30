// These positions feed the dashboard's status, workload, and region calculations.
const REQUIRED_HEADERS = [
  [1, "프로젝트 코드"], [44, "구축지역"], [68, "개인진행"],
  [70, "표준공수"], [71, "투입공수"],
] as const;

export class ProjectSyncValidationError extends Error {}

export function currentWeek(now = new Date()): string {
  const local = new Date(`${now.toLocaleDateString("en-CA", { timeZone: "Asia/Seoul" })}T00:00:00Z`);
  local.setUTCDate(local.getUTCDate() - (local.getUTCDay() + 6) % 7);
  const monday = local.toISOString().slice(0, 10).replaceAll("-", ".");
  local.setUTCDate(local.getUTCDate() + 4);
  const friday = local.toISOString().slice(0, 10).replaceAll("-", ".");
  return `${monday}~${monday.slice(0, 4) === friday.slice(0, 4) ? friday.slice(5) : friday}`;
}

export function extractProjects(values: string[][], person: string, week: string): string[][] {
  const title = values.findIndex(row => row[0]?.includes("개인 프로젝트 리스트"));
  const header = values[title + 1];
  if (title < 0 || REQUIRED_HEADERS.some(([column, label]) => header?.[column] !== label)) {
    throw new ProjectSyncValidationError(`${person}: 개인 프로젝트 리스트의 항목 구성을 확인해주세요.`);
  }
  // Some employees use the same template without the final optional distance column.
  if (header[74]?.trim() && header[74].trim() !== "거리") {
    throw new ProjectSyncValidationError(`${person}: 거리 항목 구성을 확인해주세요.`);
  }
  const hasDistance = header[74]?.trim() === "거리";
  const rows: string[][] = [];
  const seen = new Set<string>();
  for (const row of values.slice(title + 2)) {
    if (row[0]?.trim().startsWith("■")) return rows;
    const code = row[1]?.trim();
    if (!code || !/^\d+$/.test(row[0]?.trim() ?? "")) continue;
    if (seen.has(code)) throw new ProjectSyncValidationError(`${person}: 프로젝트 코드가 중복되어 있습니다 (${code}).`);
    seen.add(code);
    rows.push([week, person, ...Array.from({ length: 74 }, (_, i) => i === 73 && !hasDistance ? "" : row[i + 1] ?? "")]);
  }
  throw new ProjectSyncValidationError(`${person}: 개인 프로젝트 리스트의 끝을 확인할 수 없습니다.`);
}

interface SyncStore {
  readExisting: () => Promise<string[][]>;
  readSource: (people: string[]) => Promise<(string[][] | null)[]>;
  appendRows: (rows: string[][]) => Promise<void>;
}

export async function synchronizeProjects(store: SyncStore, members: string[], now = new Date()) {
  const people = [...new Set(members.map(name => name.trim()).filter(Boolean))];
  if (!people.length) throw new ProjectSyncValidationError("팀원 관리에 동기화할 직원을 먼저 등록해주세요.");
  const week = currentWeek(now);
  const existing = await store.readExisting();
  if (existing[0]?.[0] !== "기준일" || existing[0]?.[1] !== "구축담당") {
    throw new ProjectSyncValidationError("원본데이터의 기준일/구축담당 항목을 확인해주세요.");
  }
  const imported = new Set(existing.slice(1).filter(row => String(row[0] ?? "").trim() === week).map(row => String(row[1] ?? "").trim()));
  const pending = people.filter(person => !imported.has(person));
  const result = { week, count: 0, skipped: true, totalMembers: people.length, syncedMembers: 0,
    existingMembers: people.length - pending.length, missingMembers: [] as string[], emptyMembers: [] as string[] };
  if (!pending.length) return result;
  const source = await store.readSource(pending);
  if (source.length !== pending.length) throw new ProjectSyncValidationError("직원별 원본 시트 응답 수가 일치하지 않습니다.");
  const rows: string[][] = [];
  pending.forEach((person, i) => {
    if (source[i] === null) { result.missingMembers.push(person); return; }
    const projects = extractProjects(source[i]!, person, week);
    if (!projects.length) { result.emptyMembers.push(person); return; }
    result.syncedMembers++;
    rows.push(...projects);
  });
  if (rows.length) {
    await store.appendRows(rows);
    result.count = rows.length;
    result.skipped = false;
  }
  return result;
}
