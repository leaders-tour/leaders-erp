# P01.2 참조 보호와 조회 무변경

2026-10-28 · 로컬 기술검증 완료 · 사용자 인수 별도

## 변경

기존 장소 삭제는 FK Cascade로 경로를 삭제하고 SetNull로 방문·하위 장소 연결을 해제할 수 있었다. 영구 삭제를 repository에서 전면 차단했다. 기존 GraphQL mutation 계약은 유지하되 각 ID에 `ok: false`와 사용 안 함 안내를 반환한다. 중복 ID는 한 번만 응답하며, 존재하지 않는 ID도 동일 정책으로 차단한다. 거절된 요청에 DELETE 성공 이력이나 다른 쓰기를 남기지 않는다.

화면의 삭제 버튼과 확인 UI를 제거하고 기존 일괄 상태 변경을 제공한다. 사용 안 함(INACTIVE)은 장소와 참조를 보존하며 사용 중(ACTIVE)으로 복구할 수 있다. 참조 없는 장소도 영구 삭제를 허용하지 않는다. 참조 조사 후 삭제하는 경쟁 조건을 피하는 P01 보호 정책이며, 전용 영구 폐기 정책은 이번에 도입하지 않았다. DB 자체의 FK 정의는 변경하지 않았으므로 직접 SQL 관리자 삭제까지 차단하는 조치는 아니다.

방문 연결 화면에서 빈 지역을 조회했을 때 분석 mutation을 실행하던 effect와 추적 ref를 제거했다. 진입·지역/탭 변경·재진입은 조회만 하고, 방문 분석 버튼을 눌렀을 때만 기존 분석과 조회 갱신을 실행한다. 빈 화면에도 버튼 실행 안내를 추가했다.

## 검증

| 대상 | 결과 |
|---|---|
| 실제 서비스 + 로컬 MySQL | 부모/자식 장소와 경로·수동 방문 fixture 생성 후 기존 삭제 호출 차단, 장소 및 이력 불변 |
| 조회 | 장소/방문 목록 조회 후 장소·이력 불변 |
| 상태 변경 | 사용 안 함/사용 중 전환 성공, 경로·하위 장소·수동 방문 연결 보존 |
| 정리 | 전체 transaction 롤백, fixture 장소/경로/방문 0건 확인 |
| 실제 React 페이지 + Chrome | StrictMode 진입, 지역/탭 변경, 재진입 mutation 0건; 버튼 분석 1건, 조회 갱신 2건 |
| 정적 검사 | Prisma generate, API/web typecheck, git diff --check 통과 |

브라우저 테스트는 지도와 데이터 훅을 fixture로 대체하고 네트워크를 전부 차단한다. DB 테스트는 실제 CatalogService/Repository를 사용하며 고정 로컬 주소와 preflight를 거친다. 실제 HTTP 경유 통합 테스트와 사용자 업무 인수는 별도다.

## 재실행

로컬 검증 DB 실행 후 저장소 루트에서:

```sh
pnpm --filter @tour/api exec tsx ../../infra/validation-db/verify-p01-reference.mts
node apps/web/tests/dataset-visit-readonly.browser.cjs
pnpm --filter @tour/prisma db:generate
pnpm --filter @tour/api typecheck
pnpm --filter @tour/web typecheck
```

Chrome 기본 경로는 macOS 설치 경로이며 다른 환경은 P01_CHROME_PATH로 지정한다. DB 대상은 127.0.0.1:13316/leaders_validation이다. 운영 DB와 AWS, 외부 발송은 접근하지 않았다. 스키마/migration 변경이 없어 deploy/resolve는 불필요했다.

다음 작업: P01.3 저장 원자성과 코드 발급. 이번 일괄 상태 변경의 기존 부분 성공 계약은 유지하며 전체 원자성을 완료했다고 간주하지 않는다.
