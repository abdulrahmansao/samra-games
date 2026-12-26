import {getPrincipal, jsonResponse, accountFailure, AccountError} from '@/lib/accounts';
import {playableQuizQuestions} from '@/lib/quiz-room';
import {readPlatform} from '@/lib/store';
import { getEntitlement } from '@/lib/subscriptions';
export async function GET(request:Request){
  try{
    const p=await getPrincipal(request);
    if(!p)throw new AccountError(401,'سجّل الدخول لتقديم اللعبة على شاشة واحدة.');
    const access=await getEntitlement(p);
    if(access.access!=='admin'&&access.access!=='subscription')throw new AccountError(402,'تجربتك متاحة داخل غرفة متصلة لحفظ محاولاتك. اختر بدء غرفة، أو رقِّ باقتك للعب المحلي.');
    const game=new URL(request.url).searchParams.get('game');
    if(game!=='letters'&&game!=='quiz')throw new AccountError(400,'هذه اللعبة ليس لها بنك محلي.');
    const {data}=await readPlatform();
    if(!data.games.some(g=>g.engine===game&&g.enabled))throw new AccountError(404,'اللعبة غير متاحة.');
    const ids=new Set(data.categories.filter(c=>c.enabled).map(c=>c.id));
    return jsonResponse({questions:game==='quiz'?playableQuizQuestions(data.questions,[...ids]):data.questions.filter(q=>q.game===game&&q.enabled&&ids.has(q.categoryId))});
  }catch(e){return accountFailure(e);}
}
