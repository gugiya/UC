import React, { useMemo, useState } from "react";
import { geoMercator, geoPath } from "d3-geo";
import { feature } from "topojson-client";
import type { Topology } from "topojson-specification";
import type { FeatureCollection, Geometry } from "geojson";
import topoData from "@/assets/korea-provinces.json";

interface KoreaRegionMapProps {
  data: { region: string; count: number }[];
}

// 시도 전체 명칭 → 데이터의 단축 지역명 매핑
const PROVINCE_TO_SHORT: Record<string, string> = {
  서울특별시: "서울",
  부산광역시: "부산",
  대구광역시: "대구",
  인천광역시: "인천",
  광주광역시: "광주",
  대전광역시: "대전",
  울산광역시: "울산",
  세종특별자치시: "세종",
  경기도: "경기",
  강원도: "강원",
  강원특별자치도: "강원",
  충청북도: "충북",
  충청남도: "충남",
  전라북도: "전북",
  전북특별자치도: "전북",
  전라남도: "전남",
  경상북도: "경북",
  경상남도: "경남",
  제주특별자치도: "제주",
  제주도: "제주",
};

const WIDTH = 480;
const HEIGHT = 560;

// 건수 0 = 연한 회색, 건수 많을수록 진한 브랜드 블루로 보간
function colorFor(count: number, max: number): string {
  if (count <= 0 || max <= 0) return "#eef2f7";
  const t = Math.sqrt(count / max); // 작은 값도 구분되도록 sqrt 스케일
  const from = [219, 234, 254]; // #dbeafe
  const to = [29, 78, 216]; // #1d4ed8
  const ch = (i: number) => Math.round(from[i] + (to[i] - from[i]) * t);
  return `rgb(${ch(0)}, ${ch(1)}, ${ch(2)})`;
}

export default function KoreaRegionMap({ data }: KoreaRegionMapProps) {
  const countByShort = useMemo(() => {
    const m = new Map<string, number>();
    for (const d of data) m.set(d.region, (m.get(d.region) ?? 0) + d.count);
    return m;
  }, [data]);

  const maxCount = useMemo(
    () => data.reduce((mx, d) => Math.max(mx, d.count), 0),
    [data]
  );

  // 시도(17개) 단위로 매핑되지 않아 지도에 표기되지 않는 지역 (합계 불일치 방지용 안내)
  const unmapped = useMemo(() => {
    const mapped = new Set(Object.values(PROVINCE_TO_SHORT));
    return data.filter((d) => d.count > 0 && !mapped.has(d.region));
  }, [data]);

  const { geographies, pathGen } = useMemo(() => {
    const topo = topoData as unknown as Topology;
    const objKey = Object.keys(topo.objects)[0];
    const fc = feature(topo, topo.objects[objKey]) as unknown as FeatureCollection<
      Geometry,
      { name: string }
    >;
    const projection = geoMercator().fitSize([WIDTH, HEIGHT], fc);
    const pathGen = geoPath(projection);
    return { geographies: fc.features, pathGen };
  }, []);

  const [hover, setHover] = useState<{ x: number; y: number; name: string; count: number } | null>(
    null
  );

  return (
    <div className="relative w-full flex justify-center">
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        className="w-full max-w-[460px] h-auto"
        role="img"
        aria-label="이동지역 전국 분포 지도"
      >
        {geographies.map((geo, i) => {
          const fullName = geo.properties.name;
          const short = PROVINCE_TO_SHORT[fullName] ?? fullName;
          const count = countByShort.get(short) ?? 0;
          const centroid = pathGen.centroid(geo);
          return (
            <g key={i}>
              <path
                d={pathGen(geo) ?? undefined}
                fill={colorFor(count, maxCount)}
                stroke="#ffffff"
                strokeWidth={0.8}
                className="transition-opacity hover:opacity-80 cursor-default"
                onMouseEnter={(e) =>
                  setHover({
                    x: e.nativeEvent.offsetX,
                    y: e.nativeEvent.offsetY,
                    name: short,
                    count,
                  })
                }
                onMouseMove={(e) =>
                  setHover({
                    x: e.nativeEvent.offsetX,
                    y: e.nativeEvent.offsetY,
                    name: short,
                    count,
                  })
                }
                onMouseLeave={() => setHover(null)}
                data-testid={`region-map-${short}`}
              />
              {count > 0 && Number.isFinite(centroid[0]) && (
                <text
                  x={centroid[0]}
                  y={centroid[1]}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fontSize={10}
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
        </div>
      )}

      {unmapped.length > 0 && (
        <div className="absolute bottom-0 left-0 right-0 mx-auto w-fit rounded-md bg-muted px-2.5 py-1 text-[11px] text-muted-foreground">
          지도 미표기: {unmapped.map((u) => `${u.region} ${u.count}`).join(", ")}
        </div>
      )}
    </div>
  );
}
