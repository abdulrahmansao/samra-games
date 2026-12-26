import {describe,expect,it} from 'vitest';
import {lettersAnswersMatch} from './letters-answer-match';
import {actLetters,initializeLetters,type LettersState} from './letters-room';
import {seedData} from './seed';

describe('forgiving letter answers',()=>{
  it.each([
    ['السعوديه','السعودية','س'],['إِسْطَنبول','اسطنبول','ا'],['  عبد   الرحمن  ','عبد الرحمن','ع'],
    ['عبدالرحمن','عبد الرحمن','ع'],['برتقال','البرتقال','ب'],['البرتفال','البرتقال','ب'],
    ['برتقلا','برتقال','ب'],['اسطنبولل','اسطنبول','ا'],['اسطنبل','اسطنبول','ا'],
    ['عام ٢٠٢٦','عام 2026','ع'],
  ])('accepts spelling or one bounded typo: %s', (written,solution,letter)=>{
    expect(lettersAnswersMatch(written,solution,letter)).toBe(true);
  });
  it.each([
    ['عمار','عمان','ع'],['حر','حرب','ح'],['برتففل','برتقال','ب'],['كرتقال','برتقال','ب'],
    ['اليونان','اليابان','ي'],['عام 2025','عام 2026','ع'],['قيمة 0.5','قيمة 5','ق'],
    ['يحدث','لا يحدث','ي'],['لا يحدث','يحدث','ي'],['غير صحيح','صحيح','ص'],
    ['عبد الرحيم','عبد الرحمن','ع'],['برتفال اسطنبل','برتقال اسطنبول','ب'],['','برتقال','ب'],
  ])('does not forgive a materially different answer: %s', (written,solution,letter)=>{
    expect(lettersAnswersMatch(written,solution,letter)).toBe(false);
  });
});

function question():LettersState{
  const state=initializeLetters(seedData.games.find(game=>game.engine==='letters')!,{mode:'bell',progressiveReveal:false},seedData);
  state.players=[{id:'one',name:'أمل',team:0},{id:'two',name:'سارة',team:1}];
  state.phase='question';state.cells[0]={letter:'ب',owner:null};
  state.active={index:0,card:{letter:'ب',prompt:'فاكهة حمضية؟',answer:'البرتقال',level:'easy'},bellOpensAt:1000,deadline:20000,
    bellWinner:{playerId:'one',playerName:'أمل',team:0,teamName:state.options.names[0],at:1000},exclusiveTeam:null,excluded:[],notice:''};
  return state;
}
describe('server letter marking',()=>{
  it('awards the cell for a permitted player with a small typo',()=>{
    const state=actLetters(question(),{id:'one',host:false},'answer',{text:'البرتفال'},1500);
    expect(state.cells[0].owner).toBe(0);expect(state.phase).toBe('result');expect(state.history.at(-1)?.reason).toBe('إجابة صحيحة');
  });
  it('still requires the current answering seat and hands a wrong answer to the rival',()=>{
    expect(()=>actLetters(question(),{id:'two',host:false},'answer',{text:'البرتقال'},1500)).toThrow('حق الإجابة');
    const state=actLetters(question(),{id:'one',host:false},'answer',{text:'البطيخ'},1500);
    expect(state.cells[0].owner).toBeNull();expect(state.active?.exclusiveTeam).toBe(1);
  });
});
