import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
import {useState} from 'react';
import AudioAdmin from './AudioAdmin';
import {seedData} from '@/lib/seed';
import type {SiteSettings} from '@/lib/types';
import {audioLibrarySchema} from '@/lib/platform-validation';
import {AUDIO_SLOTS,audioRecordingSheet} from '@/lib/audio-catalog';

beforeEach(()=>{vi.spyOn(HTMLMediaElement.prototype,'pause').mockImplementation(()=>{});});
afterEach(()=>{cleanup();vi.restoreAllMocks();vi.unstubAllGlobals();});
const assetId='a'.repeat(64),nextId='b'.repeat(64),key='jarimah.narration.seer';
function Wrapper({initial=seedData.settings}:{initial?:SiteSettings}){
 const [settings,setSettings]=useState(initial);
 return <><AudioAdmin settings={settings} change={(field,value)=>setSettings(s=>({...s,[field]:value}))}/><output data-testid="settings">{JSON.stringify(settings.audioLibrary)}</output></>;
}
describe('audio admin recording workflow',()=>{
 it('uploads raw MP3 and keeps script and volume edits with the saved asset association',async()=>{
  const fetch=vi.fn().mockResolvedValue(Response.json({assetId,bytes:3},{status:201}));vi.stubGlobal('fetch',fetch);
  render(<Wrapper/>);
  fireEvent.change(screen.getByRole('textbox',{name:'نص دور المحقّق'}),{target:{value:'تسجيل المحقّق الخاص بي'}});
  const file=new File([new Uint8Array([1,2,3])],'seer.mp3',{type:'audio/mpeg'});
  fireEvent.change(screen.getByLabelText('رفع تسجيل دور المحقّق'),{target:{files:[file]}});
  await screen.findByText('رُفع التسجيل. استمع إليه، ثم احفظ التعديلات لتفعيله في اللعبة.');
  expect(fetch).toHaveBeenCalledWith('/api/audio',expect.objectContaining({method:'POST',credentials:'same-origin',body:file,headers:{'Content-Type':'audio/mpeg'}}));
  fireEvent.change(screen.getByRole('slider',{name:'مستوى دور المحقّق'}),{target:{value:'35'}});
  expect(JSON.parse(screen.getByTestId('settings').textContent!)[key]).toEqual({enabled:true,volume:35,script:'تسجيل المحقّق الخاص بي',assetId,fileName:'seer.mp3'});
  expect(screen.getByLabelText('معاينة دور المحقّق').getAttribute('src')).toBe('/api/audio?id='+assetId);
  expect(screen.getByText('seer.mp3')).toBeVisible();
 });
 it('preserves the previous recording when upload fails and refuses non-MP3 input',async()=>{
  const fetch=vi.fn().mockResolvedValue(Response.json({error:'ملف MP3 غير صالح.'},{status:400}));vi.stubGlobal('fetch',fetch);
  render(<Wrapper initial={{...seedData.settings,audioLibrary:{[key]:{assetId,enabled:true,volume:80,fileName:'old.mp3'}}}}/>);
  fireEvent.change(screen.getByLabelText('رفع تسجيل دور المحقّق'),{target:{files:[new File(['wrong'],'wrong.wav')]}});
  expect(fetch).not.toHaveBeenCalled();expect(screen.getByRole('alert')).toHaveTextContent('اختر ملف MP3');
  fireEvent.change(screen.getByLabelText('رفع تسجيل دور المحقّق'),{target:{files:[new File(['wrong'],'wrong.mp3')]}});
  await waitFor(()=>expect(screen.getByRole('alert')).toHaveTextContent('ملف MP3 غير صالح'));
  expect(JSON.parse(screen.getByTestId('settings').textContent!)[key].assetId).toBe(assetId);
  expect(screen.getByLabelText('معاينة دور المحقّق').getAttribute('src')).toContain(assetId);
 });
 it('restores default without discarding the recording script or volume and mute preferences',()=>{
  render(<Wrapper initial={{...seedData.settings,audioLibrary:{[key]:{assetId:nextId,enabled:false,volume:45,script:'نص محفوظ',fileName:'new.mp3'}}}}/>);
  fireEvent.click(screen.getByRole('button',{name:'استعادة الصوت الافتراضي'}));
  expect(JSON.parse(screen.getByTestId('settings').textContent!)[key]).toEqual({enabled:false,volume:45,script:'نص محفوظ'});
  expect(screen.queryByLabelText('معاينة دور المحقّق')).toBeNull();
  expect(screen.getByLabelText('معاينة الصوت الافتراضي لـ دور المحقّق')).toHaveAttribute('preload','none');
  expect(screen.getByRole('button',{name:'استعادة الصوت الافتراضي'})).toBeDisabled();
 });
 it('shows the inherited shared default beside a game recording and keeps it on restore',()=>{
  render(<Wrapper initial={{...seedData.settings,audioLibrary:{'global.finish':{assetId,enabled:true,volume:100,fileName:'shared-win.mp3'},'jarimah.finish':{assetId:nextId,enabled:true,volume:80,fileName:'night-win.mp3'}}}}/>);
  fireEvent.click(screen.getByRole('button',{name:/الفوز ونهاية المباراة/}));
  expect(screen.getByLabelText('معاينة الصوت الافتراضي لـ الفوز ونهاية المباراة')).toHaveAttribute('src','/api/audio?id='+assetId);
  expect(screen.getByText('shared-win.mp3')).toBeVisible();expect(screen.getByText('night-win.mp3')).toBeVisible();
  fireEvent.click(screen.getByRole('button',{name:'استعادة الصوت الافتراضي'}));
  expect(screen.queryByLabelText('معاينة الفوز ونهاية المباراة')).toBeNull();
  expect(screen.getByLabelText('معاينة الصوت الافتراضي لـ الفوز ونهاية المباراة')).toHaveAttribute('src','/api/audio?id='+assetId);
  const library=JSON.parse(screen.getByTestId('settings').textContent!);
  expect(library['jarimah.finish']).toEqual({enabled:true,volume:80});expect(library['global.finish'].assetId).toBe(assetId);
 });
});
describe('audio settings boundaries',()=>{
 it('rejects unknown slots, external URLs and invalid volumes while accepting all catalog slots',()=>{
  expect(audioLibrarySchema.safeParse({'global.finish':{enabled:false,volume:100,assetId}}).success).toBe(true);
  for(const value of [{'unknown.finish':{enabled:true,volume:50}}, {'global.finish':{enabled:true,volume:101}}, {'global.finish':{enabled:true,volume:50,assetId:'https://example.test/a.mp3'}}, {'global.finish':{enabled:true,volume:50,url:'https://example.test/a.mp3'}}])expect(audioLibrarySchema.safeParse(value).success).toBe(false);
  expect(audioLibrarySchema.safeParse(Object.fromEntries(AUDIO_SLOTS.map(slot=>[slot.key,{enabled:true,volume:100}]))).success).toBe(true);
  expect(AUDIO_SLOTS.length).toBeLessThanOrEqual(200);
 });
 it('exports all roles and nine game endings with edited scripts and privacy guidance',()=>{
  const sheet=audioRecordingSheet({[key]:{enabled:true,volume:100,script:'تسجيل المحقّق المخصص'}});
  expect(sheet).toContain('تسجيل المحقّق المخصص');expect(sheet).toContain('crime.narration.doctor.mp3');
  for(const id of ['wolf','minion','mason','seer','robber','troublemaker','insomniac','hunter','villager','tanner','doppelganger'])expect(sheet).toContain('jarimah.narration.'+id+'.mp3');
  for(const game of ['letters','quiz','crime','live','jarimah','words','hive','salfa','guess'])expect(sheet).toContain(game+'.finish.mp3');
  expect(sheet).toContain('لا تُبث تلقائيًا عند كشف البطاقات');
 });
});
