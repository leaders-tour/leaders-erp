# P00.4-E — 실제 RDS 백업 복원 준비

**후속 종료(2026-10-28): 실제 복원·기초 데이터 검증·임시 자원 정리 완료.** [결과](./p00-rds-restore-validation-2026-10-28.md). 아래는 준비부터 실행까지의 시점별 이력이다.

2026-10-27 KST. 준비 조사 진행, 실제 복원 미실행. 운영 DB에 SQL 접속하지 않았고 AWS 자원 생성·변경도 없다. 이번 범위는 권한·가격·격리 조건 확인이다.

## 현재 확인된 것

서울(ap-northeast-2)의 `leaders-prd-db`에 대해 AWS 제어 API DescribeDBInstances / DescribeDBSnapshots / DescribeDBInstanceAutomatedBackups를 다시 조회했으나 모두403 AccessDenied였다. 처음 sandbox DNS 실패 후 네트워크 허용 환경에서 재확인한 결과다. AWS CLI는 설치되어 있지 않으며 기존 서명 조회 코드를 사용했다. DB 연결은 하지 않았다.

기존 사용자 확인은 백업 보존1일, 10/27 22:15 KST 최근 복원 가능 시각, 스냅샷3개다. 이는 당시 값이고 복원 직전에 다시 확인해야 한다. 실제 스냅샷 식별자·용량·클래스·KMS 키·VPC/서브넷/SG·검증 접속 경로는 미확인이다. 현재 키는 앱용일 수 있으므로 관리자 권한을 붙이지 않고, 권한 있는 사람의 콘솔 또는 전용 임시 역할을 우선한다.

[현재 조회 결과·공식 가격 근거](./evidence/p00-rds-preflight-2026-10-27.json)

## 사용자에게 설명할 다음 한 단계

백업을 볼 수 있는 AWS 콘솔 계정이 필요하다. 전문 용어나 자원 ID를 한꺼번에 요청하지 않는다. 우선 기존 백업을 확인했던 AWS 콘솔에 로그인해서, 오른쪽 위 지역을 **서울**, 서비스 **RDS → 데이터베이스 → leaders-prd-db**로 연다. 여기서 사용자가 화면을 열 수 있는지부터 확인하고 이후 구성 탭과 스냅샷 목록을 차례로 안내한다. 비밀번호나 접근 키를 대화로 요청하지 않는다. 이번 턴에 이 화면을 실제로 확인한 것으로 기록하지 않는다.

## 권한을 두 단계로 준비

### 1. 먼저 조회 권한

[조회 전용 정책 초안](./evidence/p00-rds-discovery-policy.draft.json)은 서울에서 필요한 RDS/네트워크/SSM 메타데이터를 읽는 액션만 포함한다. Resource *로 지역 내 메타데이터를 볼 수 있으므로 단일 DB 전용 최소 정책이라고 부르지 않는다. 자원 ID를 확보하면 지원되는 액션은 더 좁힌다. IAM 적용은 하지 않았다. 콘솔 탐색에 필요한 추가 조회와 조직 SCP·permissions boundary·세션 정책의 거부는 별도 확인이 필요하다.

- RDS: 인스턴스/스냅샷/자동 백업, 서브넷 그룹, 파라미터/옵션 그룹, 엔진 버전과 주문 가능한 인스턴스 조합, 태그/이벤트.
- EC2: VPC·서브넷·라우트·SG·NACL·VPC endpoint.
- SSM: 기존 검증용 관리 노드 존재 여부. 운영 서버를 검증 중계기로 쓰지 않는다.
- 암호화 확인 후 특정 키의 `kms:DescribeKey`, 필요 시 담당자가 키 정책을 확인한다. 무제한 KMS 권한은 조회 초안에 넣지 않는다.

### 2. 대상 확정 후 복원 실행 권한

전용 역할의 권한은 아래 자원으로 제한한다. 계정번호·스냅샷·네트워크가 아직 없어 실행 정책을 완성/검증했다고 보고하지 않는다.

| 작업 | 필요한 권한과 범위 |
|---|---|
| 스냅샷 복원 | `rds:RestoreDBInstanceFromDBSnapshot`: 선택한 snapshot ARN, 신규 대상 `db:leaders-p00-restore-*`, 선택한 pg/og/subgrp ARN. 대상만 허용해서는 관련 필수 자원 권한이 빠질 수 있음 |
| PITR를 선택할 경우 | `rds:RestoreDBInstanceToPointInTime`: 승인된 소스와 신규 대상·관련 그룹. 소스의 Modify/Delete 권한과 구분 |
| 태그 | `rds:AddTagsToResource`: 새 검증 자원만. Project=P00, Purpose=restore-rehearsal, Owner, ExpiresAt 지정 |
| 복원본 변경/정리 | `rds:ModifyDBInstance`, `rds:DeleteDBInstance`: 새 대상 ARN만. 원본 rename/modify/delete 금지. 최종 스냅샷 보관 여부까지 정리 계획에 명시 |
| KMS | 암호화 키의 `kms:DescribeKey`, `kms:CreateGrant` 및 키 정책 허용 확인. RDS 경유 조건으로 제한. 스냅샷 복사/재암호화가 필요하면 Decrypt/Encrypt/ReEncrypt/GenerateDataKey 등의 추가 권한을 해당 작업에 맞춰 별도 검토 |
| 그룹/네트워크 준비 | 전용 DB 파라미터·서브넷/옵션 그룹 생성·수정·삭제, EC2 VPC/서브넷/라우트/SG/endpoint 생성 권한은 인프라 담당자에게 분리. 기존 운영 그룹을 수정하지 않음 |
| 접속 | 전용 SSM 노드/세션 문서에 StartSession, 자기 세션 Terminate/Resume 등. 신규 EC2가 필요하면 노드 역할과 제한된 PassRole 별도 준비 |

Enhanced Monitoring 등 역할을 전달하는 기능을 쓸 때만 해당 역할 ARN의 `iam:PassRole`을 검토한다. 서비스 연결 역할이 없는 계정은 `iam:CreateServiceLinkedRole`을 서비스 제한 조건으로 별도 준비한다. 콘솔의 포괄 관리자 권한이나 `rds:*`는 요청하지 않는다. 액션·자원·의존 권한은 [AWS RDS 권한 표](https://docs.aws.amazon.com/service-authorization/latest/reference/list_rds.html), KMS는 [공식 키 권한 문서](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/Overview.Encryption.Keys.html)를 기준으로 확정한다.

## 비용: 현재는 용량별 예시

AWS 공개 서울 가격표 publicationDate **2026-10-26T21:47:16Z**를 직접 조회했다. 예약 용량 SKU를 제외하고 MySQL Single-AZ On-Demand InstanceUsage SKU를 선택했다. [공식 지역 가격 JSON](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonRDS/current/ap-northeast-2/index.json), [요금 설명](https://aws.amazon.com/rds/mysql/pricing/).

| 항목 | 확인한 단가(USD, 세전) |
|---|---:|
| db.t4g.small, 2vCPU/2GiB | 0.051/시간 |
| db.t4g.medium, 2vCPU/4GiB | 0.102/시간 |
| Single-AZ gp3 | 0.131/GB-month |
| 초과 백업 저장량 | 0.095/GB-month |
| t4g 추가 CPU credit | 0.075/vCPU-hour |

계산: `인스턴스 단가 × 시간 + 할당 용량 × 0.131 × 시간 / 730`. 730시간은 비교용 월 환산 가정이다. 실제 청구 시간·월별 일수 등에 따라 차이 난다.

| small + gp3 가정 | 4시간 | 24시간 |
|---|---:|---:|
| 20GiB | $0.22 | $1.31 |
| 100GiB | $0.28 | $1.65 |
| 500GiB | $0.56 | $3.38 |

medium은 위 예시에4시간 $0.204, 24시간 $1.224를 추가한다. **전체 견적/상한이 아니다.** EC2 검증 노드, SSM용 interface endpoint, 데이터 전송, 추가 IOPS/throughput, CPU credit, KMS/로그/백업, 세금은 별도다. VPN/NAT 신규 구성은 이 예시에 없다. 원본 용량을 모르므로20GiB로 복원된다고 가정할 수 없다. 스냅샷 복원은 할당 스토리지를 줄일 수 없고, 클래스/IOPS 호환성도 확인해야 한다. [복원 제약](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/USER_RestoreFromSnapshot.html).

추천 운영안은 가능한 기존 격리 접속 경로를 이용하고, 1회4시간 작업 창·늦어도 생성24시간 내 검증본 정리를 목표로 잡는 것이다. 담당자·기한·모든 부대비용을 채운 뒤 총액과 생성 결정을 확정한다. ExpiresAt 태그만으로 자동 삭제되지 않으며 자동화도 아직 만들지 않았다. 중지는 저장소 과금을 없애지 않고7일 후 자동 재시작하므로 정리 완료로 계산하지 않는다. [RDS 중지 요금/재시작](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/USER_StopInstance.html).

## 격리 설정안 — 실제 자원 존재 여부는 미확인

| 항목 | 실행 전 고정할 조건 |
|---|---|
| 식별/리전 | 새 `leaders-p00-restore-YYYYMMDD-01`, 서울. 기존 이름·DNS·앱 env를 변경하지 않음 |
| 백업 | 같은 계정/리전의 available 스냅샷1개로 시작. 식별자/시각/엔진/용량/암호화 확인 후 선택. PITR는 별도 목표시각과 당시 허용 구간 필요 |
| 네트워크 | 운영과 연결되지 않는 전용 검증 VPC 우선. 서로 다른2개 AZ의 private subnet으로 명시적 DB subnet group. PubliclyAccessible=false |
| SG/라우트 | DB3306 인바운드는 전용 검증 노드SG만. 운영 앱SG·전체 CIDR·0.0.0.0/0·::/0 금지. 운영 VPC peering/TGW/VPN 경로 없음, SG egress는 필요 범위만. NACL 반환 경로도 점검 |
| 접속 | 전용 노드에서 TLS 검증으로 복원 endpoint 접속. SSM 사용 시 필요한 관리 endpoint443만 허용하고 임의 인터넷/NAT 통신은 열지 않음. 노드 권한에 운영 비밀 접근 없음 |
| 엔진/스토리지 | 스냅샷의 실제 엔진 버전과 지원 클래스 확인. Single-AZ 후보, 스토리지 최소 원본 할당량. 엔진 자동 업그레이드 여부를 확인하고 임의 버전 변경 안 함 |
| 파라미터/옵션 | 기본값 상속에 의존하지 않고 검증 전용 그룹 명시. 원본과 차이를 기록하되 event_scheduler=OFF 등 자동 작업 차단을 복원 전 설정. 관련 옵션/연동도 조사 |
| 암호화/계정 | 기존 암호화 키가 사용 가능한지 확인. 미암호화 백업이면 암호화 사본 생성 계획 별도 검토. 앱 연결 전 복원본 계정/비밀만 분리하고 운영 비밀은 수정하지 않음 |
| 애플리케이션 | 첫 시험은 DB 복구 읽기 검증만. 운영/개발 API·worker·S3·Supabase 연동을 연결하지 않음. D의 로컬 호스트 고정 API 격리를 RDS용으로 바로 재사용하지 않음 |
| 자료/보관 | 실제 고객 자료가 복원되므로 로컬 합성 DB로 가져오지 않음. 행 원문 대신 집계/검증 결과만 증거로 남김. 검증본 자동 백업/최종 스냅샷 보관 정책과 삭제 담당자를 사전 지정 |

[네트워크 요건](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/USER_VPC.WorkingWithRDSInstanceinaVPC.html), [복원 API 설정](https://docs.aws.amazon.com/AmazonRDS/latest/APIReference/API_RestoreDBInstanceFromDBSnapshot.html), [SSM private endpoint](https://docs.aws.amazon.com/systems-manager/latest/userguide/session-manager-getting-started-privatelink.html).

## 실행 순서와 E 완료 조건

1. 콘솔 접근 또는 조회 역할 확보. 스냅샷·소스 용량/버전·KMS·검증 네트워크/접속 경로를 기록한다. 자동 백업은 보존1일이므로 예전 복원시각이 계속 가능하다고 가정하지 않는다.
2. 실제 스냅샷/대상/클래스/스토리지/SG/그룹/정리 담당·기한으로 복원 요청 내용을 완성하고 부대비용 포함 견적을 제시한다. 이번 요청은 준비이므로 생성하지 않는다.
3. 실행 요청을 받은 후 격리 설정을 먼저 검증하고 새로운 RDS에 복원한다. 원본 수정/재시작/새 스냅샷 생성은 하지 않는다. 스냅샷 복원 성공만으로 PITR 성공을 주장하지 않는다.
4. 요청 시작·available·첫 TLS 인증·핵심 테이블/참조/migration 검증 완료 시각을 각각 기록한다. available 이후 lazy loading을 고려해 사용 가능한 상태까지의 시간을 구분한다. RPO는 선택 복구시점과 기준시점의 차이로 기록하며 실제 업무 데이터 손실 검증과 구분한다. [PITR 동작](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/USER_PIT.html).
5. 복원 endpoint가 원본과 다른지 제어 API에서 확인한 뒤 복원본만 조회한다. 기존 기준선과 스냅샷 시점 차이를 고려한다. 로컬 신규 migration157개가 운영 백업에도 있다고 가정하지 않는다. 복구 증명 전 migration을 자동 적용하지 않는다.
6. 검증본과 부대자원/백업의 승인된 정리까지 확인하고 비용·RTO/RPO 증거를 첨부해야 E 완료다. 현재는 조회 권한 및 대상정보 미확정으로 E 진행 유지. P01 읽기 전용 검토는 독립적으로 진행 가능하다.

## 2026-10-28 후속 콘솔 확인

사용자 텍스트로 db.t3.large, 첨부 화면으로 현재 gp2 20GiB·암호화 활성화·KMS 표시 aws/rds·스토리지 자동 조정 활성화(최대1000GiB)를 확인했다. 앞의10/27 미확인 상태를 보완한다. 스냅샷의 실제 속성은 별도 확인이 필요하다. 기존 t4g/gp3 비용표는 가정 예시이며 이 운영 사양의 견적이 아니다. 다음은 스냅샷 이름/시각/상태 확인이다.

후속 시스템 스냅샷 목록 화면에서2개를 확인했다. 최신 후보는 `rds:leaders-prd-db-2026-10-27-20-33`, 생성10/28 05:33 KST, 엔진8.4.8,20GiB, 진행 완료다. 상세 암호화/키/상태를 다음 단계에서 확인한다. 실제 복원은 아직 실행하지 않았다. 이전 보고3개와 현재 시스템 탭2개는 관찰 시점/범위가 달라 삭제로 단정하지 않는다.

### 2026-10-28 스냅샷 상세 확인

- 사용자 상세 화면: 최신 후보는 automated / 사용 가능, mysql8.4.8, gp2 20GiB, 전체 스냅샷 크기3.75GiB, KMS 키 ID 표시. KMS 사용 권한과 복원 성공은 아직 미검증.
- 생성05:33 KST, 생성 완료 이벤트05:35 KST. 보존1일. 원본 VPC와 옵션 그룹은 증거 JSON에 기록했으며 검증용 네트워크로 승인하거나 재사용한 것은 아님.
- 3.75GiB는 화면의 스냅샷 크기이며 복원 DB 할당량을 그 크기로 줄일 수 있다는 의미가 아님. 다음은 작업 메뉴에서 복원 설정 진입 경로 확인. 유료 생성/운영 변경 없음.

10/28 VPC 목록 후속 확인: 사용자 화면에는 운영 기본 VPC1개(172.31.0.0/16)만 표시된다. 별도 검증망은 현재 조회 범위에서 확인되지 않았다. 전용 VPC 생성 설정 검토가 다음 단계이며 실제 자원 생성은 미실행이다.

### 2026-10-28 검증 VPC 생성 확인

- 사용자 성공 화면: leaders-p00-validation-vpc / vpc-0b2b454fd41fb3067, Available, IPv4 10.240.0.0/16, 기본 VPC 아님. 사용자가 콘솔에서 신규 검증 자원을 생성했다. 이전 “클라우드 생성 없음” 기록은 해당 조사 시점 기록이다.
- DNS 확인 활성화, DNS 호스트 이름 비활성화. 리소스 맵상 서브넷0·라우팅 테이블1·네트워크 연결0. 라우트/SG/NACL 전체 격리 검증은 아직 완료하지 않음. DNS hostname은 향후 private DNS/관리 endpoint 구성 전에 점검·설정 필요.
- 다음: 새 VPC 안에 ap-northeast-2a / 10.240.1.0/24 및 ap-northeast-2b / 10.240.2.0/24 서브넷 설정 준비. 이후 DB 서브넷 그룹·전용 SG·관리 접속 경로 확인. 운영 VPC 변경·RDS 생성/복원은 미실행.

### 2026-10-28 검증 서브넷2개 생성 확인

- 사용자 성공 배너/목록: leaders-p00-private-a = subnet-07b650fa1a9330ba4, ap-northeast-2a,10.240.1.0/24; leaders-p00-private-b = subnet-0be0c9ed4fdedeb4c, ap-northeast-2b,10.240.2.0/24. 둘 다 Available, 검증 VPC vpc-0b2b454fd41fb3067 소속.
- 생성 완료는 확인했으나 라우트 및 퍼블릭 IP 자동 할당 상태는 아직 미확인이다. 목록의 퍼블릭 액세스 차단 “끄기”를 인터넷 연결 여부나 자동 IP 할당 상태로 해석하지 않는다.
- 다음: private-a의 연결 라우팅 테이블/라우트 확인 후 private-b도 확인. 운영 자원 변경·RDS 복원 없음.

### 2026-10-28 두 서브넷 라우팅 확인

- 사용자 a/b 확인 보고 및 첨부2개 화면: 같은 rtb-03332bbd152ae541e, 각 경로 목록1개로 10.240.0.0/16 → local만 표시. 화면에는 서브넷 제목이 잘려 있어 a/b 대응은 사용자 보고와 함께 판단한다. 해당 테이블에 인터넷/운영 VPC로 향하는 경로 없음.
- 앞선 조회 오류/검색 실패 이후 경로 조회 성공. 사용자는 라우팅 테이블 생성 완료라고 표현했으나 확인된 ID는 기존 VPC 생성 화면의 ID와 동일하므로 신규 별도 테이블 생성 여부는 단정하지 않는다.
- 라우팅 확인을 전체 격리 완료로 확대하지 않음. private-a 자동 IP 할당, SG/NACL, DNS hostname 및 관리 접속 경로는 별도 확인 필요. 다음: RDS 검증용 DB 서브넷 그룹 설정. RDS 복원 미실행.

### 2026-10-28 DB 서브넷 그룹 생성 확인

- 사용자 성공 배너/목록: leaders-p00-validation-subnets 생성 완료, 설명 Private subnets for P00 restore validation, VPC vpc-0b2b454fd41fb3067, 상태 완료. 사용자 콘솔에서 생성한 검증 자원이다.
- 목록에는 포함된 서브넷 ID가 보이지 않으므로 지정한2개가 포함됐는지는 상세 조회로 확인한다. 다음은 그룹 이름을 눌러 서브넷 목록 확인, 이후 전용 보안 그룹 설정. 운영 기본 그룹 변경·RDS 복원은 미실행.

### 2026-10-28 재입력한 복원 폼 연결 설정 확인

- 사용자 캡처: IPv4, 검증 VPC leaders-p00-validation-vpc(vpc-0b2b454fd41fb3067), DB 서브넷 그룹 leaders-p00-validation-subnets(2서브넷/2AZ), 퍼블릭 액세스 아니요, leaders-p00-restore-db-sg만 선택. 기본 SG 선택 없음. 가용 영역 기본 설정 없음, CA rds-ca-rsa2048-g1.
- 보안 그룹 생성 완료는 사용자 보고와 폼 선택 가능 상태로 확인했으며 SG ID 및 생성 후 실제 규칙 재조회는 아직 미확인. 이전 생성 폼에서는 인바운드/아웃바운드 모두0이었다.
- 폼 재개 후 위쪽 이름/단일 AZ/클래스 재확인은 대기. 다음은 페이지 하단 추가 구성의 DB 파라미터/옵션·백업·유지관리 설정 확인. 관리 접속 경로와 총비용 확정도 남아 있으며 최종 복원은 미실행.

### 2026-10-28 event_scheduler OFF 저장 확인

- 직전 검증 그룹 편집 안내에 이어 사용자 결과 행 캡처에서 event_scheduler=OFF, Dynamic, 소스 Modified 확인. 해당 캡처에는 그룹 제목이 없으므로 leaders-p00-restore-mysql84 연결은 직전 대화 문맥에 근거한다.
- 다음: 복원 폼의 DB 파라미터 그룹으로 leaders-p00-restore-mysql84를 선택하고 화면 확인. 파라미터 저장은 확인했지만 아직 DB에 적용됐다는 의미는 아니다. 관리 접속 경로·총비용·최종 폼 검증 및 실제 복원은 대기.

### 2026-10-28 검증 파라미터 그룹 선택 및 접속 준비 간소화

- 사용자 복원 폼 캡처: leaders-p00-restore-mysql84 선택 확인, 옵션 default:mysql-8-4, 백업 보존1일. 실제 복원/파라미터 적용은 아직 미실행. 마이너 자동 업그레이드/위쪽 이름·배포 설정은 이번 캡처에 없음.
- 사용자 속도 개선 요청에 따라 항목별 캡처 대신 명령 기반 일괄 조회를 우선한다. 전용 EC2/SSM endpoint 구성 전에 CloudShell VPC 환경의 사용 가능성·권한·MySQL 클라이언트를 확인하는 방안으로 전환한다. 일반 CloudShell은 검증 VPC 내부가 아니므로 DB 연결에는 별도 VPC 환경과 SG 규칙이 필요하다.
- AWS 공식 문서 확인: https://docs.aws.amazon.com/cloudshell/latest/userguide/creating-vpc-environment.html 및 https://docs.aws.amazon.com/cloudshell/latest/userguide/aws-cloudshell-vpc-permissions-1.html . CloudShell 자체 추가 요금 없음(https://aws.amazon.com/cloudshell/pricing/), RDS 등 사용 자원 과금은 별도. 계정에서 VPC 환경 생성 가능/클라이언트 존재는 아직 미검증이며 인터넷 없는 환경의 도구 준비도 검증해야 한다.
- 다음: 일반 CloudShell에서 검증 SG ID와 클라이언트 존재 여부만 읽기 조회. 운영 DB 접속/변경 없음.

### 2026-10-28 별도 RDS 복원 생성 시작 확인

- 사용자가 생성 진행 의사를 명시하고 콘솔에서 복원을 실행했다. 첨부 목록에서 leaders-p00-restore-20261028-01, 상태 생성 중, 엔진 MySQL Community, 클래스 db.t4g.small, 검증 VPC vpc-0b2b454fd41fb3067 확인.
- 이제 신규 RDS 생성 요청은 실제 실행된 상태다. 이전 “복원 미실행”은 각 기록 시점 기준이다. 정확한 요청 시각은 캡처에 없어 RTO 시작 시각을 추정하지 않는다.
- available·실제 적용 설정·인증 접속·데이터/migration 검증·정리 및 비용 확인은 미완료. P00.4-E는 진행 유지. 운영 DB SQL 접속/변경 작업은 수행하지 않음.
- 다음: 사용자 콘솔에서 새 검증 DB가 사용 가능 상태인지 확인하면서 CloudShell 관리 접속 준비를 진행한다. 복원 요청을 중복 실행하지 않는다.
