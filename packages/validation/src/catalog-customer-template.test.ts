import {describe,it,expect} from 'vitest';
import {customerVariables,renderCustomerTemplate} from './catalog-customer-template';
import {testPhraseRules,emptyPhraseRules} from './catalog-phrase-rules';
describe('customer phrase templates',()=>{
 it('renders zero, Korean aliases and leaves input unchanged',()=>{const text='${출발 장소}에서 {{endPlace}} · {{duration}}분';expect(renderCustomerTemplate(text,{startPlace:'A',endPlace:'B',duration:0})).toEqual({text:'A에서 B · 0분',missing:[]});expect(text).toBe('${출발 장소}에서 {{endPlace}} · {{duration}}분');});
 it('never invents unresolved names or evaluates expressions',()=>{expect(renderCustomerTemplate('${alert(1)} {{place}}',{}).missing).toEqual(['alert(1)','활동 장소']);});
 it('preserves legacy text and newlines',()=>{const text='기존 안내\n직접 작성 <문구>';expect(renderCustomerTemplate(text,{}).text).toBe(text);});
 it('uses type specific variables',()=>{expect(customerVariables('MEAL')).toContain('meal');expect(customerVariables('MEETING')).not.toContain('meal');expect(customerVariables('OVERNIGHT')).toContain('lodging');expect(customerVariables('OVERNIGHT')).not.toContain('duration');});
 it('holds new unresolved variables in downstream phrase trial',()=>{expect(testPhraseRules(emptyPhraseRules(),{},'{{startPlace}}로 이동').candidate).toBeNull();expect(testPhraseRules(emptyPhraseRules(),{startPlace:'캠프'},'{{startPlace}}로 이동').candidate).toBe('캠프로 이동');});
});
