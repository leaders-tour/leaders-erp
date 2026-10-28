# P01.1 문구 저장과 승인 상태 분리

2026-10-28 · 로컬 기술검증 완료 · 사용자 인수 별도

## 구현 결과

- 고객 문구 저장: `customerText`만 전송한다. 이름·종류·시간·비용 초안은 전송하지 않고 탭을 돌아와도 유지한다.
- 기본 정보 저장: `name`, `kind`, `durationText`, `costRuleText`만 전송한다. 고객 문구 초안을 함께 저장하지 않는다.
- 승인 상태는 읽기 전용으로 표시한다. 일반 수정 GraphQL 입력에서 `lifecycleStatus`를 제거하고 서비스 검증에서도 전달 시 거절한다. repository에서도 해당 필드를 갱신하지 않는다.
- 일반 편집에 관리자 승인 조건을 추가하지 않았다. 저장 중 중복 클릭을 차단하고 실패하면 초안을 유지한 채 재시도할 수 있다. 빈 문구 저장도 허용한다.

## 검증 근거

| 검사 | 결과 |
|---|---|
| 실제 GraphQL 스키마 입력 변환 | 문구 허용, lifecycleStatus 거절 |
| 실제 CatalogService + 로컬 MySQL | 문구만 변경 시 내부값/검토 상태 보존, 빈 문구, 위조 상태 4종 거절 후 데이터/이력 불변, ACTIVE 일반 편집 허용 |
| 합성 fixture 정리 | transaction 전체 롤백 후 요소/이력 0건 확인 |
| 실제 React 컴포넌트 + Chrome | 문구/기본 payload 분리, refetch 후 양방향 초안 유지, 승인 선택 제거, 중복 클릭 1회 요청, 실패/재시도/빈 문구 통과 |
| 기존 validation 회귀 | catalog.schema.test.ts 8개 통과 |
| 정적 검사 | 로컬 schema 기반 웹 codegen, Prisma generate, API/web typecheck 통과 |

DB 테스트는 `127.0.0.1:13316/leaders_validation`에 고정하고 로컬 환경 preflight를 수행한다. 브라우저 테스트는 데이터 훅만 fixture로 대체하고 모든 네트워크 요청을 차단한다. 브라우저→실제 HTTP API 통합 검증과 사용자 업무 인수는 이번 증거에 포함하지 않는다.

## 재실행

저장소 루트에서 로컬 검증 DB를 실행한 상태로:

```sh
pnpm --filter @tour/api exec tsx ../../infra/validation-db/verify-p01-element.mts
node apps/web/tests/dataset-element-detail.browser.cjs
pnpm --filter @tour/validation test -- src/catalog.schema.test.ts
pnpm --filter @tour/prisma db:generate
pnpm --filter @tour/api typecheck
pnpm --filter @tour/web typecheck
```

브라우저는 기본 macOS Chrome 경로를 사용한다. 다른 환경은 `P01_CHROME_PATH`로 설치된 Chrome 경로를 지정한다.

## 범위와 후속 작업

- 이전 변경 커밋: `6c1863c` (P00 RDS 복원·정리 기록). 이번 구현은 별도 커밋으로 관리한다.
- 운영 DB, 원본 백업, AWS 자원, 외부 API/발송은 접근하지 않았다. 스키마/migration 변경이 없어 deploy/resolve를 실행하지 않았다.
- 구 클라이언트가 lifecycleStatus를 계속 보내면 GraphQL 입력 오류가 발생한다. 배포 시 웹/API를 함께 반영하고 웹을 새로고침해야 한다. 운영 배포는 하지 않았다.
- 생성 입력 정책은 기존대로 유지한다. 전용 승인 권한·워크플로는 P02.6/P09.4, 저장 원자성은 P01.3, 동시성/불변 버전은 P02 후속 범위다.
- 다음 작업은 P01.2 참조 보호와 조회 무변경이다.
