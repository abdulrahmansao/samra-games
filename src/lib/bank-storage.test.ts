// @vitest-environment node
import {describe,expect,it} from 'vitest';
import {packBank,unpackBank} from './bank-storage';
import type {AppData} from './types';
const data=(id:string)=>({settings:{siteName:id},questions:[{id,prompt:'محتوى الاختبار '.repeat(7000)}]} as unknown as AppData);
describe('question-bank cold-start concurrency',()=>{
  it('shares one decoded bank across simultaneous cold reads',async()=>{
    const raw=await packBank(data('parallel'));
    expect(raw).toContain('samar-gzip-v1');
    const copies=await Promise.all(Array.from({length:100},()=>unpackBank(raw)));
    expect(new Set(copies).size).toBe(1);
    expect(copies[0].questions[0].id).toBe('parallel');
  });
  it('keeps concurrent different revisions separate and does not cache failures',async()=>{
    const [a,b]=await Promise.all([packBank(data('revision-a')),packBank(data('revision-b'))]);
    const decoded=await Promise.all([unpackBank(a),unpackBank(b)]);
    expect(decoded.map(x=>x.questions[0].id)).toEqual(['revision-a','revision-b']);
    const broken='{"format":"samar-gzip-v1","payload":"AAAA"}';
    await expect(unpackBank(broken)).rejects.toThrow();
    await expect(unpackBank(broken)).rejects.toThrow();
    expect((await unpackBank(a)).questions[0].id).toBe('revision-a');
  });
});
