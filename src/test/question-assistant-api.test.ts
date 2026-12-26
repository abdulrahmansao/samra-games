// @vitest-environment node
import {beforeEach,describe,expect,it,vi} from 'vitest';
const mocks=vi.hoisted(()=>({getPrincipal:vi.fn(),adminIdentityFor:vi.fn(),limitRequest:vi.fn(),generate:vi.fn(),readPlatform:vi.fn()}));
vi.mock('@/lib/accounts',async original=>({...await original<typeof import('@/lib/accounts')>(),getPrincipal:mocks.getPrincipal,adminIdentityFor:mocks.adminIdentityFor,limitRequest:mocks.limitRequest}));
vi.mock('@/server/env',()=>({env:{},questionAiSettings:()=>({apiKey:'fake-test-secret'})}));
vi.mock('@/lib/store',()=>({readPlatform:mocks.readPlatform}));
vi.mock('@/server/question-assistant',()=>({generateQuestions:mocks.generate}));
import {GET,POST} from '@/server/api/question-assistant';
const body={brief:{game:'quiz',categoryId:'cat',difficulty:'easy',count:2,letter:'أ',choices:false},mode:'topic',topic:'عواصم العالم',content:'',sourceName:''};
const request=(value=body,origin='https://samra.test')=>new Request('https://samra.test/api/question-assistant',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify(value)});
beforeEach(()=>{vi.clearAllMocks();mocks.getPrincipal.mockResolvedValue({id:'owner'});mocks.adminIdentityFor.mockResolvedValue('owner');mocks.limitRequest.mockResolvedValue(undefined);mocks.readPlatform.mockResolvedValue({data:{}});mocks.generate.mockResolvedValue({questions:[],excluded:0});});
describe('admin AI access',()=>{
 it('blocks anonymous, normal players and cross-origin requests before generation',async()=>{
   mocks.getPrincipal.mockResolvedValue(null);expect((await POST(request())).status).toBe(403);
   mocks.getPrincipal.mockResolvedValue({id:'player'});mocks.adminIdentityFor.mockResolvedValue(null);expect((await POST(request())).status).toBe(403);
   mocks.adminIdentityFor.mockResolvedValue('owner');expect((await POST(request(body,'https://attacker.test'))).status).toBe(403);expect(mocks.generate).not.toHaveBeenCalled();
 });
 it('returns availability only and rate-limits real generation',async()=>{
   const status=await (await GET(new Request('https://samra.test/api/question-assistant'))).text();expect(status).toBe('{"available":true}');expect(status).not.toContain('fake-test-secret');
   expect((await POST(request())).status).toBe(200);expect(mocks.limitRequest).toHaveBeenCalledWith(expect.any(Request),'question-assistant',12,'owner');expect(mocks.generate).toHaveBeenCalledTimes(1);
 });
});
