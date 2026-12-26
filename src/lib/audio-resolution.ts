import {audioAssetUrl,validAudioAssetId,type AudioLibrary} from './audio-catalog';
import {packagedSlot,type PackagedClip} from './packaged-audio';
export interface ResolvedClip {url:string;enabled:boolean;volume:number;metadata?:PackagedClip;}
/** Explicit disables win; script/level-only edits inherit the selected recording. */
export function resolveAudio(library:AudioLibrary,key:string,globalKey?:string):ResolvedClip|undefined{
  const scoped=library[key],global=globalKey?library[globalKey]:undefined;
  if(scoped?.enabled===false||global?.enabled===false&&!scoped?.assetId)return {url:'',enabled:false,volume:0};
  const metadata=packagedSlot(key)??(globalKey?packagedSlot(globalKey):undefined);
  const asset=scoped?.assetId??global?.assetId;
  const url=asset?(validAudioAssetId(asset)?audioAssetUrl(asset):''):metadata?.url;
  if(!url)return undefined;
  return {url,enabled:true,volume:scoped?.volume??global?.volume??100,metadata};
}