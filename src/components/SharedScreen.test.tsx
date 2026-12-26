import {afterEach,describe,it,expect,vi} from 'vitest';
import {act,cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
import {StrictMode} from 'react';
import SharedScreen,{screenPollDelay} from './SharedScreen';
import {ApiFailure,fetchJson,postJson} from '@/lib/client-api';
import {publicScreen} from '@/lib/public-screen';

vi.mock('@/lib/client-api',async importOriginal=>({...await importOriginal<typeof import('@/lib/client-api')>(),fetchJson:vi.fn(),postJson:vi.fn()}));
afterEach(()=>{cleanup();vi.restoreAllMocks();vi.resetAllMocks();window.history.replaceState(null,'','/');});
const snapshot=()=>publicScreen('123456','guess',{title:'جلسة الشاشة الآمنة',phase:'playing',round:1,players:[{id:'p1',name:'يامن'}],scores:{p1:2}},Date.now());

describe('shared screen connection',()=>{
  it('pairs without asking for the host login and never adds a player seat',async()=>{
    vi.mocked(fetchJson).mockRejectedValueOnce(new ApiFailure('أدخل رمز الربط',403)).mockResolvedValue(snapshot());
    vi.mocked(postJson).mockResolvedValue({paired:true});
    render(<SharedScreen code="123456"/>);
    const input=await screen.findByLabelText('رمز ربط الشاشة');
    fireEvent.change(input,{target:{value:'١٢٣٤٥٦٧٨'}});fireEvent.click(screen.getByRole('button',{name:'عرض اللعبة'}));
    await screen.findByRole('heading',{name:'جلسة الشاشة الآمنة'});
    expect(postJson).toHaveBeenCalledWith('/api/screen',{op:'pair',code:'123456',pairCode:'12345678'});
    expect(postJson).not.toHaveBeenCalledWith('/api/rooms',expect.anything());
    expect(screen.queryByRole('button',{name:/ابدأ|احكم|صوّت/})).toBeNull();
  });
  it('clears the previous board when the host revokes pairing',async()=>{
    vi.mocked(fetchJson).mockResolvedValueOnce(snapshot()).mockRejectedValue(new ApiFailure('فصل المضيف الشاشة',403));
    render(<SharedScreen code="123456"/>);
    await screen.findByRole('heading',{name:'جلسة الشاشة الآمنة'});
    await waitFor(()=>expect(screen.queryByRole('heading',{name:'جلسة الشاشة الآمنة'})).toBeNull(),{timeout:2500});
    expect(screen.getByLabelText('رمز ربط الشاشة')).toBeInTheDocument();
    expect(screen.queryByText('يامن')).toBeNull();
  });

  it('removes the automatic pairing capability before sending it and waits for its claim before polling',async()=>{
    window.history.replaceState(null,'','/screen/123456#pair=87654321');
    let complete!:(value:{paired:boolean})=>void;
    const pending=new Promise<{paired:boolean}>(resolve=>{complete=resolve;});
    vi.mocked(postJson).mockImplementation(()=>{
      expect(window.location.hash).toBe('');
      expect(window.location.pathname).toBe('/screen/123456');
      return pending;
    });
    vi.mocked(fetchJson).mockResolvedValue(snapshot());
    render(<StrictMode><SharedScreen code="123456"/></StrictMode>);
    expect(postJson).toHaveBeenCalledTimes(1);
    expect(postJson).toHaveBeenCalledWith('/api/screen',{op:'pair',code:'123456',pairCode:'87654321'});
    expect(fetchJson).not.toHaveBeenCalled();
    await act(async()=>{complete({paired:true});await pending;});
    await screen.findByRole('heading',{name:'جلسة الشاشة الآمنة'});
    expect(fetchJson).toHaveBeenCalledTimes(1);
    expect(fetchJson).toHaveBeenCalledWith('/api/screen?code=123456',expect.objectContaining({signal:expect.any(AbortSignal)}),true);
    expect(vi.mocked(postJson).mock.calls.every(([url])=>url==='/api/screen')).toBe(true);
    expect(window.location.hash).toBe('');
  });

  it('allows manual recovery after an expired automatic claim without replaying the old capability',async()=>{
    window.history.replaceState(null,'','/screen/123456#pair=87654321');
    vi.mocked(postJson).mockRejectedValueOnce(new ApiFailure('انتهى رمز الربط',410)).mockResolvedValue({paired:true});
    vi.mocked(fetchJson).mockResolvedValue(snapshot());
    render(<StrictMode><SharedScreen code="123456"/></StrictMode>);
    const input=await screen.findByLabelText('رمز ربط الشاشة');
    expect(screen.getByRole('alert')).toHaveTextContent('انتهى رمز الربط');
    expect(fetchJson).not.toHaveBeenCalled();
    fireEvent.change(input,{target:{value:'12345678'}});
    fireEvent.click(screen.getByRole('button',{name:'عرض اللعبة'}));
    await screen.findByRole('heading',{name:'جلسة الشاشة الآمنة'});
    expect(postJson).toHaveBeenCalledTimes(2);
    expect(postJson).toHaveBeenLastCalledWith('/api/screen',{op:'pair',code:'123456',pairCode:'12345678'});
    expect(window.location.hash).toBe('');
  });

  it('does not send malformed fragment credentials to the server or leave them in the address',async()=>{
    window.history.replaceState(null,'','/screen/123456#pair=87654321&host=1');
    vi.mocked(fetchJson).mockRejectedValue(new ApiFailure('أدخل رمز الربط',403));
    render(<SharedScreen code="123456"/>);
    await screen.findByLabelText('رمز ربط الشاشة');
    expect(postJson).not.toHaveBeenCalled();
    expect(window.location.hash).toBe('');
  });

  it('keeps the last verified screen on a 304 and sends its safe conditional tag',async()=>{
    vi.mocked(fetchJson).mockResolvedValueOnce({...snapshot(),pollTag:'"safe-tag"'}).mockResolvedValue(null);
    render(<SharedScreen code="123456"/>);
    await screen.findByRole('heading',{name:'جلسة الشاشة الآمنة'});
    await waitFor(()=>expect(fetchJson).toHaveBeenCalledTimes(2),{timeout:2000});
    expect(fetchJson).toHaveBeenLastCalledWith('/api/screen?code=123456',expect.objectContaining({headers:{'If-None-Match':'"safe-tag"'}}),true);
    expect(screen.getByRole('heading',{name:'جلسة الشاشة الآمنة'})).toBeVisible();
  });

  it('allows a TV remote to open the session menu, enter digits, switch and exit',async()=>{
    vi.mocked(fetchJson).mockResolvedValue(snapshot());const change=vi.fn();
    render(<SharedScreen code="123456" onSessionChange={change}/>);
    await screen.findByRole('heading',{name:'جلسة الشاشة الآمنة'});
    fireEvent.keyDown(document,{key:'Escape'});
    expect(screen.getByRole('dialog')).toBeVisible();expect(screen.getByLabelText('رقم الجلسة')).toHaveFocus();
    fireEvent.keyDown(screen.getByLabelText('رقم الجلسة'),{key:'ArrowDown'});
    expect(screen.getByRole('button',{name:'1'})).toHaveFocus();
    fireEvent.keyDown(document.activeElement!,{key:'ArrowRight'});expect(screen.getByRole('button',{name:'2'})).toHaveFocus();
    fireEvent.click(document.activeElement!);expect(screen.getByLabelText('رقم الجلسة')).toHaveValue('2');
    fireEvent.change(screen.getByLabelText('رقم الجلسة'),{target:{value:'٦٥٤٣٢١'}});
    fireEvent.click(screen.getByRole('button',{name:'فتح الجلسة'}));expect(change).toHaveBeenCalledWith('654321');
    fireEvent.keyDown(document,{key:'Escape'});expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('button',{name:'تبديل الجلسة'})).toHaveFocus();
    expect(screen.getByRole('link',{name:'الخروج إلى الرئيسية'})).toHaveAttribute('href','/');
  });

  it('aborts an obsolete screen request and never renders it after switching sessions',async()=>{
    let finish!:(value:ReturnType<typeof snapshot>)=>void;
    vi.mocked(fetchJson).mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve;})).mockResolvedValue({...snapshot(),code:'654321',title:'الجلسة الجديدة'});
    const {rerender}=render(<SharedScreen code="123456"/>);
    const signal=vi.mocked(fetchJson).mock.calls[0][1]?.signal;
    rerender(<SharedScreen code="654321"/>);expect(signal?.aborted).toBe(true);
    await screen.findByRole('heading',{name:'الجلسة الجديدة'});
    await act(async()=>{finish(snapshot());});
    expect(screen.queryByRole('heading',{name:'جلسة الشاشة الآمنة'})).toBeNull();
  });

  it('bases active polling on elapsed network time and backs off failed connections',()=>{
    expect(screenPollDelay('question',300)).toBe(450);
    expect(screenPollDelay('question',2000)).toBe(180);
    expect(screenPollDelay('lobby',300)).toBe(1500);
    expect(screenPollDelay('question',300,3)).toBe(5700);
    expect(screenPollDelay('finished',0)).toBe(4000);
  });
});
