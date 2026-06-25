---
name: Google Sheets server-side auth
description: How to call Google Sheets API from Express server using Replit connectors SDK
---

서버사이드에서 Google Sheets를 호출할 때는 반드시 `@replit/connectors-sdk`를 사용해야 함.

**Rule:** `fetch`로 직접 Google API를 호출하거나 액세스 토큰을 직접 관리하지 말 것. SDK가 토큰 갱신을 자동 처리함.

**Why:** Replit OAuth 프록시는 커넥터 SDK를 통해서만 서버사이드에서 접근 가능. 직접 토큰 fetch 엔드포인트를 호출하면 인증 실패함.

**How to apply:**
```typescript
import { ReplitConnectors } from "@replit/connectors-sdk";
const connectors = new ReplitConnectors();
const response = await connectors.proxy("google-sheet", "/v4/spreadsheets/...", { method: "GET" });
const data = await response.json();
```

패키지 설치: `pnpm --filter @workspace/api-server add @replit/connectors-sdk`
SDK는 캐싱 금지 — 매 요청마다 `new ReplitConnectors()` 호출 (토큰 만료 대응).
