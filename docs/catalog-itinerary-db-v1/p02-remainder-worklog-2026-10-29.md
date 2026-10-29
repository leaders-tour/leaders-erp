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
