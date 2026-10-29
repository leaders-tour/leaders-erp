import { useEffect, useState } from 'react';
import { z } from 'zod';
const short=z.string().max(191),clock=z.union([z.literal(''),z.string().datetime({offset:true})]);
export const telemetryFiltersSchema=z.object({projectId:short.default(''),from:clock.default(''),to:clock.default(''),placeId:short.default(''),regionId:short.default(''),status:z.enum(['','UNJUDGED','REVIEW','CONFIRMED','MANUAL','UNLINKED','HOLD']).default('')});
export type TelemetryFilters=z.infer<typeof telemetryFiltersSchema>;
const stateSchema=z.object({version:z.literal(1),tab:z.enum(['visits','segments','routes','import','policy']),filters:telemetryFiltersSchema,draftFilters:telemetryFiltersSchema.extend({from:z.string().max(64),to:z.string().max(64)}),zone:z.enum(['Asia/Ulaanbaatar','Asia/Seoul','UTC']),selected:z.array(short).max(100),mapIds:z.array(short).max(500),detailId:short,policyVersion:z.string().max(12).regex(/^\d*$/),scroll:z.number().finite().min(0).max(1000000)});
export type TelemetryViewState=z.infer<typeof stateSchema>;
export function defaultTelemetryView():TelemetryViewState{return {version:1,tab:'visits',filters:telemetryFiltersSchema.parse({}),draftFilters:telemetryFiltersSchema.parse({}),zone:'Asia/Ulaanbaatar',selected:[],mapIds:[],detailId:'',policyVersion:'',scroll:0};}
export function telemetryViewKey(employeeId:string,scope='source'){return `catalog.telemetry.v1:${encodeURIComponent(employeeId)}:${encodeURIComponent(scope)}`;}
export function decodeTelemetryView(raw:string|null):TelemetryViewState{try{const parsed=stateSchema.safeParse(JSON.parse(raw??'null'));if(parsed.success){filterTelemetryRequest(parsed.data.filters);return parsed.data;}}catch{}return defaultTelemetryView();}
export function filterTelemetryRequest(filters:TelemetryFilters){filters=telemetryFiltersSchema.parse(filters);if(filters.from&&filters.to&&Date.parse(filters.from)>Date.parse(filters.to))throw Error('종료 시각은 시작 시각보다 빠를 수 없습니다.');return Object.fromEntries(Object.entries(filters).filter(([,value])=>value!==''));}
export function useTelemetryViewState(employeeId:string,scope='source'){
 const key=telemetryViewKey(employeeId,scope);const [state,setState]=useState<TelemetryViewState>(()=>{try{return decodeTelemetryView(sessionStorage.getItem(key));}catch{return defaultTelemetryView();}});
 useEffect(()=>{try{sessionStorage.setItem(key,JSON.stringify(state));}catch{/* Storage denial must not block editing or saving. */}},[key,state]);
 return [state,setState] as const;
}
