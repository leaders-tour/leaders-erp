import type{Prisma}from'@prisma/client';import{z}from'zod';
import{DomainError}from'../../lib/errors';import{CatalogService}from'./catalog.service';import{CatalogVersionService}from'./catalog-version.service';import{CatalogMigrationService}from'./catalog-migration.service';import{hash,canonical}from'./catalog-version.service';
const schema=z.object({kind:z.enum(['REGION','PLACE','ROUTE','ELEMENT','BLOCK','JOURNEY']),values:z.record(z.unknown()),reason:z.string().min(1).max(500)}).strict();
export async function createCatalogSource(tx:Prisma.TransactionClient,payload:Record<string,unknown>){
 const parsed=schema.safeParse(payload);if(!parsed.success)throw new DomainError('VALIDATION_FAILED','신규 원본 입력이 올바르지 않습니다.');
 const data=parsed.data;if(['PLACE','REGION'].includes(data.kind))throw new DomainError('VALIDATION_FAILED','장소·지역은 출처/분류를 보존하는 PLACE_SAVE/REGION_SAVE 명령으로 등록해주세요.');if(['id','status','lifecycleStatus','version'].some(key=>key in data.values))throw new DomainError('VALIDATION_FAILED','신규 원본의 ID·상태·승인은 서버에서 초기화합니다.');
 const native=new CatalogService(tx);let row;
 switch(data.kind){case'REGION':row=await native.createRegion(data.values as never);break;case'PLACE':row=await native.createPlace(data.values as never);break;case'ROUTE':row=await native.createRoute(data.values as never);break;case'ELEMENT':row=await native.createElement(data.values as never);break;case'BLOCK':row=await native.createBlock(data.values as never);break;case'JOURNEY':row=await native.createJourney(data.values as never);break;}
 const source=await new CatalogVersionService(tx).capture({kind:data.kind,entityId:row.id,expectedVersionNumber:null,reason:data.reason});
 const migration=new CatalogMigrationService(tx),raw=await migration.raw(data.kind,row.id);
 const converted=await migration.migrate({kind:data.kind,entityId:row.id,expectedVersionNumber:source!.currentVersionNumber,expectedNativeHash:hash(canonical(raw)),reason:'신규 원본 참조 고정'});
 if(converted.record.status!=='MIGRATED')throw new DomainError('VALIDATION_FAILED','참조한 원본을 먼저 이관하거나 검토해주세요.');return converted.source;
}
