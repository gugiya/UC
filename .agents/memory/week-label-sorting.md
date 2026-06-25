---
name: Week label chronological sorting
description: Why "YYYY년 MM월 N주차" week labels must be sorted with a parser, not String.sort()
---

The dashboard's week/주차 labels look like `2026년 06월 2주차`. They must be ordered
chronologically by parsing year/month/week-number, NOT with plain `.sort()`.

**Why:** lexicographic string sort puts `10주차` before `2주차` (and any double-digit
week before single-digit). It happens to look fine while only single-digit weeks exist,
so the bug is latent until a 10th week appears — affects weeks list, summary.weeks,
and the weekly-trend line chart order.

**How to apply:** in `artifacts/api-server/src/routes/dashboard.ts` use the
`compareWeeks` helper for every week-array sort. Only week arrays need it; products /
regions / persons use plain `.sort()`.
