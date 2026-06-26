// 시도(도/광역시) 단축명 → 고유 색상. 좌측 막대그래프와 우측 지도가 동일한
// 팔레트를 공유하여 같은 도는 같은 색으로 보이도록 한다.
export const PROVINCE_COLORS: Record<string, string> = {
  서울: "#2563eb",
  부산: "#0ea5e9",
  대구: "#06b6d4",
  인천: "#14b8a6",
  광주: "#10b981",
  대전: "#84cc16",
  울산: "#eab308",
  세종: "#f59e0b",
  경기: "#6366f1",
  강원: "#8b5cf6",
  충북: "#a855f7",
  충남: "#d946ef",
  전북: "#ec4899",
  전남: "#f43f5e",
  경북: "#ef4444",
  경남: "#f97316",
  제주: "#22c55e",
};

export const DEFAULT_REGION_COLOR = "#94a3b8";

export function provinceColor(region: string): string {
  return PROVINCE_COLORS[region] ?? DEFAULT_REGION_COLOR;
}

// hex(#rrggbb) → [r,g,b]
function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  return [
    parseInt(h.slice(0, 2), 16),
    parseInt(h.slice(2, 4), 16),
    parseInt(h.slice(4, 6), 16),
  ];
}

// 도 색상을 기준으로, 건수가 적으면 옅게 / 많으면 진하게 보간한다.
// count=0 → 연한 회색.
export function shadeByCount(region: string, count: number, max: number): string {
  if (!Number.isFinite(count) || !Number.isFinite(max) || count <= 0 || max <= 0)
    return "#eef2f7";
  const base = provinceColor(region);
  const [r, g, b] = hexToRgb(base);
  const ratio = Math.min(1, Math.max(0, count / max));
  const t = 0.35 + 0.65 * Math.sqrt(ratio); // 0.35~1.0 명도 범위
  const ch = (c: number) => Math.round(255 + (c - 255) * t); // 흰색 → 도색상 보간
  return `rgb(${ch(r)}, ${ch(g)}, ${ch(b)})`;
}
