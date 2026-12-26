import {cleanup,fireEvent,render,screen} from '@testing-library/react';
import {afterEach,describe,expect,it,vi} from 'vitest';
import ScreenAppearance from './ScreenAppearance';
import {screenPreferences,defaultScreenPreferences} from '@/lib/screen-preferences';
import {upgradeHomeCopy} from '@/lib/home-copy-upgrade';
import type {SiteSettings} from '@/lib/types';
afterEach(cleanup);
describe('safe display customization',()=>{
 it('ignores malformed stored values and defaults to a bright balanced display',()=>{expect(screenPreferences({theme:'javascript:',size:999,layout:'admin',members:'false'})).toEqual(defaultScreenPreferences);});
 it('changes display preferences without any game commands',()=>{const change=vi.fn();render(<ScreenAppearance value={defaultScreenPreferences} change={change} close={()=>{}}/>);fireEvent.click(screen.getByRole('button',{name:'كبير'}));expect(change).toHaveBeenCalledWith({...defaultScreenPreferences,size:1.2});fireEvent.click(screen.getByRole('button',{name:'ليلي'}));expect(change).toHaveBeenLastCalledWith({...defaultScreenPreferences,theme:'dark'});});
 it('updates old feature defaults while retaining custom admin copy',()=>{const updated=upgradeHomeCopy({featuresTitle:'أنتم تجمعوا،',featureScreenTitle:'نص مخصص',showFeatures:false} as SiteSettings);expect(updated.featuresTitle).toBe('لمّتكم أحلى،');expect(updated.featureScreenTitle).toBe('نص مخصص');expect(updated.showFeatures).toBe(false);});
});
