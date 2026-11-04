import {it,expect} from 'vitest';
import {rebasePhraseSibling,rebaseRulesAfterDisplay} from './phrase-rules';
it('조건 저장 뒤 다른 탭의 미저장 값을 유지하고 같은 기본 문구만 동기화한다',()=>{const raw={expectedVersionNumber:4,name:'미저장 이름',customerText:'점심'},before={name:'원본',customerText:'점심'},after={...before,customerText:'중식',phraseRules:{schemaVersion:1}};expect(rebasePhraseSibling(raw,4,5,before,after)).toEqual({...raw,expectedVersionNumber:5,customerText:'중식'});expect(rebasePhraseSibling({...raw,customerText:'미저장 고객 문구'},4,5,before,after)).toMatchObject({customerText:'미저장 고객 문구'});});
it('구성·개별값이나 기준 버전이 다르면 재기준화하지 않는다',()=>{expect(rebasePhraseSibling({expectedVersionNumber:3},4,5,{name:'a'},{name:'a'})).toBeNull();expect(rebasePhraseSibling({expectedVersionNumber:4},4,5,{name:'a'},{name:'b'})).toBeNull();});

it('표시 전용 저장 후 미저장 조건을 보존하고 내부값 변경이면 충돌을 유지한다',()=>{const raw={version:5,rules:{edited:'미저장 조건'}};expect(rebaseRulesAfterDisplay(raw,5,6,{name:'a',customerDisplay:{old:true}},{name:'a',customerDisplay:{next:true}})).toEqual({...raw,version:6});expect(rebaseRulesAfterDisplay(raw,5,6,{name:'a'},{name:'b'})).toBeNull();});
