// @vitest-environment node
import {afterEach,describe,expect,it,vi} from 'vitest';
import {generateQuestions} from './question-assistant';
import {seedData} from '@/lib/seed';
import type {AssistantInput} from '@/lib/question-assistant';
vi.mock('./env',()=>({questionAiSettings:()=>({apiKey:'test-server-secret',model:'openai/gpt-6-luna'})}));
afterEach(()=>vi.unstubAllGlobals());
const data={...seedData,categories:[{id:'general',name:'عامة',enabled:true,icon:'Sparkles',color:'#7654cf'}],questions:[]};
const input:AssistantInput={brief:{game:'quiz',categoryId:'general',difficulty:'easy',count:1,letter:'أ',choices:false},mode:'text',topic:'',content:'الرياض هي عاصمة المملكة العربية السعودية ومركزها الإداري وتقع في وسط البلاد.',sourceName:'مصدر اختبار'};
describe('Lovable question generation transport',()=>{
 it('requests structured output without storing source and validates source evidence',async()=>{
   const generated={questions:[{question:'ما عاصمة المملكة العربية السعودية؟',answer:'الرياض',options:[],evidence:input.content}]};
   const fetch=vi.fn(async()=>Response.json({status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(generated)}]}]}));vi.stubGlobal('fetch',fetch);
   const result=await generateQuestions(input,data);expect(result.questions).toHaveLength(1);
   const [url,init]=fetch.mock.calls[0] as unknown as [string,RequestInit];expect(url).toBe('https://ai.gateway.lovable.dev/v1/responses');
   const body=JSON.parse(String(init.body));expect(body.store).toBe(false);expect(body.text.format.strict).toBe(true);expect(body.input).toContain(input.content);
   expect(JSON.stringify(result)).not.toContain('test-server-secret');
 });
 it.each([402,429,500])('does not retry or expose provider errors (%s)',async status=>{
   const fetch=vi.fn(async()=>new Response('private provider metadata test-server-secret',{status}));vi.stubGlobal('fetch',fetch);
   const error=await generateQuestions(input,data).catch(e=>e);expect(error.message).not.toContain('secret');expect(error.status).toBe(status===429?429:503);expect(fetch).toHaveBeenCalledTimes(1);
 });
 it('rejects incomplete and oversized provider responses',async()=>{
   vi.stubGlobal('fetch',vi.fn(async()=>Response.json({status:'incomplete',output:[]})));await expect(generateQuestions(input,data)).rejects.toThrow('لم تكتمل');
   vi.stubGlobal('fetch',vi.fn(async()=>new Response('x'.repeat(200001))));await expect(generateQuestions(input,data)).rejects.toThrow('أكبر');
 });
});
