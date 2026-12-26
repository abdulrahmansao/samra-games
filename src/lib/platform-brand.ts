import type {SiteSettings} from './types';

export const PLATFORM_NAME='ألعاب سمرة';

export function upgradeBrandSettings(settings:SiteSettings,fromVersion:number):SiteSettings {
  const oldName=settings.siteName.trim().normalize('NFKC').replace(/\p{M}/gu,'');
  if(fromVersion<7 && (oldName==='سمر'||oldName==='سلمى'))return {...settings,siteName:PLATFORM_NAME};
  return settings;
}
