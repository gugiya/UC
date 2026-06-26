import React, { useEffect, useMemo, useRef, useState } from "react";
import { geoMercator, geoPath } from "d3-geo";
import { feature } from "topojson-client";
import type { Topology } from "topojson-specification";
import type { FeatureCollection, Geometry } from "geojson";
import topoData from "@/assets/korea-municipalities.json";
import { shadeByCount } from "./regionColors";
import { RotateCcw, Plus, Minus, X } from "lucide-react";

interface RegionItem {
  customer: string;
  person: string;
}

interface KoreaRegionMapProps {
  // region = 시도 단축명(예: "경남"), subRegion = 세부 시군구명(예: "사천시")
  data: {
    region: string;
    subRegion: string;
    count: number;
    items?: RegionItem[];
  }[];
}

// 시군구 코드 앞 2자리 → 시도 단축명
const CODE_PREFIX_TO_SHORT: Record<string, string> = {
  "11": "서울",
  "21": "부산",
  "22": "대구",
  "23": "인천",
  "24": "광주",
  "25": "대전",
  "26": "울산",
  "29": "세종",
  "31": "경기",
  "32": "강원",
  "33": "충북",
  "34": "충남",
  "35": "전북",
  "36": "전남",
  "37": "경북",
  "38": "경남",
  "39": "제주",
};

// 통합시는 "창원시의창구"처럼 구 단위로 쪼개져 있으므로 부모 "시"로 정규화
// (광역시 구 "해운대구"·"종로구"는 앞에 "시"가 없어 그대로 유지)
function normalizeMuni(name: string): string {
  const m = name.match(/^(.+?시)(.+구)$/);
  return m ? m[1] : name;
}

// 매칭 키: 시도|시군구(접미사 제거). AT 데이터가 "순천"처럼 시/군/구를
// 생략하는 경우가 있어 양쪽 모두 접미사를 떼어 비교한다.
function matchKey(region: string, muni: string): string {
  const base = normalizeMuni(muni).replace(/(특별자치시|시|군|구)$/, "");
  return `${region}|${base}`;
}

const WIDTH = 480;
const HEIGHT = 600;
const ASPECT = HEIGHT / WIDTH;
const MIN_W = WIDTH * 0.12; // 최대 확대 (약 8배)

interface ViewBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

const INITIAL_VIEW: ViewBox = { x: 0, y: 0, w: WIDTH, h: HEIGHT };

// 뷰박스를 콘텐츠 영역(0~WIDTH, 0~HEIGHT) 안으로 클램프
function clampView(vb: ViewBox): ViewBox {
  const w = Math.min(WIDTH, Math.max(MIN_W, vb.w));
  const h = w * ASPECT;
  const x = Math.min(WIDTH - w, Math.max(0, vb.x));
  const y = Math.min(HEIGHT - h, Math.max(0, vb.y));
  return { x, y, w, h };
}

interface TipData {
  x: number;
  y: number;
  name: string;
  count: number;
  items: RegionItem[];
}

export default function KoreaRegionMap({ data }: KoreaRegionMapProps) {
  // 데이터: "시도|시군구(접미사 제거)" 키별 건수
  const countByKey = useMemo(() => {
    const m = new Map<string, number>();
    for (const d of data) {
      const key = matchKey(d.region, d.subRegion);
      m.set(key, (m.get(key) ?? 0) + d.count);
    }
    return m;
  }, [data]);

  // 키별 고객사/담당자 목록 (툴팁 표시용)
  const itemsByKey = useMemo(() => {
    const m = new Map<string, RegionItem[]>();
    for (const d of data) {
      if (!d.items?.length) continue;
      const key = matchKey(d.region, d.subRegion);
      const arr = m.get(key) ?? [];
      arr.push(...d.items);
      m.set(key, arr);
    }
    return m;
  }, [data]);

  const maxCount = useMemo(
    () => Math.max(0, ...[...countByKey.values()]),
    [countByKey]
  );

  const { geographies, pathGen } = useMemo(() => {
    const topo = topoData as unknown as Topology;
    const objKey = Object.keys(topo.objects)[0];
    const fcRaw = feature(topo, topo.objects[objKey]) as unknown as FeatureCollection<
      Geometry,
      { name: string; code: string }
    >;
    // 본토에서 멀리 떨어진 섬 지역(울릉군, 인천 옹진군)은 제외 → 본토 기준으로 더 크게 표시
    const EXCLUDED = new Set(["울릉군", "옹진군"]);
    const fc: typeof fcRaw = {
      ...fcRaw,
      features: fcRaw.features.filter((g) => !EXCLUDED.has(g.properties.name)),
    };
    const projection = geoMercator().fitSize([WIDTH, HEIGHT], fc);
    const pathGen = geoPath(projection);
    return { geographies: fc.features, pathGen };
  }, []);

  // 폴리곤별 경로/센트로이드/시도/시군구를 1회만 계산 (hover마다 geoPath 재계산 방지)
  const shapes = useMemo(() => {
    return geographies.map((geo) => {
      const short = CODE_PREFIX_TO_SHORT[geo.properties.code?.slice(0, 2)] ?? "";
      const muni = normalizeMuni(geo.properties.name);
      return {
        key: matchKey(short, geo.properties.name),
        short,
        muni,
        label: short ? `${short} ${muni}` : muni,
        d: pathGen(geo) ?? undefined,
        centroid: pathGen.centroid(geo),
      };
    });
  }, [geographies, pathGen]);

  // 지도 폴리곤이 커버하는 매칭 키 집합 (미표기 지역 산출용)
  const mappedKeys = useMemo(() => new Set(shapes.map((s) => s.key)), [shapes]);

  // 시군구로 매칭되지 않아 지도에 표기되지 않는 지역 (차트-지도 합계 불일치 방지)
  const unmapped = useMemo(() => {
    const agg = new Map<string, number>();
    for (const d of data) {
      if (d.count <= 0) continue;
      if (mappedKeys.has(matchKey(d.region, d.subRegion))) continue;
      const label = `${d.region} ${d.subRegion}`.trim();
      agg.set(label, (agg.get(label) ?? 0) + d.count);
    }
    return [...agg.entries()].sort((a, b) => b[1] - a[1]);
  }, [data, mappedKeys]);

  const [hover, setHover] = useState<TipData | null>(null);
  // 클릭 고정: 고정되면 hover 대신 이 패널을 표시하고 스크롤/닫기 가능
  const [pinned, setPinned] = useState<TipData | null>(null);
  const [view, setView] = useState<ViewBox>(INITIAL_VIEW);

  const svgRef = useRef<SVGSVGElement | null>(null);
  const dragging = useRef(false);
  const moved = useRef(false);
  const last = useRef({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);

  // 마우스 휠 확대/축소 (passive:false 로 등록해야 preventDefault 가능)
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = svg.getBoundingClientRect();
      const px = (e.clientX - rect.left) / rect.width;
      const py = (e.clientY - rect.top) / rect.height;
      setView((vb) => {
        const factor = e.deltaY < 0 ? 0.85 : 1 / 0.85;
        const w = Math.min(WIDTH, Math.max(MIN_W, vb.w * factor));
        const h = w * ASPECT;
        // 커서 아래 지점이 고정되도록 x/y 보정
        const mx = vb.x + px * vb.w;
        const my = vb.y + py * vb.h;
        return clampView({ x: mx - px * w, y: my - py * h, w, h });
      });
    };
    svg.addEventListener("wheel", onWheel, { passive: false });
    return () => svg.removeEventListener("wheel", onWheel);
  }, []);

  // 버튼 줌 (지도 중심 기준)
  const zoomBy = (factor: number) => {
    setView((vb) => {
      const w = Math.min(WIDTH, Math.max(MIN_W, vb.w * factor));
      const h = w * ASPECT;
      const cx = vb.x + vb.w / 2;
      const cy = vb.y + vb.h / 2;
      return clampView({ x: cx - w / 2, y: cy - h / 2, w, h });
    });
  };

  const resetView = () => setView(INITIAL_VIEW);

  const onPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    dragging.current = true;
    moved.current = false;
    setIsDragging(true);
    last.current = { x: e.clientX, y: e.clientY };
    svgRef.current?.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!dragging.current) return;
    const svg = svgRef.current;
    if (!svg) return;
    const dx = e.clientX - last.current.x;
    const dy = e.clientY - last.current.y;
    if (Math.abs(dx) + Math.abs(dy) > 3) moved.current = true;
    last.current = { x: e.clientX, y: e.clientY };
    const rect = svg.getBoundingClientRect();
    setView((vb) =>
      clampView({
        ...vb,
        x: vb.x - (dx * vb.w) / rect.width,
        y: vb.y - (dy * vb.h) / rect.height,
      })
    );
  };

  const endDrag = (e?: React.PointerEvent<SVGSVGElement>) => {
    dragging.current = false;
    setIsDragging(false);
    if (e && svgRef.current?.hasPointerCapture(e.pointerId)) {
      svgRef.current.releasePointerCapture(e.pointerId);
    }
  };

  const isZoomed = view.w < WIDTH - 0.5;
  const active = pinned ?? hover;

  return (
    <div className="relative w-full flex justify-center">
      {/* 줌 컨트롤 */}
      <div className="absolute right-1 top-1 z-20 flex flex-col gap-1">
        <button
          type="button"
          onClick={() => zoomBy(0.8)}
          className="flex h-7 w-7 items-center justify-center rounded-md border border-border/60 bg-background/90 text-foreground shadow-sm hover:bg-muted"
          aria-label="확대"
        >
          <Plus size={14} />
        </button>
        <button
          type="button"
          onClick={() => zoomBy(1 / 0.8)}
          className="flex h-7 w-7 items-center justify-center rounded-md border border-border/60 bg-background/90 text-foreground shadow-sm hover:bg-muted"
          aria-label="축소"
        >
          <Minus size={14} />
        </button>
        <button
          type="button"
          onClick={resetView}
          disabled={!isZoomed}
          className="flex h-7 w-7 items-center justify-center rounded-md border border-border/60 bg-background/90 text-foreground shadow-sm hover:bg-muted disabled:opacity-40"
          aria-label="초기화"
        >
          <RotateCcw size={13} />
        </button>
      </div>

      <svg
        ref={svgRef}
        viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`}
        className="w-full max-w-[760px] h-auto touch-none select-none"
        style={{ cursor: isDragging ? "grabbing" : "grab" }}
        role="img"
        aria-label="이동 세부지역 전국 분포 지도"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onPointerLeave={endDrag}
      >
        {shapes.map((s, i) => {
          const count = countByKey.get(s.key) ?? 0;
          const centroid = s.centroid;
          return (
            <g key={i}>
              <path
                d={s.d}
                fill={shadeByCount(s.short, count, maxCount)}
                stroke={pinned?.name === s.label ? "#1e3a8a" : "#ffffff"}
                strokeWidth={pinned?.name === s.label ? 1.2 : 0.5}
                className="transition-opacity hover:opacity-80 cursor-pointer"
                onMouseEnter={(e) =>
                  setHover({
                    x: e.nativeEvent.offsetX,
                    y: e.nativeEvent.offsetY,
                    name: s.label,
                    count,
                    items: itemsByKey.get(s.key) ?? [],
                  })
                }
                onMouseLeave={() => setHover(null)}
                onClick={(e) => {
                  if (moved.current) return; // 드래그였으면 클릭 무시
                  const next: TipData = {
                    x: e.nativeEvent.offsetX,
                    y: e.nativeEvent.offsetY,
                    name: s.label,
                    count,
                    items: itemsByKey.get(s.key) ?? [],
                  };
                  setPinned((cur) => (cur?.name === s.label ? null : next));
                }}
                data-testid={`region-map-${s.short}-${s.muni}`}
              />
              {count > 0 && Number.isFinite(centroid[0]) && (
                <text
                  x={centroid[0]}
                  y={centroid[1]}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fontSize={9}
                  fontWeight={700}
                  fill={count / (maxCount || 1) > 0.5 ? "#ffffff" : "#1e3a8a"}
                  style={{ pointerEvents: "none" }}
                >
                  {count}
                </text>
              )}
            </g>
          );
        })}
      </svg>

      {active && (
        <div
          className={`absolute z-10 w-max max-w-[260px] rounded-md border border-border/60 bg-background px-2.5 py-1.5 text-xs shadow-lg ${
            pinned ? "pointer-events-auto" : "pointer-events-none"
          }`}
          style={{
            left: Math.min(active.x + 12, 760 - 270),
            top: active.y + 12,
          }}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="font-semibold text-foreground">{active.name}</div>
            {pinned && (
              <button
                type="button"
                onClick={() => setPinned(null)}
                className="-mr-1 -mt-0.5 rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                aria-label="닫기"
              >
                <X size={13} />
              </button>
            )}
          </div>
          <div className="text-muted-foreground">
            {active.count > 0 ? `${active.count}건` : "이동 없음"}
          </div>
          {active.items.length > 0 && (
            <ul className="mt-1 max-h-40 space-y-0.5 overflow-y-auto overflow-x-hidden border-t border-border/60 pt-1 text-foreground">
              {active.items.map((it, idx) => (
                <li key={idx} className="break-words leading-snug">
                  {[it.customer, it.person].filter(Boolean).join(", ")}
                </li>
              ))}
            </ul>
          )}
          {!pinned && active.items.length > 0 && (
            <p className="mt-1 text-[10px] text-muted-foreground/80">
              클릭하면 고정됩니다
            </p>
          )}
        </div>
      )}

      {unmapped.length > 0 && (
        <div className="absolute bottom-0 left-0 right-0 mx-auto w-fit max-w-full rounded-md bg-muted px-2.5 py-1 text-[11px] text-muted-foreground">
          지도 미표기: {unmapped.map(([label, c]) => `${label} ${c}`).join(", ")}
        </div>
      )}
    </div>
  );
}
