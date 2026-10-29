# 로컬 검증 DB

2026-10-27 P00.4-C에서 기동했다. 운영 env는 유지한다. API는 아래 P00.4-D 전용 격리 구성으로 실행한다. 일반 개발 서버 실행과 구분한다.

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

빈 DB에서155개 migration을 재생한 뒤, 누락 컬럼/인덱스 복구2개와 모델 매핑을 적용했다. 현재157개 적용, 실패·미적용·체크섬 차이0, 테이블94개, 실제 모델 diff0이다. 전체 앱/외부 연동 인수는 별도다.

로컬 합성 데이터 통합 검증(자동 롤백): `node infra/validation-db/verify-reconciliation.cjs`. 고정 로컬 preflight와 mysql 클라이언트를 사용하며 JSON·메모·관계·가격 enum·복구 SQL의 기존 정의 재실행을 검사한다.

[재생 결과](/Users/luke/Documents/leaders-erp/docs/catalog-itinerary-db-v1/p00-local-replay-2026-10-27.md) · [정합화 결과](/Users/luke/Documents/leaders-erp/docs/catalog-itinerary-db-v1/p00-schema-reconciliation-2026-10-27.md) · [실행 추적표](/Users/luke/Documents/leaders-erp/docs/catalog-itinerary-db-v1/execution-tracker.md)

## P00.4-D 합성 자료·격리 API·복원

P00.4-D 전용 API는 운영 env가 없는 allowlist 빌드 문맥, 로컬 secret, Docker 내부 네트워크에서만 실행한다. 일반 `pnpm dev`는 이 격리를 제공하지 않는다. 원본 DB는 위13316을 유지하고, 복원 DB와 API는 호스트 포트를 공개하지 않는다.

최초 준비 순서(원본 DB가 실행 중이어야 함):

```sh
node infra/validation-db/p00-d.cjs seed
node infra/validation-db/prepare-api-build.cjs
docker --context colima-leaders-p00 build -f tmp/artifacts/p00-d/build-context/infra/validation-db/api.Dockerfile -t leaders-p00-api:local tmp/artifacts/p00-d/build-context
docker-compose --context colima-leaders-p00 --project-name leaders-p00-isolation --file infra/validation-db/isolation.compose.yaml up -d --wait
node infra/validation-db/p00-d.cjs backup-restore
node infra/validation-db/p00-d.cjs api-check
```

빌드에 저장소 루트를 전달하지 않는다. `seed`는 기존16개 문맥의 해시가 같으면 기존 자료를 유지한다. 여행자6명·가이드1명·확정여행3건·장소2건·경로·확정서·발송대기2건을 연결하며, 미구현 기능 문맥은 AppSetting JSON으로 보존한다. 제품 인수 통과를 뜻하지 않는다. 직원 로그인 암호와 인증 secret은 최초 생성 후 Git 제외 경로에0600으로 보존한다.

`backup-restore`는 빈 복원 DB와 새 덤프 파일만 허용한다. 이미 데이터가 있으면 중단하며 자동 초기화하지 않는다. 복원 후 비교만 다시 하려면 `verify-restore`를 사용한다. API 수정 시험 전 원본과 같아야 하므로, API 시험 이후 전체 비교 불일치는 예상 결과다. `api-check`는 복원본 장소 메모를 변경하고 원본 메모가 그대로인지 확인한다. 테스트 요청은 컨테이너 내부4000으로 보낸다.

덤프와 상세 결과는 `tmp/artifacts/p00-d/`에 보관한다. 원본 볼륨과 별개의 `leaders-p00-isolation_restore_data`를 사용한다. 네트워크 `leaders-p00-isolation_isolated`는 internal=true이며 API·복원 DB만 연결한다. 외부 연동 자격증명은 주입하지 않고 두 발송 큐 worker는 검증 모드에서 시작하지 않는다. 실제 외부 서비스 성공 경로 시험은 포함하지 않는다.

```sh
docker-compose --context colima-leaders-p00 --project-name leaders-p00-isolation --file infra/validation-db/isolation.compose.yaml stop
```

위 명령으로 격리 API/복원 DB를 먼저 중지한 뒤 원본 DB와 Colima를 중지할 수 있다. 볼륨 삭제나 운영 백업 복원은 이 절차에 포함하지 않는다.


## P02.1 버전 저장 검증

- `pnpm --filter @tour/api exec tsx ../../infra/validation-db/verify-p02-versions.mts`: 고정 로컬 DB에서 버전/상태/제약/실패 롤백을 검증하고 합성 자료를 정리한다.
- `node infra/validation-db/verify-p02-version-replay.cjs`: 같은 검증 서버에 이름이 고정된 별도 임시 DB를 만들고 활성 migration 전체를 재생한 뒤 DB와 추가 권한을 제거한다. 해당 DB가 이미 있으면 재사용하지 않고 중단한다.
- 불변 트리거 설치를 위해 로컬 Compose에 `--log-bin-trust-function-creators=ON`을 추가했다. 이 설정은 로컬 전용이다.
- `recover-p02-1.cjs`는 최초 P3018/1419 실패를 복구한 기록용 도구다. 정확한 해당 실패와 로컬 환경을 확인한 뒤 누락 트리거 SQL만 적용하고 resolve --applied한다. 정상 DB의 평상시 실행 명령이 아니다.
- 계약과 최초 실패/복구 사유는 [P02.1 실행 보고서](../../docs/catalog-itinerary-db-v1/p02-1-content-version-contract-2026-10-29.md)에 기록했다.


## P02.2 배치 저장 검증

- `pnpm --filter @tour/api exec tsx ../../infra/validation-db/verify-p02-placements.mts`: 고정 로컬 DB에서 배치·참조/개별값·동일성·연결 이동·DB 보호·실패 롤백을 검증한다. 합성 자료는 전체 롤백한다.
- 공통 `verify-p02-version-replay.cjs`를 확장해 현재163개 활성 체인 전체 및 불변/봉인 트리거12개·CHECK11개를 별도 임시 DB에서 검증한다. 시험 DB와 추가 권한은 제거한다.
- [P02.2 계약과 검증](../../docs/catalog-itinerary-db-v1/p02-2-placement-contract-2026-10-29.md). 구 capture로 고정 구성을 덮어쓰지 않으며 기존 화면·전체 이관·실사용본은 후속 단계다.


## P02.3 고정 조회 검증

- `pnpm --filter @tour/api exec tsx ../../infra/validation-db/verify-p02-pinned.mts`: 고정 트리·최신 포인터 미조회·명령 분리·실패 롤백을 로컬 합성 자료로 검증한다. fixture 전체를 롤백하고 오프라인 브라우저용 합성 결과만 ignored artifacts에 남긴다.
- `node apps/web/tests/dataset-pinned-version.browser.cjs`: 위 합성 결과로 실제 조회 페이지를 외부 통신 차단 Chrome에서 검사한다. 저장 호출을 허용하지 않는다.
- [P02.3 저장/조회 경계와 후속 전환](../../docs/catalog-itinerary-db-v1/p02-3-pinned-read-2026-10-29.md). 스키마 변경은 없다.
