import {describe,it,expect} from 'vitest';import {catalogJobHref} from './catalog-job-links';
describe('catalog history job destinations',()=>{
 it('returns CSV rows to the same file job, retaining SET scope',()=>expect(catalogJobHref('CSV_SOURCE_ROW',{kind:'ELEMENT',row:{kind:'SET'}},'job')).toBe('/dataset/import?kind=SET&jobId=job'));
 it('returns source bulk parents/rows to source bulk results',()=>{expect(catalogJobHref('BULK_CREATE_JOB',{input:{kind:'PLACE'}},'job')).toBe('/dataset/bulk?kind=PLACE&jobId=job');expect(catalogJobHref('BULK_SOURCE_ROW',{kind:'ELEMENT',input:{kind:'SET'}},'job')).toBe('/dataset/bulk?kind=SET&jobId=job');});
 it('preserves existing adoption job navigation',()=>expect(catalogJobHref('USAGE_APPLY_ROW',{},'a&b')).toBe('/dataset/adoption?jobId=a%26b'));
 it('returns dependent composition jobs to their own result screen',()=>expect(catalogJobHref('COMPOSITION_APPLY',{},'a&b')).toBe('/dataset/composition-import?jobId=a%26b'));
});
