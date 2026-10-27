# 로컬 검증 DB

2026-10-27 P00.4-C에서 기동했다. 운영 env는 유지한다. API 서버는 이 DB 구성만으로 안전하게 실행할 수 있는 상태가 아니며, 루트 env 덮어쓰기·발송 worker 격리는 별도 작업이다.

- Colima 프로필: `leaders-p00` / Docker 컨텍스트: `colima-leaders-p00`
- Compose 프로젝트: `leaders-p00-validation` / MySQL: `8.4.8` arm64
- 접속: `127.0.0.1:13316/leaders_validation` / 사용자: `validation`
- CPU2·RAM4GiB·디스크20GiB, 전용 볼륨 `leaders-p00-validation_data`
- 암호: Git에서 제외된 `tmp/artifacts/validation-db/app-password`, root는 같은 폴더의 `root-password`. 로그/대화에 출력하지 않는다.

## 확인 및 migration

저장소 루트에서 실행한다. 래퍼는 Docker 컨텍스트의 로컬 socket, 컨테이너 이미지/포트, DB 버전/이름을 검사한다. 부모 프로세스의 DATABASE_URL/AWS 등 설정을 전달하지 않고 생성한 로컬 URL을 자식 Prisma 명령에만 설정한다. 이 래퍼를 일반 API 실행용으로 사용하지 않는다.

```sh
node infra/validation-db/run.cjs inspect
node infra/validation-db/run.cjs status
node infra/validation-db/run.cjs diff
node infra/validation-db/run.cjs deploy
```

`deploy`는 저장소 표준 `pnpm --filter @tour/prisma db:deploy`를 호출한다. 미해결 migration 실패가 있으면 실행을 거부한다. `diff`는 SQL을 출력할 뿐 실행하지 않는다. 차이가 있으면 Prisma 종료코드2가 pnpm을 거쳐1로 반환될 수 있으므로 로그와 함께 판단한다. 결과는 `tmp/artifacts/validation-db/`에 저장하며 반복 실행 시 해당 명령의 로그를 갱신한다.

## 재시작과 중지

Homebrew의 독립 `docker-compose` 실행 파일을 사용한다. 기본 Docker 컨텍스트는 변경하지 않는다.

```sh
colima start leaders-p00 --activate=false --ssh-config=false
docker-compose --context colima-leaders-p00 --project-name leaders-p00-validation --file infra/validation-db/compose.yaml up -d --wait
```

작업 종료 후 메모리를 회수하려면 아래 순서로 중지한다. 볼륨과 암호 파일은 보존한다. 시스템 로그인 시 자동 시작은 설정하지 않았다.

```sh
docker-compose --context colima-leaders-p00 --project-name leaders-p00-validation --file infra/validation-db/compose.yaml stop
colima stop leaders-p00
```

`down -v`, `docker volume rm`, 암호 파일 재생성은 평상시 종료 절차가 아니다. 새 비밀값만 생성해도 기존 DB 계정 암호는 자동 변경되지 않는다. 다른 포트/프로젝트의 복원 시험은 별도 설정·검증 래퍼로 진행한다.

## 현재 검증 결과

빈 DB에서 155개 migration이 수정/resolve 없이 모두 적용됐다. 실패·미적용·체크섬 차이0, 테이블94개다. 그러나 모델과의 diff는9개 테이블이다. 기존 운영 조사8개 차이 외에 `ConfirmationDocument.renderAppendixData` 생성 SQL 누락이 추가 발견됐다. 따라서 전체 앱 호환성이 확보됐다고 판단하지 않는다.

[실행 결과](/Users/luke/Documents/leaders-erp/docs/catalog-itinerary-db-v1/p00-local-replay-2026-10-27.md) · [실행 추적표](/Users/luke/Documents/leaders-erp/docs/catalog-itinerary-db-v1/execution-tracker.md)
