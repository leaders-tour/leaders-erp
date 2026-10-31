import {describe,it,expect} from 'vitest';import {catalogSetDefinitionSchema,catalogSetDefinitionDraftSchema,newCatalogSetDefinition} from './catalog-set';
describe('element set metadata',()=>{
 it('defaults to inherited participants and a deferred region',()=>expect(catalogSetDefinitionSchema.safeParse(newCatalogSetDefinition()).success).toBe(true));
 it('allows an unfinished local draft but requires a region to save fixed metadata',()=>{const draft={...newCatalogSetDefinition(),regionMode:'FIXED'};expect(catalogSetDefinitionDraftSchema.safeParse(draft).success).toBe(true);expect(catalogSetDefinitionSchema.safeParse(draft).success).toBe(false);expect(catalogSetDefinitionSchema.safeParse({...draft,regionId:'registered-region'}).success).toBe(true);});
 it('does not accept actual travelers or a hidden region on deferred metadata',()=>{expect(catalogSetDefinitionSchema.safeParse({...newCatalogSetDefinition(),participantIds:['actual-person']}).success).toBe(false);expect(catalogSetDefinitionSchema.safeParse({...newCatalogSetDefinition(),regionId:'hidden'}).success).toBe(false);});
});
