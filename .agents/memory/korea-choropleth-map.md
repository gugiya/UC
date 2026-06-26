---
name: 한국 시군구 분포 지도(choropleth) 구현
description: 이동 세부지역 전국 분포 지도를 시군구 단위로 그릴 때 쓴 라이브러리/데이터/매칭 방식
---

이동지역별 그래프 탭에 시군구(250개) 단위 choropleth 지도를 그리고, 시도 막대그래프와 한 화면에 나란히(grid lg:grid-cols-2) 표시한다.

**라이브러리 선택:** `react-simple-maps`(피어 React 18) 대신 순수 JS인 `d3-geo`(geoMercator+geoPath)와 `topojson-client`(feature)로 직접 SVG <path>를 렌더링.
**Why:** 이 프로젝트 React가 19라 react-simple-maps 피어 의존성과 충돌. d3-geo/topojson-client는 React 비의존.
**How to apply:** React 19 환경에서 지도 라이브러리 넣기 전 피어 React 버전 확인. 충돌 시 순수 d3 + 직접 SVG가 안전.

**지도 데이터:** southkorea-maps의 `skorea-municipalities-2018-topo-simple`(250개 시군구)을 `src/assets/korea-municipalities.json`에 번들. 속성은 `name`(시군구명)과 `code`(5자리). 코드 앞 2자리 = 시도(11서울 21부산 22대구 23인천 24광주 25대전 26울산 29세종 31경기 32강원 33충북 34충남 35전북 36전남 37경북 38경남 39제주).

**시군구 매칭(중요):** 매칭키 = `시도|시군구base`. 두 가지 정규화를 모두 거쳐야 데이터와 폴리곤이 일치한다.
1. 통합시는 topojson에서 구 단위로 쪼개짐("창원시의창구","포항시남구"). 정규식 `/^(.+?시)(.+구)$/`로 부모 "시"로 정규화(광역시 구 "해운대구"는 앞에 시가 없어 그대로 유지).
2. AT 데이터가 "전남 순천"처럼 시/군/구 접미사를 생략하는 경우가 있어, 양쪽 모두 `(특별자치시|시|군|구)$` 접미사를 떼고 비교.
17개 시군구로 매칭 안 되는 값은 "지도 미표기" 안내로 노출(차트-지도 합계 불일치 방지).

**데이터 출처:** 지도는 `useGetProjects(week)`(person 미지정=전체)로 받은 프로젝트의 `regionFull`(AT "/" 뒷부분) 마지막 토큰을 시군구로 집계. 시도 막대는 기존대로 by-person topRegions(시도 단위). region이 있으면 regionFull도 항상 존재(같은 raw에서 추출)하므로 두 합계는 구조적으로 일치.

**성능:** 폴리곤 경로(pathGen(geo))·centroid는 useMemo로 1회만 계산하고, hover는 onMouseEnter/Leave만(onMouseMove 제거)으로 250개 geoPath 매 프레임 재계산을 방지.

**도(시도) 색상 공유:** `components/regionColors.ts`의 `PROVINCE_COLORS`(17개 시도 단축명→고유색)를 좌측 이동지역별 막대그래프(`<Cell fill={provinceColor(region)}>`)와 우측 시군구 지도(`shadeByCount(short, count, max)`, 도 색상에서 흰색으로 보간해 건수=진하기)가 함께 사용한다. 범례도 도별 색칩으로 표시. 미지정 도→회색 fallback, count=0/NaN→#eef2f7.

**섬 제외:** fitSize 전에 `울릉군`,`옹진군`(인천)을 feature에서 제거 → 본토 기준으로 지도가 더 크게 스케일되고 미표기/집계에서도 제외됨.

**줌/팬/클릭고정 인터랙션:** SVG `viewBox`를 state로 제어해 휠/버튼 줌·드래그 팬 구현. 휠은 `addEventListener("wheel", ..., {passive:false})`(useEffect)로 등록해야 preventDefault 가능(React onWheel은 passive라 불가). 팬 연속성을 위해 pointerdown에서 `setPointerCapture`, up/cancel/leave에서 release. 드래그 vs 클릭은 moved ref(>3px)로 구분. 커서(grab/grabbing)는 ref 아닌 state여야 리렌더됨. 클릭하면 pinned state로 정보패널 고정(pointer-events-auto라 스크롤 가능, X 닫기), hover는 `active = pinned ?? hover`로 고정 중엔 숨김. 패널 위치는 클릭 이벤트 offsetX/Y 사용.

**그래프/탭 화면 스크린샷 검증법:** 특정 탭은 정적 스크린샷으로만 검증되므로, Dashboard.tsx의 `useState<string>("cards")`↔`"charts"`와 DashboardCharts.tsx의 `<Tabs defaultValue="status"`를 임시로 원하는 탭 value로 sed 변경 후 screenshot, 검증 끝나면 반드시 원복. 탭 value: status/person/hours(공수분석)/region(이동지역)/trend(주차별추이).

**SVG 클릭 고정(pin) 깨짐 원인 2가지 (재발 주의):** (1) pointerdown에서 `setPointerCapture` 하면 합성 click 이벤트가 캡처 대상(svg)으로 가서 자식 `<path>`의 onClick이 안 불림 → 클릭 고정 작동 안 함. 포인터 캡처 쓰지 말 것. (2) pointerdown→pointerup 사이에 `setIsDragging(true/false)`로 상태를 토글하면 제스처 도중 리렌더가 일어나 뒤따르는 click이 무시될 수 있음 → isDragging은 실제 이동(>3px) 감지 시 1회만 set. **같은 지역 재클릭으로 닫기(toggle-off)는 고정 패널이 해당 지역 위를 덮어(pointer-events-auto) 두 번째 클릭을 가로채므로 신뢰 불가 — 닫기는 X 버튼이 정식 수단.**
