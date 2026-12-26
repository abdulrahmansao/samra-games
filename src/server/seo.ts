import {buildSitemap,isPublicSeoPath,SITE_ORIGIN} from '@/lib/seo';

export async function sitemap() {
  try {
    const {readPublicCatalog}=await import('./public-catalog');
    const {data}=await readPublicCatalog();
    return new Response(buildSitemap(data.games),{headers:{'Content-Type':'application/xml; charset=utf-8','Cache-Control':'public, max-age=60','X-Content-Type-Options':'nosniff'}});
  } catch {
    // Do not replace an existing sitemap with an empty/successful response during an outage.
    return new Response('Sitemap temporarily unavailable',{status:503,headers:{'Retry-After':'60','Cache-Control':'no-store','X-Robots-Tag':'noindex'}});
  }
}
export function withSeoHeaders(request:Request,response:Response) {
  const url=new URL(request.url);
  const indexable=url.hostname===new URL(SITE_ORIGIN).hostname && isPublicSeoPath(url.pathname) && response.status<400;
  if(indexable)return response;
  const headers=new Headers(response.headers);
  headers.set('X-Robots-Tag','noindex, nofollow');
  return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
}
