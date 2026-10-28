#!/usr/bin/env bash
# Run from STANDARD CloudShell after deleting p00-restore-check VPC environment.
# Exact allowlist only. Stops on errors; do not broaden deletion targets.
set -euo pipefail
export AWS_DEFAULT_REGION=ap-northeast-2 AWS_PAGER=""
DB=leaders-p00-restore-20261028-01
VPC=vpc-0b2b454fd41fb3067
DBSG=sg-0e34644c29df5bda1
CLIENTSG=sg-036dfdf6e2eb40293
[ "$(aws sts get-caller-identity --query Account --output text)" = 149901572191 ]
[ "$(aws ec2 describe-vpcs --vpc-ids "$VPC" --query 'Vpcs[0].CidrBlock' --output text)" = 10.240.0.0/16 ]
[ "$(aws rds describe-db-instances --db-instance-identifier "$DB" --query 'DBInstances[0].DBSubnetGroup.VpcId' --output text)" = "$VPC" ]
for SG in "$DBSG" "$CLIENTSG"; do
  [ "$(aws ec2 describe-security-groups --group-ids "$SG" --query 'SecurityGroups[0].VpcId' --output text)" = "$VPC" ]
done
for SUBNET in subnet-07b650fa1a9330ba4 subnet-0be0c9ed4fdedeb4c; do
  [ "$(aws ec2 describe-subnets --subnet-ids "$SUBNET" --query 'Subnets[0].VpcId' --output text)" = "$VPC" ]
done
[ "$(aws rds describe-db-snapshots --db-instance-identifier "$DB" --snapshot-type manual --query 'length(DBSnapshots)' --output text)" = 0 ]
printf '%s\n' 'Deleting temporary restore DB only; waiting for AWS completion...'
aws rds delete-db-instance --db-instance-identifier "$DB" --skip-final-snapshot --delete-automated-backups --query 'DBInstance.DBInstanceStatus' --output text
aws rds wait db-instance-deleted --db-instance-identifier "$DB"
# Confirm no retained automated backups belong to the temporary DB.
[ "$(aws rds describe-db-instance-automated-backups --query "length(DBInstanceAutomatedBackups[?DBInstanceIdentifier=='$DB'])" --output text)" = 0 ]
# CloudShell and RDS must release their ENIs; never force-detach or delete ENIs.
for ATTEMPT in $(seq 1 30); do
  ENIS=$(aws ec2 describe-network-interfaces --filters Name=vpc-id,Values="$VPC" --query 'length(NetworkInterfaces)' --output text)
  [ "$ENIS" = 0 ] && break
  printf 'Waiting for temporary VPC interfaces: %s\n' "$ENIS"
  sleep 10
done
[ "$ENIS" = 0 ] || { echo 'STOP: VPC interfaces remain. Send this output; do not force-delete them.'; exit 1; }
aws rds delete-db-subnet-group --db-subnet-group-name leaders-p00-validation-subnets
aws rds delete-db-parameter-group --db-parameter-group-name leaders-p00-restore-mysql84
aws ec2 revoke-security-group-ingress --group-id "$DBSG" --security-group-rule-ids sgr-0a926962c3ab5076b
aws ec2 revoke-security-group-egress --group-id "$CLIENTSG" --security-group-rule-ids sgr-0ab2d50cb7a430c57
aws ec2 delete-security-group --group-id "$CLIENTSG"
aws ec2 delete-security-group --group-id "$DBSG"
aws ec2 delete-subnet --subnet-id subnet-07b650fa1a9330ba4
aws ec2 delete-subnet --subnet-id subnet-0be0c9ed4fdedeb4c
aws ec2 delete-vpc --vpc-id "$VPC"
echo 'CLEANUP_COMPLETE: temporary DB, backups, groups, subnets and VPC deleted.'
