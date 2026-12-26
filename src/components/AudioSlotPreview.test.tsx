import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
import {AUDIO_SLOTS} from '@/lib/audio-catalog';
import AudioSlotPreview from './AudioSlotPreview';

const {start}=vi.hoisted(()=>({start:vi.fn()}));
vi.mock('@/lib/game-audio',()=>({startDefaultAudioPreview:start}));
const slot=AUDIO_SLOTS.find(row=>row.key==='jarimah.finish')!;
const assetId='a'.repeat(64),nextId='b'.repeat(64);
beforeEach(()=>{vi.spyOn(HTMLMediaElement.prototype,'pause').mockImplementation(()=>{});start.mockReset();});
afterEach(()=>{cleanup();vi.restoreAllMocks();});

describe('audio comparisons',()=>{
 it('stops the default when the uploaded sample plays and stops both on close',()=>{
  const stop=vi.fn();start.mockReturnValue({stop,ready:Promise.resolve()});
  const {unmount}=render(<AudioSlotPreview slot={slot} clip={{assetId,enabled:true,volume:45,fileName:'فوز.mp3'}}/>);
  const original=screen.getByLabelText('معاينة الصوت الافتراضي لـ الفوز ونهاية المباراة') as HTMLAudioElement;
  fireEvent.play(original);expect(original.preload).toBe('none');expect(start).not.toHaveBeenCalled();
  const custom=screen.getByLabelText('معاينة الفوز ونهاية المباراة') as HTMLAudioElement;
  fireEvent.play(custom);expect(original.pause).toHaveBeenCalled();expect(custom.volume).toBe(.45);
  const pause=vi.spyOn(custom,'pause');unmount();expect(pause).toHaveBeenCalled();
 });
 it('pauses the other file preview and cancels previews on replacement or backgrounding',()=>{
  const stop=vi.fn();start.mockReturnValue({stop,ready:Promise.resolve()});
  const {rerender}=render(<AudioSlotPreview slot={slot} shared={{assetId,enabled:true,volume:100}} clip={{assetId:nextId,enabled:true,volume:80}}/>);
  const original=screen.getByLabelText('معاينة الصوت الافتراضي لـ الفوز ونهاية المباراة') as HTMLAudioElement;
  const custom=screen.getByLabelText('معاينة الفوز ونهاية المباراة') as HTMLAudioElement;
  const pauseOriginal=vi.spyOn(original,'pause'),pauseCustom=vi.spyOn(custom,'pause');
  fireEvent.play(custom);expect(pauseOriginal).toHaveBeenCalled();
  fireEvent.play(original);expect(pauseCustom).toHaveBeenCalled();
  rerender(<AudioSlotPreview slot={slot}/>);expect(pauseOriginal).toHaveBeenCalled();expect(pauseCustom).toHaveBeenCalled();
  const packaged=screen.getByLabelText('معاينة الصوت الافتراضي لـ الفوز ونهاية المباراة');
  fireEvent.play(packaged);fireEvent(window,new Event('pagehide'));expect(HTMLMediaElement.prototype.pause).toHaveBeenCalled();
  expect(packaged).toHaveAttribute('preload','none');
 });
 it('reports a failed default preview, but ignores an old failure after switching to a file',async()=>{
  let reject:(reason:Error)=>void=()=>{};
  start.mockImplementation(()=>({stop:vi.fn(),ready:new Promise<void>((_,fail)=>{reject=fail;})}));
  render(<AudioSlotPreview slot={{...slot,key:'test.legacy',kind:'effect'}} clip={{assetId,enabled:true,volume:100}}/>);
  fireEvent.click(screen.getByRole('button',{name:/سماع الصوت الافتراضي/}));
  reject(new Error('blocked'));
  await waitFor(()=>expect(screen.getByRole('alert')).toHaveTextContent('تعذّر تشغيل المعاينة'));
  fireEvent.click(screen.getByRole('button',{name:/سماع الصوت الافتراضي/}));
  fireEvent.play(screen.getByLabelText('معاينة الفوز ونهاية المباراة'));
  reject(new Error('late'));
  await waitFor(()=>expect(screen.queryByRole('alert')).toBeNull());
 });
});
