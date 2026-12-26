import {afterEach,describe,expect,it,vi} from 'vitest';
import {cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
import GameShare from './GameShare';
import {seedData} from '@/lib/seed';
const game=seedData.games.find(g=>g.engine==='letters')!;
const url='https://samra.example/games/huroof-wa-aloof';
afterEach(()=>{cleanup();vi.unstubAllGlobals();});
function device(options:Record<string,unknown>){vi.stubGlobal('navigator',options);}
describe('public game sharing',()=>{
  it('copies only the canonical game page, never a current room, query or fragment',async()=>{
    const writeText=vi.fn().mockResolvedValue(undefined);device({clipboard:{writeText}});
    render(<GameShare game={game}/>);fireEvent.click(screen.getByRole('button',{name:'نسخ رابط اللعبة'}));
    await waitFor(()=>expect(writeText).toHaveBeenCalledWith(url));
    expect(screen.getByRole('textbox')).toHaveValue(url);
    expect(screen.getByRole('status')).toHaveTextContent('تم نسخ رابط اللعبة');
  });
  it('opens the device share sheet with the game title and public link',async()=>{
    const share=vi.fn().mockResolvedValue(undefined),writeText=vi.fn();device({share,clipboard:{writeText}});
    render(<GameShare game={game}/>);fireEvent.click(screen.getByRole('button',{name:'مشاركة اللعبة'}));
    await waitFor(()=>expect(share).toHaveBeenCalledWith({title:game.title+' | ألعاب سمرة',text:`وش رأيكم نلعب ${game.title}؟`,url}));
    expect(writeText).not.toHaveBeenCalled();expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });
  it('does not copy or claim success when the user cancels sharing',async()=>{
    const writeText=vi.fn();device({share:vi.fn().mockRejectedValue(new DOMException('Cancelled','AbortError')),clipboard:{writeText}});
    render(<GameShare game={game}/>);fireEvent.click(screen.getByRole('button',{name:'مشاركة اللعبة'}));
    await waitFor(()=>expect(screen.getByRole('button',{name:'مشاركة اللعبة'})).toBeEnabled());
    expect(writeText).not.toHaveBeenCalled();expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });
  it.each(['unsupported','disallowed','failed'])('falls back to copying when device sharing is %s',async mode=>{
    const writeText=vi.fn().mockResolvedValue(undefined);
    device({clipboard:{writeText},...(mode==='disallowed'?{share:vi.fn(),canShare:()=>false}:mode==='failed'?{share:vi.fn().mockRejectedValue(new Error('denied'))}:{})});
    render(<GameShare game={game}/>);fireEvent.click(screen.getByRole('button',{name:'مشاركة اللعبة'}));
    await waitFor(()=>expect(screen.getByRole('status')).toHaveTextContent('تم نسخ رابط اللعبة'));
    expect(writeText).toHaveBeenCalledWith(url);
  });
  it('keeps a selectable link and explains manual copying when clipboard access fails',async()=>{
    device({clipboard:{writeText:vi.fn().mockRejectedValue(new Error('denied'))}});
    render(<GameShare game={game}/>);fireEvent.click(screen.getByRole('button',{name:'نسخ رابط اللعبة'}));
    await waitFor(()=>expect(screen.getByRole('status')).toHaveTextContent('اضغط على الرابط لتحديده'));
    const field=screen.getByRole('textbox') as HTMLInputElement;fireEvent.focus(field);
    expect(field.readOnly).toBe(true);expect(field.selectionStart).toBe(0);expect(field.selectionEnd).toBe(url.length);
    expect(screen.getByRole('status')).not.toHaveTextContent('تم نسخ');
  });
});
