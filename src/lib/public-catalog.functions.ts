import {createServerFn} from '@tanstack/react-start';

export const getPublicCatalog=createServerFn({method:'GET'}).handler(async()=>{
  const {readPublicCatalog}=await import('@/server/public-catalog');
  return readPublicCatalog();
});
