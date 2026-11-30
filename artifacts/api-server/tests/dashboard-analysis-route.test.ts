import { test } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import {
  defaultPlan,
  type AnalysisProject,
} from "../src/lib/dashboard-analysis";
process.env.DATABASE_URL ||= "postgresql://localhost/analysis_unit_test";
const { createDashboardAnalysisRouter } =
  await import("../src/routes/dashboard-analysis");
const projects: AnalysisProject[] = [
  {
    week: "week",
    person: "김담당",
    customer: "고객A",
    projectCode: "P1",
    status: "지연",
    region: "부산",
    product: "ERP",
    contractedHours: 10,
    investedHours: 12,
  },
];
test("analysis HTTP route: validation, project-only, shared CAPA, provider plan and rate limit", async (t) => {
  delete process.env.OPENAI_API_KEY;
  let capaCalls = 0;
  const app = express();
  app.use(express.json());
  app.use(
    createDashboardAnalysisRouter({
      fetchProjects: async () => projects,
      getCapaSummary: async ({ week }) => {
        capaCalls++;
        return { week, batch: null, persons: [] };
      },
    }),
  );
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((r) => server.once("listening", r));
  t.after(() => new Promise<void>((r) => server.close(() => r())));
  const port = (server.address() as { port: number }).port;
  const fetchOriginal = globalThis.fetch;
  const post = (body: unknown) =>
    fetchOriginal(`http://127.0.0.1:${port}/dashboard/analysis`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  assert.equal((await post({})).status, 400);
  const project = await post({
    week: "week",
    question: "담당자별 투입공수를 비교해줘",
  });
  assert.equal(project.status, 200);
  assert.equal((await project.json()).rows[0]["투입공수"], 12);
  assert.equal(capaCalls, 0);
  const joined = await post({
    week: "week",
    question: "담당자별 구축현황과 CAPA를 함께 비교해줘",
  });
  assert.equal(joined.status, 200);
  assert.equal((await joined.json()).rows[0]["마감"], "CAPA 미등록");
  assert.equal(capaCalls, 1);
  assert.equal(
    (await post({ week: "week", question: "알 수 없는 질문" })).status,
    422,
  );
  process.env.OPENAI_API_KEY = "test-key";
  t.after(() => {
    delete process.env.OPENAI_API_KEY;
    globalThis.fetch = fetchOriginal;
  });
  globalThis.fetch = async (input, init) => {
    assert.equal(String(input), "https://api.openai.com/v1/responses");
    const sent = JSON.parse(String(init!.body));
    assert.equal(sent.store, false);
    assert.equal(sent.text.format.strict, true);
    assert.ok(sent.text.format.schema.properties.plan.properties.source);
    return new Response(
      JSON.stringify({
        status: "completed",
        output: [
          {
            content: [
              {
                type: "output_text",
                text: JSON.stringify({ supported: true, plan: defaultPlan() }),
              },
            ],
          },
        ],
      }),
      { status: 200 },
    );
  };
  const ai = await post({ week: "week", question: "공수 조회" });
  assert.equal(ai.status, 200);
  assert.equal((await ai.json()).mode, "ai");
  globalThis.fetch = async () =>
    new Response(
      JSON.stringify({
        status: "completed",
        output: [
          {
            content: [
              {
                type: "output_text",
                text: JSON.stringify({ supported: false, plan: defaultPlan() }),
              },
            ],
          },
        ],
      }),
      { status: 200 },
    );
  assert.equal(
    (await post({ week: "week", question: "지원 불가" })).status,
    422,
  );
  globalThis.fetch = async () => new Response("{}", { status: 401 });
  assert.equal(
    (await post({ week: "week", question: "인증 실패" })).status,
    502,
  );
  delete process.env.OPENAI_API_KEY;
  for (let i = 0; i < 6; i++)
    await post({ week: "week", question: "전체 프로젝트 현황" });
  assert.equal(
    (await post({ week: "week", question: "전체 프로젝트 현황" })).status,
    429,
  );
});
