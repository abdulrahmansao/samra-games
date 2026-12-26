export interface ScreenPreferences {theme:'light'|'dark';size:1|1.2|1.4;layout:'balanced'|'question'|'board';members:boolean;motion:boolean}
export const defaultScreenPreferences:ScreenPreferences={theme:'light',size:1,layout:'balanced',members:true,motion:true};
export function screenPreferences(raw:unknown):ScreenPreferences{
  const v=raw&&typeof raw==='object'?raw as Partial<ScreenPreferences>:{};
  return {theme:v.theme==='dark'?'dark':'light',size:v.size===1.2||v.size===1.4?v.size:1,
    layout:v.layout==='question'||v.layout==='board'?v.layout:'balanced',members:v.members!==false,motion:v.motion!==false};
}
