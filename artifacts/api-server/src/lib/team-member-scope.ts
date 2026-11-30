import { scopeRows } from "./uc-access";
import { pool } from "@workspace/db";

export function filterExcludedPeople<T extends { person: string }>(rows: T[], excludedNames: Iterable<string>): T[] {
  const excluded = new Set(Array.from(excludedNames, name => name.trim()).filter(Boolean));
  return rows.filter(row => !excluded.has(row.person.trim()));
}

// Filter after the source-data cache so saving an exclusion takes effect on the next request.
export async function applyTeamMemberScope<T extends { person: string }>(rows: T[]): Promise<T[]> {
  const result = await pool.query<{ name: string }>("SELECT name FROM team_members WHERE is_excluded = true");
  return scopeRows(filterExcludedPeople(rows, result.rows.map(row => row.name)));
}
