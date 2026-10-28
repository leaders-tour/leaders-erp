# P00.4 검증 DB·복원 준비와 스키마 정합화 실행 순서

**최신 상태(2026-10-28): P00.4-E 복원·기초 데이터 검증·임시 자원 정리 완료.** [종료 보고서](./p00-rds-restore-validation-2026-10-28.md). 아래 초기 준비 판단은 당시 기록이다. 정확한 RTO/RPO·PITR는 검증하지 않았다.

기준일: 2026-10-27 KST · 기준 커밋: `0186d75` · 상태: 준비 방식/처리 순서 확정, 환경 기동·복원 실증 대기

E 후속: [실제 복원 준비 조사](./p00-rds-preflight-2026-10-27.md)에서 조회403 재확인·공식 비용·격리안을 기록했다. 실제 복원은 미실행.

최신 실행: [P00.4-D 로컬 합성 복원·API 격리](./p00-isolation-restore-2026-10-27.md) 기술검증 완료. 아래 초기 준비 기록과 구분하며 별도 RDS 복원은 남아 있다.

후속 실행: 같은 날 [P00.4-C 로컬 기동·155개 재생](./p00-local-replay-2026-10-27.md)을 완료했다. 아래 준비 당시 기록과 구분한다. 실제 diff는 신규 설치 누락 S09가 추가된9개 테이블이며, 복원 실증은 여전히 대기다. 현재 실행/중지 명령은 [로컬 DB 안내](/Users/luke/Documents/leaders-erp/infra/validation-db/README.md)를 따른다.

최신 결과: 이후 [로컬 스키마 정합화](./p00-schema-reconciliation-2026-10-27.md)로 S01~S09를 해결했다. 로컬157개 적용·diff0, 운영 미반영이다. 이 문서의 차이 표는 처리 전 원인/계획 근거로 보존한다.

**빠른 개발 검증은 로컬 Colima + Docker의 MySQL 8.4.8로 진행하고, 운영 복원 가능성은 별도 RDS 복원 인스턴스로 검증한다.** 두 검증의 목적과 완료 근거를 구분한다. 이번 작업은 조사·설정안·문서만 작성했으며 운영 DB 접속/SQL 실행, AWS 변경, 패키지 설치, 컨테이너 생성, 스냅샷 생성/복원을 하지 않았다.

## 1. 확인한 환경과 결정

| 항목 | 근거 | 결정 |
|---|---|---|
| 운영 | 직전 읽기 전용 조사에서 MySQL 8.4.8, 사용자 확인상 운영 DB | 기존 연결 설정 유지. 이번 턴에는 운영 DB에 재접속하지 않음 |
| 로컬 | macOS arm64, Homebrew 있음. mysqld/mysql/mysqldump 9.5.0 | 설치된 9.5로 8.4 호환성 검증을 대체하지 않음 |
| 컨테이너 | Docker/Colima/Podman CLI, Docker.app 없음 | Colima와 Docker CLI/Compose 설치를 다음 실행 작업으로 지정 |
| AWS 접근 | CLI/공유 프로필 없음. 저장소의 기존 AWS 자격증명으로 해당 RDS Describe 3종을 서명 조회했으나 모두 HTTP403 AccessDenied | IAM 권한을 임의 변경하지 않음. 사용자 콘솔 확인과 별도 권한 있는 복원 담당자 사용 |
| 기존 문서 | split-deployment-plan.md의 staging RDS는 목표 구성 | 실제 검증 DB가 존재한다는 증거로 사용하지 않음 |
| 실행 설정 | [Compose 설정](/Users/luke/Documents/leaders-erp/infra/validation-db/compose.yaml) | 고정 버전, loopback 13316, 프로젝트별 볼륨, 로컬 전용 계정/암호 파일. 운영 env를 컨테이너에 전달하지 않음 |

MySQL 공식 이미지는 arm64를 지원한다. `mysql:8.4.8`의 실제 pull/아키텍처·digest는 기동 단계에서 기록하며, 이번에는 이미지 가용성과 서버 기동을 검증하지 않았다. 가용하지 않으면 `latest`/9.x로 자동 대체하지 않고 호환되는 8.4 패치를 확인해 차이를 기록한다. [공식 이미지](https://hub.docker.com/_/mysql), [Colima 설치](https://colima.run/docs/installation/).

## 2. 백업 존재와 실제 복원 성공의 구분

| 확인 항목 | 결과 | 증거 수준 |
|---|---|---|
| 백업 보존기간 | 1일 | 사용자 AWS 콘솔 확인 |
| 최근 복원 가능 시각 | 2026-10-27 22:15 KST (`2026-10-27T13:15:00Z`) | 사용자 AWS 콘솔 확인 |
| 사용 가능한 스냅샷 | 3개 존재 | 사용자 AWS 콘솔 확인 |
| 직접 RDS 조회 | DescribeDBInstances / DescribeDBSnapshots / DescribeDBInstanceAutomatedBackups 모두 403 AccessDenied | [조회 결과와 사용자 확인](./evidence/p00-environment-recovery-2026-10-27.json) |
| 스냅샷 식별자·각 생성시각·자동/수동 구분 | 아직 확보하지 않음 | 후속 복원 대상을 고를 때 필요 |
| 가장 이른 복원시각·KMS/복원 권한·네트워크·소요시간 | 미검증 | 새 인스턴스 복원 리허설로 확인 |
| 복원 후 migration·무결성·앱 조회 | 미실행 | 백업 존재만으로 통과 처리하지 않음 |

1일 보존은 장기 개발 기간을 덮지 못한다. 오늘 알려준 최근 복원시각을 미래에도 복원할 수 있다고 가정하지 않는다. 운영 변경 직전에는 최신 복원 범위를 다시 확인하고 **보존할 수동 스냅샷 식별자·완료 상태·보관 책임**을 확보하는 것을 진행 조건으로 둔다. 보존기간 확대(제안: 최소 7일)는 운영 설정 변경으로 별도 결정하며 이번에는 변경하지 않는다. 스냅샷 3개의 종류를 모르므로 영구 보관 또는 특정 만료시각을 단정하지 않는다.

RDS의 시점 복원과 스냅샷 복원은 새 DB 인스턴스를 만든다. 이 방식으로 운영 원본을 유지한 채 복원 시험을 설계한다. [시점 복원](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/USER_PIT.html), [스냅샷 복원](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/USER_RestoreFromSnapshot.html).

## 3. 로컬 검증 DB 준비 순서

아래는 **다음 실행 턴용 절차이며 이번에는 미실행**이다. 새 MySQL 8.4 컨테이너는 기존 로컬 MySQL 서비스/데이터 디렉터리와 분리한다.

1. Colima + Docker CLI + Compose 설치. 전용 Colima 프로필을 사용하고 CPU 2개·메모리 4GiB·디스크 20GiB부터 시작한다. 설치·다운로드 시간은 실측 후 기록한다. 기존 서비스를 중지하거나 MySQL 9.5를 다운그레이드하지 않는다.
2. `tmp/artifacts/validation-db/`에 암호학적 난수로 root/app 암호를 각각 생성한다. 디렉터리 0700·파일 0600. 기존 파일은 덮어쓰지 않는다. 이 폴더는 이미 Git ignore 대상이다.
3. 아래 설정으로 서버를 기동한다. Docker 컨텍스트가 해당 전용 Colima 프로필인지 먼저 확인한다. `docker compose config --quiet`와 `pull`이 통과한 뒤 실행한다.

```sh
docker compose --project-name leaders-p00-validation \
  --file infra/validation-db/compose.yaml config --quiet
docker compose --project-name leaders-p00-validation \
  --file infra/validation-db/compose.yaml pull
docker compose --project-name leaders-p00-validation \
  --file infra/validation-db/compose.yaml up -d
```

4. healthcheck는 프로세스 응답 확인에만 사용한다. 별도로 `validation` 계정 인증 후 `SELECT VERSION(), DATABASE(), @@sql_mode, @@lower_case_table_names, @@collation_server, @@time_zone`를 기록한다. 접속지는 `127.0.0.1:13316/leaders_validation`으로 제한한다. RDS 파라미터·OS 차이까지 같다고 가정하지 않는다.
5. 비밀을 출력하지 않는 전용 실행 래퍼가 로컬 암호 파일을 읽어 `DATABASE_URL`을 자식 프로세스에만 전달하게 한다. host·port·DB 이름 allowlist를 검사한 뒤 `pnpm --filter @tour/prisma db:deploy`를 실행한다. 운영 URL이 들어 있거나 검사 실패 시 실행을 중단한다. 루트 `.env`/Prisma `.env`는 수정하지 않는다.
6. 활성 SQL 155개를 빈 DB에 순서대로 적용한다. 이 체인에는 DDL뿐 아니라 시드·백필 DML도 있다. 기존 운영 이력에 11개 rolled-back 행이 있었으므로 **빈 DB 재생이 성공한다고 가정하지 않는다.** 첫 실패의 이름·SQL·부분 반영 상태를 기록하고 중단한다. applied SQL 수정, 묻지마 resolve, 운영 DB 재시도를 하지 않는다. 새 설치 경로에 결함이 확인되면 기존 이력을 보존하는 별도 bootstrap/복구 설계를 먼저 기록한다.
7. 성공 후 migration status·체크섬·실제 diff를 저장한다. 기존 8개 차이가 로컬에서도 재현되는지 확인하고 새 차이를 분리한다. 기본 시드에 실제 외부 문서 연결 설정이 포함될 수 있으므로 일반 seed 스크립트를 추가 실행하지 않는다.
8. 합성16개 문맥을 해당 구현의 테스트 어댑터로 적재한다. 현재 JSON을 그대로 API 요청/SQL로 실행하지 않는다. 개인 정보나 운영 전체 덤프를 일상 개발 DB에 복사하지 않는다.
9. 로컬 합성 DB를 논리 백업하고 **다른 Compose 프로젝트/13317 포트/별도 볼륨**에 복원해 행 수·참조·migration 이력과 합성 사례를 비교한다. 같은 버전 컨테이너의 mysqldump를 사용하고, 대상 allowlist 확인 후 진행한다. 이 시험은 로컬 재현성만 증명하며 RDS 운영 백업 복원 성공과 구분한다.
10. 종료 시 `docker compose ... stop`으로 보존한다. `down -v`는 자료 폐기 결정 후에만 사용한다. Compose 프로젝트명이 달라야 별도 볼륨이 생긴다.

**API 실행의 추가 전제:** 현재 `loadWorkspaceEnv()`는 루트 `.env`와 `.env.local` 값으로 process.env를 덮어쓴다. CLI의 `DATABASE_URL=로컬값`만으로 API가 격리됐다고 판단하면 안 된다. API 검수는 생산 env가 없는 별도 체크아웃/실행 폴더에서 로컬 전용 설정을 구성하고 실효 접속 대상을 확인한 뒤 시작한다. `apps/api/src/index.ts`는 기동 즉시 발송 worker를 시작하므로, worker 차단과 외부 전송·S3 쓰기·Supabase 동기화의 테스트 대체가 검증되기 전에는 일반 API 서버를 시작하지 않는다. DB/순수 함수 검증은 그 전에 가능하다.

## 4. 스키마 차이 8개와 처리 판단

현재 판단은 직전 턴의 운영 메타데이터·미실행 diff를 그대로 사용하고 이번 턴에 활성 migration SQL·모델·사용 코드를 대조한 결과다. 운영 DB를 다시 읽거나 수정하지 않았다. 아래 migration 이름은 모두 `infra/prisma/prisma/migrations/<이름>/migration.sql` 기준이다.

| 순번/테이블 | 원인과 근거 | 처리안 / 통과 기준 |
|---|---|---|
| S01 `CatalogPlace` | `20260923200000_catalog_itinerary_db_v1`은 internalNote를 TEXT로 생성. 모델 native type 누락. 입력 검증은 최대500자 | 모델에 `@db.Text`. 191자 초과~500자 저장 회귀, 실제 TEXT 유지 |
| S02 `ConfirmedTripLodging` | `20260417000000_add_confirmed_trip_lodging`은 bookingMemo TEXT, CTL_* 인덱스명을 명시. 입력은 최대2000자 | `@db.Text`와 두 `@@index(map: ...)`. 기존 FK/정렬/메모 검증. 운영 ALTER/RENAME 불필요 방향 |
| S03 `PlanStop` | `20260611120000_add_plan_stop_movement_intensity_color_override`의 VARCHAR(7). 입력은 hexColorSchema | `@db.VarChar(7)`. null·색상 회귀; 기존 칼럼 그대로 |
| S04 `PlanVersionMeta` | `20260622120000_add_plan_version_meta_movement_intensity_color_override` VARCHAR(7), `20260729140000_add_plan_version_meta_vehicle_display_note` VARCHAR(200). 입력도 차량 메모 최대200자 | 색상7/메모200 명시. 192~200자 회귀; 191로 축소하지 않음 |
| S05 `User` | `20260720120000_add_user_name_disambiguator`의 VARCHAR(8). 이름 구분 서비스가 별도 validation 후 저장 | `@db.VarChar(8)`. 동명이인 구분 생성·조회 회귀 |
| S06 `CalendarNote` | `20260420000000_add_calendar_note`의 id/confirmedTripId VARCHAR(36), SET NULL FK와 일치 | 두 필드 `@db.VarChar(36)`. 메모 연결/해제·ID/FK 보존. 부모 ConfirmedTrip 타입까지 연쇄 수정하지 않음 |
| S07 `ConfirmedTripLodgingOption` | `20260513170000_confirmed_trip_lodging_multi_option`의 CTLO_lodging_fk / CTLO_accOpt_fk. 동작도 CASCADE/RESTRICT로 모델과 일치 | `@relation(map: ...)` 두 곳. 이름 매핑 보완, FK DROP/ADD 불필요 방향 |
| S08 `PricingRule` | enum 공유·title 기본값·누락 인덱스의 세 문제로 분리 | 아래 S08a~c 순서 적용 |

S01~S07은 실제 DB가 적용 SQL을 따르고 모델의 native type/이름 표기가 빠진 경우다. 로컬 복제 DB에서 모델 보완 후 이 7개 테이블의 diff가 없어지는 것을 확인한다. **검증용 임시 스키마에 이 매핑을 작성해 Prisma validate는 통과했다.** 이는 DB 동작/데이터 호환성이나 최종 코드 생성 타입 검사까지 통과했다는 의미가 아니다. 임시 파일은 ignored 진단 폴더에만 보관했다.

### PricingRule 처리

| 항목 | 확인 | 처리 결정 |
|---|---|---|
| S08a title | `20260402143000_pricing_rule_type_conditions`에 DEFAULT ''. 현재 API 생성은 명시 title을 전달 | 모델에 `@default("")`로 실제 계약 반영. 사용자 입력의 제목 필수 검증은 유지 |
| S08b targetLineCode | `20260403110000_pricing_rule_night_train_long_distance_conditions`에 11개 값. 이후 `20260403213000_add_price_item_preset_and_line_codes`는 lineCode만 확장. 같은 Prisma enum을 공유해 target까지 3개 값이 추가된 것으로 모델링됨 | 실제 11개 값/순서를 보존하는 별도 `PricingTargetLineCode`를 우선안으로 결정. 현재 create/update preset은 BASE 또는 null, clone은 기존 값을 복사. API/GraphQL 응답 호환·모든 쓰기 경로와 기존 값 회귀를 확인한 뒤 적용. DB enum 확장은 필요 기능이 입증될 때 별도 결정 |
| S08c 인덱스 | 모델의 `(policyId, ruleType, isEnabled, sortOrder)` 인덱스는 활성 SQL 체인에 생성문이 없고 실제 DB에도 없음. 기존 lineCode 기준 인덱스는 별도 존재 | 의도한 인덱스를 단순 삭제해 diff를 숨기지 않음. 로컬에서 조회 계획/행 규모를 검토하고 추가 migration 후보로 분리. 기존 테이블 DDL이므로 Catalog ADD-only 범위에 섞지 않고 별도 정합화 변경으로 검토 |

별도 target enum의 후보값은 `BASE, BASE_UPLIFT_5PLUS_5PCT, BASE_UPLIFT_5PLUS_10PCT, LONG_DISTANCE, NIGHT_TRAIN, HIACE, EXTRA_LODGING, LODGING_SELECTION, EARLY, EXTEND, MANUAL_ADJUSTMENT`다. 기존 enum을 BASE만 남기는 식으로 축소하지 않는다. 이 안을 포함한 임시 모델도 validate를 통과했지만 활성 schema에는 적용하지 않았다.

**목표 잔여 diff:** S01~S07 및 S08a/b를 모델에 반영했을 때 실제 구조 변경 후보가 S08c의 인덱스 추가 1건으로 좁혀지는지 로컬에서 확인한다. 예상과 다르면 자동 배포하지 않고 새 원인을 분류한다. 원래 53줄의 diff 전체 실행은 처리안이 아니다.

## 5. 별도 RDS 복원 검증

1. 권한 있는 담당자가 세부 스냅샷 목록/복원 범위·엔진·KMS 키 접근·서브넷/보안그룹을 확인한다. 기존 앱용 AWS 키에 관리자 권한을 부여하지 않는다. 조회용 권한과 복원 실행 권한을 구분한다.
2. 사용 가능한 특정 스냅샷 또는 복원시각을 선택하고, 새 식별자·비용·보관 종료일을 정한다. 이번 요청은 준비/확인이므로 실제 유료 RDS 생성은 수행하지 않았다.
3. 새 인스턴스를 애플리케이션에서 접근하지 않는 격리 네트워크에 복원한다. 운영 endpoint·DNS·앱 env를 바꾸지 않는다. 자동 발송/업로드 프로세스를 연결하지 않는다.
4. `available`만으로 완료 처리하지 않는다. SELECT로 엔진·155개 적용 migration 체크섬·미해결 실패·핵심 테이블 수·참조 무결성·8개 차이를 비교한다. 기준시각이 달라지면 운영 건수와의 차이를 설명한다. 스냅샷 시점이 오래되면 그 시점의 이력과 비교한다.
5. 복원 요청~접속/검증 종료까지 실제 RTO와 복원시각 기준 RPO를 기록한다. 후속 이관/복원 시나리오는 이 격리 사본에서만 수행한다. 완료 후 보관/삭제 책임자와 기한을 기록한다.

운영 변경의 조건은 권한·복원 가능 백업 확보, 복원 시험 성공, 로컬 회귀/리허설 성공이다. 운영 DB 변경 금지라는 현재 지시는 유지하며 자동 배포하지 않는다. 향후 스키마/마이그레이션 변경 턴에서는 AGENTS.md에 따라 **명시한 검증 DB**에 `db:deploy`까지 실행하고 생성·타입 검사를 기록한다. 적용된 migration 파일은 수정하지 않는다.

## 6. 날짜와 실행 추적

아래 날짜는 준비 목표다. 런타임 설치/복원 담당자의 접근 가능 시각에 따라 실제 소요를 기록하며 전체 출시일을 자동 변경하지 않는다.

| 작업 | 목표 | 담당 역할 | 상태/종료 증거 |
|---|---|---|---|
| P00.4-A 환경 구성 방식·8개 차이 분류 | 10/27 | 구현 담당(Codex) | 이번에 완료. Compose·소스 대조·임시 모델 validate |
| P00.4-B 백업 존재 확인 | 10/27 | 사용자 콘솔 확인 + 구현 담당 기록 | 완료: 1일/22:15 KST/스냅샷3. 직접 API는 권한 거부 |
| P00.4-C 로컬 런타임·빈 DB·155개 체인 재생 | 10/28 | 구현 담당 | 10/27 기술검증 완료. 155개 성공, 실패/체크섬 차이0. 추가 누락 S09 발견·별도 처리 |
| P00.4-D 로컬 합성 자료 백업/복원·환경 격리 | 10/28~29 | 구현 담당 | 10/27 기술검증 완료. 별도 볼륨94개 테이블 일치·API/발송 격리 검증. 상세는 D 보고서 |
| P00.4-E 실제 백업 선택·RDS 복원 실증 | 10/29 목표, 접근/비용 확정 후 | AWS 권한 있는 운영 담당(실명 미확정) + 구현 담당 | 10/28 기술검증 완료: 실제 스냅샷 복원·접속/기초 데이터 검사·정리. RTO/RPO 정확한 측정 및 PITR는 미실행 |
| 정합화 1: 모델 매핑·target enum | C 이후, 10/29 목표 | 구현 담당 | 별도 구현 작업. active schema/migration 이번 변경 없음 |
| 정합화 2: 인덱스 추가 필요/방법 검증 | 모델 정합 후, P02 이관 전 | 구현 담당 + 운영 담당 | 전용 검증 DB의 실행계획/DDL·복원 검증 후 별도 변경 |

P00.4는 **진행** 상태를 유지한다. 이번에 준비 방식과 처리 순서는 정했지만 환경이 실행되거나 운영 백업의 복원이 증명된 것은 아니다. D01~D10 운영값 결정은 각 기능의 원래 기한을 유지한다. P01의 읽기 전용 코드 검토·순수 함수 보호 작업은 병행 가능하며 DB가 필요한 회귀는 검증 환경을 먼저 준비한다.

이번 검증은 활성 모델 `db:generate`, API/web `typecheck`, 임시 제안 모델 `prisma validate`, Compose YAML 파싱과 문서/근거 검사를 모두 통과했다. Docker가 없어 `docker compose config`와 서버 기동은 실행하지 못했으며 YAML 파싱을 런타임 검증으로 표시하지 않는다.

## 근거 위치

- [직전 운영 조사](./p00-baseline-2026-10-27.md), [실제 스키마 메타데이터](./evidence/p00-baseline-2026-10-27.json), [실행하지 않은 diff](./evidence/p00-schema-diff-2026-10-27.txt)
- [가격 규칙 생성/갱신 설정](/Users/luke/Documents/leaders-erp/apps/api/src/modules/pricing/pricing-admin.service.ts:75), [Prisma 가격 규칙 모델](/Users/luke/Documents/leaders-erp/infra/prisma/prisma/schema.prisma:1685)
- [API env 덮어쓰기](/Users/luke/Documents/leaders-erp/apps/api/src/lib/load-workspace-env.ts:60), [발송 worker 기동](/Users/luke/Documents/leaders-erp/apps/api/src/index.ts:9)
- [마이그레이션 규칙](/Users/luke/Documents/leaders-erp/AGENTS.md), [복구 절차](/Users/luke/Documents/leaders-erp/docs/db-migration-runbook.md)
