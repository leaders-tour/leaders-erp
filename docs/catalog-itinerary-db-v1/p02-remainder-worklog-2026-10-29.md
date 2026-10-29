# P02.4~11 일괄 실행 작업 기록

요청: 남은 P02 전체 완료, 단계별 검증·커밋·추적표 기록, 결정이 필요한 경우만 질문. 운영 DB 접근 금지. 로컬 retained DB는 127.0.0.1:13316/leaders_validation; 동시/영속 검증은 별도 leaders_validation_p02_test에만 수행 후 DROP/권한 정리한다.

## 체크포인트 1: 공통 실행 기반

- CatalogCommandService: 실제 직원 DB 조회, 역할(편집 STAFF/ADMIN, 승인·상태·정책·대량 ADMIN, OPS_STAFF 변경 금지), trusted system actor 별도. 요청 영수증은 actor+requestId 고유, 입력 해시 불일치 거절. 내용/버전/성공 감사는 동일 트랜잭션, 실패는 전체 롤백 후 실패 영수증 저장. 응답 유실 시 이미 커밋된 결과 조회. DB 자체 불가 시 RESULT_UNKNOWN으로 같은 ID 재확인.
- 미리보기는 actor·operation·payload hash·대상/하위 현재 버전·상태 개정·정책 개정·만료시각을 고정한다. 정책 DB와 조회 API를 추가하고 배치/읽기 상한에 적용했다.
- CatalogJobService: 요청ID 있는 작업 생성, 의존 DAG/행ID, 행별 개별 명령 커밋, 조건 제외/실패/의존 미처리/결과 미확인, 리스와 재개, 성공 행 재사용. 작업 실행 트리거와 재시도도 요청ID를 받는다. 외부 호출을 장기 DB 트랜잭션에 넣지 않는다.
- REBUILD_DERIVATIONS 후속 요청은 내용 변경 영수증에 연결해 내구성 있게 PENDING으로 남긴다. P04 분석 어댑터가 연결되기 전에는 자동 발송/외부 조회/완료 처리하지 않는다.
- immutable request/preview/audit/legacy backup/use revision 구조 및 employee/version FK 추가. 사용본/이관 모델은 다음 묶음에서 연결한다.
- 검증: `node infra/validation-db/with-p02-test-db.cjs runtime` 통과. 원본 retained 자료는 변경하지 않고 임시 DB에 전체 체인 재생·동시/실패/권한 시나리오 후 DB와 권한 제거.
- 새 migration1개 로컬 적용:164개/113테이블. generate/API/web typecheck/codegen 수행. P02.4~6은 전체 명령 경로 연결/통합 검증까지 진행 상태로 둔다.

## 남은 구현 순서

1. 필드 선택 채택/개별값 해제와 root use 생성·개정·복제/외부근거/실행 ID 저장 연결.
2. 공통 명령 디스패처에 CREATE_SOURCE/MIGRATE_SOURCE/필드/use 명령 등록, source/use/history/job API 추가.
3. 원본ID별 raw backup·hash·전환 상태·리뷰 이유와 의존 순서 이관 작업 구현. 블록 SET/텍스트는 선택 변환·검토 큐.
4. 기존 모든 Catalog mutation은 공통 명령으로 전환하거나 fail-closed. 권한/요청ID 우회 금지. 최소 요소→세트→블록→여정→사용본 작업 화면 연결.
5. 새 화면 브라우저 검증·전체 API/서비스 통합·전체 마이그레이션 재생·정리·추적표 완료 판정. 미완료를 완료로 표기하지 않는다.

## 체크포인트 2: 필드·사용본·이관·쓰기 전환 연결

- ADOPT_FIELDS/RESET_FIELDS로 필드별 채택 버전·경로와 개별값을 분리했다. 시간만 v2/v3 채택해도 비용 v1 근거를 유지하며, 미정 개별값 해제는 null/0으로 추정하지 않는다.
- ROOT_CREATE/SAVE/CLONE으로 여정과 별도인 소유자별 검토/실사용 사용본을 저장한다. 일자·시간대·멤버·자원·외부 근거값/단위/버전·전체 실행 경로를 스냅샷으로 보존한다. 개정 간 실행ID는 유지하고 복제는 분리한다.
- CatalogVersionReference ADD-only migration을 로컬 deploy했다(165개/114테이블). 장소·지역 등 비배치 참조도 고정하고 재조회 시 현재 native 자료를 읽지 않는다. 통합 검증에서 발견한 참조 정렬 불일치를 저장 정규화로 수정했다.
- MIGRATION_JOB/MIGRATE_SOURCE: 의존 순서 작업, 원본 raw 백업, 입력 해시와 기준 버전, 기존 배치ID 유지, 재실행 동일 판정, 출처 불명 비용 검토, 레거시 SET 선택 승인/텍스트 명시 매핑. 의존 중지된 자료도 baseline/백업/검토 기록을 보존한다.
- 새 버전 작업공간을 기본 진입으로 연결했다. 31개 구 mutation은 LEGACY_WRITE_DISABLED로 중지했다. 프로젝트 가져오기/표본/관측 쓰기 등 구 경로도 우회할 수 없고 기존 화면에 편집 진입 안내를 표시한다.
- 실제 Apollo 훅·실제 React 화면 오프라인 Chrome 검증 통과: 명시 미리보기/저장, 변경안 고정, 응답 유실 동일 요청ID 재시도와 1회 생성, 문구만 저장, 다른 초안 유지, 기준 버전 자동 승격 금지, 충돌 후 명시 재조회.
- 폐기용 DB 통합 검증 통과: 필드/사용본/불변성/감사 실패 롤백, 실제 GraphQL 조회·저장, 요소→세트→블록→여정→실사용본 생성/재조회, 장소·지역 고정 참조, 기존 배치ID·원본 보존·매핑/재실행, 구 쓰기 31개 차단.
- 로컬 retained 합성 자료31건 리허설: 구조 이관22, 검토7, 의존 중지2, 원본 백업31, 버전50. native 전후 해시 동일. 마지막 재실행 새 내용 버전0. 비용/출처 검토 포함19건은 임의 승인하지 않는다.
- 전체 재생165/165,114테이블,29개 불변/봉인 trigger,16개 CHECK 통과. Prisma generate/GraphQL codegen/API·web typecheck, dataset 단위85개 통과. 최종 회귀·diff 확인 후 완료 판정한다.

## 최종 마감

- 모든 잔여 P02 작업의 로컬 통합·회귀를 완료했다. 실제 사용본 감사 조회의 소유자 보호와 저장소 차단 시 메모리 요청ID 유지도 검증했다.
- [최종 완료 기록](./p02-storage-completion-2026-10-29.md)에 계약·필드 표시 규칙·이관 집계·재현 명령·후속 범위를 기록했다. 기술검증23/84, 사용자 인수0/84. 다음 P03.1.
