// @vitest-environment node
import {describe,expect,it} from 'vitest';
import {AUDIO_SLOTS,audioRecordingSheet} from './audio-catalog';
import {currentGameTitle,upgradeGameNames,upgradeSavedGameNames} from './game-names';
import {JARIMAH_ROLES,jarimahNames,jarimahRoleGuide,recommendedJarimahDeck,roleCopies} from './jarimah-roles';
import {actJarimah,initializeJarimah,viewJarimah} from './jarimah-room';
import {seedData} from './seed';
import {validateAppData} from './platform-validation';
const host={id:'host',host:true};
function lobby(n=3){
  const config=seedData.games.find(g=>g.engine==='jarimah')!;
  const s=initializeJarimah(config,{},seedData);s.players=Array.from({length:n},(_,i)=>({id:'p'+i,name:'لاعب '+i}));return s;
}
describe('approved names and retired role',()=>{
  it('deals one card per player plus three center cards for every supported group size',()=>{
    expect(JARIMAH_ROLES).toHaveLength(11);
    for(let n=3;n<=10;n++){
      const deck=recommendedJarimahDeck(n);expect(deck).toHaveLength(n+3);expect(deck).not.toContain('drunk');expect(deck).toContain('wolf');
      for(const role of JARIMAH_ROLES)expect(deck.filter(id=>id===role.id).length).toBeLessThanOrEqual(roleCopies(role.id));
      const s=actJarimah(lobby(n),host,'start',{});expect(Object.keys(s.current)).toHaveLength(n);expect(s.center).toHaveLength(3);expect(s.steps).not.toContain('drunk');
    }
  });
  it('rejects a new injected retired card but upgrades an old lobby or replay deck without changing its size',()=>{
    const s=lobby();s.deck=['wolf','seer','robber','drunk','villager','villager'];
    expect(()=>actJarimah(lobby(),host,'setDeck',{deck:s.deck})).toThrow('قائمة الشخصيات');
    expect(viewJarimah(s,host).deck).not.toContain('drunk');
    const started=actJarimah(s,host,'start',{});expect(started.cast).toHaveLength(6);expect(started.cast).not.toContain('drunk');
    s.phase='finished';const replay=actJarimah(s,host,'playAgain',{phase:s.phase,round:s.round});expect(replay.cast).not.toContain('drunk');
  });
  it('lets an already dealt retired card finish privately without changing identities or mechanics',()=>{
    const s=lobby();s.phase='night';s.round=1;s.original={p0:'drunk',p1:'wolf',p2:'seer'};s.current={...s.original};s.center=['robber','villager','villager'];s.cast=['drunk','wolf','seer',...s.center];s.steps=['drunk'];s.deadline=Date.now()+45000;
    const upgraded=upgradeSavedGameNames('jarimah',s);expect(upgraded.current).toEqual(s.current);expect(upgraded.cast).toEqual(s.cast);
    expect(jarimahRoleGuide('drunk',jarimahNames()).action).toContain('الوسط');
    const next=actJarimah(s,{id:'p0',host:false},'choose',{phase:s.phase,round:1,nightStep:0,center:0});
    expect(next.current.p0).toBe('robber');expect(next.center[0]).toBe('drunk');expect(next.phase).toBe('discussion');
    expect(viewJarimah(next,host).self).toBeNull();expect(viewJarimah(next,host).center).toBeUndefined();
  });
  it('upgrades only presentation fields, preserves custom labels/questions/audio IDs and is idempotent',()=>{
    const data=structuredClone(seedData),g=data.games.find(g=>g.engine==='jarimah')!,q=data.games.find(g=>g.engine==='quiz')!;
    g.title='ليلة الجريمة';q.title='سين جيم';g.settings={roleNameSeer:'الشيخ',roleNameMason:'حليف مخصص',roleNameDrunk:'المهوي'};
    data.questions[0].question='ما مدينة شرم الشيخ؟';data.questions[0].answer='شرم الشيخ';
    data.settings.audioLibrary={'jarimah.narration.drunk':{enabled:true,volume:50},'jarimah.narration.seer':{enabled:true,volume:60,assetId:'a'.repeat(64),fileName:'seer.mp3',script:'حان دور الشيخ.'}};
    const next=upgradeGameNames(data),game=next.games.find(g=>g.engine==='jarimah')!;
    expect(game.title).toBe('لغز منتصف الليل');expect(next.games.find(g=>g.engine==='quiz')?.title).toBe('تحدّي سمرة');
    expect(game.settings).toMatchObject({roleNameSeer:'المحقّق',roleNameMason:'حليف مخصص',roleNameRobber:'السارق',roleNameInsomniac:'المصحصح',roleNameDoppelganger:'المتقمّص'});
    expect(game.settings).not.toHaveProperty('roleNameDrunk');expect(next.questions).toBe(data.questions);expect(next.categories).toBe(data.categories);
    expect(next.settings.audioLibrary).not.toHaveProperty('jarimah.narration.drunk');expect(next.settings.audioLibrary?.['jarimah.narration.seer']).toEqual({...data.settings.audioLibrary['jarimah.narration.seer'],script:'حان دور المحقّق.'});
    expect(upgradeGameNames(next)).toEqual(next);expect(()=>validateAppData(next)).not.toThrow();
    const saved=upgradeSavedGameNames('jarimah',{title:'ليلة الجريمة',players:[{name:'الشيخ'}],names:{seer:'الشيخ'},current:{p0:'seer'},notes:{p0:['رأيت الشيخ']},_display:{token:'unchanged'}});
    expect(saved).toMatchObject({title:'لغز منتصف الليل',players:[{name:'الشيخ'}],names:{seer:'المحقّق'},current:{p0:'seer'},notes:{p0:['رأيت الشيخ']},_display:{token:'unchanged'}});
  });
  it('keeps upload keys stable, removes the retired slot and has every active recording name',()=>{
    const sheet=audioRecordingSheet();expect(sheet).not.toContain('jarimah.narration.drunk');expect(sheet).not.toContain('ليلة الجريمة');expect(sheet).not.toContain('سين جيم');
    for(const role of JARIMAH_ROLES){const slot=AUDIO_SLOTS.find(s=>s.key==='jarimah.narration.'+role.id);expect(slot?.label).toBe('دور '+role.name);expect(slot?.script).toContain(role.name);}
    expect(new Set(AUDIO_SLOTS.map(s=>s.key)).size).toBe(AUDIO_SLOTS.length);
  });
  it('upgrades the previously released title and roles without touching names chosen for players or custom sessions',()=>{
    const data=structuredClone(seedData),game=data.games.find(g=>g.engine==='jarimah')!;
    game.title='مين المتورّط؟';game.settings.roleNameTroublemaker='المبدّل';game.settings.roleNameInsomniac='الساهر';
    data.settings.audioLibrary={'jarimah.introNight':{enabled:true,volume:80,script:'مين المتورّط؟ ليلة واحدة.',assetId:'b'.repeat(64)},'jarimah.narration.troublemaker':{enabled:true,volume:70,script:'حان دور المبدّل.'}};
    const next=upgradeGameNames(data),updated=next.games.find(g=>g.engine==='jarimah')!;
    expect(updated.title).toBe('لغز منتصف الليل');expect(updated.settings).toMatchObject({roleNameTroublemaker:'العابث',roleNameInsomniac:'المصحصح'});
    expect(next.settings.audioLibrary?.['jarimah.introNight']).toMatchObject({script:'لغز منتصف الليل ليلة واحدة.',assetId:'b'.repeat(64)});
    expect(next.settings.audioLibrary?.['jarimah.narration.troublemaker']?.script).toBe('حان دور العابث.');
    expect(currentGameTitle('jarimah','مين المتورط؟')).toBe('لغز منتصف الليل');expect(currentGameTitle('jarimah','جلسة الأصحاب')).toBe('جلسة الأصحاب');
    const state={title:'مين المتورّط؟',names:{troublemaker:'المبدّل',insomniac:'الساهر'},players:[{name:'الساهر'}],notes:{p1:['آخر الليل، بطاقتك الآن «الساهر».','فحصت بطاقة المبدّل: المواطن.']},current:{p1:'insomniac'},deadline:123456};
    const saved=upgradeSavedGameNames('jarimah',state);
    expect(saved).toMatchObject({title:'لغز منتصف الليل',names:{troublemaker:'العابث',insomniac:'المصحصح'},players:state.players,current:state.current,deadline:state.deadline});
    expect(saved.notes.p1).toEqual(['آخر الليل، بطاقتك الآن «المصحصح».','فحصت بطاقة المبدّل: المواطن.']);
    expect(upgradeGameNames(next)).toEqual(next);expect(upgradeSavedGameNames('jarimah',saved)).toEqual(saved);
  });
});
