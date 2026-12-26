import {describe,expect,it} from 'vitest';
import {PACKAGED_AUDIO} from './packaged-audio';
import {resolveAudio} from './audio-resolution';
import {AUDIO_SLOTS} from './audio-catalog';
describe('reviewed v3 asset and safety contract',()=>{
  it('contains exactly 75 recordings: 63 speech and 12 effects/ambience',()=>{
    const clips=Object.values(PACKAGED_AUDIO);
    expect(clips).toHaveLength(75);expect(clips.filter(c=>c.channel==='narration')).toHaveLength(63);
    expect(clips.filter(c=>c.channel!=='narration')).toHaveLength(12);
    expect(new Set(clips.map(c=>c.url)).size).toBe(75);
    for(const clip of clips){expect(clip.url).toMatch(/^\/__l5e\/assets-v1\/.+\.mp3$/);expect(clip.seconds).toBeGreaterThan(0);expect(clip.seconds).toBeLessThanOrEqual(90);}
  });
  it('binds all 60 slots and exposes the 15 optional references only as manual speech',()=>{
    expect(Object.values(PACKAGED_AUDIO).filter(c=>c.slot===null)).toHaveLength(15);
    for(const clip of Object.values(PACKAGED_AUDIO))if(clip.slot){expect(AUDIO_SLOTS.find(s=>s.key===clip.slot)?.kind).toBe(clip.channel==='narration'?'narration':clip.channel==='rain'?'ambience':'effect');}else expect(clip.manual).toBe(true);
  });
  it('preserves scoped custom then global custom then packaged fallback and scoped levels',()=>{
    const a='a'.repeat(64),b='b'.repeat(64);
    expect(resolveAudio({'global.question':{assetId:a,enabled:true,volume:80},'letters.question':{assetId:b,enabled:true,volume:35}},'letters.question','global.question')).toMatchObject({url:'/api/audio?id='+b,volume:35});
    expect(resolveAudio({'global.question':{assetId:a,enabled:true,volume:80},'letters.question':{enabled:true,volume:35,script:'custom'}},'letters.question','global.question')).toMatchObject({url:'/api/audio?id='+a,volume:35});
    expect(resolveAudio({'letters.question':{enabled:true,volume:35}},'letters.question','global.question')).toMatchObject({url:PACKAGED_AUDIO['global.question'].url,volume:35});
  });
  it('explicit scoped/global disables suppress packaged defaults but a scoped custom can replace a disabled global',()=>{
    for(const key of ['letters.question','global.question'])expect(resolveAudio({[key]:{enabled:false,volume:100}},'letters.question','global.question')?.enabled).toBe(false);
    expect(resolveAudio({'global.question':{enabled:false,volume:100},'letters.question':{assetId:'a'.repeat(64),enabled:true,volume:20}},'letters.question','global.question')?.enabled).toBe(true);
  });
  it('restricts passive roles and individual mafia calls',()=>{
    for(const key of ['jarimah.narration.hunter','jarimah.narration.villager','jarimah.narration.tanner','crime.narration.citizen'])expect(PACKAGED_AUDIO[key].manual).toBe(true);
    for(const role of ['mafia','doctor','detective'])expect(PACKAGED_AUDIO['crime.narration.'+role].localNarrator).toBe(true);
  });
});