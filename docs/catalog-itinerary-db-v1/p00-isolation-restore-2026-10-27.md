# P00.4-D — 합성 자료 연결·로컬 복원·API 격리

실행일: 2026-10-27 KST. 시작 기준 커밋89de763. **D 기술검증 완료**, P00.4 전체는 E 운영 백업의 별도 RDS 복원 실증이 남아 진행 상태다. 운영 DB 접속·조회·변경과 외부 서비스 발송은 하지 않았다.

## 연결한 자료와 인수 범위

`fixtures/p00-acceptance-contexts.json`의 합성 여행자6명·가이드1명, G01~G03 확정여행3건을 원본 로컬 DB에 연결했다. 장소2건·경로1건·확정서1건(renderAppendixData 포함), 합성 관리자1명, 발송대기2건도 추가했다. 관리자 이메일은 `p00@example.invalid`이고 로그인 암호는 Git 제외 로컬 secret이다.

16개 문맥 원문과 출처 해시·실제 레코드 ID·문맥별 구현 범위를 AppSetting `p00.synthetic.contexts.v1`에 저장했다. G01~G03은 참여자/여행 레코드까지 연결됐으나 일정 알고리즘 구현을 뜻하지 않는다. 나머지는 JSON 계약 자료로 보존했다. GPS40점도 JSON에만 있으며 실시간 위치 수집·판정·Supabase 연동은 시험하지 않았다. 제품 인수54개는 여전히 미실행이다.

## 백업·복원 결과

- 원본: 기존 `leaders-p00-validation-mysql-1`, loopback13316, 원본 전용 볼륨.
- 복원: `leaders-p00-isolation-restore-mysql-1`, 별도 `leaders-p00-isolation_restore_data`, 서로 다른 server UUID. 둘 다 MySQL8.4.8.
- 컨테이너 내 mysqldump로 single-transaction 덤프257,167바이트를 만들고 빈 복원 DB에 import했다. 원본에 DDL/DML 복원 명령을 보내지 않았다.
- 94개 테이블 전체의 행 수·정렬한 행 내용 SHA-256 일치. migration 이력157개도 포함한다. 스키마 정의 SHA-256도 아래 정규화 후 모두 일치.
- MySQL 복원은 컬럼에 기존 utf8mb4 문자셋을 명시적으로 덧붙인다. `CHARACTER SET utf8mb4 COLLATE utf8mb4_*`에서 중복 문자셋 표기만 제거해 비교했다. 타입·기본값·collation·인덱스·외래키는 비교에서 제외하지 않았다.
- 원본 `run.cjs status`는157개 최신 상태, `diff`는 empty migration이다. schema.prisma 및 활성 migration157개는 변경하지 않았다. 이번에는 신규 migration이나 deploy/resolve가 필요하지 않았다.

덤프는 ignored `tmp/artifacts/p00-d/synthetic-backup.sql`에0600으로 남아 있다. 상세 행/정의 해시는 [검증 증거](./evidence/p00-isolation-restore-2026-10-27.json)에 기록했다. 비교 재개에 걸린286ms는 복원 RTO가 아니다. 전체 복원 시간과 운영 RTO/RPO를 측정했다고 보고하지 않는다.

## API·외부 발송 격리 검증

1. 운영 env와 secret 디렉터리가 없는 allowlist 빌드 문맥을 생성했다. 전용 이미지의 bootstrap은 고정 복원 DBURL·로컬 인증 secret·NODE_ENV=test·API_VALIDATION_MODE=1만 애플리케이션에 전달한다.
2. 검증 모드에서는 루트 env 파일을 읽지 않고 복원 DB 호스트·DB명·계정·NODE_ENV를 검사한다. 외부 연동 설정이 있으면 실패한다. 기본 모드의 env 로딩 경로는 유지했다.
3. API와 복원 DB는 `internal=true` 네트워크 하나에만 연결했다. 둘 다 호스트 공개 포트가 없다. 테스트는 docker exec로 API 컨테이너 내부 HTTP4000에서 실행했다.
4. /health200, 무인증 조회 거부, 합성 관리자 로그인·인증 조회 통과. 장소 메모 수정이 복원 DB에 저장되고 원본 메모는 그대로임을 확인했다.
5. 확정서·여행 메모 발송 worker는 시작하지 않는다. 두 큐의 합성 PENDING 레코드가35초 후에도 attempts0·processedAt null이었다. 30초 주기보다 긴 관찰이며 단위 테스트에서는61초 예약 실행도 차단됐다.
6. 컨테이너에서 외부IP TCP443과 example.com HTTPS 연결이 실패했다. 실행 중인 검증 API 프로세스의 env에서 외부 자격증명 부재와 복원 URL을 확인했다. 이는 이 Docker 구성에서의 격리 근거이며 호스트에서 일반 API를 켜는 경우의 보증이 아니다.

S3 업로드·Supabase 동기화 등 실제 서비스 성공 경로와 화면 전체 E2E는 별도다. 자격증명 제거·네트워크 차단·worker 중단을 확인했으며, 외부 서비스별 성공 응답 모의 어댑터를 구현한 것은 아니다.

## 검증·실행 중 보정

- Prisma Client 생성, API typecheck, web typecheck 통과. 생성 명령은 env를 읽지만 DB 연결/스키마 변경은 하지 않는다.
- 신규 단위5개 통과: 검증 URL/환경 거부, env 덮어쓰기 방지, 검증 worker 차단 및 일반 worker 즉시/주기 실행 유지.
- 처음에는 internal network에서 호스트 포트가 공개되지 않아 호스트 접근 검증을 중단하고 컨테이너 내부 시험으로 바꿨다. 외부 네트워크를 추가하지 않았다.
- Prisma raw SHOW CREATE 반환 키가 f1인 점을 수정했다. 복원 후 중복 문자셋 표기 차이를 확인해 정규화한 비교만 재개했다. 복원본을 덮어쓰지 않았다.
- 루트/Prisma env2개·schema1개·활성 SQL157개, 총160개 파일의 시작/종료 해시 일치. 비밀값·덤프는 커밋하지 않는다.

## 다음 작업과 운영 상태

D 완료 후에도 P00.4-E는 미완료다. AWS 권한 있는 담당자의 실제 백업 선택, 새 격리 RDS 복원, 성공 증거와 RTO/RPO 확인이 필요하다. 기존 백업1일/복원 가능 시각/스냅샷3개라는 사용자 확인을 로컬 시험으로 대체하지 않는다.

현재 로컬 원본 DB·격리 복원 DB·API는 실행 중이며 자동 시작은 설정하지 않았다. API 수정 시험 후 복원본 장소 메모는 원본과 의도적으로 다르다. 재실행·중지 명령과 빈 DB/덤프 파일 보호 조건은 [로컬 안내](../../infra/validation-db/README.md)를 따른다. 검증 중 운영 DB에는 접근하지 않았다.
