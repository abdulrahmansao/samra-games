import {afterEach,describe,expect,it,vi} from 'vitest';
import {screenPairingUrl} from './session-links';
import {createScreenPresentation,screenPresentationError} from './screen-presentation';

afterEach(()=>vi.unstubAllGlobals());

describe('public display launch capability',()=>{
  it('builds only the public screen URL and keeps the one-use code out of HTTP query parameters',()=>{
    const url=new URL(screenPairingUrl('١٢٣٤٥٦','87654321','https://samra.example/sessions/private?host=secret#actor-token'));
    expect(url.origin).toBe('https://samra.example');
    expect(url.pathname).toBe('/screen/123456');
    expect(url.search).toBe('');
    expect(url.hash).toBe('#pair=87654321');
    expect(url.href).not.toMatch(/host|secret|actor|sessions|join/);
    expect(()=>screenPairingUrl('123456','87654321&host=1','https://samra.example')).toThrow();
    expect(()=>screenPairingUrl('../admin','87654321','https://samra.example')).toThrow();
    expect(()=>screenPairingUrl('123456','87654321','javascript:alert(1)')).toThrow();
  });

  it('requires a secure supported browser and creates a request without silently opening a device picker',()=>{
    const start=vi.fn(),requests:string[]=[];
    class PresentationRequest {constructor(url:string){requests.push(url);}start=start;}
    vi.stubGlobal('PresentationRequest',PresentationRequest);
    vi.stubGlobal('isSecureContext',false);
    const url=screenPairingUrl('123456','87654321','https://samra.example');
    expect(createScreenPresentation(url)).toBeNull();
    expect(requests).toEqual([]);
    vi.stubGlobal('isSecureContext',true);
    const request=createScreenPresentation(url);
    expect(request).toBeInstanceOf(PresentationRequest);
    expect(requests).toEqual([url]);
    expect(start).not.toHaveBeenCalled();
    vi.stubGlobal('PresentationRequest',undefined);
    expect(createScreenPresentation(url)).toBeNull();
  });

  it('falls back when receiver URLs are unsupported and distinguishes cancellation from device absence',()=>{
    vi.stubGlobal('isSecureContext',true);
    vi.stubGlobal('PresentationRequest',class {constructor(){throw new DOMException('Unsupported receiver','NotSupportedError');}});
    expect(createScreenPresentation('https://samra.example/screen/123456')).toBeNull();
    expect(screenPresentationError(new DOMException('cancel','NotAllowedError'))).toContain('لم يتم اختيار شاشة');
    expect(screenPresentationError(new DOMException('none','NotFoundError'))).toContain('رمز الربط');
    expect(screenPresentationError(new Error('internal-details'))).not.toContain('internal-details');
  });
});
