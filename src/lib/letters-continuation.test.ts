import {describe,expect,it} from 'vitest';
import {actLetters,initializeLetters,viewLetters,settleLettersClock} from './letters-room';
import {createLocalBell,ringLocalBell,judgeLocalBell,settleLocalBell,readLocalBell} from './letters-local-bell';
import {publicScreen} from './public-screen';
import type {AppData,GameConfig} from './types';
const host={id:'host',host:true},one={id:'one',host:false},two={id:'two',host:false};
const config={title:'حروف',engine:'letters',settings:{}} as GameConfig;
const data={categories:[{id:'cat',enabled:true}],questions:Array.from({length:80},(_,i)=>({game:'letters',categoryId:'cat',letter:'ا',question:'سؤال مختلف '+i,answer:'اسم',enabled:true,difficulty:'easy'}))} as AppData;
function setup(){const s=initializeLetters(config,{mode:'bell',progressiveReveal:false},data);s.players=[{...one,name:'أمل',team:0},{...two,name:'سارة',team:1}];return actLetters(s,host,'start',{},0);}
function won(){let s=setup();s=actLetters(s,host,'open',{index:0},0);s=actLetters(s,one,'bell',{},3001);return actLetters(s,one,'answer',{text:'اسم'},3002);}
describe('letters winner chooses the next letter without answer priority',()=>{
  it('reserves letter selection for the winner but accepts the rival buzzer first',()=>{
    expect(()=>actLetters(setup(),one,'open',{index:0},0)).toThrow();let s=won();
    expect(s.selectingTeam).toBe(0);expect(viewLetters(s,one).canChoose).toBe(true);expect(viewLetters(s,two).canChoose).toBe(false);
    expect(()=>actLetters(s,two,'next',{},3100)).toThrow();s=actLetters(s,one,'next',{},3100);
    expect(()=>actLetters(s,two,'open',{index:1},3200)).toThrow();s=actLetters(s,one,'open',{index:1},3200);
    expect(viewLetters(s,one,6201).active?.canBuzz).toBe(true);expect(viewLetters(s,two,6201).active?.canBuzz).toBe(true);
    expect(publicScreen('123456','letters',s,6201).turnName).toBe('');
    s=actLetters(s,two,'bell',{},6201);expect(()=>actLetters(s,one,'bell',{},6201)).toThrow();
    expect(s.active?.bellWinner?.team).toBe(1);expect(viewLetters(s,two,6202).active?.answer).toBeNull();
    const screen=publicScreen('123456','letters',s,6202);expect(screen.turnName).toBe(s.options.names[1]);expect(screen.answer).toBeNull();
  });
  it('hands wrong answers to the rival, reopens both after timeout, then transfers selection',()=>{
    let s=actLetters(won(),one,'next',{},4000);s=actLetters(s,one,'open',{index:1},4100);s=actLetters(s,one,'bell',{},7101);
    s=actLetters(s,one,'answer',{text:'خطأ'},7200);expect(s.active?.openingTeam).toBeNull();expect(s.active?.exclusiveTeam).toBe(1);
    s=settleLettersClock(s,s.active!.deadline+1);expect(s.active?.exclusiveTeam).toBeNull();expect(viewLetters(s,two,18000).active?.canBuzz).toBe(true);
    s=actLetters(s,two,'bell',{},18001);s=actLetters(s,two,'answer',{text:'اسم'},18002);expect(s.selectingTeam).toBe(1);
  });
  it('allows host override, retains choice after skip, and resets choice on replay',()=>{
    let s=actLetters(won(),host,'next',{},4000);s=actLetters(s,host,'open',{index:1},4100);s=actLetters(s,host,'skip',{},4200);
    expect(s.selectingTeam).toBe(0);s=actLetters(s,host,'finish',{},4300);s=actLetters(s,host,'replay',{},4400);expect(s.selectingTeam).toBeNull();
  });
  it('keeps old in-progress rooms usable without forcing a new opening team',()=>{
    const s=setup();delete s.selectingTeam;const opened=actLetters(s,host,'open',{index:0},0);expect(viewLetters(opened,two,3001).active?.canBuzz).toBe(true);
  });
  it('ignores the old saved opening reservation without losing an existing buzzer claim',()=>{
    let s=actLetters(won(),one,'next',{},4000);s=actLetters(s,one,'open',{index:1},4100);
    s.active!.openingTeam=0;s.active!.notice='اختيار الحرف والفرصة الأولى لـ '+s.options.names[0];
    expect(viewLetters(s,two,7101).active).toMatchObject({canBuzz:true,openingTeam:null,notice:''});
    s=actLetters(s,two,'bell',{},7101);const deadline=s.active!.deadline;
    expect(viewLetters(s,one,7102).active?.canBuzz).toBe(false);
    expect(viewLetters(s,two,7102).active?.canAnswer).toBe(true);expect(s.active!.deadline).toBe(deadline);
  });
  it('opens both host-screen buzzers after the winning team chooses a letter',()=>{
    let s=won();s.options.mode='host';s=actLetters(s,host,'next',{},4000);s=actLetters(s,host,'open',{index:1},4100);
    expect(viewLetters(s,host,7101).active?.sharedBellTeams).toEqual([0,1]);
    s=actLetters(s,host,'bell',{team:1},7101);expect(s.active?.bellWinner?.team).toBe(1);
  });
  it('transfers selection when the host corrects the latest result',()=>{
    let s=actLetters(won(),host,'adjustCell',{index:0,team:1},4000);
    expect(viewLetters(s,two).canChoose).toBe(true);expect(viewLetters(s,one).canChoose).toBe(false);
    s=actLetters(s,host,'adjustCell',{index:0,team:null},4100);expect(s.selectingTeam).toBeNull();
  });
});
describe('single-screen bell continuation',()=>{
  it('allows either team to buzz first and preserves the rival handoff',()=>{
    const s=createLocalBell(1000,10);expect(ringLocalBell(s,1,'السؤال الكامل',1001,false).team).toBe(1);
    const first=ringLocalBell(s,0,'السؤال الكامل',1001,false);const rival=judgeLocalBell(first,0,false,1002);
    expect(rival.team).toBe(1);expect(rival.openingTeam).toBeNull();const open=settleLocalBell(rival,11003);expect(open.phase).toBe('open');expect(ringLocalBell(open,1,'السؤال الكامل',11004,false).team).toBe(1);
    expect(readLocalBell(s,1001)?.openingTeam).toBeNull();
  });
  it('restores old saves with an open buzzer while retaining claimed turns and deadlines',()=>{
    const s={...createLocalBell(1000,10),openingTeam:0 as const};
    expect(ringLocalBell(s,1,'السؤال الكامل',1001,false).team).toBe(1);
    const restored=readLocalBell(s,1001)!;expect(restored.openingTeam).toBeNull();
    const claimed=ringLocalBell(s,0,'السؤال الكامل',1001,false);
    const active=readLocalBell(claimed,1002)!;expect(active.team).toBe(0);expect(active.deadline).toBe(claimed.deadline);
    expect(ringLocalBell(active,1,'السؤال الكامل',1002,false)).toBe(active);
  });
});
