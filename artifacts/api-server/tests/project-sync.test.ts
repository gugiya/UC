import { test } from "node:test";
import assert from "node:assert/strict";
import { currentWeek, extractProjects, synchronizeProjects } from "../src/lib/project-sync";

const header = Array<string>(75).fill("");
header[1] = "프로젝트 코드";
header[44] = "구축지역";
header[68] = "개인진행";
header[70] = "표준공수";
header[71] = "투입공수";
header[74] = "거리";
function project(code: string, status = "진행") {
  const row = Array<string>(75).fill("");
  row[0] = "1";
  row[1] = code;
  row[2] = "고객사";
  row[68] = status;
  row[70] = "3";
  row[71] = "1";
  row[74] = "장거리";
  return row;
}
const prefix = [["2"], ["■ 개인 프로젝트 리스트"], header];

test("Korean current week covers Monday through Friday including weekends and UTC boundary", () => {
  assert.equal(currentWeek(new Date("2026-10-18T15:00:00Z")), "2026.10.19~10.23");
  assert.equal(currentWeek(new Date("2026-10-25T14:59:59Z")), "2026.10.19~10.23");
  assert.equal(currentWeek(new Date("2026-10-25T15:00:00Z")), "2026.10.26~10.30");
  assert.equal(currentWeek(new Date("2026-12-31T00:00:00Z")), "2026.12.28~2027.01.01");
});

test("only personal list imports, with statuses retained and destination columns aligned", () => {
  const rows = extractProjects([...prefix, project("P1", "완료"), [], project("P2", "보류"),
    ["■ 금주 프로젝트 투입공수 상세"], project("EXCLUDED")], "김선국", "week");
  assert.equal(rows.length, 2);
  assert.equal(rows[0].length, 76);
  assert.deepEqual(rows[0].slice(0, 4), ["week", "김선국", "P1", "고객사"]);
  assert.equal(rows[0][69], "완료");
  assert.equal(rows[1][69], "보류");
  assert.equal(rows[0][71], "3");
  assert.equal(rows[0][72], "1");
  assert.equal(rows[0][75], "장거리");
});

test("same project in different team tabs keeps both individual records", () => {
  const values = [...prefix, project("P1"), ["■ 다음 구역"]];
  const rows = ["김선국", "박정호"].flatMap(person => extractProjects(values, person, "week"));
  assert.deepEqual(rows.map(row => row[1]), ["김선국", "박정호"]);
});

test("duplicate source codes or broken sections fail before any data can be saved", () => {
  assert.throws(() => extractProjects([...prefix, project("P1"), project("P1"), ["■ 다음"]], "김선국", "week"), /중복/);
  assert.throws(() => extractProjects([...prefix, project("P1")], "김선국", "week"), /끝/);
  assert.throws(() => extractProjects([], "김선국", "week"), /항목/);
});

test("shifted status or workload columns reject the import", () => {
  for (const column of [44, 68, 70, 71]) {
    const changedHeader = [...header];
    changedHeader[column] = "変更";
    assert.throws(() => extractProjects([["2"], ["■ 개인 프로젝트 리스트"], changedHeader,
      project("P1"), ["■ 다음"]], "김선국", "week"), /항목/);
  }
});

test("all 41 registered employees are imported; retry preserves edits and newly registered people are appended", async () => {
  const members = Array.from({length:41},(_,i)=>`직원${i+1}`);
  const existing = [["기준일", "구축담당"]];
  const reads: string[][] = [];
  let writes = 0;
  const store = {
    readExisting: async () => existing,
    readSource: async (people:string[]) => { reads.push(people); return people.map(()=>[...prefix,project("P1"),["■ 다음"]]); },
    appendRows: async (rows:string[][]) => { writes++; existing.push(...rows); },
  };
  const now = new Date("2026-10-21T00:00:00Z");
  assert.equal((await synchronizeProjects(store,members.slice(0,7),now)).count,7);
  existing[1][3]="수동 수정";
  const expanded=await synchronizeProjects(store,members,now);
  assert.equal(expanded.count,34);assert.equal(expanded.syncedMembers,34);assert.equal(expanded.existingMembers,7);assert.equal(expanded.totalMembers,41);
  assert.equal(existing[1][3],"수동 수정");assert.deepEqual(reads[1],members.slice(7));
  const retry=await synchronizeProjects(store,members,now);assert.equal(retry.count,0);assert.equal(retry.skipped,true);assert.equal(retry.existingMembers,41);
  assert.equal(writes,2);assert.equal(reads.length,2);
  assert.equal((await synchronizeProjects(store,members,new Date("2026-10-28T00:00:00Z"))).count,41);
});

test("missing sheets and valid empty lists are reported without blocking other employees", async()=>{
 let saved:string[][]=[];
 const result=await synchronizeProjects({readExisting:async()=>[["기준일","구축담당"]],readSource:async()=>[[...prefix,project("P1"),["■ 다음"]],null,[...prefix,["■ 다음"]]],appendRows:async rows=>{saved=rows;}},["등록직원","시트없음","프로젝트없음"]);
 assert.equal(result.count,1);assert.equal(result.syncedMembers,1);assert.deepEqual(result.missingMembers,["시트없음"]);assert.deepEqual(result.emptyMembers,["프로젝트없음"]);assert.equal(saved[0][1],"등록직원");
});

test("invalid sheets abort all writes, and response alignment and empty rosters are validated",async()=>{
 let writes=0;
 const store={readExisting:async()=>[["기준일","구축담당"]],readSource:async()=>[[...prefix,project("P1"),["■ 다음"]],[]],appendRows:async()=>{writes++;}};
 await assert.rejects(synchronizeProjects(store,["직원1","직원2"]),/항목/);assert.equal(writes,0);
 await assert.rejects(synchronizeProjects({...store,readSource:async()=>[]},["직원1"]),/응답/);
 await assert.rejects(synchronizeProjects(store,[]),/등록/);
});

test("duplicate trimmed names import once and absent source data causes no empty write",async()=>{
 let writes=0;
 const result=await synchronizeProjects({readExisting:async()=>[["기준일","구축담당"]],readSource:async people=>{assert.deepEqual(people,["직원"]);return [null];},appendRows:async()=>{writes++;}},["직원"," 직원 "]);
 assert.equal(result.totalMembers,1);assert.equal(result.skipped,true);assert.equal(writes,0);
});

test("the optional distance column may be absent without shifting other values",()=>{
 const noDistance=[...header];noDistance[74]="";
 const rows=extractProjects([["■ 개인 프로젝트 리스트"],noDistance,project("P1"),["■ 다음"]],"직원","week");
 assert.equal(rows[0][69],"진행");assert.equal(rows[0][71],"3");assert.equal(rows[0][72],"1");assert.equal(rows[0][75],"");
 const wrongDistance=[...header];wrongDistance[74]="알수없는항목";
 assert.throws(()=>extractProjects([["■ 개인 프로젝트 리스트"],wrongDistance,project("P1"),["■ 다음"]],"직원","week"),/거리/);
});
