import {describe, expect, it} from 'vitest';
import {nextPlaceDraftValues} from './place-editor-draft';
import type {WorkspaceSource} from './place-workspace';
const source: WorkspaceSource = {id:'previous',entityId:'previous',kind:'PLACE',version:7,revision:7,usageStatus:'ACTIVE',content:{name:'Previous pickup',displayName:'Customer text',internalNote:'Private point note',latitude:0,longitude:0,country:'Mongolia',placeType:'MEETING',parentPlaceId:'new-parent',placeRegions:[{regionId:'region'}],accommodationId:'hotel',lodgingRole:'PICKUP',countryOrigin:'PARENT',countryParent:{id:'old-parent',version:2},accommodationParent:{id:'old-parent',version:2},classification:{mode:'PARENT',parentId:'old-parent',parentVersion:2},coordinateProvenance:{origin:'VISIT',sourceId:'private-event',note:'Previous GPS'}}};
describe('next place registration',()=>{
    it('retains reusable connections while clearing the previous point and customer text',()=>{
        const before=JSON.stringify(source),values=nextPlaceDraftValues(source);
        expect(values).toMatchObject({name:'',displayName:null,internalNote:null,latitude:null,longitude:null,country:'Mongolia',parentPlaceId:'new-parent',regionIds:['region'],accommodationId:'hotel',lodgingRole:'PICKUP',coordinateProvenance:{origin:'UNKNOWN',sourceId:null,note:null}});
        expect(JSON.stringify(source)).toBe(before);
    });
    it('does not claim another child’s historical parent adoption for the new identity',()=>{
        expect(nextPlaceDraftValues(source)).toMatchObject({countryOrigin:'DIRECT',countryParent:null,accommodationParent:null,classification:{mode:'EXCEPTION',parentId:null,parentVersion:null}});
        expect(nextPlaceDraftValues({...source,content:{...source.content,parentPlaceId:null}}).classification.mode).toBe('DIRECT');
    });
});
