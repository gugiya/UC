# UC2Cell 구축현황 대시보드

더존비즈온 ERP컨설팅팀의 주간 구축현황을 담당자별로 한눈에 관리하는 대시보드입니다.

## Run & Operate

- `pnpm --filter @workspace/api-server run dev` — API 서버 실행 (port 8080)
- `pnpm --filter @workspace/erp-dashboard run dev` — 프론트엔드 실행
- `pnpm run typecheck` — 전체 타입체크
- `pnpm run build` — 전체 빌드
- `pnpm --filter @workspace/api-spec run codegen` — OpenAPI 스펙에서 훅/스키마 재생성

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- Frontend: React + Vite + TailwindCSS + shadcn/ui + Recharts
- API: Express 5
- DB: 없음 (Google Sheets를 직접 데이터 소스로 사용)
- 인증: `@replit/connectors-sdk` → Google Sheets OAuth 프록시
- Validation: Zod (`zod/v4`), `drizzle-zod`
- API codegen: Orval (from OpenAPI spec)
- Build: esbuild (CJS bundle)

## Where things live

- `lib/api-spec/openapi.yaml` — API 계약 (source of truth)
- `artifacts/api-server/src/routes/dashboard.ts` — 대시보드 API 라우트 (Google Sheets 연동)
- `artifacts/erp-dashboard/src/` — 프론트엔드 (React)
- `lib/api-client-react/src/generated/` — 생성된 React Query 훅
- `lib/api-zod/src/generated/` — 생성된 Zod 스키마

## Architecture decisions

- **DB 없음**: 구글 시트 자체가 원본 데이터이므로 별도 DB 없이 Google Sheets API를 직접 호출
- **5분 인메모리 캐시**: 매 요청마다 Sheets API를 호출하지 않도록 서버에서 캐싱
- **`@replit/connectors-sdk`**: Google OAuth 토큰 갱신을 SDK에서 자동 처리
- **Contract-first**: OpenAPI 스펙 → Orval codegen → 프론트엔드 훅 순서로 개발

## Product

- 주차 선택 (동적으로 시트에서 가져옴)
- 전체 요약: 총 프로젝트 수, 진행/완료/보류/지연 건수
- 담당자별 카드: 진행률 바, 상태별 건수, 이동지역 현황
- 카드 클릭 시 해당 담당자의 프로젝트 상세 목록 슬라이드-오버

## Google Sheets 연동 정보

- Spreadsheet ID: `1otI3nSrCXhyfvMvI_0PcP42YoWvCleb_D83c0YdrYNM`
- 사용 시트: `원본데이터` 단일 시트만 사용 (이동지역도 원본데이터의 AT열(index 45)에서 추출). `거리` 등 다른 시트는 코드에서 읽지 않음
- 관리자 모드: 헤더의 "관리자 모드" 버튼 → 비밀번호(`ADMIN_PASSWORD` 시크릿) 검증 → 성공 시 원본데이터 구글시트를 새 탭으로 열기. 비밀번호는 서버에서만 검증(POST `/api/admin/sheet-access`), IP별 무차별 대입 방지(15분/5회)
- Connection ID: `conn_google-sheet_01KVYXKETDZMXAP8N950N19VHT`

## User preferences

_Populate as you build — explicit user instructions worth remembering across sessions._

## Gotchas

- Google Sheets 캐시 TTL: 5분. 즉시 반영이 필요하면 API 서버 재시작
- `@import url(...)` 는 CSS 파일 맨 위에 위치해야 함 (PostCSS 규칙)
- API 서버에 `@replit/connectors-sdk` 의존성이 필요함 (Replit 환경에서만 동작)

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details
