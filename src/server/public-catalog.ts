import {readPlatform} from '@/lib/store';
import {projectPublicCatalog} from '@/lib/public-catalog';
import type {PublicCatalog} from '@/lib/public-catalog';

let cached:{value:PublicCatalog;expiresAt:number}|undefined;
let pending:Promise<PublicCatalog>|undefined;

// No principal, request headers, cookies or per-account data enter this projection.
export async function readPublicCatalog() {
  if(cached && cached.expiresAt>Date.now())return cached.value;
  if(pending)return pending;
  pending=readPlatform(null).then(({data})=>{
    const value=projectPublicCatalog(data);
    cached={value,expiresAt:Date.now()+30_000};
    return value;
  }).finally(()=>{pending=undefined;});
  return pending;
}
