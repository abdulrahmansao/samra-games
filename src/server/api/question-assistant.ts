import {AccountError,accountFailure,adminIdentityFor,getPrincipal,jsonResponse,limitRequest,readSmallJson,requireSameSite} from '@/lib/accounts';
import {assistantInputSchema} from '@/lib/question-assistant';
import {readPlatform} from '@/lib/store';
import {questionAiSettings} from '@/server/env';
import {generateQuestions} from '@/server/question-assistant';
async function admin(request:Request){const user=await getPrincipal(request);if(!user||!await adminIdentityFor(user))throw new AccountError(403,'مساعد الأسئلة متاح للإدارة فقط.');return user;}
export async function GET(request:Request){try{await admin(request);return jsonResponse({available:!!questionAiSettings().apiKey});}catch(e){return accountFailure(e);}}
export async function POST(request:Request){try{
  requireSameSite(request);const user=await admin(request);
  const parsed=assistantInputSchema.safeParse(await readSmallJson(request,250000));
  if(!parsed.success)throw new AccountError(400,parsed.error.issues[0]?.message.match(/[ء-ي]/)?parsed.error.issues[0].message:'راجع الموضوع والفئة وعدد الأسئلة، وحدّ المصدر ٦٠ ألف حرف.');
  await limitRequest(request,'question-assistant',12,user.id);
  const {data}=await readPlatform();return jsonResponse(await generateQuestions(parsed.data,data,request.signal));
}catch(e){return accountFailure(e);}}
