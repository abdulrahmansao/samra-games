import {afterEach,expect,it,vi} from 'vitest';
import {cleanup,render,screen} from '@testing-library/react';
import type {ReactNode} from 'react';
import MobileHeroGames from './MobileHeroGames';
import {seedData} from '@/lib/seed';
vi.mock('@tanstack/react-router',()=>({Link:({params,children,'aria-label':label}:{params:{slug:string};children:ReactNode;'aria-label':string})=><a href={`/games/${params.slug}`} aria-label={label}>{children}</a>}));
afterEach(cleanup);
it('navigates to four existing public game pages, never a session or paid launch',()=>{
  render(<MobileHeroGames games={seedData.games}/>);
  expect(screen.getAllByRole('link').map(link=>link.getAttribute('href'))).toEqual(['/games/huroof-wa-aloof','/games/tahaddi-samra','/games/mafia','/games/wala-kelma']);
});
it('does not offer a disabled game',()=>{
  render(<MobileHeroGames games={seedData.games.map(game=>({...game,enabled:game.engine!=='crime'}))}/>);
  expect(screen.getAllByRole('link').map(link=>link.getAttribute('href'))).not.toContain('/games/mafia');
});