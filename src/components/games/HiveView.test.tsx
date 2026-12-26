import {afterEach,describe,expect,it,vi} from 'vitest';
import {cleanup,fireEvent,render,screen} from '@testing-library/react';
import {HiveRoomContent} from './HiveView';
import {viewHive} from '@/lib/hive-room';
import {hiveFixture,hiveQuestion,hiveHost,hiveFirst} from '@/test/hive-fixture';

afterEach(()=>cleanup());
const noOp=()=>{};
describe('Hive controls on phones',()=>{
  it('lets a player select their own team cards up to the host limit',()=>{
    const state=hiveFixture({powerLimit:3,teamPowers:[['swap','block']]}),send=vi.fn().mockResolvedValue(undefined);
    render(<HiveRoomContent v={viewHive(state,hiveFirst)} host={false} busy={false} send={send} code="123456" onExit={noOp}/>);
    fireEvent.click(screen.getByRole('button',{name:/اتصال بصديق.*اختيار البطاقة/}));
    expect(send).toHaveBeenCalledWith('selectPowers',{team:0,powers:['swap','block','friend']});
    expect(screen.getByText('٢ / ٣')).toBeVisible();
    expect(screen.queryByLabelText('العدد المسموح لكل فريق')).toBeNull();
  });
  it('offers host-only limit changes and shows no card picker at zero',()=>{
    const send=vi.fn().mockResolvedValue(undefined),state=hiveFixture({mode:'host',powerLimit:0});
    render(<HiveRoomContent v={viewHive(state,hiveHost)} host busy={false} send={send} code="123456" onExit={noOp}/>);
    expect(screen.getByRole('button',{name:/ابدأ التحدّي/})).toBeEnabled();
    expect(screen.queryByRole('button',{name:/اختيار البطاقة/})).toBeNull();
    fireEvent.change(screen.getByRole('combobox',{name:'العدد المسموح لكل فريق'}),{target:{value:'3'}});
    expect(send).toHaveBeenCalledWith('setPowerLimit',{limit:3});
  });
  it('shows a host answer only after the button and sends a team change explicitly',()=>{
    const state=hiveQuestion(),send=vi.fn().mockResolvedValue(undefined);
    state.bank[state.active!.cardIndex].options=[];
    const {rerender}=render(<HiveRoomContent v={viewHive(state,hiveHost,1500)} host busy={false} send={send} code="123456" onExit={noOp}/>);
    expect(screen.queryByText('الجواب الصحيح')).toBeNull();
    fireEvent.click(screen.getByRole('button',{name:'إظهار الجواب لي فقط'}));
    expect(screen.getByText('الجواب الصحيح')).toBeVisible();
    fireEvent.change(screen.getByRole('combobox',{name:'الفريق المجيب عن الخلية'}),{target:{value:'1'}});
    expect(send).toHaveBeenCalledWith('setAnsweringTeam',{team:1});
    fireEvent.click(screen.getByRole('button',{name:'إخفاء الجواب'}));expect(screen.queryByText('الجواب الصحيح')).toBeNull();
    rerender(<HiveRoomContent v={viewHive(state,hiveFirst,1500)} host={false} busy={false} send={send} code="123456" onExit={noOp}/>);
    expect(screen.queryByRole('button',{name:'إظهار الجواب لي فقط'})).toBeNull();
    expect(screen.queryByRole('combobox',{name:'الفريق المجيب عن الخلية'})).toBeNull();
  });
});
