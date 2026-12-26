import {describe,it,expect} from 'vitest';
import {publicScreen} from './public-screen';
import type {RoomKind} from './room-types';

const secret='DO_NOT_BROADCAST_7fe21';
function state(){return {
  title:'لمّتنا',phase:'lobby',round:1,players:[{id:'p1',name:'يامن',role:secret,accountId:secret}],
  scores:{p1:2},teams:[{id:'t1',name:'فريق اللمّة',color:'#8264cc',score:7,powers:[secret]}],
  deck:[],bank:[],cells:[],used:[],history:[],active:null,category:{name:'حيوانات'},
  options:{names:['البنفسجي','الأخضر'],colors:['#8264cc','#357f64'],answerSeconds:30,mode:'host',hostHandsetOnly:false},
  secrets:{p1:{imageUrl:secret,label:secret}},roles:{p1:secret},original:{p1:secret},current:{p1:secret},
  center:[secret],nightActions:{p1:secret},ballots:{p1:secret},notes:{p1:[secret]},observations:{p1:[secret]},
  actorInvite:{token:secret},_display:{pairHash:secret,tokenHash:secret},password_hash:secret,
};}
describe('public screen secrecy',()=>{
  it.each<RoomKind>(['crime','live','quiz','jarimah','words','letters','hive','salfa','guess'])('constructs a safe allowlist for %s',kind=>{
    const view=publicScreen('123456',kind,state(),1000);
    expect(JSON.stringify(view)).not.toContain(secret);
    expect(view.members).toEqual([{id:'p1',name:'يامن',...(['crime','jarimah'].includes(kind)?{alive:true}:{})}]);
    expect(view).not.toHaveProperty('self');expect(view).not.toHaveProperty('_display');
  });
  it('never broadcasts Mafia identities or night targets, including to a host-owned display',()=>{
    const s={...state(),phase:'night',eliminated:[],announcement:'المدينة نائمة',investigations:{p1:[secret]}};
    expect(JSON.stringify(publicScreen('123456','crime',s))).not.toContain(secret);
  });
  it('hides a prepared quiz question and reveals its answer only after the game reveals it',()=>{
    const s={...state(),phase:'prepared',bank:[{id:'q1',prompt:'عاصمة المملكة؟',answer:secret,options:['الرياض','جدة'],charade:false}],active:{itemId:'q1',revealed:false,deadline:4000},slots:[],categories:[]};
    expect(publicScreen('123456','quiz',s,1000).prompt).toBeNull();
    s.phase='question';const question=publicScreen('123456','quiz',s,1000);
    expect(question.prompt).toBe('عاصمة المملكة؟');expect(question.answer).toBeNull();expect(JSON.stringify(question)).not.toContain(secret);
    s.active.revealed=true;expect(publicScreen('123456','quiz',s,1000).answer).toBe(secret);
  });
  it('does not leak a quiz charade through its question or options',()=>{
    const s={...state(),phase:'question',bank:[{id:'q1',prompt:secret,answer:secret,options:[secret],charade:true}],active:{itemId:'q1',revealed:false},slots:[],categories:[]};
    expect(JSON.stringify(publicScreen('123456','quiz',s))).not.toContain(secret);
  });
  it('keeps handset-only letter prompts and answers off the screen',()=>{
    const s={...state(),phase:'question',options:{...state().options,hostHandsetOnly:true},active:{index:0,card:{prompt:secret,answer:secret,letter:'أ',level:'easy'},bellOpensAt:1000,deadline:5000,excluded:[],bellWinner:null}};
    expect(JSON.stringify(publicScreen('123456','letters',s,2000))).not.toContain(secret);
  });
  it('shows live choices but not the correct index or answer before reveal',()=>{
    const s={...state(),phase:'question',index:0,deck:[{question:'سؤال عام',options:['أ','ب'],correctIndex:1}],submissions:{p1:{choice:1}}};
    const view=publicScreen('123456','live',s);expect(view.choices).toEqual(['أ','ب']);expect(view.answer).toBeNull();expect(view).not.toHaveProperty('correctIndex');
    s.phase='reveal';expect(publicScreen('123456','live',s).answer).toBe('ب');
  });
  it('keeps unrevealed salfa answers off the screen and scales only public drawing coordinates',()=>{
    const s={...state(),mode:'answers',phase:'answer',secret:{question:secret,outsiderQuestion:secret},answers:{p1:secret}};
    expect(JSON.stringify(publicScreen('123456','salfa',s))).not.toContain(secret);
    const drawn=publicScreen('123456','salfa',{...s,mode:'drawing',drawing:[{playerId:'p1',strokes:[{color:'#273044',width:3,points:[[.5,.25],[-2,9]]}]}]});
    expect(drawn.drawing[0].points).toEqual([[500,250],[0,1000]]);
  });
  it('shows image cards only after the image duel has publicly finished',()=>{
    const s={...state(),phase:'playing',result:{cards:[{playerId:'p1',card:{label:'الأسد',imageUrl:'/guess/lion.webp'}}]}};
    expect(publicScreen('123456','guess',s).revealedImages).toEqual([]);
    s.phase='finished';expect(publicScreen('123456','guess',s).revealedImages).toEqual([{playerName:'يامن',label:'الأسد',url:'/guess/lion.webp'}]);
  });
  it('projects quiz category art and point rails without private bank entries',()=>{
    const s={...state(),phase:'board',categories:[{id:'science',name:'علوم',icon:'FlaskConical',color:'#448866',private:secret}],slots:[{id:'slot1',categoryId:'science',value:200,status:'open',itemId:secret}],bank:[{id:secret,prompt:secret,answer:secret}]};
    const view=publicScreen('123456','quiz',s);
    expect(view.quizCategories).toEqual([{id:'science',name:'علوم',icon:'FlaskConical',color:'#448866'}]);
    expect(view.board[0]).toMatchObject({categoryId:'science',value:200,status:'open'});
    expect(JSON.stringify(view)).not.toContain(secret);
  });
  it('publishes winner names only after finishing and respects the hive answering team',()=>{
    const s={...state(),phase:'question',turn:0,teams:[{id:0,name:'الأول',score:0},{id:1,name:'الثاني',score:0}],active:{answeringTeam:1},winner:1};
    expect(publicScreen('123456','hive',s).winnerNames).toEqual([]);
    expect(publicScreen('123456','hive',s).turnName).toBe('الثاني');
    s.phase='finished';expect(publicScreen('123456','hive',s).winnerNames).toEqual(['الثاني']);
  });
});
