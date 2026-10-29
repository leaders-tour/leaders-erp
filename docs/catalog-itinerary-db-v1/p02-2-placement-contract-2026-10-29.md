# P02.2 배치와 적용값 저장 계약

2026-10-29 · 로컬 기술검증 완료 · 기존 화면·실사용본 전환은 후속

## 저장 구조와 식별

| 구조 | 저장/보호 대상 |
|---|---|
| CatalogPlacementIdentity | 부모 원본에 속한 안정적인 논리 배치 ID와 용도. 다른 부모/용도로 재사용 금지, 수정·삭제 금지. |
| CatalogVersionPlacement | 부모 내용 버전·배치 ID·하위 원본/고정 버전·순서·상대 일차. 부모/자식 버전 및 identity의 종류/ID/용도를 FK로 보호한다. |
| CatalogPlacementField | 배치별 필드의 채택 근거 버전·경로·당시 값, 개별값 지정 여부와 값. 배치 및 하위 원본의 필드별 근거 버전에 FK로 연결한다. |

같은 원본을 두 번 넣으면 새 배치 ID 두 개를 만든다. 개정/정렬은 기존 ID를 제공해 유지한다. 원본 복제에 기존 부모의 배치 ID를 넣으면 거절하며 새 ID로 복제해야 한다. 같은 부모의 논리 슬롯을 유지하는 교체는 ID를 유지할 수 있다. 새 버전에서 제거된 배치도 과거 버전에서는 보존된다.

기존 CatalogElementItem/BlockPlacement/BlockItem/JourneyPlacement ID를 최초 등록할 때는 실제 행의 부모·하위 원본을 확인해 동일 ID를 유지한다. 임의의 알 수 없는 ID는 등록하지 않는다. 전체 자료의 자동 등록/이관은 P02.7에 남아 있다.

역할은 SET_MEMBER(요소→요소, 세트 블록→블록), BLOCK_ELEMENT(일정 블록→요소), JOURNEY_BLOCK(여정→블록), CONNECTION_ROUTE(블록/여정→경로)다. 단일 요소와 블록 종류에 어긋나는 구성은 거절한다. 하위 참조 버전이 없거나, 하위 복합 원본이 아직 레거시 ID 목록만 가진 경우에는 하위 구성을 먼저 고정하도록 안내한다. 고정 그래프의 순환도 검사한다.

## 필드별 적용값

| 상태 | 저장 의미 |
|---|---|
| 필드 행 없음 | 해당 배치에서 아직 관리하지 않는 필드 |
| UNRESOLVED | 참조가 미정. adoptedVersion/path/value는 SQL NULL |
| ADOPTED | 같은 하위 원본의 특정 버전과 필드 경로에서 서버가 읽어 보존한 값. JSON null도 결정된 비움으로 보존 |
| hasOverride=false | 개별값 없음. overrideValue는 SQL NULL |
| hasOverride=true | 명시 개별값. JSON null/빈 문자열/실제0을 그대로 보존하고 같은 숫자여도 수동 지정 의도를 유지 |

적용값은 hasOverride가 true이면 overrideValue, 아니면 ADOPTED일 때 adoptedValue, 나머지는 미정이다. `overrideValue ?? adoptedValue`처럼 null로 출처를 판정하면 안 된다. 필드마다 다른 버전을 채택할 수 있어 시간은 v2, 비용은 v1을 유지할 수 있다. 개별값을 해제해도 채택 근거를 최신 버전으로 바꾸지 않는다.

필드 키는 NAME/CUSTOMER_TEXT/DURATION/COST/START_TIME/PARTICIPANTS/RESOURCES다. 채택값은 클라이언트 JSON이 아니라 지정한 불변 하위 버전의 own-property 경로에서 읽는다. 존재하지 않는 경로는0으로 바꾸지 않고 미정 참조를 명시하도록 거절한다. 기존 시간/비용 설명은 원시 저장값이며 검증된 계산으로 승격하지 않는다.

시간·참여자·자원의 적용값은 해당 배치와 부모 버전이 소유한다. 원본 START_TIME은 자정 기준0~1439분 또는 명시 null, PARTICIPANTS는 ALL/COUNT/PARAMETER 정의 또는 null, RESOURCES는 매개변수 key·quantity 배열 또는 null만 받는다. 실제 날짜/여행자ID/자원 배정은 원본에 넣지 않고 P02.10 루트 사용본에서 저장한다. 이는 정의 저장 계약이며 일정 계산/자원 배정 기능의 완성을 뜻하지 않는다.

## 중첩·실행·연결 이동

`catalogPlacementExecutionKey(rootUseId, placementPath)`는 루트 사용본 ID와 중간 배치 ID를 하나도 생략하지 않은 전체 경로를 충돌 없이 직렬화한다. 같은 세트를 두 번 쓰면 중간 경로가 달라 다른 실행이다. 별도 사용본 복제는 rootUseId가 달라 다른 실행이다. 날짜/화면 행 번호는 키에 넣지 않으므로 야간 한 실행의 날짜별 표현이 같은 키를 사용한다. 키는 UUID가 아닌 범위 식별 토큰이다. 실제 루트 저장/권한/멤버/시간대·영속 실행 연결은 P02.10에서 구현한다.

dayOffset은0부터 시작한다. 하위 블록의 저장된 일수를 포함한 범위가 부모 버전 일수를 넘으면 거절한다. 날짜가 여러 개여도 배치를 날짜별로 복제하지 않는다.

블록 사이 이동은 부모 블록/여정이 소유한 CONNECTION_ROUTE 배치다. 같은 부모의 같은 버전에 있는 선후 배치 둘을 FK로 연결하고 경로 자체의 내용 버전도 고정한다. 이동의 시간/참여자/자원/문구 개별값은 이 연결 배치가 소유한다. 하위 블록 원본에 이동을 숨겨 넣지 않는다. 경로 장소와 블록 경계의 실제 계산/검수는 P06/P08에서 완성한다.

## 명령과 불변성

- `saveCatalogVersionPlacements`: 현재 부모 기준 번호와 전체 배치/필드 스냅샷을 받는다. 필드/배치 일부 생략은 새 구성에서의 제거이며 부분 패치 명령이 아니다. clientKey는 한 요청에서 신규 배치끼리 연결하기 위한 임시 키이고 식별/해시에 남기지 않는다.
- identity 등록·새 부모 내용 버전·배치·필드·현재 포인터·이력을 같은 잠금/트랜잭션에 저장한다. 기존 내용 버전을 수정하지 않는다. 새 내용 버전은 schemaVersion2이며 placementManifest가 고정 구성의 권위 있는 정의다. 이전 레거시 구성 ID 목록은 보존 자료다.
- `catalogVersionPlacements(kind, entityId, number)`: 지정한 부모 버전의 배치와 필드 및 고정한 하위 버전만 반환한다. 최신 자식 행을 따라가지 않는다. 전체 트리 해석/기존 화면 전환은 P02.3이다.
- 순서/필드/버전/지정 출처가 같으면 새 내용 버전과 이력을 만들지 않는다. 같은 값의 수동 지정/해제는 의미가 달라 새 버전을 만든다. 새 논리 ID는 새 발생이므로 내용 숫자가 같아도 변경이다.
- DB는 identity/배치/필드 UPDATE·DELETE를 금지한다. 배치/필드 INSERT도 새 부모 버전을 조립하는 트랜잭션에서만 허용하며 현재 포인터 전환 뒤에는 금지한다. 여기서 봉인은 사용/승인/외부 발행과 별개인 내용 저장 완료를 뜻한다.
- `nativeContentHash`로 기준 레거시 내용의 변경 여부를 분리한다. schemaVersion2 원본은 legacyContentMatchesCurrent=false, 기준 내용 자체가 유지되면 legacyBaseMatchesCurrent=true다. 고정 배치 원본을 구 capture 명령으로 덮어쓰는 것은 거절한다. 레거시 기준이 바뀌었을 때도 조용히 새 구성과 합치지 않고 충돌로 처리한다.
- 기존 직원 인증을 받는 Query/Mutation과 전용 웹 hooks를 제공했다. 기존 편집 화면/일괄/가져오기 전체 전환은 P02.8에 남아 있다.

현재 보호 상한은 요청200배치/배치7필드/필드 JSON16000자·중첩12/순환 검사1000노드/실행 경로32구간이다. 조회 가능한 정책 설정화와 대량 작업 분할은 P02.4/P02.5 범위다. 사유·요청 기준 버전은 검증하며 실제 처리자/권한별 이력은 P02.6에서 결합한다.

## 검증과 마이그레이션

- 실제 서비스+로컬 MySQL: 반복 ID 분리, 정렬 시 ID 유지, 새 복제 ID, 기존 배치 ID 보존, 고정 자식/필드별 버전, 시간v2·비용v1 혼합 근거, 같은 값의 수동 지정/해제, SQL NULL/JSON null/미정/빈 문자열/0 구분 통과.
- 반복 중첩 경로·루트 복제·여러 날짜 한 실행의 식별 계약, 부모 소유 연결 이동과 경계 검사, 순환/종류/다른 부모 ID/미고정 하위 구성 거절 통과. 실제 날짜·여행자 배정의 원본 저장도 거절한다.
- 저장된 부모 버전에 뒤늦은 행 추가, 배치/필드/identity 변경, 잘못된 child/필드 FK·불완전 채택/개별값 조합을 DB에서 거절했다. 이력 실패 후 내용·포인터·identity·배치·필드 전체 fixture 롤백과 잔여0 확인. 기존 P02.1 회귀 통과.
- 도메인56개·웹 dataset75개(새 스키마 문서 계약2개 포함) 통과. Prisma generate, 로컬 GraphQL codegen, API/web typecheck 및 diff --check 통과. 새 화면을 추가하지 않아 브라우저/사용자 인수는 별도다.
- `20261029030000_catalog_version_placements` 및 `20261029033000_placement_adoption_guard` 수동 SQL을 로컬 db:deploy로 적용했다. 두 번째는 MySQL CHECK가 UNKNOWN을 허용하는 특성 때문에 ADOPTED의 참조 번호에 명시 NOT NULL 검사를 추가한 것이다. 이미 applied인 첫 SQL은 수정하지 않았다. resolve 사용 없음.
- 최종 로컬163개 migration/101개 테이블/미해결0/미적용0/체크섬 차이0/모델 diff0. 별도 빈 DB에서163개 전체 재생, 불변/봉인 트리거12개·CHECK11개 확인 후 임시 DB와 추가 권한 제거 완료.
- 운영 DB·원본 백업·AWS·외부 API 접근/변경 없음. 합성 검증 자료는 롤백했다. 사용한 도구는 verify-p02-placements.mts 및 확장한 verify-p02-version-replay.cjs다.

다음은 P02.3 고정 버전 조회 해석기다. 선택 필드 채택/원본값 복귀 UI·명령은 P02.9, 실제 루트 사용본은 P02.10, 전체 레거시 이관/쓰기 전환은 P02.7/P02.8에서 이어간다.
