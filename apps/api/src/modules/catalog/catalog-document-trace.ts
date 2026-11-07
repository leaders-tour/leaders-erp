import type {Prisma} from '@prisma/client';
import {z} from 'zod';
import type {CatalogResolvedActor} from './catalog-command.types';
import {CatalogPinnedService} from './catalog-pinned.service';
import {CatalogUseService} from './catalog-use.service';
import {DomainError} from '../../lib/errors';

const schema=z.object({
 schemaVersion:z.literal(1),
 source:z.object({kind:z.enum(['REGION','PLACE','ROUTE','ELEMENT','BLOCK','JOURNEY']),entityId:z.string().min(1),version:z.number().int().positive()}).strict(),
 use:z.object({id:z.string().min(1),revision:z.number().int().positive()}).strict().optional(),
}).strict();

export function parseCatalogDocumentTrace(snapshot:unknown){
 if(!snapshot||typeof snapshot!=='object'||!Object.hasOwn(snapshot,'catalogTrace'))return null;
 return schema.safeParse((snapshot as Record<string,unknown>).catalogTrace);
}

export async function resolveCatalogDocumentTrace(
 db:Prisma.TransactionClient, trace:z.infer<typeof schema>, actor:CatalogResolvedActor, reader=db,
){
 type Tree=Awaited<ReturnType<CatalogPinnedService['resolve']>>;
 if(!trace.use)return {tree:await new CatalogPinnedService(reader).resolve(trace.source.kind,trace.source.entityId,trace.source.version),context:undefined};
 const use=await new CatalogUseService(db).get(trace.use.id,trace.use.revision,actor);
 if(use.sourceKind!==trace.source.kind||use.sourceEntityId!==trace.source.entityId||use.revision.baseVersionNumber!==trace.source.version){
  throw new DomainError('INTEGRITY_ERROR','문서의 원본·사용본 연결이 일치하지 않습니다.');
 }
 const {tree,input}=use.revision.snapshot as unknown as {tree:Tree;input:Record<string,unknown>};
 return {tree,context:input};
}
