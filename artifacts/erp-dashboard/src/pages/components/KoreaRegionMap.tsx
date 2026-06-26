import React, { useMemo, useState } from "react";
import { geoMercator, geoPath } from "d3-geo";
import { feature } from "topojson-client";
import type { Topology } from "topojson-specification";
import type { FeatureCollection, Geometry } from "geojson";
import topoData from "@/assets/korea-municipalities.json";
import { shadeByCount } from "./regionColors";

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

  const [hover, setHover] = useState<{
    x: number;
    y: number;
    name: string;
    count: number;
    items: RegionItem[];
  } | null>(null);

  return (
    <div className="relative w-full flex justify-center">
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        className="w-full max-w-[760px] h-auto"
        role="img"
        aria-label="이동 세부지역 전국 분포 지도"
      >
        {shapes.map((s, i) => {
          const count = countByKey.get(s.key) ?? 0;
          const centroid = s.centroid;
          return (
            <g key={i}>
              <path
                d={s.d}
                fill={shadeByCount(s.short, count, maxCount)}
                stroke="#ffffff"
                strokeWidth={0.5}
                className="transition-opacity hover:opacity-80 cursor-default"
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

      {hover && (
        <div
          className="pointer-events-none absolute z-10 rounded-md border border-border/60 bg-background px-2.5 py-1.5 text-xs shadow-lg"
          style={{ left: hover.x + 12, top: hover.y + 12 }}
        >
          <div className="font-semibold text-foreground">{hover.name}</div>
          <div className="text-muted-foreground">
            {hover.count > 0 ? `${hover.count}건` : "이동 없음"}
          </div>
          {hover.items.length > 0 && (
            <ul className="mt-1 max-h-40 space-y-0.5 overflow-y-auto border-t border-border/60 pt-1 text-foreground">
              {hover.items.map((it, idx) => (
                <li key={idx} className="whitespace-nowrap">
                  {[it.customer, it.person].filter(Boolean).join(", ")}
                </li>
              ))}
            </ul>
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
