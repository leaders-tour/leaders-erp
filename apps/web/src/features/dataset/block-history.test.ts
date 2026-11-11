import {expect,it} from 'vitest';
import {blockHistoryReducer,type BlockHistory} from './block-history';
import {newBlockDraft,addBlockElement} from './block-time';
it('시간·구성·세트 하위값을 함께 되돌리고 다시 실행한다',()=>{
 const original=addBlockElement(newBlockDraft(),'element',1,60);let h:BlockHistory={present:original,past:[],future:[]};
 const next={...original,definition:{...original.definition,dayCount:2,applications:{child:{duration:45}}}};
 h=blockHistoryReducer(h,{type:'edit',value:next});h=blockHistoryReducer(h,{type:'undo'});expect(h.present.definition).toEqual(original.definition);
 h=blockHistoryReducer(h,{type:'redo'});expect(h.present.definition).toEqual(next.definition);
 h=blockHistoryReducer(h,{type:'undo'});h=blockHistoryReducer(h,{type:'edit',value:d=>({...d,name:'new'})});expect(h.future).toHaveLength(0);
});
it('검색과 선택은 이력에서 제외하고 원본 불러오기를 되돌리지 않는다',()=>{let h:BlockHistory={present:{...newBlockDraft(),hydrated:false},past:[],future:[]};h=blockHistoryReducer(h,{type:'edit',value:{...newBlockDraft(),name:'loaded'}});expect(h.past).toHaveLength(0);h=blockHistoryReducer(h,{type:'edit',value:d=>({...d,name:'changed'})});h=blockHistoryReducer(h,{type:'edit',value:d=>({...d,search:'query'})});expect(h.past).toHaveLength(1);h=blockHistoryReducer(h,{type:'undo'});expect(h.present.name).toBe('loaded');expect(h.present.search).toBe('query');});
it('구성 제외를 취소하면 배치·실행 ID와 개별값을 복원한다',()=>{const original=addBlockElement(newBlockDraft(),'element',1,480);let h:BlockHistory={present:original,past:[],future:[]};h=blockHistoryReducer(h,{type:'edit',value:{...original,items:[],definition:{...original.definition,events:[]},selected:null}});h=blockHistoryReducer(h,{type:'undo'});expect(h.present).toEqual({...original,checked:[]});});
