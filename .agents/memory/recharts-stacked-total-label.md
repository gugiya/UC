---
name: Recharts stacked-bar total label
description: How to show the stack total on top of a stacked BarChart, and why the zero-top-segment edge case is not a problem
---

To display the full stack total above each stacked bar in Recharts, attach a
`<LabelList dataKey="total" position="top">` to the LAST `<Bar>` in the stack
(the topmost segment), and include a precomputed `total` field on each data row.

**Why:** Recharts positions every stacked segment's rectangle at its cumulative
y-offset, including zero-height segments. So even when the topmost status segment
is 0 (e.g. 보류=0), the last Bar's rect sits exactly at the top of the stack and
`position="top"` renders the label at the visual stack top. Empirically verified
on the ERP dashboard 담당자별 구축상태 chart (persons with 보류=0 still showed the
correct total at the top). A code reviewer may flag this as fragile — it is not.

**How to apply:** Don't add a separate invisible/ghost total Bar (it double-counts
in a shared stackId or creates a second bar group). The last-Bar LabelList pattern
is the correct, simplest approach.
