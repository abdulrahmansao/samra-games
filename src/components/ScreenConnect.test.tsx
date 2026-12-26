import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {act,cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
import {StrictMode} from 'react';
import ScreenConnect from './ScreenConnect';
import {ApiFailure,postJson} from '@/lib/client-api';
import {createScreenPresentation} from '@/lib/screen-presentation';

vi.mock('@/lib/client-api',async original=>({...await original<typeof import('@/lib/client-api')>(),postJson:vi.fn()}));
vi.mock('@/lib/screen-presentation',async original=>({...await original<typeof import('@/lib/screen-presentation')>(),createScreenPresentation:vi.fn()}));
const pending={pairCode:'12345678',pairExpiresAt:Date.now()+600_000,screenExpiresAt:Date.now()+43_200_000};
beforeEach(()=>{HTMLDialogElement.prototype.showModal=vi.fn(function(this:HTMLDialogElement){this.setAttribute('open','');});vi.mocked(createScreenPresentation).mockReturnValue(null);});
afterEach(()=>{cleanup();vi.resetAllMocks();});

describe('screen connection flow',()=>{
  it('prepares only one pairing in StrictMode and launches the native picker directly from the tap',async()=>{
    const start=vi.fn().mockRejectedValue(new DOMException('cancelled','NotAllowedError'));
    vi.mocked(createScreenPresentation).mockReturnValue({start});
    vi.mocked(postJson).mockImplementation(async(_url,body)=> (body as {op:string}).op==='status'?{active:false}:pending);
    render(<StrictMode><ScreenConnect code="123450" onClose={()=>{}}/></StrictMode>);
    const button=await screen.findByRole('button',{name:'اختيار شاشة'});
    expect(postJson).toHaveBeenCalledTimes(2);
    expect(createScreenPresentation).toHaveBeenCalledWith(expect.stringMatching(/\/screen\/123450#pair=12345678$/));
    fireEvent.click(button);
    expect(start).toHaveBeenCalledTimes(1);
    await screen.findByText('لم يتم اختيار شاشة. يمكنك المحاولة مجددًا.');
    expect(screen.queryByText('شاشة مرتبطة بهذه الجلسة')).toBeNull();
    expect(postJson).toHaveBeenCalledTimes(2);
  });
  it('never issues or rotates a code just by opening an already paired session',async()=>{
    vi.mocked(postJson).mockResolvedValue({active:true});
    render(<ScreenConnect code="123451" onClose={()=>{}}/>);
    await screen.findByText('شاشة مرتبطة بهذه الجلسة');
    expect(postJson).toHaveBeenCalledExactlyOnceWith('/api/screen',{op:'status',code:'123451'});
    expect(screen.queryByRole('button',{name:'اختيار شاشة'})).toBeNull();
  });
  it('shows a compact code and QR fallback without claiming direct casting support',async()=>{
    vi.mocked(postJson).mockImplementation(async(_url,body)=> (body as {op:string}).op==='status'?{active:false}:pending);
    render(<ScreenConnect code="123452" onClose={()=>{}}/>);
    await screen.findByText('1234 5678');
    expect(screen.getByRole('img',{name:'رمز QR لربط جهاز العرض مرة واحدة'})).toBeVisible();
    expect(screen.queryByRole('button',{name:'اختيار شاشة'})).toBeNull();
    expect(screen.getByRole('link',{name:'فتح العرض العام'})).toHaveAttribute('href',expect.stringMatching(/\/screen\/123452$/));
    expect(screen.getByText('لم تظهر شاشتك؟').closest('details')).not.toHaveAttribute('open');
  });
  it('asks explicitly before replacing a screen and marks only that action as replacement',async()=>{
    vi.mocked(postJson).mockResolvedValueOnce({active:true}).mockResolvedValue(pending);
    render(<ScreenConnect code="123453" onClose={()=>{}}/>);
    fireEvent.click(await screen.findByRole('button',{name:'فصل وربط شاشة أخرى'}));
    await screen.findByText('1234 5678');
    expect(postJson).toHaveBeenLastCalledWith('/api/screen',{op:'issue',code:'123453',replace:true});
  });
  it('recovers an already paired screen if another tab claims it during preparation',async()=>{
    vi.mocked(postJson).mockResolvedValueOnce({active:false}).mockRejectedValueOnce(new ApiFailure('شاشة مرتبطة',409)).mockResolvedValueOnce({active:true});
    render(<ScreenConnect code="123454" onClose={()=>{}}/>);
    await screen.findByText('شاشة مرتبطة بهذه الجلسة');
    expect(postJson).toHaveBeenNthCalledWith(2,'/api/screen',{op:'issue',code:'123454',replace:false});
    expect(screen.queryByText('1234 5678')).toBeNull();
  });

});
