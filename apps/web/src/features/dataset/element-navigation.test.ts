import {it,expect} from 'vitest';
import {childElementPath,parentElementPath,elementTrail,elementPlaceReturn,validElementPlaceReturn} from './element-navigation';
const query=(path:string)=>new URLSearchParams(path.split('?')[1]);
it('returns C to B to A and then list, including a new parent draft',()=>{
 const b=childElementPath('B','new-set',new URLSearchParams()),c=childElementPath('C','B',query(b));
 expect(elementTrail(query(c))).toEqual(['new-set','B']);expect(parentElementPath(query(c))).toBe(b);expect(parentElementPath(query(b))).toBe('/dataset/elements/new-set');expect(parentElementPath(new URLSearchParams())).toBe('/dataset/elements');
});
it('preserves canonical ancestry across place registration without accepting external routes',()=>{
 const route=elementPlaceReturn('C',query(childElementPath('C','B',new URLSearchParams({returnSet:'A'}))));
 expect(validElementPlaceReturn(route,'C')).toBe(true);expect(elementTrail(query(route))).toEqual(['A','B']);
 for(const bad of ['https://evil.test'+route,route+'&editor=other',route+'&redirect=https://evil.test','/dataset/elements?editor=other'])expect(validElementPlaceReturn(bad,'C')).toBe(false);
});
it('bounds invalid and oversized trails, retaining legacy returnSet support',()=>{
 expect(elementTrail(new URLSearchParams({returnSet:'A'}))).toEqual(['A']);for(const value of ['oops',JSON.stringify(['https://evil.test']),JSON.stringify(Array(21).fill('A'))])expect(elementTrail(new URLSearchParams({returnTrail:value}))).toEqual([]);
 expect(()=>childElementPath('C','B',new URLSearchParams({returnTrail:JSON.stringify(Array(20).fill('A'))}))).toThrow();
});

it('preserves a bounded block return across nested elements and place round trips',()=>{const p=new URLSearchParams({returnBlock:'block_123'}),child=childElementPath('C','B',p);expect(parentElementPath(query(child))).toBe('/dataset/elements/B?returnBlock=block_123');expect(parentElementPath(p)).toBe('/dataset/blocks?editor=block_123');const place=elementPlaceReturn('C',query(child));expect(validElementPlaceReturn(place,'C')).toBe(true);expect(query(place).get('returnBlock')).toBe('block_123');expect(parentElementPath(new URLSearchParams({returnBlock:'https://evil.test'}))).toBe('/dataset/elements');});
