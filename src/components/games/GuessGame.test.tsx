import {afterEach,describe,expect,it,vi} from 'vitest';
import {cleanup,fireEvent,render,screen,waitFor,within} from '@testing-library/react';
import GuessGame from './GuessGame';
import GuessView from './GuessView';
import {createRoom,useRoom} from '@/lib/room-client';
import {defaultGuessSettings} from '@/lib/guess-bank';
import {actGuess,initializeGuess,viewGuess} from '@/lib/guess-room';
import type {AppData,GameConfig} from '@/lib/types';

const navigate=vi.hoisted(()=>vi.fn().mockResolvedValue(undefined));
vi.mock('@tanstack/react-router',()=>({useNavigate:()=>navigate}));
vi.mock('@/lib/room-client',()=>({createRoom:vi.fn(),useRoom:vi.fn()}));
vi.mock('@/hooks/use-game-audio',()=>({useStageSound:vi.fn(),playGameCue:vi.fn()}));
vi.mock('../RoomInvite',()=>({default:()=>null}));

const config={id:'guess-test',engine:'guess',title:'تحدي الصور',description:'',enabled:true,badge:'',players:'2',duration:'',color:'#7655b4',order:0,settings:defaultGuessSettings} satisfies GameConfig;
afterEach(()=>{cleanup();vi.clearAllMocks();});

describe('guess host setup and host-only screen',()=>{
 it('creates a host-only challenge with actual category, difficulty and round selections',async()=>{
  vi.mocked(createRoom).mockResolvedValue('123456');
  render(<GuessGame data={{} as AppData} config={config} onExit={vi.fn()} playerName="عبدالرحمن"/>);
  fireEvent.click(screen.getByRole('button',{name:/أدير فقط/}));
  fireEvent.click(screen.getByRole('button',{name:/أعلام ودول/}));
  fireEvent.click(within(screen.getByRole('group',{name:'مستوى الصعوبة'})).getByRole('button',{name:/خبير/}));
  fireEvent.click(within(screen.getByRole('group',{name:'عدد الجولات'})).getByRole('button',{name:/٥/}));
  fireEvent.click(screen.getByRole('button',{name:'افتح التحدي'}));
  await waitFor(()=>expect(createRoom).toHaveBeenCalledWith('guess','guess-test',expect.objectContaining({hostMode:'host-only',categoryId:'world-flags',difficulty:'expert',roundLimit:5})));
  expect(navigate).toHaveBeenCalledWith({to:'/sessions/$code',params:{code:'123456'},hash:''});
 });

 it('shows management status, not a secret-card or readiness control, for a nonplaying host',()=>{
  const lobby=initializeGuess(config,{categoryId:'world-flags',hostMode:'host-only'},{} as AppData);
  lobby.players.push({id:'one',name:'أمل'},{id:'two',name:'سارة'});
  const state=actGuess(lobby,{id:'_host',host:true},'start',{});
  vi.mocked(useRoom).mockReturnValue({room:{code:'123456',kind:'guess',host:true,playerId:'_host',revision:1,turnKey:'test',updatedAt:'',view:viewGuess(state,{id:'_host',host:true})},loading:false,error:'',busy:false,act:vi.fn(),refresh:vi.fn()});
  render(<GuessView code="123456" onExit={vi.fn()}/>);
  expect(screen.getByRole('heading',{name:'ننتظر جاهزية اللاعبين'})).toBeInTheDocument();
  expect(screen.queryByRole('button',{name:'اكشف صورتي السرية'})).not.toBeInTheDocument();
  expect(screen.queryByRole('button',{name:/حفظتها/})).not.toBeInTheDocument();
  for(const card of Object.values(state.secrets))expect(screen.queryByAltText(card.label)).not.toBeInTheDocument();
 });
});
