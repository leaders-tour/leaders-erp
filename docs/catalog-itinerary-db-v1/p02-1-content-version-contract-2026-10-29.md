# P02.1 불변 버전과 생명주기 계약

2026-10-29 · 로컬 기술검증 완료 · 사용자 인수 별도

## 저장 경계

| 구분 | 저장 위치 | 계약 |
|---|---|---|
| 안정적인 원본 | 기존 CatalogRegion/Place/Route/Element/Block/Journey + CatalogContentSource | 기존 ID를 유지하고 `(kind, entityId)`로 원본을 식별한다. 서로 다른 종류의 같은 문자열 ID도 혼동하지 않는다. |
| 불변 내용 | CatalogContentVersion | 원본별 순번, schemaVersion, 내용 JSON, SHA-256, 출처, 사유, 원본 수정시각과 실제 기록시각을 보존한다. 수정·삭제를 DB 트리거로 금지한다. |
| 현재 버전 | CatalogContentSource.currentVersionNumber | 종류·원본ID·순번 복합 FK로 같은 원본의 실제 버전만 가리킨다. 등록 트랜잭션 중에만 null이며 API는 완성된 원본만 반환한다. |
| 사용상태 | usageStatus: ACTIVE/INACTIVE | 초안 완성도·임시 승인과 독립이다. 사용 중지로 내용 버전을 만들거나 승인 사실을 지우지 않는다. |
| 초안 완성도 | draftCompleteness: INCOMPLETE/READY | 첫 기준 버전과 변경된 내용 버전은 INCOMPLETE로 시작한다. READY는 명시적인 검토 결과이며 필드별 자동 완성도 판정은 후속 편집기에서 확장한다. |
| 임시 승인 | temporaryApproval: UNREVIEWED/TEMPORARILY_APPROVED | READY인 현재 기록 버전에만 부여한다. 내용 버전이 바뀌면 미검토로 돌아가며 과거 승인 사실은 이력에 보존한다. |
| 생명주기 이력 | CatalogSourceLifecycleEvent | 원본·내용 버전·상태 개정 번호·전후 상태·사유·기록시각. 내용 버전과 같은 원본에 묶는 FK 및 append-only 트리거로 보호한다. |

원본 테이블과 ContentSource는 종류에 맞는 FK 하나로 연결한다. SQL CHECK는 종류·entityId·실제 FK가 같은 원본을 가리키고 나머지 FK가 null인지 검사한다. 실제 원본의 삭제도 RESTRICT로 보호한다. 내용 JSON의 자식 원본ID는 이 단계의 저장 내용이며 아직 고정한 자식 내용 버전이 아니다. P02.2/P02.3에서 배치·참조 버전 FK와 해석기를 추가한다.

## 저장·조회 명령

- `captureCatalogSourceVersion`: 기존 원본의 현재 내용을 명시적으로 기록한다. 클라이언트가 임의 JSON을 주입하지 않고 서버가 같은 쓰기 잠금 아래 원본과 구성을 읽는다. 첫 기록에는 expectedVersionNumber=null, 다음 기록에는 현재 번호를 요구한다.
- 첫 버전의 출처는 CURRENT_STATE_BASELINE이다. 과거에 덮어써 사라진 이력을 복구한 것으로 표시하지 않는다. 이후 명시 기록의 출처는 EXPLICIT_CHECKPOINT다. 원본 updatedAt과 실제 recordedAt을 구분한다.
- 동일한 내용 해시는 버전과 상태 이력을 늘리지 않는다. 키 순서를 정규화하며 구성의 순서와 배치 ID는 보존한다. 이는 기록 명령의 최소 동일 판정이며 P02.11의 전체 쓰기/필드 출처 동일 판정은 후속이다.
- `catalogContentSource`: 현재 기록 버전과 세 가지 상태, revision, `legacyContentMatchesCurrent`를 반환한다. 기존 원본이 기록 내용과 달라졌다면 false다. 조회는 버전을 생성하거나 현재 포인터를 갱신하지 않는다.
- `catalogContentVersion(kind, entityId, number)`: 당시 원본 자신의 내용과 출처를 읽는다. 현재 자식 행을 따라가서 과거 내용처럼 반환하지 않는다.
- `updateCatalogSourceLifecycle`: expectedRevision과 사유를 받아 명시한 상태만 변경한다. 불완전 초안 승인, 오래된 상태 개정 요청, 기록 후 바뀐 내용을 이전 버전으로 승인하는 요청을 거절한다.
- 내용 기록·현재 포인터·생명주기 이력은 같은 트랜잭션으로 저장한다. 기존 공통 Catalog 쓰기 잠금과 ReadCommitted를 사용한다. 첫 기록 이후의 내용 변경은 초안 완성도와 승인을 초기화하되 사용상태를 보존한다.
- 새 Query/Mutation도 기존 전역 requireEmployee 보호를 통과한다. 승인/상태별 세부 권한과 실제 직원 ID 이력은 P02.6에서 연결한다.
- 웹 전용 hooks는 명시적 조회/기록/상태 명령을 제공한다. 기존 목록/편집 화면의 저장 버튼은 이번 단계에서 자동 전환하지 않았다.

상태·수정시각·레거시 수정 회차·사용처 카운터·계산 상태 문자열은 내용 해시에서 제외한다. 저장된 요금/블록 지표는 현재 원본의 출처 불명 값을 보존한 것이며 검증된 운영 계산으로 승격하지 않는다. P01.7의 미검증 표시를 유지한다. 필드별 채택 출처는 P02.9에서 추가한다.

## 로컬 검증 결과

- 실제 CatalogService와 CatalogVersionService + MySQL: 지역·장소·경로·요소·블록·여정 기준 버전 생성, 원본ID 유지, 변경 전후 버전·출처 보존, 장소 반경/판정·지역 설명·경로 버퍼 규칙 개정, 구성 ID 보존 통과.
- 사용상태/초안/임시 승인 독립 변경, 상태만 바꿀 때 내용 버전 불변, 새 내용 기록 시 사용상태 보존 및 승인/완성도 초기화 통과.
- 미완성 초안 승인·원본 내용 불일치 승인·기준 버전/개정 번호 충돌 거절. 하위 내용 변경이 부모 버전을 임의 생성하지 않음. 조회의 무변경·동일 내용 기록의 무변경 통과.
- DB에서 과거 버전/생명주기 이력 UPDATE·DELETE 거절, 존재하지 않는 현재 버전 포인터 거절, 잘못된 원본 종류/ID 연결·임시 승인 상태 조합 거절, 원본 영구 삭제 거절, 이력의 버전 FK 보호 통과.
- 실제 루트 서비스에서 이력 저장 실패를 주입해 내용 버전·원본·포인터 전체 롤백 확인. 합성 내용/이력은 fixture 전체 롤백, 루트 실패 fixture는 삭제해 정리했다.
- 기존 P01.3 원자성/동시 코드·정렬·순환 경쟁과 P01.6 관측 무효화 로컬 회귀도 통과했다.
- 새로운 웹 GraphQL 문서 4개의 전체 로컬 API 스키마 계약 검사 포함 dataset 73개 테스트 통과. Prisma generate, GraphQL codegen, API/web typecheck 통과.
- 새 활성 migration `20261029003000_catalog_content_versions`: 로컬161개 적용/98개 테이블/미적용0/미해결0/체크섬 차이0/모델 diff0.
- 동일 로컬 서버의 별도 빈 임시 DB에서 활성161개 전체 재생 성공. 98개 테이블·불변 트리거4개·CHECK4개 확인 후 임시 DB와 추가 권한 제거 완료.
- 별도 브라우저/사용자 화면 인수는 수행하지 않았다. 새 화면을 추가한 작업은 아니다.

## migration 복구와 배포 조건

최초 로컬 적용은 트리거 생성 지점에서 MySQL1419/P3018로 실패했다. 앞선 테이블·FK10개·CHECK4개는 적용된 상태였다. 바이너리 로그가 활성화된 로컬 서버에서 validation 계정의 트리거 생성을 허용하도록 `log_bin_trust_function_creators=ON`을 설정하고 Compose에도 유지했다.

누락 트리거4개만 동일 migration SQL에서 읽어 로컬 mysql 클라이언트로 적용했다. CREATE TRIGGER는 Prisma prepared-statement 실행으로는 MySQL1295가 발생해 mysql 클라이언트를 사용했다. 실제 보호 제약과 스키마 검증 후 복구 목적으로 `migrate resolve --applied 20261029003000_catalog_content_versions`를 한 번 실행했고, 다시 db:deploy로 미적용0을 확인했다. applied migration 내용은 변경하지 않았다. 재생성 시험에서는 처음부터 db:deploy 한 번으로161개 모두 성공했다.

운영 배포 전에는 담당자가 트리거 생성 권한/DB 파라미터를 준비해야 한다. 로컬 복구 스크립트는 정확한 로컬 Docker/DB와 해당 실패 이름을 검사하며 운영에서 사용하는 도구가 아니다. 운영 DB·원본 백업·AWS·외부 API 접근/변경은 없었다.

## 남은 전환 범위

이번 단계는 추가 버전 저장 구조와 명시 명령의 기반 완성이다. 기존 원본 전체를 이관하거나 모든 기존 API를 새 구조로 전환한 완료를 의미하지 않는다.

- P02.2: 부모 버전의 배치·자식 참조 버전·개별 적용값 저장.
- P02.3: 고정 참조로 읽기 전환. 이 단계의 자식 ID만으로 전체 과거 트리를 재현했다고 주장하지 않는다.
- P02.4/P02.5: 요청ID 멱등성·장기 작업/재시도·결과 저장.
- P02.6: 직원/시스템 처리자·권한별 전환·구조화된 업무 이력 결합.
- P02.7: 재실행 가능한 전체 기준 이관과 자료별 검토 목록.
- P02.8: 기존 편집/일괄/가져오기 쓰기 전환 및 우회 차단. 현재 레거시 편집은 명시 기록과 별도이며 drift 표시로 구분한다.
- P02.9~11: 필드별 채택·루트 사용본·모든 저장 경로의 의미상 동일 판정.
