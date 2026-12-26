import {QueryClient} from '@tanstack/react-query';
import {createMemoryHistory,createRouter,isNotFound} from '@tanstack/react-router';
import {describe,it,expect} from 'vitest';
import {routeTree} from '@/routeTree.gen';
import {sessionTarget} from '@/lib/session-links';
import {Route as ScreenRoute} from '@/routes/screen.$code';
import {Route as JoinRoute} from '@/routes/join.$code';
import {Route as PlayRoute} from '@/routes/sessions.$code';

function router(){return createRouter({routeTree,history:createMemoryHistory({initialEntries:['/#room/123456']}),context:{queryClient:new QueryClient()}});}
describe('canonical session routes',()=>{
  it.each([['/join/123456','/join/$code'],['/sessions/123456','/sessions/$code'],['/screen/123456','/screen/$code']])('matches a direct visit or refresh to %s', (path,routeId)=>{
    const match=router().matchRoutes(path).at(-1);
    expect(match?.routeId).toBe(routeId);expect(match?.params).toMatchObject({code:'123456'});
  });
  it('builds canonical destinations without retaining a legacy room hash',()=>{
    for(const view of ['join','play','screen'] as const){
      const destination=router().buildLocation(sessionTarget('654321',view));
      expect(destination.href).toBe(`/${view==='play'?'sessions':view}/654321`);
      expect(destination.hash).toBe('');
    }
  });
  it('rejects malformed direct URL parameters before mounting session views',()=>{
    for(const route of [ScreenRoute,JoinRoute,PlayRoute]){
      try{(route.options.beforeLoad as (context:unknown)=>unknown)({params:{code:'123456-host'}});throw new Error('Invalid code accepted');}
      catch(error){expect(isNotFound(error)).toBe(true);}
    }
  });
});
