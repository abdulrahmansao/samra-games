import {afterEach,describe,expect,it,vi} from 'vitest';
import {seedData} from '@/lib/seed';
const {readPlatform}=vi.hoisted(()=>({readPlatform:vi.fn()}));
vi.mock('@/lib/store',()=>({readPlatform}));
afterEach(()=>{vi.useRealTimers();vi.resetModules();readPlatform.mockReset();});
describe('public catalog server cache',()=>{
  it('coalesces public reads without an account and refreshes administrator changes within 30 seconds',async()=>{
    vi.useFakeTimers();vi.setSystemTime(new Date('2026-11-13T00:00:00Z'));
    readPlatform.mockResolvedValue({data:seedData,canAdmin:true,ownerId:'PRIVATE_OWNER'});
    const {readPublicCatalog}=await import('./public-catalog');
    const [first,second]=await Promise.all([readPublicCatalog(),readPublicCatalog()]);
    expect(readPlatform).toHaveBeenCalledExactlyOnceWith(null);expect(first).toBe(second);
    expect(JSON.stringify(first)).not.toContain('PRIVATE_OWNER');
    await readPublicCatalog();expect(readPlatform).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(30_001);
    readPlatform.mockResolvedValue({data:{...seedData,settings:{...seedData.settings,seoTitle:'تعديل جديد'}}});
    expect((await readPublicCatalog()).data.settings.seoTitle).toBe('تعديل جديد');
    expect(readPlatform).toHaveBeenCalledTimes(2);
  });
  it('does not cache a failure or leave subsequent visitors waiting on a rejected promise',async()=>{
    readPlatform.mockRejectedValueOnce(new Error('temporary')).mockResolvedValueOnce({data:seedData});
    const {readPublicCatalog}=await import('./public-catalog');
    await expect(readPublicCatalog()).rejects.toThrow('temporary');
    expect((await readPublicCatalog()).data.games).toHaveLength(9);
  });
});
