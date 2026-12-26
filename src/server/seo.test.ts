import {describe,expect,it,vi} from 'vitest';
import {sitemap,withSeoHeaders} from './seo';
import {seedData} from '@/lib/seed';
import {projectPublicCatalog} from '@/lib/public-catalog';
const {readPublicCatalog}=vi.hoisted(()=>({readPublicCatalog:vi.fn()}));
vi.mock('./public-catalog',()=>({readPublicCatalog}));
describe('crawler response protection',()=>{
  it.each(['https://preview.example/','https://samra-preview.example/','https://samra.example/sessions/123456','https://samra.example/join/123456','https://samra.example/screen/123456','https://samra.example/checkout/return','https://samra.example/api/platform','https://samra.example/_serverFn/example'])('blocks indexing of %s without changing its behavior',async url=>{
    const response=withSeoHeaders(new Request(url),new Response('unchanged',{headers:{'Set-Cookie':'test=value; HttpOnly','Cache-Control':'private,no-store'}}));
    expect(response.headers.get('X-Robots-Tag')).toBe('noindex, nofollow');
    expect(response.headers.get('Set-Cookie')).toContain('test=value');
    expect(await response.text()).toBe('unchanged');
  });
  it('permits production public pages, but never indexes error responses',()=>{
    expect(withSeoHeaders(new Request('https://samra.example/games/mafia'),new Response('ok')).headers.has('X-Robots-Tag')).toBe(false);
    for(const status of [404,500,503])expect(withSeoHeaders(new Request('https://samra.example/'),new Response('error',{status})).headers.get('X-Robots-Tag')).toContain('noindex');
  });
  it('returns XML on success and a retryable noncached 503 when the catalog fails',async()=>{
    readPublicCatalog.mockResolvedValueOnce(projectPublicCatalog(seedData));
    const good=await sitemap();expect(good.status).toBe(200);expect(good.headers.get('Content-Type')).toContain('application/xml');
    expect(await good.text()).toContain('/games/huroof-wa-aloof');
    readPublicCatalog.mockRejectedValueOnce(new Error('PRIVATE_DATABASE_DETAIL'));
    const failed=await sitemap();expect(failed.status).toBe(503);expect(failed.headers.get('Cache-Control')).toBe('no-store');
    expect(await failed.text()).not.toContain('PRIVATE_DATABASE_DETAIL');
  });
});
