import {describe,it,expect} from 'vitest';
import {newOperations,previewOperations,operationTrialExample,elementOperationsSchema,type OperationCost} from './catalog-operations';

describe('cost calculation units stay explicit',()=>{
 const cost:OperationCost={id:'meal',name:'식사',handling:'OWN',quantity:{mode:'FIXED',unit:'MNT',amount:100},billing:'DEFERRED',includedInId:null,allocation:'UNALLOCATED',weights:[]};
 const trial={...operationTrialExample(),customers:3,guides:1,drivers:1,vehicles:2,rooms:2,nights:3};
 it('allows an unknown unit in a draft without inventing a one-time amount',()=>{
  const operations={...newOperations(),costs:[cost]};
  expect(elementOperationsSchema.safeParse(operations).success).toBe(true);
  const result=previewOperations({costMode:'ITEMIZED',operations},trial);
  expect(result.costs[0]).toMatchObject({state:'UNKNOWN',amount:null});
  expect(result.totals[0]).toMatchObject({complete:false,amount:null});
 });
 it('keeps the seven existing calculation units and their amounts',()=>{
  const expected={ONCE:100,CUSTOMER:300,ALL_PEOPLE:500,VEHICLE:200,ROOM:200,NIGHT:300,ROOM_NIGHT:600};
  for(const[billing,amount]of Object.entries(expected)){
   const operations={...newOperations(),costs:[{...cost,billing:billing as OperationCost['billing']}]};
   const before=JSON.stringify(operations);
   expect(previewOperations({costMode:'ITEMIZED',operations},trial).costs[0]?.amount).toBe(amount);
   expect(JSON.stringify(operations)).toBe(before);
  }
 });
});
