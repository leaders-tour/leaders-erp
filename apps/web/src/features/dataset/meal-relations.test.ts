import {it,expect} from 'vitest';
import {rebaseMealSibling} from './meal-relations';
it('관계 전용 저장 뒤 조건·표시·구성 초안을 유지하며 버전만 옮긴다',()=>{for(const key of ['version','expectedVersion','expectedVersionNumber']){const raw={[key]:4,unsaved:'미저장 문구'};expect(rebaseMealSibling(raw,4,5,{name:'a'},{name:'a',mealRelations:{links:[]}})).toEqual({...raw,[key]:5});}});
it('다른 내부값·표시·기준 버전이 바뀌면 자동 재기준화하지 않는다',()=>{expect(rebaseMealSibling({version:3},4,5,{},{mealRelations:{}})).toBeNull();expect(rebaseMealSibling({version:4},4,5,{name:'a'},{name:'b'})).toBeNull();expect(rebaseMealSibling({version:4},4,5,{customerDisplay:{old:true}},{customerDisplay:{new:true}})).toBeNull();});
it('세트 초안의 스키마 version=1을 유지하고 expectedVersionNumber만 갱신한다',()=>{expect(rebaseMealSibling({version:1,expectedVersionNumber:5,unsaved:'구성'},5,6,{customerText:'원문'},{customerText:'원문',mealRelations:{}})).toEqual({version:1,expectedVersionNumber:6,unsaved:'구성'});});
