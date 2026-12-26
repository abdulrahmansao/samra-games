import {afterEach,describe,expect,it,vi} from 'vitest';
import {ApiFailure,fetchJson} from './client-api';

afterEach(()=>{vi.unstubAllGlobals();vi.useRealTimers();});
describe('request cancellation and deadlines',()=>{
 it('passes cancellation to the transport so an obsolete room request releases the connection',async()=>{
   const fetch=vi.fn((_url:string,init:RequestInit)=>new Promise((_resolve,reject)=>{init.signal!.addEventListener('abort',()=>reject(new DOMException('Aborted','AbortError')));}));
   vi.stubGlobal('fetch',fetch);
   const abort=new AbortController(),request=fetchJson('/api/rooms?code=123456',{signal:abort.signal});
   abort.abort();await expect(request).rejects.toMatchObject({name:'AbortError'});
   expect(fetch.mock.calls[0][1].signal?.aborted).toBe(true);
 });
 it('keeps a timed-out request retryable, distinct from a cancelled request',async()=>{
   vi.useFakeTimers();vi.stubGlobal('fetch',vi.fn((_url:string,init:RequestInit)=>new Promise((_resolve,reject)=>{init.signal!.addEventListener('abort',()=>reject(new DOMException('Aborted','AbortError')));})));
   const request=fetchJson('/api/rooms?code=123456');
   const assertion=expect(request).rejects.toMatchObject({status:0});
   await vi.advanceTimersByTimeAsync(15000);await assertion;
 });
 it('preserves server permission errors instead of treating them as offline failures',async()=>{
   vi.stubGlobal('fetch',vi.fn().mockResolvedValue(Response.json({error:'انضم أولًا'},{status:403})));
   await expect(fetchJson('/api/rooms?code=123456')).rejects.toEqual(new ApiFailure('انضم أولًا',403));
 });
});


describe('payment request deadlines',()=>{
 it('lets checkout finish after the ordinary 15-second deadline without forwarding timeoutMs to fetch',async()=>{
   vi.useFakeTimers();
   const transport=vi.fn((_url:string,init:RequestInit)=>new Promise<Response>((resolve,reject)=>{
     setTimeout(()=>resolve(Response.json({ready:true})),20000);
     init.signal!.addEventListener('abort',()=>reject(new DOMException('Aborted','AbortError')));
   }));vi.stubGlobal('fetch',transport);
   const request=fetchJson('/api/payments',{timeoutMs:120000});
   await vi.advanceTimersByTimeAsync(15001);expect(transport.mock.calls[0][1].signal?.aborted).toBe(false);
   await vi.advanceTimersByTimeAsync(5000);await expect(request).resolves.toEqual({ready:true});
   expect(transport.mock.calls[0][1]).not.toHaveProperty('timeoutMs');
 });
 it('retains only a well-formed support reference from errors',async()=>{
   const reference='11111111-1111-4111-8111-111111111111';
   vi.stubGlobal('fetch',vi.fn().mockResolvedValue(Response.json({error:'تعذر الدفع',reference},{status:503})));
   await expect(fetchJson('/api/payments')).rejects.toMatchObject({reference,status:503});
 });
});

describe('actionable outage messages',()=>{
 it.each([502,503,504,429])('does not mistake an HTML %s outage for a login problem',async status=>{
   vi.stubGlobal('fetch',vi.fn().mockResolvedValue(new Response('<html>upstream unavailable</html>',{status,headers:{'Content-Type':'text/html'}})));
   const failure=await fetchJson('/api/rooms?code=123456').catch(e=>e);
   expect(failure.status).toBe(status);expect(failure.message).not.toMatch(/سجّل الدخول|upstream|html/);
 });
 it('classifies malformed success JSON as an invalid service response',async()=>{
   vi.stubGlobal('fetch',vi.fn().mockResolvedValue(new Response('{broken',{headers:{'Content-Type':'application/json'}})));
   await expect(fetchJson('/api/rooms')).rejects.toMatchObject({status:502});
 });
 it('handles an empty JSON error safely',async()=>{
   vi.stubGlobal('fetch',vi.fn().mockResolvedValue(Response.json(null,{status:503})));
   await expect(fetchJson('/api/payments')).rejects.toMatchObject({status:503});
 });
 it('never tells a disconnected payment customer to pay again',async()=>{
   vi.stubGlobal('fetch',vi.fn().mockRejectedValue(new TypeError('network failure')));
   await expect(fetchJson('/api/payments',{method:'POST'})).rejects.toMatchObject({status:0,message:expect.stringContaining('لا تعِد الدفع')});
 });
});
