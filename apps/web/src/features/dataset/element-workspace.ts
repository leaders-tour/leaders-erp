import { gql, useQuery } from '@apollo/client';
import { catalogElementDefinitionSchema, type CatalogElementDefinition } from '@tour/validation';
export interface ElementWorkspaceRow {
  temporary?:{status:string;requesterEmployeeId:string}|null;
  id: string; code: string; composition: string; name: string; currentVersionNumber: number | null; revision: number | null;
  usageStatus: string; draftCompleteness: string; classification: string; suggestedType: string | null; editable: boolean;
  content: { name: string; kind?: string; customerText?: string | null; defaultPlaceId?: string | null; elementDefinition?: CatalogElementDefinition;referenceManifest?:Array<{fieldPath:string;referenceEntityId:string;referenceVersionNumber:number}> };
}
export const ELEMENT_WORKSPACE = gql`query CatalogElementWorkspace{catalogElementWorkspace}`;
export function useElementWorkspace() { return useQuery<{ catalogElementWorkspace: ElementWorkspaceRow[] }>(ELEMENT_WORKSPACE, { fetchPolicy: 'network-only' }); }
export function elementDefinition(row: ElementWorkspaceRow | null) { const parsed = catalogElementDefinitionSchema.safeParse(row?.content.elementDefinition); return parsed.success ? parsed.data : null; }
