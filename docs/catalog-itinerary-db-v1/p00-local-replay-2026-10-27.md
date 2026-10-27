# P00.4-C 로컬 검증 DB 기동과 155개 migration 재생 결과

실행일 2026-10-27 KST · 시작 커밋 `1015564` · 상태 **P00.4-C 기술검증 완료**

후속: 이 문서의9개 diff는 [로컬 정합화 작업](./p00-schema-reconciliation-2026-10-27.md)에서 해결했다. 현재 로컬은157개 적용·diff0이며 아래는 최초155개 재생 당시의 기록이다.

**전용 로컬 MySQL 8.4.8의 빈 DB에서 활성 migration 155개를 모두 적용했다. 실패·미적용·체크섬 불일치는0개다. 실제 모델 diff는 기존8개에 신규 설치 누락1개가 더해진9개 테이블이므로, 전체 앱 검증/스키마 정합화 완료와 구분한다.**

## 실행 환경

| 항목 | 결과 |
|---|---|
| 설치 | Colima0.10.3, Lima2.2.0, Docker CLI29.8.1, Compose5.5.1 |
| VM | `leaders-p00`, aarch64, CPU2·RAM4GiB·디스크20GiB |
| Docker | `colima-leaders-p00`를 명시 사용, 전역 기본 컨텍스트는 `default` 유지 |
| 이미지 | `mysql:8.4.8` arm64, digest `sha256:2952e3be7807f06fc18de50b3ea1a632d5c70d63482ff7d7376fe3aa8999babf` |
| 접속 | `127.0.0.1:13316/leaders_validation`, 로컬 전용 validation 계정 |
| 데이터 | 새 전용 볼륨. 운영 덤프/실제 개인정보를 복사하지 않음. migration 내 시드·백필은 표준 deploy의 일부로 실행 |
| 비밀값 | ignored 디렉터리0700·파일0600, 난수 root/app 암호. 출력/커밋 제외 |
| 유지 상태 | VM·컨테이너 실행 중, 로그인 자동 시작 미설정. [중지/재시작 안내](/Users/luke/Documents/leaders-erp/infra/validation-db/README.md) |

Homebrew는 설치 중 자체 정리 기능으로 과거 패키지 버전/캐시 일부를 정리했다. 기존 로컬 MySQL 서비스나 데이터 디렉터리를 중지·변경하는 작업은 수행하지 않았다. Docker 플러그인 설정 파일을 수정하는 대신 Homebrew의 `docker-compose` 실행 파일을 사용한다.

## 접속 보호와 재생 결과

[전용 실행 래퍼](/Users/luke/Documents/leaders-erp/infra/validation-db/run.cjs)는 허용된 네 가지 명령만 실행한다. 로컬 Docker socket·이미지·loopback 포트·서버 버전·DB 이름을 확인하고, 비밀 파일에서 만든 고정 로컬 URL을 Prisma 자식 프로세스에 전달한다. 기존 운영 `.env`는 그대로이며 명령 로그의 datasource도 로컬 대상임을 확인했다. Prisma 명령의 `.env loaded` 문구는 운영 DB 접속을 뜻하지 않는다.

| 검증 | 결과 |
|---|---|
| 첫 인증/조회 | MySQL8.4.8, DB leaders_validation, 테이블0개·적용0개 |
| 표준 `db:deploy` | 종료0, 155개 전부 적용 |
| 적용 후 조회 | 테이블94개, 완료155, rolled-back0, 미해결 실패0, 미적용0 |
| 파일 체크섬 | 155개 모두 DB 이력과 일치 |
| `migrate status` | 종료0, up to date |
| `migrate diff` | 차이 발견: Prisma2/pnpm1. 생성 SQL 미실행 |
| 활성 파일 보존 | 실행 전후 root/Prisma env, schema, 155개 migration 해시 동일 |
| Prisma 생성/API·웹 타입 검사 | 모두 통과 |
| 실행 래퍼 | Node 문법 검사·잘못된 명령 거부·실제 로컬 대상 검증 통과 |
| Compose | config 검사·이미지 pull·healthcheck·별도 계정 로그인 성공 |

실행 중 운영 DB에 접속하지 않았다. `migrate resolve`, `migrate dev`, 활성 SQL 수정, 별도 수동 DDL/DML, seed 스크립트, API/발송 worker 실행은 없었다.

## 새로 확인한 재생 누락

`ConfirmationDocument.renderAppendixData`는 Prisma 모델과 발행/가이드 전달 코드가 사용하지만 새 DB에는 생성되지 않았다. 관련 [20260731180000 migration](/Users/luke/Documents/leaders-erp/infra/prisma/prisma/migrations/20260731180000_add_guide_confirmation_delivery/migration.sql:1)에는 과거 부분 적용에서 이미 추가됐다는 주석만 있고 해당 ADD COLUMN이 없다. 활성 체인의 다른 SQL에도 생성문이 없다.

직전 운영 diff에는 이 차이가 없었으므로, **운영의 과거 부분 적용 상태가 빈 DB 재생으로 완전히 복원되지 않는 항목**이다. 이번에는 운영에 재접속하지 않았고 현재 운영 값을 재확인한 것으로 표시하지 않는다. 이 컬럼을 사용하는 Prisma 조회/발행은 새 DB에서 오류가 날 수 있으므로 앱 검증 전 해결한다.

후속 우선순위:

1. **S09 신규 설치 누락 복구:** 이미 적용된 migration을 수정하지 않고 별도 전진 migration을 작성한다. 기존 컬럼이 있는 DB는 그대로 통과하고 없는 DB만 JSON nullable 컬럼을 추가하도록 metadata 기반 조건을 검증한다. 이미 있더라도 타입이 다르면 조용히 덮어쓰지 않는다. 검증 DB에서 배포·재실행과 열 존재/타입·발행 코드 호환을 확인한다. 운영 적용은 이번 범위가 아니다.
2. **S01~S08 모델 정합화:** 기존 계획의 native type·이름 map·PricingRule 기본값/별도 target enum을 적용해 남는 구조 차이를 확인한다. 인덱스는 별도 변경 후보로 유지한다.
3. **P00.4-D:** 합성 자료 어댑터와 로컬 백업/별도 볼륨 복원, API/외부전송 격리를 검증한다.
4. **P00.4-E:** 권한·비용·복원 대상을 정한 뒤 별도 RDS 복원을 실증한다. 로컬 재생 성공을 운영 백업 복원 증거로 대체하지 않는다.

S09는 이번에 발견·기록만 했으며 활성 schema/체인 변경을 추가하지 않았다. 155개 재생 확인이라는 P00.4-C 범위는 완료했지만 P00.4 전체는 D/E와 후속 계약 검증이 남아 진행 상태를 유지한다.

## 증거

- [로컬 재생 집계·155개 체크섬](./evidence/p00-local-replay-2026-10-27.json)
- [실행하지 않은 로컬 diff](./evidence/p00-local-schema-diff-2026-10-27.txt)
- [원래 검증/복원 준비 계획](./p00-validation-db-runbook.md)
- 비공개 로컬 로그: `tmp/artifacts/validation-db/`의 initial-empty-database.json, deploy.log, status.log, diff.log, migration-inspection.json. 비밀 파일은 같은 디렉터리에서 별도 보관하며 Git에 올리지 않는다.
