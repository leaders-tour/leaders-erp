# P01.3 저장 원자성과 코드 발급

2026-10-28 · 로컬 기술검증 완료 · 운영 미반영

## 변경과 적용 범위

이전에는 요소 구성 저장 전에 부모 버전을 갱신하고 성공 이력도 별도로 저장했다. FK 또는 이력 실패 시 일부만 저장될 수 있었다. 이제 아래 19개 서비스 작업은 DB 잠금 → 검증/본문 변경 → 버전 → 성공 이력 → commit을 같은 ReadCommitted transaction에서 수행한다.

- 지역·장소·경로·요소·블록·여정 생성/수정: 12개
- 요소 구성 추가/제거, 블록 배치 추가/제거, 여정 배치 추가/제거: 6개
- 블록 일수 증가: 1개

`CatalogWriteState`의 catalog 행을 UPDATE하여 transaction 종료까지 잠근다. 순환 검사와 마지막 순서 조회도 잠금 뒤 수행하므로 서로 반대 방향으로 추가하는 요청이 동시에 통과하지 않는다. P2034 transaction 충돌만 최대3회 전체 재시도한다. 최대 연결 대기10초/transaction15초이며 다른 오류는 즉시 반환한다.

성공 이력은 본문과 함께 commit/rollback된다. 최종 실패 진단은 `[catalog-write-failed]` 이벤트에 작업명·오류 코드·시도 횟수만 출력한다. 입력 자료/SQL/비밀번호/원본 오류 메시지는 출력하지 않으며 실패를 성공 이력으로 기록하지 않는다.

공통 잠금은 정확성을 우선한 P01 보호다. 서로 다른 카탈로그 쓰기도 직렬화하므로 운영 규모 처리량·지연은 실측하지 않았다. 향후 잠금 세분화 시 그래프 전체 순환 경쟁 보호를 유지해야 한다. 운영 resolver는 root PrismaClient를 사용한다. 이미 열린 transaction으로 서비스를 호출하는 내부 코드는 ReadCommitted를 사용하고 오류 시 전체 rollback 책임을 가진다.

## 코드와 migration

`20261028170000_catalog_write_state`는 테이블과 잠금 행, RG/PL/RT/EL/ES/BL/JT 카운터를 추가한다. 카운터 초기값은 기존 각 접두사의 숫자 접미사 최댓값이다. 기존 코드와 행은 수정하지 않는다. 이후 발급은 원자적 increment를 사용하며 삭제 후 코드도 재사용하지 않는다. count는 기존 목록 sortOrder 계산에만 남아 있다.

로컬 `127.0.0.1:13316/leaders_validation`에서 안전 wrapper로 `db:deploy` 실행 성공. 총158개 migration,95개 테이블, 미해결0/미적용0/체크섬 불일치0, Prisma 모델diff0. 운영 DB/AWS/외부 API에 접근하지 않았으며 resolve나 기존 applied SQL 수정 없음. 운영 반영 시 새 API 실행 전에 migration을 적용해야 한다. 현재는 배포하지 않았다.

## 검증 결과

- 7종 코드 동시 생성의 유일성 및 기존 요소 코드 보존.
- 합성 지역 삭제 뒤 다음 발급 번호가 기존 최대보다 큼.
- 없는 구성원 FK 실패 시 요소 composition/version 불변.
- 이력 저장 실패 주입 시 요소 구성/생성/발급 카운터와 블록·여정 배치/일수 변경 모두 rollback.
- 요소 및 블록 8건 동시 추가의 순서0~7, 여정3건 순서0~2.
- A→B/B→A 동시 추가에서1건만 성공.
- 요소·블록·여정 같은 항목 동시 제거에서1회만 본문/버전 반영.
- 블록 일수 동시 증가2회 모두 반영.
- 요소·블록·여정 일반 수정의 이력 실패 시 기존 행 전체 불변.
- P01.1 문구/승인 상태, P01.2 참조 보호 회귀 통과.
- Prisma generate, API/web typecheck, git diff --check 통과.

테스트는 실제 서비스와 로컬 DB의 별도 transaction들을 사용한다. 종료 시 이번 실행의 UUID 이름으로 생성한 그래프와 이력만 제거한다. 성공 발급 카운터는 감소시키지 않으므로 테스트 실행에 따른 번호 공백은 정상이다. 전체158개 체인의 빈 DB 재생과 운영 규모 부하, 실제 HTTP 통합 검증은 이번에 재실행하지 않았다.

## 재실행

```sh
node infra/validation-db/run.cjs deploy
pnpm --filter @tour/prisma db:generate
pnpm --filter @tour/api exec tsx ../../infra/validation-db/verify-p01-atomic.mts
pnpm --filter @tour/api exec tsx ../../infra/validation-db/verify-p01-element.mts
pnpm --filter @tour/api exec tsx ../../infra/validation-db/verify-p01-reference.mts
node infra/validation-db/run.cjs diff
node infra/validation-db/run.cjs inspect
pnpm --filter @tour/api typecheck
pnpm --filter @tour/web typecheck
```

## 남은 범위

일괄 장소 수정의 부분 성공 계약과 GPS 분석 저장 전체를 이번 transaction으로 확장하지 않았다. 블록 세트 편집은 현재 API가 없어 P06에서 구현한다. P01.4 최종 상태 검증, P01.6 파생 관측 무효화, P02 불변 버전·낙관적 동시성/멱등성은 후속 작업이다. 사용자 인수는 별도다.
