# P01.5 GPS 오판정과 표시 수정

2026-10-28 · 로컬 기술검증 완료 · 운영 미반영

## 동작 변경

- 방문 반경은 명시한 값을 그대로 사용한다. 미설정일 때만150m 기본값을 사용한다.
- 현재 방문 원천의 중심점·지속시간만으로 설정된 체류/통과 조건의 실제 성립을 증명할 수 없다. 반경 안 단일 후보도 REVIEW/EVIDENCE_MISSING으로 남기고 사람이 확인한다. 후보/거리 정보는 유지하며 placeId는 자동 확정하지 않는다. 기존 수동 연결은 재분석에서 보호한다. 전체 판정 엔진은 P04 후속 범위다.
- 같은 시각에 다른 위치가 있으면 JUMP로 보류한다. 방문 종료→다음 시작이0 이하이면 TIME_ORDER로 보류해0분 정상 이동으로 통계에 넣지 않는다. 저장 elapsedMs는 비음수 호환값이지만 HOLD가 집계를 차단한다.
- 표본2개 미만은 NO_PATH로 보류한다. 품질 계산의 최대 공백에 출발→첫 표본, 마지막 표본→도착 누락도 포함한다. 기존10분 거리 제외/30분 보류 기준은 유지한다.
- 새 분석 경로는 간소화하기 전 표본 시각 전체를 저장하고 pathIsRaw=true로 표시한다. 정차/공백/재생 계산은 이 경로를 사용하며 지도는 구간 판정 뒤에만 간소화한다. 동일 위치1분 간격21점의20분 정차가 공백으로 바뀌지 않는다.
- 지도에서 선택 여부에 관계없이 GAP 구간을 점선으로 표시한다. 시작/끝 누락은 재생 타임라인·공백 합계에도 반영한다. 위치 근거가 없는 시작/끝 구간의 좌표를 새로 만들어 내지 않는다.

## 기존 자료와 migration

`20261028223000_observation_raw_evidence`는 검토/보류 사유 enum과 pathIsRaw(Boolean, 기본false)를 추가한다. 기존 경로는 원시 자료 여부를 증명할 수 없으므로 false로 유지한다. 재생에서 원시 근거 미확인/재분석 필요를 표시하고 과거 간소화 경로로 정확한 체류 시간을 새로 주장하지 않는다.

기존 AUTO/MANUAL/HOLD 행이나 기존 통계 포함 플래그를 일괄 수정하지 않았다. 과거 오류 집계의 소급 보정·무효화와 재분석 정책은 P01.6/P04에서 이어간다. 이미 HOLD인 행은 기존 보호 정책상 이 분석에서 자동 해제하지 않는다.

고정 로컬 DB에 deploy 성공:159개 migration,95개 테이블, 미해결/미적용/체크섬 불일치0, 모델diff0. 운영 DB·AWS·원본 백업·외부 GPS/지도 API는 접근하지 않았다. 운영 배포 시 migration을 먼저 적용하고 API/web을 함께 갱신해야 한다. 현재 배포하지 않았다.

## 검증 결과

- 도메인 전체51개 통과(방문 반경/경로 관련34개 포함):50m/100m 반경, 동일시각111.3km, 시간 겹침,20분 정차, 시작35분/끝4분 공백, 과거 경로/잘못된 좌표·시각.
- 웹 dataset69개 통과. API/web typecheck, Prisma generate, 로컬 schema 기반 codegen, git diff --check 통과.
- 실제 서비스/로컬 DB: 정상 원시21점 보존, TIME_ORDER/JUMP/GAP/NO_PATH 보류 및 집계 제외 플래그, 단일 후보 REVIEW 저장, 수동 연결 보호 확인. 외부 원천 메서드만 합성 자료로 대체하고 전체 fixture transaction 롤백.
- 실제 지도/재생 컴포넌트 + 오프라인 Chrome: Google SDK를 fixture로 대체해 선택/비선택 GAP 모두 점선 옵션, 원시 근거 미확인 문구 확인. 실제 Google 지도 타일·SDK 통합 인수는 미실행.

원시 표본 보존으로 저장/응답 크기가 커질 수 있다. 운영 규모 성능과 장기 보관·원시 자료 별도 저장 구조는 후속 검증 대상이다. 새 거리 계산은 기존 근사 거리 함수를 유지하며 정밀 지오데식 계산을 도입했다고 주장하지 않는다.

## 재실행

```sh
node infra/validation-db/run.cjs deploy
pnpm --filter @tour/prisma db:generate
pnpm --filter @tour/api exec tsx ../../infra/validation-db/verify-p01-gps.mts
pnpm --filter @tour/domain test
pnpm --filter @tour/web test -- src/features/dataset
node apps/web/tests/dataset-gps-map.browser.cjs
node infra/validation-db/run.cjs diff
node infra/validation-db/run.cjs inspect
pnpm --filter @tour/api typecheck
pnpm --filter @tour/web typecheck
```

다음 작업은 P01.6 기존 파생 결과의 임시 보호다. 사용자 인수는 별도다.
