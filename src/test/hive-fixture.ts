import {initializeHive,actHive} from '@/lib/hive-room';
import {seedData} from '@/lib/seed';
import type {AppData,Question} from '@/lib/types';

export const hiveHost={id:'host',host:true},hiveFirst={id:'first',host:false},hiveSecond={id:'second',host:false};
export function hiveFixture(options:Record<string,unknown>={}){
  const data:AppData={...seedData,categories:[{id:'test',name:'تجربة',icon:'star',color:'#123456',enabled:true}],questions:Array.from({length:16},(_,index):Question=>({id:'q'+index,game:'quiz',categoryId:'test',difficulty:'easy',question:'سؤال الخلية '+index,answer:'الجواب الصحيح',options:['الجواب الصحيح','الخيار الأول','الخيار الثاني','الخيار الثالث'],enabled:true}))};
  const state=initializeHive(seedData.games.find(game=>game.engine==='hive')!,{mode:'phones',categoryIds:['test'],names:['الأول','الثاني'],...options},data);
  state.players=[{id:hiveFirst.id,name:'سعد',team:0},{id:hiveSecond.id,name:'عمر',team:1}];
  return state;
}
export function hiveQuestion(options:Record<string,unknown>={}){
  const state=hiveFixture(options);actHive(state,hiveHost,'start',{},1000);actHive(state,hiveFirst,'open',{index:0},1000);return state;
}
