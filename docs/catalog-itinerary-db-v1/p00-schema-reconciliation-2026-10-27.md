# P00 로컬 스키마 정합화 완료

2026-10-27 KST · 시작 커밋 `f70d75e` · 적용 대상 `127.0.0.1:13316/leaders_validation`(MySQL8.4.8)

**누락된 renderAppendixData와 기존8개 테이블 차이를 로컬 검증 DB에서 정리했다. 활성 migration은157개이며 전부 적용·체크섬 일치, 실제 스키마 diff는0개다. 운영 DB 접속/배포와 운영 env 변경은 하지 않았다.**

## 변경 내용

| 대상 | 처리 |
|---|---|
| S09 ConfirmationDocument.renderAppendixData | 새 migration `20261027230000_repair_confirmation_render_appendix`로 nullable JSON 컬럼 추가. 이미 동일 정의면 SELECT만 수행해 기존 데이터를 유지. 동일 이름의 정의가 다르면 중복 컬럼 오류로 중단하며 변환하지 않음 |
| S01 CatalogPlace.internalNote | 모델에 TEXT 명시. DB 타입 축소 없음 |
| S02 ConfirmedTripLodging | bookingMemo TEXT 및 기존 CTL_* 인덱스 이름 매핑 |
| S03 PlanStop | 색상 VARCHAR(7) 명시 |
| S04 PlanVersionMeta | 색상 VARCHAR(7), vehicleDisplayNote VARCHAR(200) 명시 |
| S05 User | nameDisambiguator VARCHAR(8) 명시 |
| S06 CalendarNote | id/confirmedTripId VARCHAR(36) 명시. PK/FK 재작성 없음 |
| S07 ConfirmedTripLodgingOption | 기존 CTLO_* FK 이름 매핑. CASCADE/RESTRICT 유지 |
| S08 PricingRule | title의 기존 기본값 "" 명시, targetLineCode를 기존11개 값/순서의 별도 enum으로 표현. 새 migration `20261027230100_add_pricing_rule_type_index`로 모델에 선언된 복합 인덱스를 로컬에 추가 |

가격 규칙의 lineCode enum은 그대로다. targetLineCode 전용 enum은 현재 DB가 받는 값만 표현하며 DB enum을 확장/축소하지 않는다. API의 기존 제목 필수 검증도 변경하지 않았다. 인덱스는 동일 이름·컬럼 순서·일반 BTREE·가시성·전체 길이·오름차순이 맞으면 그대로 두고, 다른 정의라면 추가 명령이 실패하도록 해 임의 교체를 피한다.

적용 전 로컬 diff를 다시 생성해 **컬럼 추가와 인덱스 추가 두 문장만 남는 것**을 확인한 후, 그 변경을 위 수동 SQL에 조건부 처리로 작성했다. 기존155개 applied SQL은 수정하지 않았다. 새 SQL은 활성 migrations 폴더에 포함했다.

## 적용·검증

1. 기존 전용 래퍼로 Docker socket/컨테이너/loopback 포트/DB 버전·이름을 검사했다.
2. 표준 `pnpm --filter @tour/prisma db:deploy`를 로컬 URL로 실행해 새2개를 적용했다. 직전 턴의155개+이번2개=157개다. 이번 턴에 빈 DB를 다시 만들어157개 전체를 처음부터 재생한 것은 아니다.
3. 실제 diff 종료0(`This is an empty migration`), migration status 최신, 완료157·실패0·미적용0·체크섬 불일치0을 확인했다.
4. deploy 재실행도 추가 적용 없이 성공했다. 별도로 정확히 같은 새 SQL을 기존 컬럼/인덱스가 있는 상태에서 실행해 JSON 보존과 트랜잭션 롤백을 검증했다.
5. Prisma Client 생성, API/web 타입 검사, 관련5개 파일의 단위 테스트25개를 통과했다.

[통합 검증 스크립트](/Users/luke/Documents/leaders-erp/infra/validation-db/verify-reconciliation.cjs)의8개 시나리오:

- 기존 정의에서 복구 SQL 재실행 시 JSON 보존·롤백 가능
- Prisma JSON 객체/SQL NULL 저장·조회
- 장소 메모500자·숙박 메모2000자 저장·조회
- 숙박 옵션 FK의 RESTRICT/CASCADE 동작
- Calendar UUID/SET NULL 관계, 이름 구분8자
- 차량 메모200자·두 색상 컬럼7자 저장·조회
- 가격 target11개 전부 저장·조회, 제목 기본값 및 복합 인덱스 순서
- 합성 자료를 모두 롤백하고16개 모델의 건수가 원래와 같음 확인

테스트 도구에서 SQL PREPARE를 Prisma raw prepared protocol로 실행하려던 첫 시도는 MySQL1295로 실패했다. 마이그레이션 배포는 이미 성공한 상태였으며, 테스트만 mysql 텍스트 프로토콜로 수정한 뒤 통과했다. 호환되지 않는 기존 정의의 부정 사례나 운영 규모에서의 인덱스 성능·락 시간은 이번에 실측하지 않았다.

## 보존과 다음 작업

- 운영 DB에 접속하거나 배포하지 않았고 루트/Prisma env 해시도 동일하다. 운영의 미적용 목록은 이번에 재조회하지 않았다. 이 보고서의157개 적용과 diff0은 **로컬에만 해당**한다.
- API/worker를 시작하지 않았고 외부 발송·업로드·실제 고객 자료 복사도 없다. 로컬 DB는 실행 중이다.
- 기존155개 SQL 해시 불변, 미해결 migration 복구용 resolve 사용 없음.
- 다음은 P00.4-D 합성 인수 자료 연결·별도 볼륨 백업/복원·API env/발송 격리다. P00.4-E 별도 RDS 복원 실증은 여전히 남아 있으므로 P00 전체 인수 완료로 표시하지 않는다.
- 운영 반영은 현재 지시에서 제외돼 있다. 향후에는 복원 실증과 별도 배포 범위 확인 후 진행한다.

[검증 근거 JSON](./evidence/p00-schema-reconciliation-2026-10-27.json) · [실행 추적표](./execution-tracker.md)
