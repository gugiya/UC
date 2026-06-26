---
name: 한국 시도 분포 지도(choropleth) 구현
description: 이동지역별 전국 분포 지도를 그릴 때 쓴 라이브러리 선택과 데이터 매핑 방식
---

이동지역별 그래프 탭에 전국 시도 단위 choropleth 지도를 추가했다.

**라이브러리 선택:** `react-simple-maps`(피어 React 18) 대신 순수 JS인 `d3-geo`(geoMercator+geoPath)와 `topojson-client`(feature)로 직접 SVG <path>를 렌더링했다.
**Why:** 이 프로젝트 React가 19.1.0이라 react-simple-maps의 피어 의존성과 충돌한다. d3-geo/topojson-client는 React 비의존이라 버전 충돌이 없다.
**How to apply:** React 19 환경에서 지도/시각화에 React 래퍼 라이브러리를 넣기 전에 피어 React 버전부터 확인. 충돌 시 순수 d3 + 직접 SVG 렌더가 안전.

**지도 데이터:** 시도 17개 TopoJSON(southkorea-maps의 skorea-provinces-2018-topo-simple)을 `src/assets/korea-provinces.json`에 번들. 속성 `name`이 정식명칭(예 "경상남도").
**매핑:** 데이터의 region은 단축 광역명(예 "경남", `extractRegion()` 결과)이므로, 정식명칭→단축명 사전(PROVINCE_TO_SHORT)으로 매칭. 강원특별자치도/전북특별자치도/제주도 등 변형 명칭도 사전에 포함. 17개 시도로 매핑 안 되는 값은 "지도 미표기" 안내로 노출(차트-지도 합계 불일치 방지). 타입은 @types/geojson + @types/topojson-specification 필요.
