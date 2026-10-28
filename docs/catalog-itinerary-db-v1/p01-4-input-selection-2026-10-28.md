# P01.4 입력과 선택 오류

2026-10-28 · 로컬 기술검증 완료 · 사용자 인수 별도

## 변경

장소 수정은 patch를 검사한 다음 기존 값과 병합해 생성 스키마로 최종 검증·정규화한다. 한 좌표만 수정하는 것은 기존 나머지 좌표가 있으면 허용하지만 최종 값이 한쪽만 남는 것은 거절한다. 위도 -90~90, 경도 -180~180과 유한수를 검사한다. 둘 다 null로 지우는 것은 허용한다.

유형 없이 accommodationId만 전달해 체험 장소에 숙박을 연결하는 우회를 차단했다. 기존 OTHER 장소에서 라벨만 비우는 것도 거절한다. 기존 라벨이 있으면 OTHER 유형만 전달한 부분 수정은 허용한다. PASS의 체류 시간은 최종 상태에서 null로 정규화한다. 숙박이 연결된 장소를 지원하지 않는 유형으로 바꾸려면 연결 해제도 함께 전달해야 한다.

부모 자신/자손 연결과 기존 부모 체인의 순환을 검사한다. 없는 부모는 NOT_FOUND로 거절한다. 부모 검사와 저장은 기존 공통 DB 잠금과 transaction 안에 있다. 부분 수정 시 복수 지역과 대표 지역의 우선순위를 유지한다.

요소·블록·여정·경로의 부분 수정도 기존 행과 합친 최종 스키마 검증을 수행한다. 기존 블록1~30일/여정1~60일 한도를 유지하며:

- 블록 배치 dayIndex는1~30 및 실제 부모 dayCount 이내.
- addBlockDay도30일 상한을 준수.
- 블록 축소는 이미 배치된 요소의 일차를 범위 밖으로 밀어내면 거절.
- 여정 배치 dayOffset은0~59, offset+블록일수 ≤ 여정일수.
- 여정 축소와 사용 중인 블록 증가도 기존 배치 종료 범위를 검사.

전체 선택 체크와 동작은 개수가 아닌 현재 표시 ID의 포함 관계로 판단한다. 선택은 기존 집합에 현재 결과를 추가하고, 해제는 현재 결과만 제거한다. 필터 밖 선택과 빈 결과의 기존 선택은 유지한다.

## 검증 근거

실제 CatalogService/Repository와 로컬 MySQL에서 다음을 검증했다.

- 위도999·위도 단독 생성·위도91·좌표 한쪽 삭제 거절; 한쪽 좌표 수정 및 둘 다 삭제 허용.
- 유형 없는 숙박 연결 우회 거절; OTHER 라벨 병합/삭제 거절; PASS 정규화.
- 부모 자기/자손 순환 거절, 기존 부모값 보존.
- 대표 지역이 UUID 정렬의 첫 지역이 아닌 fixture에서 다른 필드 수정 후 대표/복수 지역 보존.
- dayIndex999/부모 일수 초과,30일 블록 증가, offset999/배치 종료 초과 거절.
- 블록/여정 축소 및 사용 중 블록 증가 거절; 여정 확장 후 블록 증가 정상.
- 실패 요청의 성공 로그 불변 및 전체 fixture transaction 롤백.

validation 테스트10개, 선택 테스트4개 통과. P01.1 문구/승인, P01.2 참조 보존, P01.3 코드/실패/동시성 로컬 회귀 통과. P01.3 테스트 여정 fixture는 새 범위 계약에 맞춰5일로 설정했다. Prisma generate, API/web typecheck, git diff --check 통과.

이번 UI 검증은 선택 함수 회귀와 실제 화면 연결 코드/타입 검사이며 별도 브라우저 사용자 인수나 실제 HTTP 통합 검증을 수행했다고 간주하지 않는다. 기존 데이터 전체를 정리하지 않으므로 이미 잘못된 행은 일반 수정 시 최종 상태 검증에서 거절될 수 있고, 유효한 최종 값으로 함께 보정해야 한다.

## 재실행과 환경

```sh
pnpm --filter @tour/api exec tsx ../../infra/validation-db/verify-p01-inputs.mts
pnpm --filter @tour/api exec tsx ../../infra/validation-db/verify-p01-atomic.mts
pnpm --filter @tour/validation test -- src/catalog.schema.test.ts
pnpm --filter @tour/web test -- src/features/dataset/selection.test.ts
pnpm --filter @tour/prisma db:generate
pnpm --filter @tour/api typecheck
pnpm --filter @tour/web typecheck
```

DB 테스트는 고정 로컬127.0.0.1:13316/leaders_validation만 사용한다. 운영 DB·AWS·외부 API는 접근하지 않았고 스키마/migration 변경이 없어 deploy/resolve를 실행하지 않았다. 다음은 P01.5 GPS 오판정과 표시 수정이다.
