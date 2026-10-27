# 일정 DB화 기획서와 현재 구현의 상세 대조

기준일: 2026-10-27 · 기획: [전체보기.html](/Users/luke/Documents/leaders-erp/docs/전체보기.html:1) 전달본 v1.0(2026-09-18) · 코드 HEAD: `25f0b76a77d93a4ca43d7724f7e1eb9edb56ca41`

**현재 구현은 장소·GPS 자료를 관리하는 기능과 일정 원본을 등록·연결하는 MVP까지다. 기획서의 핵심인 버전 보존, 배치별 적용값, 시간·참여자·자원 계산, 선택 반영은 아직 완성되지 않았다.** 기존 개발 문서의 Phase 1~4 ‘완료’를 기획서 전체 기능 완료로 해석하면 안 된다.

이 비교는 현재 작업 폴더의 미커밋 변경도 포함한다. 특히 경로 예상값·집계 조정·재생 UI를 최신 파일로 확인했다. 소스·스키마·기존 단위 테스트·DB를 사용하지 않는 격리 재현을 근거로 판정했다. 운영 DB 내용, 실제 외부 API 응답, 로그인 후 화면 전체를 실행한 인수시험 결과는 아니다. 원본 HTML의 54개 검수 결과도 원래 모두 ‘미실행’이다.

- **구현 확인**: 해당 검수 문장의 핵심 흐름이 코드에 존재한다. 운영 인수시험 통과와는 구별한다.
- **부분**: 일부 동작은 있지만 요구의 나머지 또는 보장 조건이 빠졌다.
- **미구현**: 해당 흐름을 수행할 데이터·API·화면 연결이 없다. 안내 문구와 버튼만 있는 경우도 포함한다.
- 상세 문제의 **높음/보통**은 업무 영향에 따른 우선순위다. 보안 취약점 등급이나 발생 빈도 추정이 아니다.

## 1. 구현 범위 요약

| 영역 | 현재 가능한 일 | 핵심 부족분 |
|---|---|---|
| 장소 | 등록·편집, 좌표 없음 저장, Google 지도, 부모 장소, 복수 권역, 기존 숙소 조회·연결, 목록 상태 일괄 변경 | 선택 보존의 완성도, 입력 출처·상속 구분, 숙소 연결 용도, 참조 보호 삭제, 공통 대량 관리 |
| 지역·권역 | 분류 생성·수정, 같은 장소 ID 연결, 지도·목록 | 별칭·상위 지역·분류 해제·일괄 관리·이력·경계 관리 |
| 방문·경로 | Leadersteps 방문/GPS 조회, 반경 후보, 수동 연결 보호, 방문 쌍 기반 경로 생성, 중앙값, 집계 제외, 수동 예상값+여유시간, 경로 재생 | 실제 체류/통과 기준, 품질·기기·발생 식별, 선택 재분석, 기준 버전, 역방향/API 보완, 파생 결과 정합성 |
| 일정요소·세트 | 기본 문자열 편집, 5개 유형, 세트 구성 추가·제외, 순차 요청의 순환 검사, 직접 사용처 조회 | 10개 구조화 유형, 수식·조건·문구 엔진, 중첩 적용값, 버전 고정, 성과 |
| 블록 | 동일 블록의 일수, 일차별 요소 추가·제외, 빈 날짜 | 시각 편집·24시간 배치·드래그·자정 실행·자동 이동·조·자원·계산 |
| 여정 | 여정 생성, 블록 추가·제외, 날짜 오프셋, 같은 화면의 구성 요약 | 블록 내부 사용본 편집, 실제 시작/종료·충돌·일차별 지표·고객 미리보기 |
| 공통 관리 | 일부 원본 수정 API, 장소 일괄 상태 변경, 요약 로그 | Excel, 대량 미리보기, 요청/행 결과 관리, 선택 반영, 승인, 과거 버전 복원, 동시 수정 방지 |

기존 견적·확정서 시스템에는 별도의 문서 스냅샷이 있다([Confirmed:101](/Users/luke/Documents/leaders-erp/apps/api/src/modules/confirmation-document/confirmation-document.service.ts:101)). 그러나 Catalog 원본/배치와의 참조 연결이 없다. 따라서 ‘ERP에 버전이나 확정서가 이미 있다’는 이유로 이번 기획의 T06·T09-04가 구현됐다고 볼 수 없다. 반대로 견적·계약 빌더 전면 교체와 실제 계약 개정 업무는 기획에서도 후속 범위이므로 이번 누락 수에 별도 가산하지 않았다.

## 2. 기획과 다르게 동작하거나 데이터 정합성을 해치는 부분

### K01 · 높음 · 새 버전 저장이 기존 행 덮어쓰기다

기획은 과거 내용을 보존하고 새 버전을 만드는 방식이다. 현재 `updateElement`, `updateBlock`, `updateJourney`는 동일 ID의 현재 행을 `update`하고 `version += 1`만 수행한다. 과거 버전 테이블·내용 스냅샷·복원 API가 없다. 화면의 ‘원본을 새 버전으로 저장했습니다’는 실제 저장 의미와 다르다. 이름이나 시간 내용을 바꾸고 나면 이전 내용의 재조회·60→45→60 복원이 불가능하다. [R:382](/Users/luke/Documents/leaders-erp/apps/api/src/modules/catalog/catalog.repository.ts:382) [R:454](/Users/luke/Documents/leaders-erp/apps/api/src/modules/catalog/catalog.repository.ts:454) [R:532](/Users/luke/Documents/leaders-erp/apps/api/src/modules/catalog/catalog.repository.ts:532) [Element:33](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetElementDetailPanel.tsx:33) [M:2509](/Users/luke/Documents/leaders-erp/infra/prisma/prisma/schema.prisma:2509)

### K02 · 높음 · 공유 원본 수정이 사용처 조회에 곧바로 드러난다

세트·블록·여정 배치는 하위 ID만 참조하고 참조 버전과 당시 적용값을 저장하지 않는다. 조회도 `memberElement: true`, `element: true`, `block: true`로 현재 행을 가져온다. 요소 원본을 바꾸면 선택 반영을 하지 않은 블록에서도 새 요소 내용이 조회되고, 그 블록 버전은 그대로일 수 있다. 이는 기획의 ‘원본만 바꾸고 선택한 사용처에만 반영’과 정반대다. 현재 적용값의 개별 지정 사실, 원본과 같아도 수동 지정인 값, 중첩 경로별 override를 저장할 곳도 없다. [R:123](/Users/luke/Documents/leaders-erp/apps/api/src/modules/catalog/catalog.repository.ts:123) [M:2540](/Users/luke/Documents/leaders-erp/infra/prisma/prisma/schema.prisma:2540) [M:2604](/Users/luke/Documents/leaders-erp/infra/prisma/prisma/schema.prisma:2604) [M:2641](/Users/luke/Documents/leaders-erp/infra/prisma/prisma/schema.prisma:2641)

### K03 · 높음 · 동시 수정과 중복 실행을 막는 기준이 없다

수정 입력에 `expectedVersion`/기준 버전이 없고 DB 조건도 `where: { id }`뿐이다. 두 직원이 같은 v1을 열어 순서대로 저장하면 나중 요청이 앞선 변경을 덮어쓴다. 일반 수정·대량 수정·승인 상태 변경에 동일하게 적용된다. 요청 ID, 결과 확인, 성공 행 재실행 제외도 없다. 격리 재현에서 Zod에 전달한 `expectedVersion`은 알 수 없는 필드로 제거됐다. [V:169](/Users/luke/Documents/leaders-erp/packages/validation/src/catalog.schema.ts:169) [R:382](/Users/luke/Documents/leaders-erp/apps/api/src/modules/catalog/catalog.repository.ts:382) [R:602](/Users/luke/Documents/leaders-erp/apps/api/src/modules/catalog/catalog.repository.ts:602) [G:1](/Users/luke/Documents/leaders-erp/apps/api/src/schema/catalog.graphql:1)

### K04 · 높음 · ‘문구만 저장’이 다른 기본값까지 저장한다

고객 표시 탭의 버튼도 공통 `save()`를 호출한다. 그 함수는 `name, kind, customerText, durationText, costRuleText, lifecycleStatus` 전체를 전송한다. 기본 탭에서 시간 45분을 초안으로 바꾼 후 고객 문구만 저장해도 시간까지 확정된다. 문구와 내부값의 독립 저장 요구에 어긋난다. [Element:33](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetElementDetailPanel.tsx:33) [Element:152](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetElementDetailPanel.tsx:152)

### K05 · 높음 · 일반 직원 수정으로 승인 상태를 바꿀 수 있다

상세에서 `ACTIVE / PENDING_REVIEW / DRAFT`를 직접 선택해 일반 수정 API로 저장한다. 임시 복사 새 ID, 출처, 사유, 제출 버전 고정, 승인자/반려 이력이 없다. 공통 인증은 `requireEmployee`로 존재하므로 무인증 API라고 판단하면 안 된다. 다만 Catalog에는 관리자 승인 검사가 없어서 활성 직원이면 같은 일반 수정 경로로 정규 상태를 지정할 수 있다. [Element:101](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetElementDetailPanel.tsx:101) [V:21](/Users/luke/Documents/leaders-erp/packages/validation/src/catalog.schema.ts:21) [S:262](/Users/luke/Documents/leaders-erp/apps/api/src/modules/catalog/catalog.service.ts:262) [Auth:35](/Users/luke/Documents/leaders-erp/apps/api/src/resolvers/index.ts:35)

### K06 · 높음 · 장소 삭제가 참조 중 경로와 관측을 연쇄 삭제한다

UI는 실제 영구 삭제를 실행하고 경로도 지워진다고 알린다. Prisma에서 장소→경로와 장소→경로 관측은 `onDelete: Cascade`다. 삭제 정책 D06이 미확정인 것과 별개로, 기획에서 이미 확정한 참조·이력 보호를 충족하지 못한다. 사용 중지/분류 해제/구성 제외/집계 제외와 영구 삭제의 영향 미리보기·참조 차단·복원은 없다. [Places:459](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetPlacesPage.tsx:459) [R:626](/Users/luke/Documents/leaders-erp/apps/api/src/modules/catalog/catalog.repository.ts:626) [M:2446](/Users/luke/Documents/leaders-erp/infra/prisma/prisma/schema.prisma:2446) [M:2472](/Users/luke/Documents/leaders-erp/infra/prisma/prisma/schema.prisma:2472)

### K07 · 높음 · 변경과 이력, 구성과 버전 저장이 한 단위가 아니다

세트 추가는 부모 버전을 먼저 올리고 구성 행을 생성한다. 구성 생성이 실패해도 부모 버전이 남는다. 블록/여정 추가는 구성 생성 뒤 부모 업데이트이므로 반대 방향의 부분 저장도 가능하다. 서비스의 본문 저장 후 `writeLog` 역시 별도 호출이다. 로그만 실패하면 실제 저장은 됐는데 요청은 실패로 보일 수 있다. 격리 재현에서 구성 insert를 실패시켜도 세트 버전은 1→2로 바뀌었다. [R:401](/Users/luke/Documents/leaders-erp/apps/api/src/modules/catalog/catalog.repository.ts:401) [R:479](/Users/luke/Documents/leaders-erp/apps/api/src/modules/catalog/catalog.repository.ts:479) [R:546](/Users/luke/Documents/leaders-erp/apps/api/src/modules/catalog/catalog.repository.ts:546) [S:255](/Users/luke/Documents/leaders-erp/apps/api/src/modules/catalog/catalog.service.ts:255)

### K08 · 보통 · 화면의 사용처 수·계산 지표가 실제 구성과 맞물려 갱신되지 않는다

`usageCount`는 저장된 숫자를 그대로 표시하며 구성 추가·제외에서 재계산하지 않는다. `elementUsages()`는 직접 세트/블록 관계를 반환하지만 동일 부모의 두 배치를 고유 사용처와 배치 수로 나누지 않고 중복 행으로 돌려준다. 간접 세트→블록→여정 추적도 없다. 블록 비용·포화도·피로도·구성 요약은 저장 문자열/숫자이며 계산 엔진이 없다. 초기 migration은 목업의 요금·사용처 수·‘계산됨’ 값을 실제 Catalog 행으로 삽입한다. 현재 운영 DB에 그 행이 남아 있는지는 확인하지 않았다. UI에도 시드 표시라는 안내는 있으므로 실시간 계산이라고 명시적으로 주장하는 것은 아니지만, 업무 지표로 사용할 수 없다. [R:577](/Users/luke/Documents/leaders-erp/apps/api/src/modules/catalog/catalog.repository.ts:577) [Elements:268](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetElementsPage.tsx:268) [Blocks:150](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetBlocksPage.tsx:150) [Seed:175](/Users/luke/Documents/leaders-erp/infra/prisma/prisma/migrations/20260917200000_add_catalog_dataset/migration.sql:175) [Seed:192](/Users/luke/Documents/leaders-erp/infra/prisma/prisma/migrations/20260917200000_add_catalog_dataset/migration.sql:192)

### K09 · 보통 · 필터 밖 선택과 헤더 전체 선택이 충돌한다

단일 체크 선택은 필터 변경에도 메모리에 남고 지도 조회 선택과 분리된다. 그러나 숨겨진 선택 수·‘선택 항목만’·실행 대상 미리보기가 없다. `toggleAll()`은 집합 포함 여부가 아니라 `selectedIds.size === filteredPlaces.length`로 판단하고, 아니면 현재 결과로 집합을 교체한다. 예를 들어 필터 밖 A 한 건 선택 후 결과 B 한 건에서 헤더 체크를 누르면 A가 해제되고 B도 선택되지 않는다. 저장/편집 왕복은 로컬 state가 초기화되어 필터·선택도 복원되지 않는다. [Places:74](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetPlacesPage.tsx:74) [Places:199](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetPlacesPage.tsx:199) [Places:429](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetPlacesPage.tsx:429) [Form:664](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetPlaceFormPage.tsx:664)

### K10 · 높음 · 숙소의 출입구·픽업 지점을 제대로 연결할 수 없다

기획 예시는 `MEETING` 픽업 지점, `GATE` 출입구도 같은 숙소 ID에 연결한다. 현재 숙소 연결은 `LODGING / RESTAURANT`만 허용하며 다른 유형의 `accommodationId`는 거부하거나 제거한다. 폼의 `lodgingRole` 선택값도 `buildInput()`에 없고 DB 열도 없어 저장되지 않는다. 부모를 바꾸면 기존 숙소 연결을 설명·차이 확인 없이 부모 숙소로 덮어쓰는 effect도 있다. 부모 좌표 자체를 새 장소의 좌표로 복사하지 않는 점은 올바르다. [V:55](/Users/luke/Documents/leaders-erp/packages/validation/src/catalog.schema.ts:55) [R:62](/Users/luke/Documents/leaders-erp/apps/api/src/modules/catalog/catalog.repository.ts:62) [R:245](/Users/luke/Documents/leaders-erp/apps/api/src/modules/catalog/catalog.repository.ts:245) [Form:243](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetPlaceFormPage.tsx:243) [Form:397](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetPlaceFormPage.tsx:397) [Form:646](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetPlaceFormPage.tsx:646)

### K11 · 보통 · 숙소 표시 ID·요금 조건이 실제 참조와 다르다

숙소 표시 코드 `HT-xxx`를 실제 숙소 ID에서 가져오지 않고 장소 코드의 숫자로 만들어낸다. 같은 숙소의 여러 장소가 다른 숙소 코드처럼 보일 수 있다. 숙소 유형 일부도 장소명에 하드코딩돼 있다. 목록 요금·등급은 Catalog의 `rateSummary/lodgingLevel`이고 상세 객실은 실제 Accommodation 조회여서 정보 출처가 나뉜다. 상세 기준일은 `2026.09.15` 고정이며 실제로는 `pricePeakSeason`을 표시한다. 기준일·요금 종류를 이어받아 조건에 맞는 값을 선택하는 기능은 없다. 객실·요금·숙소 전체 보기 버튼도 안내만 한다. [Hotel:26](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetPlaceDetailPanel.tsx:26) [Hotel:110](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetPlaceDetailPanel.tsx:110) [Hotel:338](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetPlaceDetailPanel.tsx:338) [Places:531](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetPlacesPage.tsx:531)

### K12 · 높음 · 설정한 방문 반경·체류 기준이 판정과 다르다

`visitRadiusM=50`이어도 판정 함수는 `max(150, 50)`을 사용한다. 50→35m로 줄여도 효과가 없다. 격리 재현에서 50m 장소의 100m 바깥 점이 AUTO로 연결됐다. 서비스는 `visitJudgmentType`과 `visitMinStayMinutes`를 매칭 함수에 넘기지도 않는다. 체류형/통과형 구분, 최소 체류, 진입·이탈 근거를 저장만 하고 자동 판정에는 사용하지 않는다. 반경·체류 UI가 있다는 이유로 T01-08 구현으로 볼 수 없다. [Match:1](/Users/luke/Documents/leaders-erp/packages/domain/src/lib/visit-place-match.ts:1) [Match:48](/Users/luke/Documents/leaders-erp/packages/domain/src/lib/visit-place-match.ts:48) [S:415](/Users/luke/Documents/leaders-erp/apps/api/src/modules/catalog/catalog.service.ts:415) [Form:1353](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetPlaceFormPage.tsx:1353)

### K13 · 보통 · 운영 기준·지역 연결이 코드에 고정돼 있다

경로 공백 10/30분, 점프 200km/h, 간소화 75m, 정차 50m·5분, 방문 기본 최소 반경 150m가 상수다. 실제 정책값이 적절한지는 이번 감사에서 판단하지 않는다. 문제는 기획이 요구한 설정 위치·버전·변경 이력이 없다는 것이다. 지역도 ID가 아니라 ‘중부’ 등 정확한 이름 5개와 고정 좌표 범위로 분석에 연결돼, 이름을 바꾸거나 새 권역을 만들면 분석 버튼이 비활성화될 수 있다. [GPS:3](/Users/luke/Documents/leaders-erp/packages/domain/src/lib/route-observation.ts:3) [VisitRegion:13](/Users/luke/Documents/leaders-erp/packages/domain/src/lib/visit-region.ts:13) [VisitRegion:58](/Users/luke/Documents/leaders-erp/packages/domain/src/lib/visit-region.ts:58) [Routes:98](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetRouteObservationsPage.tsx:98)

### K14 · 보통 · 방문 조회 화면을 열기만 해도 분석 결과를 저장한다

선택 권역의 기존 방문 연결이 0개면 `useEffect`가 `handleAnalyze()`를 자동 호출한다. 이 mutation은 연결 upsert와 분석 로그를 쓴다. 따라서 사용자가 조회만 했는데 원본 GPS에서 파생한 영속 자료와 이력이 생긴다. ‘조회/시험/미리보기만으로 저장하지 않는다’는 공통 검수 원칙과 다르다. [Visits:188](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetVisitLinksPage.tsx:188) [S:404](/Users/luke/Documents/leaders-erp/apps/api/src/modules/catalog/catalog.service.ts:404)

### K15 · 높음 · 방문 연결 보완 후 인접 관측·통계가 자동으로 정합해지지 않는다

`confirmVisitLink`/`clearVisitLink`는 해당 방문 행과 요약 로그만 수정한다. 기존 출발/도착 연결로 만들어진 관측의 재판정·무효화·처리상태가 없다. 별도 경로 분석도 현재 쌍을 upsert할 뿐 더 이상 존재하지 않는 이전 쌍을 정리하지 않는다. A→B→C에서 B 연결을 해제하고 다시 분석하면 A→C를 추가하면서 기존 A→B/B→C가 남을 수 있다. 원시 기록을 지우라는 뜻이 아니라 과거 판정은 보존하고 현재 집계에서는 적절히 제외해야 한다. [S:486](/Users/luke/Documents/leaders-erp/apps/api/src/modules/catalog/catalog.service.ts:486) [S:518](/Users/luke/Documents/leaders-erp/apps/api/src/modules/catalog/catalog.service.ts:518) [S:540](/Users/luke/Documents/leaders-erp/apps/api/src/modules/catalog/catalog.service.ts:540) [R:870](/Users/luke/Documents/leaders-erp/apps/api/src/modules/catalog/catalog.repository.ts:870)

### K16 · 보통 · 자동 보류된 관측을 회복시키는 경로가 없다

과거 status가 HOLD이면 이유와 새 GPS 도착 여부에 관계없이 재분석을 건너뛴다. 수정 API는 집계 포함 두 Boolean만 받고 status를 바꾸지 않으며, UI는 AUTO에서만 포함 변경을 허용한다. 자동 품질 보류와 사람이 확정한 보류를 구분하지 않아 늦은 GPS로 공백이 메워져도 재평가할 방법이 없다. [GPS:304](/Users/luke/Documents/leaders-erp/packages/domain/src/lib/route-observation.ts:304) [S:586](/Users/luke/Documents/leaders-erp/apps/api/src/modules/catalog/catalog.service.ts:586) [V:148](/Users/luke/Documents/leaders-erp/packages/validation/src/catalog.schema.ts:148) [Route:248](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetRouteDetailPage.tsx:248)

### K17 · 높음 · 여러 기기·동일 시각·겹치는 방문을 품질 문제로 처리하지 못한다

GPS 읽기는 프로젝트별 `lat,lng,timestamp`만 가져온다. 기기·가이드·정확도·수신시각·원시 이벤트 ID를 보존/구분하지 않는다. 방문 쌍도 projectId로만 묶는다. 같은 시각의 서로 다른 좌표는 속도 검사가 `gapMs > 0`일 때만 실행돼 점프를 통과한다. 격리 재현에서 동일 시각의 111.3km 점프가 AUTO·거리 포함으로 처리됐다. 두 방문의 시간 범위가 겹쳐도 연결 쌍을 만들고 음수 이동시간을 0으로 바꾼다. 한 차량의 중복 기기 표본이나 다른 조 이동을 구별할 수 없다. [S:666](/Users/luke/Documents/leaders-erp/apps/api/src/modules/catalog/catalog.service.ts:666) [GPS:158](/Users/luke/Documents/leaders-erp/packages/domain/src/lib/route-observation.ts:158) [GPS:182](/Users/luke/Documents/leaders-erp/packages/domain/src/lib/route-observation.ts:182) [GPS:253](/Users/luke/Documents/leaders-erp/packages/domain/src/lib/route-observation.ts:253)

### K18 · 보통 · 경로 간소화가 정상 정차를 GPS 공백으로 바꾼다

저장 전에 75m 이내 중간 점을 없앤 뒤, 재생 화면은 간소화된 점의 시간 간격으로 GAP/STAY를 다시 분류한다. 1분마다 20분간 같은 좌표가 정상 수집된 입력은 두 끝점만 남아 ‘20분 공백’으로 보인다. 실제 계산의 maxGap은 1분인데 재생은 GAP 20분으로 모순된다. 실제 함수 조합으로 재현했다. [GPS:186](/Users/luke/Documents/leaders-erp/packages/domain/src/lib/route-observation.ts:186) [GPS:215](/Users/luke/Documents/leaders-erp/packages/domain/src/lib/route-observation.ts:215) [GPS:316](/Users/luke/Documents/leaders-erp/packages/domain/src/lib/route-observation.ts:316) [Route:127](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetRouteDetailPage.tsx:127)

### K19 · 보통 · 일부 지도와 표본 품질 판정에 공백이 남는다

경로 상세에서 선택 관측은 MOVE/GAP/STAY를 나눠 그리지만, 비선택 관측과 경로 분석 목록 지도는 시각 없이 전체 path를 실선으로 잇는다. 품질상 공백이 있는 경로가 연속 실측 경로처럼 보일 수 있다. 거리 계산도 전달받은 GPS 점 사이 공백만 검사하며 출발~첫 점·마지막 점~도착의 누락 범위는 검사하지 않는다. 두 시간짜리 이동 중 1분 구간만 기록돼도 그 부분 거리를 전체 관측의 유효 거리로 채택할 수 있다. [Map:176](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetRouteObservationsMap.tsx:176) [Routes:86](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetRouteObservationsPage.tsx:86) [S:602](/Users/luke/Documents/leaders-erp/apps/api/src/modules/catalog/catalog.service.ts:602) [GPS:215](/Users/luke/Documents/leaders-erp/packages/domain/src/lib/route-observation.ts:215)

### K20 · 보통 · 경로 보완 출처와 계산 범위가 기획보다 좁다

현재 출처는 observed/manual 두 개이며 역방향은 상세로 가는 링크만 있다. 같은 방향→역방향 임시 참조→Google API 추정의 보완 체계, 경로 변형/차종/기간 조건, 최소 표본 조건은 없다. 수동 모드·여유시간은 실제 구현돼 있고 저장한 수동값을 재분석이 직접 덮어쓰지는 않는다. 다만 목록 요약은 `catalogRouteDisplayStats`라 관측 우선이고 수동 모드/여유시간을 적용한 예상값과 다르다. 상세는 둘을 구분하지만 목록 설명은 이 차이를 충분히 전달하지 않는다. 집계 표본 수 `usableCount`도 AUTO 행 수여서 시간·거리 양쪽을 제외한 행이 포함된다. 필드별 실제 유효 표본 수와 다를 수 있다([GPS:287](/Users/luke/Documents/leaders-erp/packages/domain/src/lib/route-observation.ts:287)). ‘새 일정 예상값’ 함수의 호출처도 현재 dataset UI뿐이라 실제 일정 계산에 연결된 상태는 아니다. [GPS:77](/Users/luke/Documents/leaders-erp/packages/domain/src/lib/route-observation.ts:77) [GPS:99](/Users/luke/Documents/leaders-erp/packages/domain/src/lib/route-observation.ts:99) [GPS:115](/Users/luke/Documents/leaders-erp/packages/domain/src/lib/route-observation.ts:115) [Route:86](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetRouteDetailPage.tsx:86) [Labels:209](/Users/luke/Documents/leaders-erp/apps/web/src/features/dataset/labels.tsx:209)

### K21 · 보통 · 서버의 장소 검증이 화면 검증보다 약하다

화면은 위경도 쌍·범위와 부모 순환을 제한하지만 API Zod는 위도/경도를 그냥 nullable number로 받는다. 부모 ID 순환 검사도 서비스에 없다. 격리 재현에서 위도 999만 전달한 입력이 통과했다. 부분 update는 기존 유형을 읽지 않아 체험 장소에 `accommodationId`만 추가하거나 STAY/PASS 값 정합성을 우회할 수 있다. 일반 UI로만 작성하면 일부는 막히지만 API·향후 대량 입력에서 동일 원칙이 보장되지 않는다. [V:35](/Users/luke/Documents/leaders-erp/packages/validation/src/catalog.schema.ts:35) [V:126](/Users/luke/Documents/leaders-erp/packages/validation/src/catalog.schema.ts:126) [S:218](/Users/luke/Documents/leaders-erp/apps/api/src/modules/catalog/catalog.service.ts:218) [R:273](/Users/luke/Documents/leaders-erp/apps/api/src/modules/catalog/catalog.repository.ts:273) [Form:390](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetPlaceFormPage.tsx:390) [Form:479](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetPlaceFormPage.tsx:479)

### K22 · 보통 · 날짜·시각 모델과 실제 범위 검증이 없다

배치는 `dayIndex/orderIndex/startLabel`뿐이다. `startLabel`도 형식 없는 문자열이고 현재 UI는 입력하지 않는다. 종료시각·시간대·상대/고정 시각·자정 실행 ID·시간 관계가 없다. block dayIndex=999도 검증을 통과하며 부모 dayCount와 비교하지 않아 UI에서 숨겨진 배치를 만들 수 있다. `addBlockDay()`는 생성/수정의 30일 상한도 검사하지 않는다. 여정 offset 역시 전체 기간 및 다일 블록 종료시각과 비교하지 않는다. [V:193](/Users/luke/Documents/leaders-erp/packages/validation/src/catalog.schema.ts:193) [R:469](/Users/luke/Documents/leaders-erp/apps/api/src/modules/catalog/catalog.repository.ts:469) [R:479](/Users/luke/Documents/leaders-erp/apps/api/src/modules/catalog/catalog.repository.ts:479) [M:2604](/Users/luke/Documents/leaders-erp/infra/prisma/prisma/schema.prisma:2604) [Block:97](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetBlockDetailPanel.tsx:97) [Journey:171](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetTemplatesPage.tsx:171)

### K23 · 보통 · 코드 발급은 행 수+1이라 삭제·동시 등록에 취약하다

모든 `nextCode`가 현재 행 수+1을 사용한다. 예를 들어 RT-001/002/003 중 002가 삭제된 뒤 생성하면 count=2이므로 다시 RT-003을 만들려 해 unique 충돌한다. 동시에 두 등록 요청도 같은 번호를 계산할 수 있다. 실제 운영 DB에서 충돌이 발생했다는 주장이 아니라 현재 알고리즘의 확정적 충돌 조건이다. UUID 식별자와 별개의 표시 코드 문제다. [R:66](/Users/luke/Documents/leaders-erp/apps/api/src/modules/catalog/catalog.repository.ts:66) [R:312](/Users/luke/Documents/leaders-erp/apps/api/src/modules/catalog/catalog.repository.ts:312) [M:2446](/Users/luke/Documents/leaders-erp/infra/prisma/prisma/schema.prisma:2446)

### K24 · 보통 · 공통 로그가 실제 처리 결과를 재구성할 수 없다

처리자는 항상 문자열 `staff`이며 직원 ID가 없다. 변경 전후·버전·사유·작업/행 ID·실패/미처리·재시도 연결도 없다. 목록 API는 최근 50건, 장소 화면은 그중 8건만 보여준다. 장소 batch 로그는 첫 ID와 요청 건수만 남겨 개별 성공/실패를 추적하기 어렵다. 일반 단일 저장과 로그가 원자적이지 않은 문제는 K07과 연결된다. [R:208](/Users/luke/Documents/leaders-erp/apps/api/src/modules/catalog/catalog.repository.ts:208) [R:657](/Users/luke/Documents/leaders-erp/apps/api/src/modules/catalog/catalog.repository.ts:657) [S:363](/Users/luke/Documents/leaders-erp/apps/api/src/modules/catalog/catalog.service.ts:363) [Places:778](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetPlacesPage.tsx:778) [M:2658](/Users/luke/Documents/leaders-erp/infra/prisma/prisma/schema.prisma:2658)

### K25 · 보통 · 대량 작업과 추가된 표본 가져오기도 재처리 보장이 없다

장소 상태 일괄 변경은 ID 목록과 일부 필드만 받아 즉시 저장한다. 전후값/기준 버전/사용처 영향 미리보기·작업 ID가 없고 UI에는 합계 실패 수만 보인다. 별도로 구현된 프로젝트 방문 가져오기는 선택행을 순차 생성하고 성공한 장소만 모아 경로를 만든다. 중간 B 생성 실패 시 A→C로 건너뛴 경로가 만들어질 수 있으며 의존 행을 미처리로 남기지 않는다. 성공 행을 영속 작업 결과로 고정하지 않아 불명확한 응답·재시도에 중복 방지가 없다. 표본 장소 생성/보정도 같은 구조다. [Places:236](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetPlacesPage.tsx:236) [R:602](/Users/luke/Documents/leaders-erp/apps/api/src/modules/catalog/catalog.repository.ts:602) [Import:315](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetProjectVisitImportPage.tsx:315) [Samples:378](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetPlaceSamplesPage.tsx:378)

### K26 · 보통 · 세트·레거시 블록의 화면과 저장 구조가 어긋난다

‘+ 세트 만들기’와 ‘선택으로 세트 만들기’는 안내 버튼이지만, 상세 세트 탭에서는 단일 요소에도 구성원을 추가할 수 있고 서버가 자동으로 SET으로 바꾼다. 기존 단일값 처리·전환 확인은 없다. 중첩은 DB 관계로 저장되나 상세/목록은 직접 구성 한 단계만 보여줘 하위 세트 내부를 경로별로 편집할 수 없다. 블록은 새 생성에서 DAY로 통일했지만 레거시 SET과 `setItems`를 계속 사용해 하위 블록을 목록에서 숨기며, 펼침은 `placements`만 보여준다. ‘선택으로 블록 세트’ 안내 버튼도 남아 있다. 이는 ‘새 다일 블록을 만들 수 없다’는 뜻은 아니고 레거시 표현/새 원칙이 아직 일관되지 않다는 뜻이다. [Elements:96](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetElementsPage.tsx:96) [Element:114](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetElementDetailPanel.tsx:114) [R:401](/Users/luke/Documents/leaders-erp/apps/api/src/modules/catalog/catalog.repository.ts:401) [Blocks:56](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetBlocksPage.tsx:56) [Blocks:177](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetBlocksPage.tsx:177)

### K27 · 보통 · 출처·상속·상태가 데이터로 구분되지 않는다

장소의 지도/직접 입력 출처는 폼 메모리에만 있고 저장 입력에 없다. 부모 분류를 복사한 값과 직접 지정한 값도 같은 `regionIds`로 저장돼 후속 상속/예외 판별을 할 수 없다. 일정요소의 값 상태는 자유 문자열, 일반 상태는 ACTIVE/INACTIVE, 수명 상태도 일반 문자열이라 ‘미정/0/해당 없음/미연동/오류’와 유효 초안/사용 준비 상태를 구조적으로 검사하지 못한다. 일부 UI의 ‘미연동’, null 표시가 있어도 기획 전체 상태 모델을 대신하지 않는다. [Form:247](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetPlaceFormPage.tsx:247) [Form:397](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetPlaceFormPage.tsx:397) [Form:646](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetPlaceFormPage.tsx:646) [M:2290](/Users/luke/Documents/leaders-erp/infra/prisma/prisma/schema.prisma:2290) [M:2509](/Users/luke/Documents/leaders-erp/infra/prisma/prisma/schema.prisma:2509)

## 3. 화면별 대조 — 30개 화면과 보완 명세 2개

아래의 ‘부족한 기능’은 해당 화면의 기준이다. K01~K27은 여러 화면에 공통 적용되는 동작 차이이며, 이 표와 별개의 완료율로 더하면 안 된다. T09 네 항목은 새로운 독립 화면이 아니라 앞선 기능을 결합한 통합 사례다.

| 명세 | 현재 구현 | 부족한 기능·차이 | 근거 |
|---|---|---|---|
| [T01-01](/Users/luke/Documents/leaders-erp/docs/전체보기.html:880) 장소 관리·지도 | 지도/목록, 이름·코드·유형·국가·권역·부모·상태 필터, 좌표 유무 집계, 조회 선택/작업 체크 분리, Google 링크 복사, 등록·편집·상태 변경 | 숨긴 선택 수·선택만 보기·정렬/열 설정·대량 전후 비교·ID 기반 영향/이력; 요금 조건 연동; 필터 복귀 유지. 삭제는 K06, 전체 선택은 K09 | [Places:74](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetPlacesPage.tsx:74) [Places:429](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetPlacesPage.tsx:429) |
| [T01-02](/Users/luke/Documents/leaders-erp/docs/전체보기.html:1045) 숙소 상세 | 장소 개요·관련 출입구, 실제 숙소 옵션 조회, 객실/가격 요약, 미연동 안내 | 기준일·요금 종류/시즌 조건, 객실·요금 상세와 전체 숙소 화면 연결, 변경이력. 이용기록/리뷰는 기획도 후속 연동이므로 숫자가 없는 것 자체는 오류 아님. K11 | [Hotel:110](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetPlaceDetailPanel.tsx:110) [Hotel:338](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetPlaceDetailPanel.tsx:338) [Hotel:414](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetPlaceDetailPanel.tsx:414) |
| [T01-03](/Users/luke/Documents/leaders-erp/docs/전체보기.html:1244) 장소 등록·편집 | 신규 ID, 부모/복수 권역, 지도·검색·좌표 직접 입력, 무좌표 저장, 기존 숙소 후보·관련 장소, 체류/통과 기준 입력, 연속 등록, 기본 이탈 확인 | 요소 편집 초안 유지 후 돌아오는 진입, 숙소 출입/픽업 연결과 용도, 출처/이력, 부모 변경 영향, 동시 수정. 체류 기준 저장과 실제 판정은 K12 | [Form:204](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetPlaceFormPage.tsx:204) [Form:386](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetPlaceFormPage.tsx:386) [Form:646](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetPlaceFormPage.tsx:646) |
| [T01-04](/Users/luke/Documents/leaders-erp/docs/전체보기.html:1699) 지역·권역 | 분류 등록·수정, 기존 장소를 같은 ID로 연결, 분류별 지도와 목록·부모 그룹 | 지역 별칭·상위 지역, 소속 관계 해제, 일괄 분류 수정, 사용처/이력, 경로/현장/가이드 위치 레이어. 분류 경계/ID와 GPS 분석 연결도 미완성 | [Regions:170](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetRegionsPanel.tsx:170) [Regions:199](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetRegionsPanel.tsx:199) [Regions:356](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetRegionsPanel.tsx:356) [M:2341](/Users/luke/Documents/leaders-erp/infra/prisma/prisma/schema.prisma:2341) |
| [T01-05](/Users/luke/Documents/leaders-erp/docs/전체보기.html:1880) 경로·현장 기록 | 프로젝트 GPS/방문 기반 분석, 방향별 장소 쌍 경로 생성, 목록 클릭→상세 지도, 관측 선택/지도 강조, 중앙값/최소/최대, 보류 상태 | 여러 경로의 지도 표시 체크, 작업 선택 구분, 여행/기기/차종/기간·변형 필터, 경로 유사도, 원시 품질/중복·수신 시각, reverse/API 보완, 영향 연결. K13~20 | [Routes:44](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetRouteObservationsPage.tsx:44) [S:540](/Users/luke/Documents/leaders-erp/apps/api/src/modules/catalog/catalog.service.ts:540) [GPS:287](/Users/luke/Documents/leaders-erp/packages/domain/src/lib/route-observation.ts:287) |
| [T01-06](/Users/luke/Documents/leaders-erp/docs/전체보기.html:2267) 경로 상세 | 지도·기록 비교, 재생/속도/타임라인, AUTO/MANUAL 예상값, 여유시간, 시간/거리 개별 집계 포함, 수동 포함값 보호, 반대방향 링크 | 출처별 보완 규칙, 구간/차종/우회 변형, 품질 보류 재검토·사유, 기준 버전·작업 이력·선택 영향. 재생 오류 K18 | [Route:76](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetRouteDetailPage.tsx:76) [Route:211](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetRouteDetailPage.tsx:211) [Playback:1](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetRouteObservationPlayback.tsx:1) |
| [T01-07](/Users/luke/Documents/leaders-erp/docs/전체보기.html:2652) 방문·이동 연결 | 후보/거리·시각/주변 경로 조회, 수동 장소 선택과 연결 해제, 수동 연결 자동 덮어쓰기 방지 | 방문 역할·판정 사유·추정 시각 범위·보류 사유, 기기/조별 근거, 판정 버전, 보완 후 인접 구간/통계 재판정과 단계별 결과. K15~17 | [Visits:97](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetVisitLinksPage.tsx:97) [Visits:201](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetVisitLinksPage.tsx:201) [S:486](/Users/luke/Documents/leaders-erp/apps/api/src/modules/catalog/catalog.service.ts:486) |
| [T01-08](/Users/luke/Documents/leaders-erp/docs/전체보기.html:2974) 판정 기준·재분석 | 장소 폼에 반경/유형/최소체류 저장, 권역/프로젝트 단위 분석 API, MANUAL 보호 | 전용 현재/초안 지도 비교, 기간·기록 선택, 변경 미리 분석, 동일/변경/보호 건수, 기준만 저장/기준+선택 반영, 기준 버전·영향·부분 실패 재시도. K12~16 | [Form:264](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetPlaceFormPage.tsx:264) [V:228](/Users/luke/Documents/leaders-erp/packages/validation/src/catalog.schema.ts:228) [S:404](/Users/luke/Documents/leaders-erp/apps/api/src/modules/catalog/catalog.service.ts:404) |
| [T02-01](/Users/luke/Documents/leaders-erp/docs/전체보기.html:3269) 요소 원본 목록 | 목록 검색·5유형/상태 필터·체크·직접 세트 펼침, 단일 생성, 상세 | 구조화 상세 필터, 컬럼/정렬, 대량/내보내기, 전용 세트 생성, 사용본 탭, 참조 차이/개별값 검색. 사용처 수는 K08 | [Elements:28](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetElementsPage.tsx:28) [Elements:96](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetElementsPage.tsx:96) [Elements:172](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetElementsPage.tsx:172) |
| [T02-02](/Users/luke/Documents/leaders-erp/docs/전체보기.html:3522) 요소 등록·상세 | 이름·유형·문구·시간/비용 요약 문자열 편집, 일반 lifecycleStatus, API의 기본 장소 참조 | 10유형별 입력, UI 장소 선택·호출한 장소 등록 복귀, 단위/참조/수식, 저장 준비 검증, 과거 버전, 운영/실측 탭. K01~05 | [Element:19](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetElementDetailPanel.tsx:19) [V:157](/Users/luke/Documents/leaders-erp/packages/validation/src/catalog.schema.ts:157) [M:2509](/Users/luke/Documents/leaders-erp/infra/prisma/prisma/schema.prisma:2509) |
| [T02-02A](/Users/luke/Documents/leaders-erp/docs/전체보기.html:11189) 초기 10유형 입력 | MEETING/TRANSFER/MEAL/EXPERIENCE와 세트 혼합 MIXED | 미팅·승하차·이동·식사·관광·체험·체크인/아웃·숙박·자유/휴식·대기의 10유형 체계가 아님. 유형별 시작/끝 장소, 행동, 이동수단, 기간, 비용/자원/제공 조건의 구조화 입력 전체 부족 | [V:19](/Users/luke/Documents/leaders-erp/packages/validation/src/catalog.schema.ts:19) [M:2300](/Users/luke/Documents/leaders-erp/infra/prisma/prisma/schema.prisma:2300) |
| [T02-03](/Users/luke/Documents/leaders-erp/docs/전체보기.html:3794) 세트 편집 | 동일 요소 반복 행, 중첩 세트 관계, 개별 구성 추가·제외, 자기/간접 순환 검사 | 중첩 트리/경로 편집, 순서 변경·삽입·교체, 현재 배치 시간/비용/장소 override, 순차/동시 관계, 참여 범위, 중복 합산 방지, 값/문구 미리보기 | [Element:114](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetElementDetailPanel.tsx:114) [S:106](/Users/luke/Documents/leaders-erp/apps/api/src/modules/catalog/catalog.service.ts:106) [R:401](/Users/luke/Documents/leaders-erp/apps/api/src/modules/catalog/catalog.repository.ts:401) [M:2540](/Users/luke/Documents/leaders-erp/infra/prisma/prisma/schema.prisma:2540) |
| [T02-04](/Users/luke/Documents/leaders-erp/docs/전체보기.html:4087) 고객 표시 | 기본 문구 문자열 편집 | 고객 표시 묶음, 숨김/순서/병합, 내부값과 표현의 별도 범위, 제안·현재문구·근거 비교, 선택 적용. ‘문구만 저장’은 K04 | [Element:152](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetElementDetailPanel.tsx:152) |
| [T02-05](/Users/luke/Documents/leaders-erp/docs/전체보기.html:4418) 값·수식 | 탭 안내만 있음; 시간/비용 요약 자유 문자열 | 고정/참조/수식 전환, 단위·변수·조건·참조 선택, 수식 검증, 시험 입력/결과·근거, 적용/원본 저장 분리, 오류/미정/0 상태 | [Element:164](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetElementDetailPanel.tsx:164) [V:157](/Users/luke/Documents/leaders-erp/packages/validation/src/catalog.schema.ts:157) |
| [T02-06](/Users/luke/Documents/leaders-erp/docs/전체보기.html:4699) 운영조건 | 탭 안내만 있음 | 회사 제공/고객 청구/회사 원가 독립 축, 인원·기간·차량/좌석/객실·시즌·최소조건, 조건 시험, 충족/불충족/미확인, 예약과의 구분 | [Element:164](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetElementDetailPanel.tsx:164) [M:2509](/Users/luke/Documents/leaders-erp/infra/prisma/prisma/schema.prisma:2509) |
| [T02-07](/Users/luke/Documents/leaders-erp/docs/전체보기.html:4964) 실측·성과 | 해당 요소 상세 기능 없음; 장소/경로 통계는 별도 | 사용/견적/계약/출발/만족도 연결키·기간·분모·고유 건·표본/제외 사유, 지연/불가/계획 미참여/누락 구분. 실수치 연동의 고도화는 후속이지만 상태/연결 기반도 부족 | [Element:60](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetElementDetailPanel.tsx:60) [M:2509](/Users/luke/Documents/leaders-erp/infra/prisma/prisma/schema.prisma:2509) |
| [T02-08](/Users/luke/Documents/leaders-erp/docs/전체보기.html:5407) 문구 조건 | 생성 엔진 미정 안내 | 규칙 CRUD·조건 공간·우선순위·연산자·테스트·실패/미정, 입력 관계와 참여자에 맞는 차내식/정차식 문구, 현재/제안 비교·명시 적용 | [Element:157](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetElementDetailPanel.tsx:157) [G:1](/Users/luke/Documents/leaders-erp/apps/api/src/schema/catalog.graphql:1) |
| [T03-01](/Users/luke/Documents/leaders-erp/docs/전체보기.html:5648) 블록 목록 | 검색·상태·다일 펼침, 등록, 직접 구성 조회, 지표 저장값 표시 | 실제 비용/피로도/포화도 계산·근거, 포함 요소/장소 등 필터, 사용처/버전 차이, 공통 대량 작업, 사용본 조회. 6인·차량1대는 읽기 전용 예시 | [Blocks:42](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetBlocksPage.tsx:42) [Blocks:150](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetBlocksPage.tsx:150) |
| [T03-02](/Users/luke/Documents/leaders-erp/docs/전체보기.html:6011) 블록 편집 | 동일 블록 일수 추가, 일차 선택, 요소/세트 추가·제외, 빈 날짜 | 시각 수정·시간순/24시간 전환·스냅/확대·드래그, 실제 시작/종료·야간 같은 실행, 자동 이동, 참여자 조/자원 충돌, 사용본 override, 초안 고객 미리보기 | [Block:17](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetBlockDetailPanel.tsx:17) [M:2604](/Users/luke/Documents/leaders-erp/infra/prisma/prisma/schema.prisma:2604) |
| [T04-01](/Users/luke/Documents/leaders-erp/docs/전체보기.html:6407) 여정 목록 | 생성·목록 클릭 같은 화면의 블록 명/일차 오프셋 요약 | 검색·필터·선택·정렬·복제·대량 작업, 요소까지 펼침·고객 표시·전체 대표/일차별 지표와 근거, 사용본 연결 | [Journey:23](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetTemplatesPage.tsx:23) [Journey:148](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetTemplatesPage.tsx:148) |
| [T04-02](/Users/luke/Documents/leaders-erp/docs/전체보기.html:6930) 여정 편집 | 블록 추가·제외, dayOffset | 기존 여정 기본값 UI 수정, 블록 교체/정렬, 날짜/시각·겹침/남은 시간, 블록 내부 사용본 편집, 조/참여/자원 계산, 자동 이동·고객 미리보기·저장 검증 | [Journey:155](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetTemplatesPage.tsx:155) [V:209](/Users/luke/Documents/leaders-erp/packages/validation/src/catalog.schema.ts:209) [R:546](/Users/luke/Documents/leaders-erp/apps/api/src/modules/catalog/catalog.repository.ts:546) |
| [T05-01](/Users/luke/Documents/leaders-erp/docs/전체보기.html:7397) 일괄 수정 | 장소 상태 즉시 일괄 변경, API에는 regionId 변경도 존재; 프로젝트/표본 가져오기 별도 | 공통 대상 선택, 변경 필드 선택·전후/기준 버전/영향 미리보기, 실제 대상 고정, 권한/동시 변경 재검사, 행 결과·재처리. 지역/경로/요소/세트/블록/여정의 공통 UI 없음 | [Places:236](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetPlacesPage.tsx:236) [R:602](/Users/luke/Documents/leaders-erp/apps/api/src/modules/catalog/catalog.repository.ts:602) [V:215](/Users/luke/Documents/leaders-erp/packages/validation/src/catalog.schema.ts:215) |
| [T05-02](/Users/luke/Documents/leaders-erp/docs/전체보기.html:7822) Excel | 장소 ‘엑셀 일괄’ 안내 버튼 | 양식/열 매핑·ID/임시키·기준 버전, 빈칸 유지/명시 비움, 참조·단위 검증, 중첩 구성·의존 순서, 결과 다운로드/재시도·내보내기 | [Places:457](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetPlacesPage.tsx:457) [Elements:174](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetElementsPage.tsx:174) [G:1](/Users/luke/Documents/leaders-erp/apps/api/src/schema/catalog.graphql:1) |
| [T06-01](/Users/luke/Documents/leaders-erp/docs/전체보기.html:8257) 사용처·영향 | 요소의 직접 세트/블록 목록 조회 | 고유 사용처/배치 횟수, 간접 경로, 장소/경로부터 추적, 참조 버전/실제값 차이, 필드 override 표시, 발행본 비교, 선택 반영 진입 | [R:577](/Users/luke/Documents/leaders-erp/apps/api/src/modules/catalog/catalog.repository.ts:577) [Element:172](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetElementDetailPanel.tsx:172) |
| [T06-02](/Users/luke/Documents/leaders-erp/docs/전체보기.html:8566) 반영안 적용 | 없음 | 선택 대상·필드별 유지/갱신, 전후 문구 별도 선택, 기준 재확인, 의존 저장 순서, 새 부모 버전, 성공/실패/미처리·중복 재시도 방지 | [R:382](/Users/luke/Documents/leaders-erp/apps/api/src/modules/catalog/catalog.repository.ts:382) [M:2540](/Users/luke/Documents/leaders-erp/infra/prisma/prisma/schema.prisma:2540) [G:1](/Users/luke/Documents/leaders-erp/apps/api/src/schema/catalog.graphql:1) |
| [T07-01](/Users/luke/Documents/leaders-erp/docs/전체보기.html:8943) 임시 요소 승인 | 일반 상세 lifecycleStatus 선택 | 변경 사용본→새 임시 ID·출처/사유, 제출본 고정, 검토 목록·비교·승인/반려·권한/동시 변경, 동일 ID 정규화와 기존 연결 유지 | [Element:101](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetElementDetailPanel.tsx:101) [M:2509](/Users/luke/Documents/leaders-erp/infra/prisma/prisma/schema.prisma:2509) |
| [T08-01](/Users/luke/Documents/leaders-erp/docs/전체보기.html:9362) 이력·데이터 관리 | 저장 시 요약 로그, 최근 장소 로그, ACTIVE/INACTIVE 일부 API, 구성 제외·집계 제외 | 직원/작업별 조회·실제 전후값·버전·사유/결과, 과거 내용 선택 복원, 휴지통/참조 보호, 권한별 상태 전환, 전체 대상 상세 이력 | [R:208](/Users/luke/Documents/leaders-erp/apps/api/src/modules/catalog/catalog.repository.ts:208) [R:657](/Users/luke/Documents/leaders-erp/apps/api/src/modules/catalog/catalog.repository.ts:657) [M:2658](/Users/luke/Documents/leaders-erp/infra/prisma/prisma/schema.prisma:2658) |
| [T08-02](/Users/luke/Documents/leaders-erp/docs/전체보기.html:12052) 공통 기능 적용표 | 일부 단일 CRUD·장소 작업만 연결 | 7종 대상의 대량 추가/수정/조회/제거, 구성/분류/원본 작업 범위, 파일 구조, 동일 선택 원칙·사용처·이력·복원·재처리의 공통화 | [Router:178](/Users/luke/Documents/leaders-erp/apps/web/src/app/router.tsx:178) [G:1](/Users/luke/Documents/leaders-erp/apps/api/src/schema/catalog.graphql:1) |
| [T09-01](/Users/luke/Documents/leaders-erp/docs/전체보기.html:9656) 사전 일정·합류 | 기본 장소/요소/블록은 만들 수 있음 | 사전·공통 기간, 항공편별 실제 멤버, 픽업·자정 숙박, 구간별 합류, 제공/청구/원가 분리 및 문구 연결 시나리오 실행 불가 | [M:2604](/Users/luke/Documents/leaders-erp/infra/prisma/prisma/schema.prisma:2604) [M:2641](/Users/luke/Documents/leaders-erp/infra/prisma/prisma/schema.prisma:2641) |
| [T09-02](/Users/luke/Documents/leaders-erp/docs/전체보기.html:10054) 체험 조 재구성 | 일반 요소 배치만 가능 | 동일 총원6명의 구간별 멤버 재편성, 체험/자유시간/미참여 구분, 공통 비용 유지·충돌 검사 실행 불가 | [M:2604](/Users/luke/Documents/leaders-erp/infra/prisma/prisma/schema.prisma:2604) |
| [T09-03](/Users/luke/Documents/leaders-erp/docs/전체보기.html:10409) 일부 야간열차 | dayCount=2 블록 만들기만 가능 | 열차4명+가이드·차량2명, 8시간 한 실행/1박 한 건, 좌석·객실·비용 배분, 다음날 11시 종료와 09시 시작 충돌 실행 불가 | [M:2604](/Users/luke/Documents/leaders-erp/infra/prisma/prisma/schema.prisma:2604) [Block:17](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetBlockDetailPanel.tsx:17) |
| [T09-04](/Users/luke/Documents/leaders-erp/docs/전체보기.html:10824) 복원·선택 반영 | 원본 문자열 재수정만 가능 | 과거 내용 복원 새 버전, 6곳 중3곳 선택, override40분 유지, 문구1건 선택, 미선택/발행본 보존·처리 결과 실행 불가 | [R:382](/Users/luke/Documents/leaders-erp/apps/api/src/modules/catalog/catalog.repository.ts:382) [R:577](/Users/luke/Documents/leaders-erp/apps/api/src/modules/catalog/catalog.repository.ts:577) [M:2540](/Users/luke/Documents/leaders-erp/infra/prisma/prisma/schema.prisma:2540) |

## 4. 54개 개발 검수항목 판정

원본: [개발 검수표](/Users/luke/Documents/leaders-erp/docs/전체보기.html:12519).

하나의 검수항목에 요구가 여러 개면 전부 충족해야 ‘구현 확인’으로 표시했다. 따라서 이 건수는 전체 개발 공수나 완료율을 뜻하지 않는다. 아래 결과는 현재 코드 기준이며 원본 HTML의 인수시험 결과를 덮어쓰지 않는다.

**판정 건수: 구현 확인 5개, 부분 22개, 미구현 27개.**

| 검수 ID | 판정 | 현재 동작과 남은 조건 | 코드 근거 |
|---|---|---|---|
| A01 | 부분 | 필터 변경 시 개별 선택 유지·지도 조회 분리는 있음. 숨긴 선택 수/선택만 보기/전체 선택 보존/미리보기 부족. K09 | [Places:199](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetPlacesPage.tsx:199) |
| A02 | 구현 확인 | 기존 숙소 선택 시 연결 장소 목록을 먼저 조회. 이름/좌표만으로 숙소/장소 자동 생성·병합하지 않음. 숙소 연결 유형 제한은 별도 K10 | [Form:415](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetPlaceFormPage.tsx:415) [Form:1018](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetPlaceFormPage.tsx:1018) |
| A03 | 구현 확인 | 부모 아래 신규 장소는 별도 ID. 부모 좌표는 지도 focus에만 쓰고 신규 좌표로 자동 복사하지 않음 | [Form:397](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetPlaceFormPage.tsx:397) [R:245](/Users/luke/Documents/leaders-erp/apps/api/src/modules/catalog/catalog.repository.ts:245) |
| A04 | 구현 확인 | 분류 화면에서 같은 CatalogPlace ID의 regionIds만 변경, 좌표 유지 | [Regions:199](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetRegionsPanel.tsx:199) [R:273](/Users/luke/Documents/leaders-erp/apps/api/src/modules/catalog/catalog.repository.ts:273) |
| A05 | 구현 확인 | 위경도 둘 다 빈 값으로 저장·조회, 미등록 표시. 지도와 경로 값을 임의 생성하지 않음 | [Form:479](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetPlaceFormPage.tsx:479) [R:245](/Users/luke/Documents/leaders-erp/apps/api/src/modules/catalog/catalog.repository.ts:245) |
| A06 | 부분 | 상세 개요와 기존 숙소 옵션 조회·저장 영역 분리는 존재. 객실/요금/전체 보기 연결은 안내 버튼, 날짜 조건 미지원. K11 | [Hotel:323](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetPlaceDetailPanel.tsx:323) |
| B01 | 부분 | 5개 enum과 문자열 입력만 존재. 초기10유형·유형별 구조화 입력 미구현 | [V:19](/Users/luke/Documents/leaders-erp/packages/validation/src/catalog.schema.ts:19) [V:157](/Users/luke/Documents/leaders-erp/packages/validation/src/catalog.schema.ts:157) |
| B02 | 미구현 | 고정/참조/수식 전환·시험·적용·원본 저장 분리 없음 | [Element:164](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetElementDetailPanel.tsx:164) |
| B03 | 부분 | null/미연동 일부 표시는 있으나 구조화 값 상태와 계산 실패/미정/0/해당 없음 구분 모델 없음 | [M:2509](/Users/luke/Documents/leaders-erp/infra/prisma/prisma/schema.prisma:2509) [Element:164](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetElementDetailPanel.tsx:164) |
| B04 | 구현 확인 | 서로 다른 구성행 ID로 반복·중첩 저장, 직접/간접 순환을 서버 검사. 단, 동시 경쟁/원자성 보장은 K03/K07 | [S:106](/Users/luke/Documents/leaders-erp/apps/api/src/modules/catalog/catalog.service.ts:106) [S:270](/Users/luke/Documents/leaders-erp/apps/api/src/modules/catalog/catalog.service.ts:270) [M:2540](/Users/luke/Documents/leaders-erp/infra/prisma/prisma/schema.prisma:2540) |
| B05 | 부분 | 특정 세트 구성행 제외는 가능. 배치 적용시간 수정·override·중복 계산 방지 없음 | [R:420](/Users/luke/Documents/leaders-erp/apps/api/src/modules/catalog/catalog.repository.ts:420) [M:2540](/Users/luke/Documents/leaders-erp/infra/prisma/prisma/schema.prisma:2540) |
| B06 | 부분 | 고객 기본문구 편집만 있음. 표시 묶음/숨김 없음; 문구만 저장도 내부 초안을 함께 전송. K04 | [Element:152](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetElementDetailPanel.tsx:152) |
| B07 | 미구현 | 내부값 변경 후 문구 생성·근거·비교·선택 적용 없음 | [Element:157](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetElementDetailPanel.tsx:157) |
| B08 | 미구현 | 차내식/정차식 관계와 조별 참여자 모델·표현 규칙 없음 | [M:2509](/Users/luke/Documents/leaders-erp/infra/prisma/prisma/schema.prisma:2509) [M:2604](/Users/luke/Documents/leaders-erp/infra/prisma/prisma/schema.prisma:2604) |
| B09 | 미구현 | 문구 조건 추가·우선순위·시험·저장 공간 없음 | [Element:157](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetElementDetailPanel.tsx:157) |
| B10 | 미구현 | 제공/청구/자원 조건 기본값·배치 시험·3상태 판정 없음 | [Element:164](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetElementDetailPanel.tsx:164) |
| C01 | 부분 | 동일 블록 ID로 하루 추가 가능. 자정 전후 같은 실행·비용 한 건 모델 없음 | [R:469](/Users/luke/Documents/leaders-erp/apps/api/src/modules/catalog/catalog.repository.ts:469) [M:2604](/Users/luke/Documents/leaders-erp/infra/prisma/prisma/schema.prisma:2604) |
| C02 | 미구현 | 시간순/24시간 보기 전환 없음. 날짜별 삽입 순서 목록만 있음 | [Block:49](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetBlockDetailPanel.tsx:49) |
| C03 | 미구현 | 드래그·1/5/10/15/30분 스냅·확대·직접 시각 입력 없음 | [Block:17](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetBlockDetailPanel.tsx:17) |
| C04 | 부분 | 빈 날짜 유지·자동 비용/숙박 생성 없음. 시각 기반 공백을 만들고 유지하는 흐름은 없음 | [Block:56](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetBlockDetailPanel.tsx:56) [M:2604](/Users/luke/Documents/leaders-erp/infra/prisma/prisma/schema.prisma:2604) |
| C05 | 미구현 | 참여자·위치에 따른 자동 이동 삽입·수동값 보호·충돌 없음 | [M:2604](/Users/luke/Documents/leaders-erp/infra/prisma/prisma/schema.prisma:2604) |
| C06 | 미구현 | 자동 이동 기능/켜기·끄기가 없어 해당 보존 시나리오 수행 불가 | [Block:17](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetBlockDetailPanel.tsx:17) |
| C07 | 미구현 | 실제 멤버의 부분 구간 조 분리/합류·자원 충돌 없음 | [M:2604](/Users/luke/Documents/leaders-erp/infra/prisma/prisma/schema.prisma:2604) |
| C08 | 미구현 | 원본/배치 편집 범위와 초안 고객 미리보기 없음 | [Block:17](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetBlockDetailPanel.tsx:17) |
| C09 | 부분 | 목록 클릭 시 같은 화면에 블록 요약. 하위 요소/고객 표시·전체/일차별 포화도·피로도 없음 | [Journey:148](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetTemplatesPage.tsx:148) |
| C10 | 부분 | 다일 블록과 dayOffset 저장 가능. 실제 종료시각·남은 시간·겹침 경고 없음 | [V:209](/Users/luke/Documents/leaders-erp/packages/validation/src/catalog.schema.ts:209) [R:546](/Users/luke/Documents/leaders-erp/apps/api/src/modules/catalog/catalog.repository.ts:546) |
| C11 | 미구현 | 여정 안 블록 사용본 내부 편집·독립 override 없음 | [M:2641](/Users/luke/Documents/leaders-erp/infra/prisma/prisma/schema.prisma:2641) |
| D01 | 부분 | 장소 상태 일괄 수정은 있음. 기준 버전/전후/선택 필드 미리보기 없음 | [Places:236](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetPlacesPage.tsx:236) [R:602](/Users/luke/Documents/leaders-erp/apps/api/src/modules/catalog/catalog.repository.ts:602) |
| D02 | 미구현 | Excel 신규/수정·ID/임시키·빈칸/비우기 의미 처리 없음 | [Places:457](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetPlacesPage.tsx:457) |
| D03 | 미구현 | 중첩 구성 파일 입력·부모/배치/경로·순환 검증 없음 | [G:1](/Users/luke/Documents/leaders-erp/apps/api/src/schema/catalog.graphql:1) |
| D04 | 부분 | 장소 batch API와 표본 가져오기에 개별 성공/실패 수집은 존재. 작업ID·미처리·재시도 멱등성 없음 | [R:602](/Users/luke/Documents/leaders-erp/apps/api/src/modules/catalog/catalog.repository.ts:602) [Import:315](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetProjectVisitImportPage.tsx:315) |
| D05 | 부분 | 직접 사용처만 조회. 고유 부모/배치 수·직접/간접·버전/값 차이 구분 없음 | [R:577](/Users/luke/Documents/leaders-erp/apps/api/src/modules/catalog/catalog.repository.ts:577) |
| D06 | 미구현 | 선택 사용처 새 버전·개별값 보존·같은 값의 수동 지정 사실 저장 없음 | [M:2540](/Users/luke/Documents/leaders-erp/infra/prisma/prisma/schema.prisma:2540) [R:382](/Users/luke/Documents/leaders-erp/apps/api/src/modules/catalog/catalog.repository.ts:382) |
| D07 | 미구현 | 실행 직전 원본/사용처 기준 버전 검증과 재비교 없음 | [V:169](/Users/luke/Documents/leaders-erp/packages/validation/src/catalog.schema.ts:169) [R:382](/Users/luke/Documents/leaders-erp/apps/api/src/modules/catalog/catalog.repository.ts:382) |
| D08 | 미구현 | 의존 저장 순서·실패 시 미처리·미선택 상위 참조 보존 없음. K02/K07 | [R:401](/Users/luke/Documents/leaders-erp/apps/api/src/modules/catalog/catalog.repository.ts:401) [R:479](/Users/luke/Documents/leaders-erp/apps/api/src/modules/catalog/catalog.repository.ts:479) |
| D09 | 미구현 | Catalog와 발행/계약 스냅샷 차이 조회 연결 없음. 기존 확정서 별도 스냅샷이 자동 변경된다는 뜻은 아님 | [M:2641](/Users/luke/Documents/leaders-erp/infra/prisma/prisma/schema.prisma:2641) [Confirmed:101](/Users/luke/Documents/leaders-erp/apps/api/src/modules/confirmation-document/confirmation-document.service.ts:101) |
| E01 | 미구현 | 현재 배치에만 적용값을 저장하는 모델/API/UI 없음 | [M:2604](/Users/luke/Documents/leaders-erp/infra/prisma/prisma/schema.prisma:2604) |
| E02 | 미구현 | 사용본을 새 임시 ID·출처·사유와 함께 저장하는 흐름 없음 | [V:157](/Users/luke/Documents/leaders-erp/packages/validation/src/catalog.schema.ts:157) |
| E03 | 부분 | lifecycleStatus enum/선택만 존재. 제출 버전·검토·관리자 승인 흐름 없음 | [Element:101](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetElementDetailPanel.tsx:101) [Auth:35](/Users/luke/Documents/leaders-erp/apps/api/src/resolvers/index.ts:35) |
| E04 | 미구현 | 과거 버전 내용을 보관/선택/복원해 현재 새 버전 생성 불가 | [R:382](/Users/luke/Documents/leaders-erp/apps/api/src/modules/catalog/catalog.repository.ts:382) [M:2658](/Users/luke/Documents/leaders-erp/infra/prisma/prisma/schema.prisma:2658) |
| E05 | 부분 | 기본 요약 로그만 있음. 실제 직원·전후값·버전·작업/실패 결과 부족 | [R:657](/Users/luke/Documents/leaders-erp/apps/api/src/modules/catalog/catalog.repository.ts:657) |
| E06 | 부분 | 사용중지·구성 제외·관측 집계 제외 일부 구분. 장소 영구 삭제가 참조를 연쇄 삭제. 삭제 세부 정책은 별도 협의 필요 | [R:626](/Users/luke/Documents/leaders-erp/apps/api/src/modules/catalog/catalog.repository.ts:626) [Route:248](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetRouteDetailPage.tsx:248) |
| F01 | 부분 | 목록 클릭→지도 상세, 관측 선택 강조는 구현. 여러 경로 표시 체크·작업 선택 구분은 부족 | [Places:639](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetPlacesPage.tsx:639) [Routes:111](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetRouteObservationsPage.tsx:111) |
| F02 | 부분 | 기록시각 정렬·공백/점프 일부 처리. 수신시각/재전송 식별 미보존, 동일시각·간소화 오류 있음 | [S:666](/Users/luke/Documents/leaders-erp/apps/api/src/modules/catalog/catalog.service.ts:666) [GPS:215](/Users/luke/Documents/leaders-erp/packages/domain/src/lib/route-observation.ts:215) |
| F03 | 부분 | 겹친 후보·거리·시각·인접 경로 조회와 수동 연결 있음. 시각 범위/역할/사유·판정 이력/파생 재처리 부족 | [Visits:303](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetVisitLinksPage.tsx:303) [S:486](/Users/luke/Documents/leaders-erp/apps/api/src/modules/catalog/catalog.service.ts:486) |
| F04 | 부분 | 기준 저장·분석·수동 연결 보호 일부 존재. 미리보기/선택 기록 반영/버전·영향 결과 없음; 기준도 실제 판정과 불일치 | [S:404](/Users/luke/Documents/leaders-erp/apps/api/src/modules/catalog/catalog.service.ts:404) [V:228](/Users/luke/Documents/leaders-erp/packages/validation/src/catalog.schema.ts:228) |
| F05 | 부분 | 관측/수동/미정·수동 모드 보호는 있음. 역방향 임시 참조/API 추정 출처 없음 | [GPS:99](/Users/luke/Documents/leaders-erp/packages/domain/src/lib/route-observation.ts:99) [GPS:115](/Users/luke/Documents/leaders-erp/packages/domain/src/lib/route-observation.ts:115) |
| F06 | 미구현 | 프로젝트 단위 처리뿐, 물리적 발생·기기 중복·동행/조 범위 구분 없음 | [S:666](/Users/luke/Documents/leaders-erp/apps/api/src/modules/catalog/catalog.service.ts:666) [GPS:158](/Users/luke/Documents/leaders-erp/packages/domain/src/lib/route-observation.ts:158) |
| F07 | 미구현 | 요소 진행 지연/불가/계획 미참여/기록 누락·분모 정의 없음 | [M:2509](/Users/luke/Documents/leaders-erp/infra/prisma/prisma/schema.prisma:2509) |
| F08 | 부분 | 사용본/숙소 미연동 안내로 허위 리뷰를 채우지는 않음. 요소 성과 상태 구분과 연결은 없고 usageCount는 저장값 | [Elements:116](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetElementsPage.tsx:116) [Hotel:62](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetPlaceDetailPanel.tsx:62) [R:577](/Users/luke/Documents/leaders-erp/apps/api/src/modules/catalog/catalog.repository.ts:577) |
| G01 | 미구현 | 사전 숙박·픽업·다른 항공편 합류와 3개 재무 축을 함께 실행 불가 | [M:2604](/Users/luke/Documents/leaders-erp/infra/prisma/prisma/schema.prisma:2604) |
| G02 | 미구현 | 구간별 멤버 재편성·총원/공통 비용 유지·미참여 지표 제외 불가 | [M:2604](/Users/luke/Documents/leaders-erp/infra/prisma/prisma/schema.prisma:2604) |
| G03 | 미구현 | 열차/차량 분리·가이드 좌석·자정 동일 실행·11시/09시 충돌 불가 | [M:2604](/Users/luke/Documents/leaders-erp/infra/prisma/prisma/schema.prisma:2604) |
| G04 | 미구현 | 원본 복원·선택3곳 새 버전·40분 override·문구1개 반영 불가 | [R:382](/Users/luke/Documents/leaders-erp/apps/api/src/modules/catalog/catalog.repository.ts:382) [M:2540](/Users/luke/Documents/leaders-erp/infra/prisma/prisma/schema.prisma:2540) |

## 5. 공통 기능을 대상별로 보면

‘API만’은 저장 함수가 있어도 해당 화면에서 실행할 수 없는 경우다. 다음 표는 단일 원본 CRUD와 기획의 공통 관리 흐름을 구분한다.

| 대상 | 추가 | 조회 | 수정 | 제거·정리 | 사용처·이력·복원 | 대량/파일 |
|---|---|---|---|---|---|---|
| 장소 | 화면/API | 지도·목록·상세 | 화면/API | 상태 변경, 숙소 연결 해제(허용 유형), 영구 삭제; 참조 보호 부족 | 요약 로그 일부, 영향·과거 버전 복원 없음 | 상태 일괄 및 프로젝트/표본 가져오기; 공통 preview/Excel 없음 |
| 지역 | 화면/API | 목록·지도 | 화면/API | 상태 API는 있으나 폼 미노출; 분류 해제 전용 흐름 없음 | 사용처·이력 버튼 안내, 복원 없음 | 일괄 분류 변경 안내, 파일 없음 |
| 경로 | 화면/API·자동 생성 | 목록·지도·관측 상세 | 이름/상태/수동 예상값·여유시간 | 경로 상태와 관측 집계 제외 구분 | 요약 로그 저장, 기준 버전·복원·일정 영향 없음 | 공통 대량 수정/파일 없음 |
| 요소 | 단일 생성 | 목록·상세 | 기본 문자열·lifecycleStatus; status/defaultPlace는 API에 있음 | 사용중지 API, 목록 삭제 안내 | 직접 사용처만; 요약 로그, 복원 없음 | 모두 안내 또는 미구현 |
| 세트 | 단일 생성 후 구성 추가 시 SET 전환; 전용 버튼 안내 | 직접 구성 조회 | 구성 추가·제외 | 구성 제외만 실제 작동; 순서/교체/적용값 없음 | 중첩 경로/참조 버전·복원 없음 | 모두 미구현 |
| 블록 | 화면/API | 목록·일차별 요소 | 일차 추가/구성 추가·제외; 기본값 update API는 있음 | 구성 제외; 상태 변경 API는 있음 | 사용본/이력/복원 UI 없음 | 안내 버튼 |
| 여정 | 화면/API | 목록·블록 요약 | 구성 추가·제외; 기본값 update API는 있음 | 블록 제외; 상태 변경 API는 있음 | 사용본/사용처/이력/복원 없음 | 없음 |

공통 근거: [G:1](/Users/luke/Documents/leaders-erp/apps/api/src/schema/catalog.graphql:1) [Router:178](/Users/luke/Documents/leaders-erp/apps/web/src/app/router.tsx:178) [R:219](/Users/luke/Documents/leaders-erp/apps/api/src/modules/catalog/catalog.repository.ts:219) [Element:114](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetElementDetailPanel.tsx:114) [Block:17](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetBlockDetailPanel.tsx:17) [Journey:23](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetTemplatesPage.tsx:23).

사용 중지된 요소/블록은 선택창에서 별도 상태 표시 없이 다시 선택될 수 있다. 블록 편집은 상태 필터 없는 전체 요소 쿼리를, 여정 편집은 전체 블록 쿼리를 사용한다. 신규 선택에서 제외할 기본 정책·예외 사용 권한은 D06/D07에서 정하되, 상태 표시와 검증을 연결해야 한다. [Block:18](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetBlockDetailPanel.tsx:18) [Block:85](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetBlockDetailPanel.tsx:85) [Journey:32](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetTemplatesPage.tsx:32).

## 6. 추가로 구현된 유용한 기능과 그 한계

기획 화면과 위치가 다르다는 이유만으로 미구현으로 판단하지 않은 기능들이다.

1. **프로젝트 방문으로 장소·경로 등록**: 기존 방문을 읽고 후보·유형·이름을 보완해 선택 등록, 가까운 장소 재사용, 등록 결과 합계를 제공한다. T05 Excel을 대신하는 기능은 아니다. 가까운 기존 장소가 있으면 기본 `reuseEnabled=true`이므로 자동 병합으로 오해하지 않게 사용자 확인이 중요하다. 실제 저장은 적용 버튼 후 실행한다. [Import:315](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetProjectVisitImportPage.tsx:315) [ImportDomain:219](/Users/luke/Documents/leaders-erp/apps/web/src/features/dataset/project-visit-import.ts:219)
2. **표본으로 장소 만들기**: 여러 프로젝트의 방문 표본을 묶고 신규 장소/기존 장소 좌표·반경 보정을 선택 적용한다. GPS 점마다 무조건 생성하는 구조는 아니다. 다만 출처 표본 ID·기준 버전·작업 결과가 정형 관계로 남지 않고 일부 메모에만 기록되며 동시 수정/재시도 보장은 없다. [Samples:378](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetPlaceSamplesPage.tsx:378)
3. **경로 재생**: 속도·시간 탐색과 이동/정차/공백 시각화를 구현했다. 현재 미커밋 파일까지 포함한 구현이다. 원시 GPS에서 정차/공백을 분류한 뒤 표시를 간소화하도록 K18을 해결해야 신뢰할 수 있다. [Playback:1](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetRouteObservationPlayback.tsx:1) [Route:127](/Users/luke/Documents/leaders-erp/apps/web/src/pages/dataset/DatasetRouteDetailPage.tsx:127)
4. **수동 집계 포함값 보호**: `manualIncludeOverride`를 저장하고 재분석에서 유지한다. 방문 MANUAL 보호와 별도로 존재하는 실제 기능이다. 다만 보류 복구·필드별 품질 검증·사유/직원 이력까지 구현된 것은 아니다. [S:238](/Users/luke/Documents/leaders-erp/apps/api/src/modules/catalog/catalog.service.ts:238) [S:635](/Users/luke/Documents/leaders-erp/apps/api/src/modules/catalog/catalog.service.ts:635)
5. **복수 권역/기타 장소 유형**: `CatalogPlaceRegion`으로 장소를 여러 분류에 연결하고 OTHER에 이름을 넣는다. 기획의 같은 장소 ID 재사용 방향과 맞는다. 지역 계층·상속 출처까지 제공하지는 않는다. [M:2404](/Users/luke/Documents/leaders-erp/infra/prisma/prisma/schema.prisma:2404) [V:79](/Users/luke/Documents/leaders-erp/packages/validation/src/catalog.schema.ts:79)

## 7. 필요한 데이터 구조의 차이

화면 버튼만 추가해서 해결할 수 없는 공백이다. 아래는 구현 방식의 강제가 아니라 기획 동작을 위해 보존해야 할 정보다.

| 필요한 정보 | 현재 구조 | 현재 불가능한 동작 |
|---|---|---|
| 원본 ID와 불변 내용 버전 | 같은 행의 version 정수 | 과거 조회·내용 복원·고정 참조·제출본 검토 |
| 부모 버전/배치 ID/중첩 경로/하위 참조 버전 | 부모·하위 ID, orderIndex만 있음 | 선택 배치 수정·선택 반영·미선택 보호 |
| 필드별 기본/개별값·출처·명시 지정 | durationText/costRuleText 등 원본 문자열 | 원본과 같은 수동값 보존, 참조/실제값 차이 |
| 시간 값·단위·고정/상대/수식·timezone·start/end·execution ID | dayIndex/dayOffset/startLabel | 자정 한 실행·남은 시간 활용·겹침·스냅 |
| 실제 여행자·구간별 참여·조·가이드·자원 | Catalog 배치에 없음 | 6명 재편성·가이드 좌석·동행 GPS·공통 비용 |
| 회사 제공/고객 청구/회사 원가·통화·단위·조건·수식 | 비용 요약 문자열 | 제공과 청구 독립, 실제 합산·중복 방지 |
| 고객 표시 그룹·숨김·저장 문구·제안·규칙 버전 | customerText 하나 | 내부 일정 보존하며 표현 편집·선택 적용 |
| 방문/물리적 이동·원시 이벤트/기기·recorded/received·quality·판정 기준 버전 | visitId·projectId·단순 path | 다중 기기 중복 제거·늦은 수신·시점별 재판정 |
| 작업 ID·요청 ID·기준 버전·행 결과·의존 관계 | 일부 `{id,ok,message}` 응답 | 안전한 부분 재시도·결과 불명 확인·동시 편집 |
| 실제 직원·전후값·사유·결과·대상 버전 | staff·action·summary | 감사 추적·복원·실패/성공 판별 |

스키마 근거: [M:2341](/Users/luke/Documents/leaders-erp/infra/prisma/prisma/schema.prisma:2341) [M:2415](/Users/luke/Documents/leaders-erp/infra/prisma/prisma/schema.prisma:2415) [M:2472](/Users/luke/Documents/leaders-erp/infra/prisma/prisma/schema.prisma:2472) [M:2509](/Users/luke/Documents/leaders-erp/infra/prisma/prisma/schema.prisma:2509) [M:2540](/Users/luke/Documents/leaders-erp/infra/prisma/prisma/schema.prisma:2540) [M:2604](/Users/luke/Documents/leaders-erp/infra/prisma/prisma/schema.prisma:2604) [M:2641](/Users/luke/Documents/leaders-erp/infra/prisma/prisma/schema.prisma:2641) [M:2658](/Users/luke/Documents/leaders-erp/infra/prisma/prisma/schema.prisma:2658).

## 8. 후속 범위와 미확정 정책의 처리

원본: [개발 협의사항 D01~D10](/Users/luke/Documents/leaders-erp/docs/전체보기.html:12923).

기획의 D01~D10은 ‘기능을 만들지 않아도 됨’이 아니라 세부 구현·운영값을 정할 항목이다. 다음처럼 구별해야 한다.

| 항목 | 후속/협의로 남길 수 있는 부분 | 지금 누락으로 판단한 부분 |
|---|---|---|
| D01 문구 | AI/규칙/혼합 방식, 초기 연산자 | 조건 공간·시험·현재/제안 비교·명시 적용 |
| D02 계산 | 실제 비용/피로도/포화도 수식·단가·반올림 | 단위/참조/수식 구조, 근거, 중복 집계 방지 |
| D03 GPS | 실제 반경/공백/속도/최소 표본 정책 | 설정 위치·버전·품질/출처, 설정과 판정 일치, 선택 재분석 |
| D04 연결 | 외부 API 필드·비용·지원 범위와 실제 수신 구조 | 존재하지 않는 값을 연동 완료로 표현하지 않기, 입력 출처·연결키 |
| D05 파일 | XLSX/CSV/다중 시트 방식·운영 한도 | ID/임시키/부모/배치/기준 버전·검증·미리보기·결과 |
| D06 제거 | 휴지통 세부·보존기간·영구 삭제 허용 조건 | 명령별 의미 구분, 직접/간접 참조·이력 보호 |
| D07 권한 | 역할별 상세 범위·사유 필수 정책 | 임시 제출본 검토·승인 경로, 실제 직원 기록, 초안/사용 상태 구분 |
| D08 대량 | 분할·중단·일괄 취소 기술 범위 | 개별 결과·의존·버전 재확인·중복 실행 방지 |
| D09 성과 | 실제 자료 연결 시점·정교한 예측 | 연동 상태·정의·분모·고유 건 연결 기반 |
| D10 발행 | 실제 재발행·고객 확인·계약 개정 UI | 기존 스냅샷 보호와 향후 차이 비교를 위한 원본/버전/배치 식별 |

기존 `phase-*-planning.md`는 자체적으로 범위를 줄인 MVP 완료 기록이다. 예를 들어 Phase 3의 C01 통과는 ‘하루 추가/같은 ID’만 확인한 것이며 검수표의 ‘자정 실행/비용 중복 방지’까지 입증하지 않는다. README의 Phase 완료 표를 기획 충족 표로 사용하지 말고 이 54개 대조표와 분리해야 한다. [Guide:23](/Users/luke/Documents/leaders-erp/docs/catalog-itinerary-db-v1/README.md:23)

## 9. 검증 결과와 재현

### 실행한 기존 검증

| 명령 | 결과 |
|---|---|
| `pnpm --filter @tour/prisma db:generate` | 성공, Prisma Client 5.22.0 생성 |
| `pnpm --filter @tour/api typecheck` | 성공 |
| `pnpm --filter @tour/web typecheck` | 성공 |
| `pnpm --filter @tour/domain test src/lib/route-observation.test.ts src/lib/visit-place-match.test.ts` | 2개 파일, 27개 테스트 성공 |
| `pnpm --filter @tour/validation test src/catalog.schema.test.ts` | 1개 파일, 8개 테스트 성공 |
| `pnpm --filter @tour/web test src/features/dataset` | 7개 파일, 65개 테스트 성공 |

총 10개 테스트 파일, 100개 테스트가 성공했다. 이 테스트들은 구현된 helper/validation 중심이다. 원본 버전·선택 반영·승인·복원·시간표가 없다는 사실을 검증하지 않으므로 통과가 기획 완성을 뜻하지 않는다. Catalog 전용 repository/service 통합 테스트 파일은 검색 범위에서 발견되지 않았다.

### 실제 함수를 호출한 격리 재현

운영 DB 대신 순수 함수 및 가짜 Prisma 객체를 사용했다. 소스 파일은 변경하지 않았다.

| 입력/실패 조건 | 관측 결과 | 연결 문제 |
|---|---|---|
| 반경50m 장소, 점은100m 떨어짐 | AUTO, distanceM=100 | K12 |
| 같은 좌표를1분마다20분 수집 | 계산 maxGap=1분, 저장 path=2점, 재생 GAP=20분 | K18 |
| 동일 timestamp 두 점, 위도1도 차이 | AUTO, 거리111.3km, 거리 집계 포함 | K17 |
| 방문A 00:00~00:20, 방문B 00:10~00:30 | 이동 쌍1개, 경과0ms | K17 |
| 장소 입력 latitude=999, longitude 없음 | schema safeParse 성공 | K21 |
| 블록 배치 dayIndex=999 | schema safeParse 성공 | K22 |
| 요소 수정에 expectedVersion=2 추가 | 파싱 결과에서 expectedVersion 제거 | K03 |
| 세트 구성 insert를 의도적으로 실패 | 부모 version이1→2로 먼저 저장됨 | K07 |

재현 코드는 `/tmp/leaders-html-analysis/implementation-probes.ts`, 결과는 `/tmp/leaders-html-analysis/implementation-probes.json`에 있다. 이 임시 파일들은 장기 보존 문서가 아니므로 핵심 입력과 결과를 위에 함께 기록했다.

UI 버튼 동작·DB FK 연쇄 삭제·직원별 접근은 소스 경로를 추적한 결과이며 실제 데이터 삭제나 승인 변경으로 시험하지 않았다. DB 스키마/마이그레이션을 변경하지 않았고 배포·seed·실데이터 변경도 실행하지 않았다.

## 10. 구현 순서 제안

1. **데이터 손실·잘못된 확정을 먼저 차단**: 참조 중 장소 연쇄 삭제, 문구만 저장, 방문 반경/체류 불일치, GPS 동일시각·간소화 오류, 저장/로그 부분 실패, 기준 버전 검사. 현재 기능의 신뢰도를 바로 높이는 작업이다.
2. **원본/버전/배치 계약 확정**: 불변 내용 버전, 참조 버전, 개별 적용값 출처, 중첩 배치 경로, 실제 직원/작업 결과. T06·복원·승인뿐 아니라 요소/블록/여정 편집 전체의 기반이다.
3. **요소10유형과 계산/표현 모델**: 장소·시간·비용·제공/청구/원가·운영조건·문구 규칙을 구조화하고 시험/적용을 분리한다.
4. **시간표와 참여자 실행 모델**: 1~n일·자정 한 실행, 고정/상대 시각·공백·조·자원·자동 이동·충돌을 구현한다. T09-01~03을 실제 인수 시나리오로 사용한다.
5. **공통 대량·선택 반영·승인·복원**: 미리보기 고정 대상, 기준 버전 재검사, 의존 순서·행별 결과·재시도까지 연결한다. T09-04를 최종 연결 검수로 사용한다.
6. **연동·지표 마무리**: 숙소 조건 요금, GPS 기준/기기/판정 이력, 성과 연결 상태/분모를 구현하고 후속 빌더 연결은 별도 범위로 진행한다.

화면 수만으로 완료를 선언하기보다 54개 검수항목의 기대 결과를 끝까지 실행할 수 있는지를 기준으로 완료 상태를 갱신하는 것이 맞다.
