#!/usr/bin/env bash
# Run in AWS CloudShell. Read-only AWS APIs; no database connection.
set -euo pipefail
export AWS_PAGER=""
region=ap-northeast-2
target=leaders-p00-restore-20261028-01
aws rds describe-db-instances --region "$region" --db-instance-identifier "$target" \
  --query 'DBInstances[0].{Name:DBInstanceIdentifier,Status:DBInstanceStatus,Host:Endpoint.Address,Port:Endpoint.Port,Engine:EngineVersion,Class:DBInstanceClass,StorageGiB:AllocatedStorage,StorageType:StorageType,Public:PubliclyAccessible,MultiAZ:MultiAZ,VPC:DBSubnetGroup.VpcId,SubnetGroup:DBSubnetGroup.DBSubnetGroupName,Subnets:DBSubnetGroup.Subnets[].SubnetIdentifier,Groups:VpcSecurityGroups[].VpcSecurityGroupId,Parameters:DBParameterGroups,MasterUser:MasterUsername,Created:InstanceCreateTime,AutoUpgrade:AutoMinorVersionUpgrade}' --output json
aws ec2 describe-security-groups --region "$region" \
  --filters Name=vpc-id,Values=vpc-0b2b454fd41fb3067 Name=group-name,Values=leaders-p00-restore-db-sg \
  --query 'SecurityGroups[].{ID:GroupId,Inbound:IpPermissions,Outbound:IpPermissionsEgress}' --output json
aws rds describe-db-parameters --region "$region" --db-parameter-group-name leaders-p00-restore-mysql84 \
  --query "Parameters[?ParameterName=='event_scheduler'].{Name:ParameterName,Value:ParameterValue,Source:Source}" --output json
if command -v mysql >/dev/null 2>&1; then mysql --version
elif command -v mariadb >/dev/null 2>&1; then mariadb --version
else printf '%s\n' 'MYSQL_CLIENT_MISSING'; fi
