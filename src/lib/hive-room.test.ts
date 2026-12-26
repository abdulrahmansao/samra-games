import {describe,expect,it} from 'vitest';
import {actHive,viewHive} from './hive-room';
import {publicScreen} from './public-screen';
import {hiveFixture,hiveQuestion,hiveHost,hiveFirst,hiveSecond} from '@/test/hive-fixture';

describe('Hive team card selection',()=>{
  it('honors the host limit and enforces team ownership, unique cards, and lobby stage',()=>{
    const state=hiveFixture({powerLimit:3});
    actHive(state,hiveFirst,'selectPowers',{team:0,powers:['swap','block','friend']});
    expect(state.teams[0].powers).toEqual(['swap','block','friend']);
    expect(()=>actHive(state,hiveSecond,'selectPowers',{team:0,powers:[]})).toThrow('فريقك');
    expect(()=>actHive(state,hiveFirst,'selectPowers',{team:0,powers:['swap','swap']})).toThrow('مرتين');
    expect(()=>actHive(state,hiveFirst,'selectPowers',{team:0,powers:['swap','block','friend','trap']})).toThrow('على الأكثر');
    actHive(state,hiveHost,'start');
    expect(()=>actHive(state,hiveFirst,'selectPowers',{team:0,powers:[]})).toThrow('مرحلة');
    expect(()=>actHive(state,hiveHost,'setPowerLimit',{limit:1})).toThrow('مرحلة');
  });
  it('lets only the host lower limits, keeps first selections, and starts zero-card games',()=>{
    const state=hiveFixture({powerLimit:3,teamPowers:[['swap','block','friend'],['shield','trap']]});
    expect(()=>actHive(state,hiveFirst,'setPowerLimit',{limit:0})).toThrow('للمضيف');
    actHive(state,hiveHost,'setPowerLimit',{limit:1});
    expect(state.teams.map(team=>team.powers)).toEqual([['swap'],['shield']]);
    actHive(state,hiveHost,'setPowerLimit',{limit:0});
    expect(state.teams.every(team=>team.powers.length===0)).toBe(true);
    expect(()=>actHive(state,hiveFirst,'selectPowers',{team:0,powers:['swap']})).toThrow('معطّلة');
    expect(viewHive(state,hiveHost).canStart).toBe(true);
    expect(actHive(state,hiveHost,'start').phase).toBe('board');
  });
  it('defaults legacy rooms to two cards and rejects malformed counts or disabled cards',()=>{
    const state=hiveFixture();delete state.options.powerLimit;
    expect(viewHive(state,hiveHost).options.powerLimit).toBe(2);
    expect(()=>actHive(state,hiveFirst,'selectPowers',{team:0,powers:['swap','block','friend']})).toThrow('على الأكثر');
    for(const limit of [-1,8,1.5,'2',null])expect(()=>actHive(state,hiveHost,'setPowerLimit',{limit})).toThrow('عدد البطاقات');
    for(const limit of [-1,8,1.5,'2'])expect(()=>hiveFixture({powerLimit:limit})).toThrow('عدد البطاقات');
    state.options.powers=['swap'];
    expect(()=>actHive(state,hiveFirst,'selectPowers',{team:0,powers:['shield']})).toThrow('غير متاحة');
  });
});

describe('Hive host answering controls',()=>{
  it('changes the answering team with the existing timer and clears aids without refunding used cards',()=>{
    const state=hiveQuestion({powerLimit:3,teamPowers:[['trap'],['secondTry','eliminate']]});
    actHive(state,hiveFirst,'usePower',{power:'trap',targetTeam:1},2000);
    actHive(state,hiveSecond,'usePower',{power:'secondTry'},2100);
    actHive(state,hiveSecond,'usePower',{power:'eliminate'},2200);
    actHive(state,hiveSecond,'answer',{text:'غلط'},2300);
    const deadline=state.active!.deadline;
    expect(()=>actHive(state,hiveSecond,'setAnsweringTeam',{team:0},2400)).toThrow('للمضيف');
    actHive(state,hiveHost,'setAnsweringTeam',{team:0},2500);
    expect(state.active).toMatchObject({answeringTeam:0,trappedBy:null,deadline,friendUsed:false});
    expect(state.active).not.toHaveProperty('secondTry');expect(state.active).not.toHaveProperty('rejectedAnswer');expect(state.active).not.toHaveProperty('removedOptions');
    expect(state.teams.map(team=>team.powersUsed)).toEqual([['trap'],['secondTry','eliminate']]);
    expect(()=>actHive(state,hiveFirst,'usePower',{power:'trap',targetTeam:1},2600)).toThrow('بالفعل');
    expect(()=>actHive(state,hiveSecond,'answer',{text:'الجواب الصحيح'},2700)).toThrow('حق الإجابة');
    actHive(state,hiveFirst,'answer',{text:'الجواب الصحيح'},2800);
    expect(state.cells[0].owner).toBe(0);expect(state.teams[0].score).toBe(200);expect(state.teams[1].score).toBe(0);
  });
  it('keeps a current answer private to the server-authorized host before and after reassignment',()=>{
    const state=hiveQuestion();
    for(const player of [hiveFirst,hiveSecond,{id:'stranger',host:false}]){
      expect(viewHive(state,player,1500).active?.answer).toBeNull();
      expect(JSON.stringify(viewHive(state,player,1500))).not.toContain('"answer":"الجواب الصحيح"');
    }
    expect(viewHive(state,hiveHost,1500).active?.answer).toBe('الجواب الصحيح');
    actHive(state,hiveHost,'setAnsweringTeam',{team:1},2000);
    expect(viewHive(state,hiveFirst,2100).active?.canAnswer).toBe(false);expect(viewHive(state,hiveSecond,2100).active?.canAnswer).toBe(true);
    expect(publicScreen('123456','hive',state,2100).answer).toBeNull();
    expect(()=>actHive(state,hiveHost,'setAnsweringTeam',{team:99},2200)).toThrow('اختر الفريق');
  });
  it('settles an expired question instead of extending it through reassignment',()=>{
    const state=hiveQuestion(),deadline=state.active!.deadline;
    const expired=actHive(state,hiveHost,'setAnsweringTeam',{team:1},deadline);
    expect(expired.phase).toBe('result');expect(expired.active).toBeNull();expect(expired.history.at(-1)?.team).toBe(0);
  });
});
