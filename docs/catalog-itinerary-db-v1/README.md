# 일정 DB화 v1 — 개발 가이드

전달본 v1.0(2026-09-18)을 기준으로, `/dataset` 격리 영역에서 장소 → 일정요소 → 블록 → 여정을 쌓는다. 기존 견적/확정 빌더와 `PlanStop`은 건드리지 않는다.

기존 MVP 구현 PR은 해당 `phase-N-planning.md`를 링크한다. 원본 전달본과 개발용 요약·결정을 함께 참고하며, 현재 묶음 기획서는 `docs/전체보기.html`에 있다. 후속 구현 PR은 아래 P00~P12 작업 번호를 연결한다.

## 기획 전체 구현을 위한 후속 계획

아래 Phase 0~5의 상태는 기존 MVP 범위의 완료 기록이다. 기획 전체의 충족 여부와 후속 구현 순서는 다음 문서를 기준으로 확인한다.

- [2026-10-27 구현 상세 분석](./implementation-audit-2026-10-27.md): 화면 30개·보완 명세 2개, 검수 54개와 동작 차이 27개 대조.
- [2026-10-27 단계별 구현 계획](./implementation-plan-2026-10-27.md): 2차 검토 반영, P00~P12의 13단계·84개 작업 묶음. 부분 필드 채택·루트 사용본·정차/시각 보완·블록 사이 이동과 단계별 검수 종료 구분을 포함하며 9절에12개 보완 근거를 기록했다.
- [대화 운영과 날짜별 실행 계획](./execution-schedule-2026-10-27.md): 사용자 평일3~4시간 기준, 모델 배치·일일 대화 방식·69일 목표 일정·재산정 기준. 전체 인수 목표2027-02-03, 보완기간02-19까지이며 공수 실측 전 예상이다.
- [실행 추적표](./execution-tracker.md): 84개 작업의 예상 착수·단계 목표·실제 상태와 검증 근거. 운영 인수는 별도다.
- [단계 전환과 복구 운영 절차](./p12-5-cutover-runbook-2026-11-08.md): 전환 조건, 기능별 순서, 읽기 복귀·재개, D01~D10 및 로컬 검증 결과.
- [P00 운영 기준선 조사](./p00-baseline-2026-10-27.md): 기존 변경 커밋·운영 DB 집계·155개 migration·8개 테이블 스키마 차이·외부 연동 제공 필드와 미확인 사항.
- [P00 기초 계약과 미확정 결정](./p00-contracts-2026-10-27.md): 식별·저장 경계·시간·단위·D01~D10 및 검증 환경 준비.
- [P00.4 검증 DB·복원·스키마 처리 순서](./p00-validation-db-runbook.md): 로컬 MySQL8.4.8 구성안, 사용자 확인 백업1일/스냅샷3개, 기존8개 테이블 차이의 처리 판단과 실행 조건. 후속 기동 결과는 아래 C 기록을 따른다.
- [P00.4-C 로컬 DB 실행 결과](./p00-local-replay-2026-10-27.md): 10/27 기동·155개 재생 완료, 실패/체크섬 차이0. 신규 설치 컬럼 누락을 추가 발견해 실제 diff9개. 복원·앱 인수는 별도.
- [P00 로컬 스키마 정합화 결과](./p00-schema-reconciliation-2026-10-27.md): 누락 컬럼/인덱스2개 migration과 모델 매핑을 적용해157개 적용·diff0. 운영 미반영, 단위25개·통합8개 시나리오 통과.
- [P00.4-D 로컬 복원·API 격리 결과](./p00-isolation-restore-2026-10-27.md): 합성 연결,94개 테이블 복원 일치, API 인증·수정 및 외부 발송 격리 검증. E 운영 복원은 대기.
- [P00.4-E 실제 RDS 복원 준비](./p00-rds-preflight-2026-10-27.md): 조회403 확인, 권한 분리·공식 가격·격리 설정안. 실제 생성/복원 미실행.
- [P00 합성 인수 자료](./fixtures/p00-acceptance-contexts.json): 여행자6명+가이드1명, 16개 문맥. 운영 DB에 넣지 않는 후속 구현 검수용 자료.

새 계획의 P00~P12는 기존 MVP Phase 번호와 별개다. 계획 문서는 작업 범위를 정의하고 실행 추적표가 실제 진행 상태를 기록한다. 실제 구현 시 작업 번호와 인수 검수 증거를 연결한다. 묶음 기획서는 현재 `docs/전체보기.html`에서도 확인할 수 있다.

## 원본 기획

- 로컬 전달본: `/Users/luke/Documents/리더스/리더스투어_ERP_1차_개발전달_v1_0/`
- 열람: `전체보기.html` / `01_개발전달서.md` / `02_화면명세` / `05_개발검수표.md` / `06_개발협의사항.md`

## 마스터 원칙

1. 30화면 일괄 구현 금지. **모델 정합 → T01 → T02 → T03 → T04 → 공통축**.
2. 기존 견적/확정 빌더·PlanStop **미변경**. 신규 `/dataset` 영역만 확장.
3. Prisma **ADD-only**. 생산 테이블 ALTER 금지.
4. UI 상태 구분 필수: `미연동` / `자료 없음` / `미정` / `실제 0` / `연동 예정`.
5. D01~D10은 기능 제외가 아니라 **운영값·세부를 나중에 넣는 자리**. 숫자는 코드에 하드코딩하지 않음.
6. 각 Phase 종료 시 검수표 항목을 통과·보완·미구현으로 갱신.

## Phase 인덱스

| Phase | 문서 | 화면 | 상태 |
|-------|------|------|------|
| 0 | [phase-0-planning.md](./phase-0-planning.md) | 모델·갭·연결 인벤토리 | 완료 |
| 1 | [phase-1-planning.md](./phase-1-planning.md) | T01 장소·지역·경로 | 완료 |
| 2 | [phase-2-planning.md](./phase-2-planning.md) | T02 일정요소 | 완료 |
| 3 | [phase-3-planning.md](./phase-3-planning.md) | T03 일정 블록 1~n일 | 완료 |
| 4 | [phase-4-planning.md](./phase-4-planning.md) | T04 여정 템플릿 | 완료 |
| 5 | [phase-5-planning.md](./phase-5-planning.md) | T05~T08 공통축 | 골격 완료 |
| 후순위 | [deferred.md](./deferred.md) | GPS·수식·빌더 연동 | 보류 |

```mermaid
flowchart TD
  docs[docs_catalog_md] --> p0[Phase0_planning]
  p0 --> p1[Phase1_T01]
  p1 --> p2[Phase2_T02]
  p2 --> p3[Phase3_T03]
  p3 --> p4[Phase4_T04]
  p4 --> p5[Phase5_common]
  p1 -.-> defGps[deferred_GPS]
  p2 -.-> defFormula[deferred_D01_D02]
  p4 -.-> defBuilder[deferred_builder]
```

## 현재 코드 출발점

- UI: `apps/web/src/pages/dataset/`
- 훅/테마: `apps/web/src/features/dataset/`
- API: `apps/api/src/modules/catalog/`, `apps/api/src/schema/catalog.graphql`
- Zod: `packages/validation/src/catalog.schema.ts`
- Prisma: `infra/prisma/prisma/schema.prisma`의 `Catalog*` (기존 Location/Segment/Plan과 무관)

## Phase MD 공통 목차

1. 목표·범위·비범위
2. 화면/스토리
3. 데이터·API 변경
4. UI 구조
5. 검수표 매핑
6. 리스크·의존(D0x)
7. 작업 체크리스트
8. 완료 기록

- [2026-10-28 실제 RDS 복원 검증 결과](./p00-rds-restore-validation-2026-10-28.md): 인증·기초 집계/참조 검사 성공, 임시 자원 정리 완료, P00.4-E 종료.

최신 상태(10/28): P00 준비5개 기술검증 완료, 다음 P01.1. 이전 조사/준비 문서는 당시 이력으로 보존하며 현재 상태는 실행 추적표를 따른다.

- [P01.1 문구 저장·승인 상태 분리 검증](./p01-1-text-approval-2026-10-28.md)

- [P01.2 참조 보호·조회 무변경 검증](./p01-2-reference-readonly-2026-10-28.md)

- [P01.3 저장 원자성·코드 발급 검증](./p01-3-atomic-codes-2026-10-28.md)

- [P01.4 입력·선택 오류 검증](./p01-4-input-selection-2026-10-28.md)

- [P01.5 GPS 오판정·원시 근거 검증](./p01-5-gps-evidence-2026-10-28.md)

- [P01.6 파생 결과 무효화 검증](./p01-6-observation-invalidation-2026-10-28.md)

- [P01.7 미검증 숫자 표시 검증](./p01-7-unverified-values-2026-10-28.md)

- [P02.1 불변 버전·생명주기 저장 계약 및 검증](./p02-1-content-version-contract-2026-10-29.md)

- [P02.2 배치·적용값·중첩 실행 범위 계약 및 검증](./p02-2-placement-contract-2026-10-29.md)

- [P02.3 고정 조회 경로·분리 명령·실제 페이지 검증](./p02-3-pinned-read-2026-10-29.md)

- [P06.6 편집 복귀·레거시 처리 로컬 검증](./p06-6-editor-return-2026-11-04.md)

- [P07.1 블록 날짜·시간·실행 식별 로컬 검증](./p07-1-block-time-2026-11-04.md)

- [P07.2 24시간 시간바·드래그 편집 로컬 검증](./p07-2-block-timeline-2026-11-04.md)

- [P07.3 실제 멤버·구간별 조 편성 로컬 검증](./p07-3-block-groups-2026-11-04.md)

- [P07.4 자원 배정·좌석/객실·이동 충돌 로컬 검증](./p07-4-block-resources-2026-11-04.md)

- [P07.5 자동 연결 이동·고정 예상값/정차·최신 차이 로컬 검증](./p07-5-block-movement-2026-11-04.md)

- [P07.6 블록 일차별 계산·공통비 배분·고객 미리보기 로컬 검증](./p07-6-block-calculation-2026-11-04.md)

- [P07.7 블록 선택·개별값·편집 복귀·레거시 비교 변환 로컬 검증](./p07-7-block-editing-2026-11-04.md)

- [P08.1 여정 목록·같은 화면 상세 로컬 검증](./p08-1-journey-list-2026-11-04.md)

- [P08.2 여정 날짜·시각 연결 로컬 검증](./p08-2-journey-time-2026-11-04.md)

- [P08.3 여정 원본·별도 사용본 내부 편집 로컬 검증](./p08-3-journey-use-editing-2026-11-04.md)

- [P08.4 여정 통합 계산·고객 표시 로컬 검증](./p08-4-journey-calculation-2026-11-06.md)
