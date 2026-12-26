import {describe,expect,it} from 'vitest';
import {platformInputWithinLimits} from '@/lib/platform-input-limits';
import {seedData} from '@/lib/seed';

describe('Bounded platform payload validation',()=>{
  it('accepts the real content and the maximum supported question bank',()=>{
    expect(platformInputWithinLimits(seedData)).toBe(true);
    expect(platformInputWithinLimits({...seedData,questions:Array.from({length:5000},()=>({id:'question',game:'quiz',categoryId:'general',difficulty:'easy',question:'سؤال',answer:'جواب',options:['أ','ب','ج','د'],enabled:true,source:'مرجع',hint:'تلميح',explanation:'شرح',points:100}))})).toBe(true);
  });
  it('rejects oversized or deeply nested JSON before detailed validation allocates errors',()=>{
    expect(platformInputWithinLimits({questions:Array(5001).fill({})})).toBe(false);
    expect(platformInputWithinLimits({settings:Object.fromEntries(Array.from({length:201},(_,i)=>['k'+i,'x']))})).toBe(false);
    let nested:unknown={};for(let i=0;i<14;i++)nested={nested};
    expect(platformInputWithinLimits(nested)).toBe(false);
  });
});
