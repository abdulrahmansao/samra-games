import {describe,it,expect} from 'vitest';
import {accountReturnView,actorCardUrl,legacySessionPath,moderatorReaderUrl,sessionPath,sessionTarget,sessionUrl} from './session-links';

describe('session URL governance',()=>{
  it('returns from account signup to an exact session without accepting external or privileged URL parameters',()=>{
    expect(accountReturnView('room/123456')).toBe('room/123456');
    expect(accountReturnView('account')).toBe('account');
    for(const value of [null,'https://evil.test','//evil.test','room/123456?host=1','room/123456/extra','room/12345'])expect(accountReturnView(value)).toBe('home');
  });
  it('keeps join, play, and public screen destinations distinct on the current origin',()=>{
    expect(sessionUrl('١٢٣٤٥٦','https://samra.example/nested?token=secret','join')).toBe('https://samra.example/join/123456');
    expect(sessionPath('123456')).toBe('/sessions/123456');
    expect(sessionUrl('123456','https://samra.example','screen')).toBe('https://samra.example/screen/123456');
    expect(sessionTarget('123456','screen')).toEqual({to:'/screen/$code',params:{code:'123456'},hash:''});
  });
  it('rejects traversal, extra parameters and malformed room codes',()=>{
    for(const code of ['../admin','123456?role=host','123456#secret','12345','1234567'])expect(()=>sessionPath(code)).toThrow();
    expect(()=>sessionUrl('123456','javascript:alert(1)')).toThrow();
  });
  it('redirects only recognized legacy room invitations',()=>{
    expect(legacySessionPath('#join/123456')).toBe('/join/123456');
    expect(legacySessionPath('room/123456')).toBe('/sessions/123456');
    expect(legacySessionPath('#word-actor/123456/private')).toBeNull();
    expect(legacySessionPath('#room/123456/anything')).toBeNull();
  });
  it('keeps private reader/actor access out of general screen links and query strings',()=>{
    const token='a'.repeat(48),actor=new URL(actorCardUrl('123456',token,'https://samra.example'));
    expect(actor.search).toBe('');expect(actor.pathname).toBe('/');expect(actor.hash).toContain(token);
    expect(moderatorReaderUrl('123456','https://samra.example')).toBe('https://samra.example/#letters-reader/123456');
    expect(sessionUrl('123456','https://samra.example','screen')).not.toContain(token);
    expect(()=>actorCardUrl('123456','short','https://samra.example')).toThrow();
  });
});
