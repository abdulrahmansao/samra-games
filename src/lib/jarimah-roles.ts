// Retain the retired ID only to finish previously dealt/offline matches safely.
const COMPATIBLE_JARIMAH_ROLES = [
  {id:'wolf',key:'roleNameWolf',name:'المجرم',description:'ليلًا أتعرّف على المجرمين الآخرين إن وُجدوا. لا أختار ضحية ولا أكشف بطاقة من الوسط. نهارًا أخفي هويتي وأبعد التصويت عن فريق المجرمين.',side:'killers',icon:'moon'},
  {id:'minion',key:'roleNameMinion',name:'الشريك',description:'أعرف مَن هم المجرمين، وهم لا يعرفون أنني معهم.',side:'killers',icon:'eye'},
  {id:'mason',key:'roleNameMason',name:'الحليف',description:'أعرف مَن بدأ بدوري نفسه. لا أكشف أي بطاقة ولا أبدّلها.',side:'village',icon:'users'},
  {id:'seer',key:'roleNameSeer',name:'المحقّق',description:'أكشف بطاقة لاعب آخر، أو بطاقتين مختلفتين من الوسط.',side:'village',icon:'lens'},
  {id:'robber',key:'roleNameRobber',name:'السارق',description:'أبدّل بطاقتي مع لاعب دون كشفها. أحاول معرفة دوري الجديد وقت النقاش.',side:'village',icon:'key'},
  {id:'troublemaker',key:'roleNameTroublemaker',name:'العابث',description:'أبدّل بطاقتي لاعبين غيري من دون أن أرى أيًّا منهما.',side:'village',icon:'swap'},
  {id:'drunk',key:'roleNameDrunk',name:'دور سابق',description:'أستبدل بطاقتي ببطاقة من الوسط من دون أن أراها.',side:'village',icon:'glass'},
  {id:'insomniac',key:'roleNameInsomniac',name:'المصحصح',description:'أنظر إلى بطاقتي آخر الليل، بعد أن تنتهي التبديلات.',side:'village',icon:'star'},
  {id:'hunter',key:'roleNameHunter',name:'المنتقم',description:'أنام ليلًا. إذا خرجت وأنا أحمل هذه البطاقة، أختار لاعبًا يخرج معي.',side:'village',icon:'target'},
  {id:'villager',key:'roleNameVillager',name:'المواطن',description:'أنام ليلًا. في النهار أسمع الروايات وأصوّت على المشتبه به.',side:'village',icon:'home'},
  {id:'tanner',key:'roleNameTanner',name:'المستفز',description:'أنام ليلًا. في النقاش أحاول أن أجعل الآخرين يصوّتون عليّ.',side:'solo',icon:'wrench'},
  {id:'doppelganger',key:'roleNameDoppelganger',name:'المتقمّص',description:'أنسخ دور لاعب آخر أول الليل. تظل بطاقته معه.',side:'copy',icon:'mask'},
] as const;
export type JarimahRole = typeof COMPATIBLE_JARIMAH_ROLES[number]['id'];
export const JARIMAH_ROLES = COMPATIBLE_JARIMAH_ROLES.filter((role):role is Exclude<typeof COMPATIBLE_JARIMAH_ROLES[number],{id:'drunk'}>=>role.id!=='drunk');
export type JarimahNames = Record<JarimahRole,string>;
export const LEGACY_ROLE_NAMES:Record<JarimahRole,readonly string[]>={wolf:['القاتل'],minion:['المتواطئ'],mason:['العامل'],seer:['الشيخ'],robber:['الحرامي','سارق الهوية'],troublemaker:['المشاكسة','المبدّل','المبدل'],drunk:['المهوي','المغامر'],insomniac:['السهرانة','اليقظ','الساهر'],hunter:['طير شلوى'],villager:['الجارة'],tanner:['البنشري'],doppelganger:['المنتحل','المقلد','المقلّد']};
export function currentRoleName(id:JarimahRole,value:unknown):string {
  const fallback=COMPATIBLE_JARIMAH_ROLES.find(r=>r.id===id)!.name;
  const name=typeof value==='string'?value.trim().slice(0,45):'';
  return name&&!LEGACY_ROLE_NAMES[id].includes(name)?name:fallback;
}
export function currentJarimahNames(names:Partial<JarimahNames>={}):JarimahNames {
  return Object.fromEntries(COMPATIBLE_JARIMAH_ROLES.map(r=>[r.id,currentRoleName(r.id,names[r.id])])) as JarimahNames;
}
/** Only sanitize an existing deck when starting a new match; never change dealt cards. */
export function currentJarimahDeck(deck:JarimahRole[]):JarimahRole[]{return deck.map(role=>role==='drunk'?'villager':role);}
export function jarimahNames(settings:Record<string,unknown>={}):JarimahNames {
  return Object.fromEntries(COMPATIBLE_JARIMAH_ROLES.map(role=>{
    const value=settings[role.key];
    return [role.id,currentRoleName(role.id,value)];
  })) as JarimahNames;
}
export function recommendedJarimahDeck(n:number):JarimahRole[]{
  const size=Math.min(10,Math.max(3,n))+3;
  const order:JarimahRole[]=['wolf','wolf','seer','robber','troublemaker','villager','tanner','hunter','minion','villager','insomniac','doppelganger','villager'];
  return order.slice(0,size);
}
export function roleCopies(id:JarimahRole){return id==='wolf'||id==='mason'?2:id==='villager'?10:1;}
export function roleDescription(id:JarimahRole){return COMPATIBLE_JARIMAH_ROLES.find(r=>r.id===id)!.description;}

export const JARIMAH_SIDES = {killers:'فريق المجرمين',village:'فريق القرية',solo:'يلعب وحده',copy:'يتبع البطاقة التي ينسخها'} as const;
export const earlyCopyRoles: readonly JarimahRole[] = ['seer','robber','troublemaker','drunk'];

const villageGoal='تفوز القرية إذا خرج لاعب يحمل بطاقة مجرم عند الفجر.';
type RoleResult = {side?:string;goal:string;example:string|((names:JarimahNames)=>string)};

const results:Record<JarimahRole,RoleResult>={
  wolf:{
    goal:'يفوز فريقي إذا لم يخرج أي مجرم في نهاية الجولة.',
    example:'عرفت أن سالم معي. في النقاش أحاول إبعاد الشك عنّا كي لا يخرج أي مجرم.',
  },
  minion:{
    goal:'ينجو المجرمين جميعًا، حتى لو خرجت أنا.',
    example:'المجرمون كلهم في الوسط؟ أفوز إذا بقيت وخرج قروي.',
  },
  mason:{
    goal:villageGoal,
    example:n=>`ظهر اسم علي، فعرفت أنه بدأ بدور «${n.mason}» مثلي.`,
  },
  seer:{
    goal:villageGoal,
    example:n=>`كشفت بطاقة ريم ورأيت «${n.wolf}» قبل التبديلات.`,
  },
  robber:{
    side:'القرية في البداية',
    goal:'أفوز بشرط البطاقة التي تبقى معي بعد التبديلات.',
    example:'بدّلت مع فهد، لكن لم أرَ بطاقته. أسأله وقت النقاش لأستنتج دوري.',
  },
  troublemaker:{
    goal:villageGoal,
    example:'بدّلت بطاقتي هند وسالم. صارت بطاقة كل واحد عند الآخر.',
  },
  drunk:{
    side:'القرية في البداية',
    goal:'أفوز مع فريق بطاقتي الأخيرة، حتى لو لم أعرفها.',
    example:'أخذت بطاقة الوسط الثانية. أسأل من رآها قبل التبديل.',
  },
  insomniac:{
    side:'القرية في البداية',
    goal:'إذا بقيت بطاقتي، أساعد القرية على إخراج مجرم. وإذا تغيّرت، أتبع فريقي الجديد.',
    example:n=>`وجدت «${n.wolf}» عند الفجر، فأحاول إنقاذ المجرمين.`,
  },
  hunter:{
    goal:villageGoal,
    example:'خرجت بعد التصويت، فاخترت سالم ليخرج معي في فرصتي الأخيرة.',
  },
  villager:{
    goal:villageGoal,
    example:'المجرمون كلهم في الوسط، فأصوّت «لا يوجد مجرم».',
  },
  tanner:{
    side:'ألعب وحدي',
    goal:'أفوز وحدي إذا خرجت وبطاقتي معي، حتى لو خرج مجرم أيضًا.',
    example:'أدّعي أني مجرم كي يصوّتوا عليّ.',
  },
  doppelganger:{
    side:'فريق الدور الذي أنسخه',
    goal:'هدفي هو هدف الدور الذي نسخته، ما لم تتبدّل بطاقتي لاحقًا.',
    example:n=>`نسخت «${n.seer}»، فأستطيع فحص بطاقة قبل دوره.`,
  },
};

export function jarimahRoleGuide(id:JarimahRole,names:JarimahNames,copied=false){
  const role=COMPATIBLE_JARIMAH_ROLES.find(r=>r.id===id)!;
  const {side,goal,example}=results[id];
  return {
    side:side??JARIMAH_SIDES[role.side],
    action:copied&&earlyCopyRoles.includes(id)?`بعد النسخ مباشرة، ${role.description}`:role.description,
    goal,
    example:typeof example==='string'?example:example(names),
  };
}
