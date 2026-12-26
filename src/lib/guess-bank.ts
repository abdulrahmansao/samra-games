import {guessDefaults,normalizeGuessText,type GuessCategory,type GuessCard,type GuessDifficulty} from './guess-content';
import {guessAssetCards} from './guess-assets';
import {expandedGuessCards} from './guess-expansion';
const originalGuessCategories:GuessCategory[]=[
 {id:'football',name:'نجوم كرة القدم',icon:'Trophy',color:'#5e9b7c',enabled:true},
 {id:'animals',name:'عالم الحيوان',icon:'PawPrint',color:'#bd8a51',enabled:true},
 {id:'food',name:'أكلات ومذاقات',icon:'Utensils',color:'#d58457',enabled:true},
 {id:'objects',name:'أشياء حولنا',icon:'Shapes',color:'#8972bd',enabled:true},
 {id:'places',name:'معالم من العالم',icon:'Landmark',color:'#5895b6',enabled:true},
];
const themedCategories:Array<{category:GuessCategory;sourceIds:string[]}>= [
 {category:{id:'arab-stars',name:'نجوم عربية',icon:'Trophy',color:'#4b947b',enabled:true},sourceIds:['salah','dawsari','mahrez']},
 {category:{id:'farm-friends',name:'حيوانات نعرفها',icon:'PawPrint',color:'#b38761',enabled:true},sourceIds:['cat','horse','camel']},
 {category:{id:'birds',name:'عالم الطيور',icon:'Bird',color:'#6895ad',enabled:true},sourceIds:['eagle','penguin']},
 {category:{id:'sweet-treats',name:'حلو ومخبوز',icon:'CakeSlice',color:'#c17f9b',enabled:true},sourceIds:['pancakes','icecream','croissant']},
 {category:{id:'arab-landmarks',name:'معالم عربية',icon:'Landmark',color:'#bd9857',enabled:true},sourceIds:['place-kingdom','place-burj','place-pyramid','place-petra']},
 {category:{id:'daily-tech',name:'تقنية في يومنا',icon:'Camera',color:'#7e83b1',enabled:true},sourceIds:['camera','headphones','clock']},
];
const flagCategory:GuessCategory={id:'world-flags',name:'أعلام ودول',icon:'Flag',color:'#658fb6',enabled:true};
const flagDefinitions:Array<[string,string,GuessDifficulty]>=[
 ['jp','اليابان','beginner'],['fr','فرنسا','beginner'],['gb','المملكة المتحدة','easy'],['us','الولايات المتحدة','easy'],
 ['br','البرازيل','medium'],['it','إيطاليا','medium'],['be','بلجيكا','hard'],['nl','هولندا','hard'],['fi','فنلندا','expert'],['no','النرويج','expert'],
];
export const newGuessFlagCards:GuessCard[]=flagDefinitions.map(([code,label,difficulty])=>({
 id:'guess-flag-'+code,categoryId:flagCategory.id,label,difficulty,imageUrl:'/guess/flags/'+code+'.svg',enabled:true,
 attribution:'Panayiotis Lipiridis · flag-icons · MIT · https://github.com/lipis/flag-icons · /guess/flags/LICENSE.txt',
}));
function themedCards(cards:GuessCard[],category:GuessCategory,sourceIds:string[]){
 return sourceIds.flatMap(sourceId=>{const card=cards.find(item=>item.id==='guess-'+sourceId);return card?[{...card,id:category.id+'-'+sourceId,categoryId:category.id}]:[];});
}
const expandedCategories:GuessCategory[]=[
 {id:'vehicles',name:'مركبات ووسائل نقل',icon:'CarFront',color:'#588f9c',enabled:true},
 {id:'instruments',name:'آلات موسيقية',icon:'Music2',color:'#9971af',enabled:true},
];
const aliases:Record<string,string[]>={
 messi:['ميسي','Messi','Lionel Messi'],ronaldo:['رونالدو','كريستيانو','Ronaldo','Cristiano Ronaldo'],benzema:['بنزيما','Benzema'],salah:['صلاح','Salah','Mohamed Salah'],dawsari:['الدوسري','سالم','Salem Al Dawsari'],neymar:['نيمار','Neymar'],mbappe:['مبابي','امبابي','مبابي','Mbappe'],modric:['مودريتش','مودرتش','Modric'],mane:['ماني','Mane'],mahrez:['محرز','Mahrez'],haaland:['هالاند','Haaland'],kante:['كانتي','Kante'],
 cat:['قطة','قطه','بسة','بس'],lion:['اسد'],giraffe:['زرافه'],elephant:['فيل'],eagle:['عقاب'],penguin:['بطريق'],camel:['جمل','ناقة'],horse:['حصان','خيل'],
 camera:['كاميرا'],chair:['كرسي'],key:['مفتاح'],headphones:['سماعات','سماعة','هيدفون'],umbrella:['مظلة','شمسية'],bicycle:['دراجة','سيكل'],teapot:['ابريق شاي','براد شاي'],clock:['ساعة','ساعة حائط'],
 pizza:['بيتزا'],burger:['برجر','برغر','همبرجر'],sushi:['سوشي'],pancakes:['بان كيك','بانكيك'],icecream:['ايس كريم','آيسكريم','بوظة'],croissant:['كرواسون'],apple:['تفاح','تفاحة'],watermelon:['بطيخ','حبحب'],
 'place-eiffel':['ايفل','برج ايفل'],'place-taj':['تاج محل'],'place-kingdom':['برج المملكة','المملكة'],'place-burj':['برج خليفة'],'place-pyramid':['الاهرامات','اهرامات الجيزة'],'place-petra':['البتراء'],'place-liberty':['تمثال الحرية'],'place-colosseum':['الكولوسيوم','كولوسيوم'],
 'flag-gb':['بريطانيا','المملكة المتحدة','UK'],'flag-us':['امريكا','الولايات المتحدة الامريكية','USA'],
};
function withAliases(card:GuessCard):GuessCard{
 const values=aliases[card.id.replace(/^guess-/,'')];return !card.aliases&&values?{...card,aliases:[...new Set(values)]}:card;
}
export const defaultGuessCategories:GuessCategory[]=[...originalGuessCategories,flagCategory,...expandedCategories];
export const defaultGuessCards:GuessCard[]=[...guessAssetCards,...newGuessFlagCards,...expandedGuessCards].map(withAliases);
export const defaultGuessSettings={...guessDefaults,guessCategories:defaultGuessCategories,guessCards:defaultGuessCards};
export function getGuessCategories(settings:Record<string,unknown>={}):GuessCategory[]{return Array.isArray(settings.guessCategories)?settings.guessCategories as GuessCategory[]:defaultGuessCategories;}
export function getGuessCards(settings:Record<string,unknown>={}):GuessCard[]{return Array.isArray(settings.guessCards)?settings.guessCards as GuessCard[]:defaultGuessCards;}

/** One-time content upgrade. Preserve edited/deleted/disabled original content. */
export function upgradeGuessSettings(settings:Record<string,unknown>={},fromVersion=13):Record<string,unknown>{
 const categories=getGuessCategories(settings).map(category=>({...category}));
 const cards:GuessCard[]=getGuessCards(settings).map(card=>({...card,difficulty:card.difficulty??guessAssetCards.find(seed=>seed.id===card.id)?.difficulty??'medium' as GuessDifficulty}));
 // Remove only untouched duplicate packs. A renamed/edited pack belongs to the administrator.
 for(const theme of themedCategories){
  const category=categories.find(c=>c.id===theme.category.id);if(!category)continue;
  const untouched=category.name===theme.category.name&&category.icon===theme.category.icon&&category.color===theme.category.color&&category.enabled===theme.category.enabled&&!category.coverImageUrl;
  const originals=themedCards(guessAssetCards,theme.category,theme.sourceIds),present=cards.filter(c=>c.categoryId===category.id);
  const same=(a:GuessCard,b:GuessCard)=>a.id===b.id&&a.label===b.label&&a.imageUrl===b.imageUrl&&a.enabled===b.enabled&&(a.difficulty??'medium')===(b.difficulty??'medium')&&a.attribution===b.attribution&&!a.aliases?.length;
  if(!untouched||present.some(card=>!originals.some(seed=>same(card,seed))))continue;
  categories.splice(categories.indexOf(category),1);
  for(let i=cards.length-1;i>=0;i--)if(cards[i].categoryId===category.id)cards.splice(i,1);
 }
 const add=(category:GuessCategory,incoming:GuessCard[])=>{
  if(categories.some(existing=>existing.id===category.id||normalizeGuessText(existing.name)===normalizeGuessText(category.name))||categories.length>=40)return;
  const available=incoming.filter(card=>!cards.some(existing=>existing.id===card.id));
  if(available.filter(card=>card.enabled).length<2||cards.length+available.length>500)return;
  categories.push({...category});cards.push(...available.map(card=>({...card,difficulty:card.difficulty??'medium' as GuessDifficulty})));
 };
 if(fromVersion<11)add(flagCategory,newGuessFlagCards);
 for(const category of expandedCategories)add(category,expandedGuessCards.filter(c=>c.categoryId===category.id));
 for(const card of expandedGuessCards){
  if(cards.length>=500)break;
  if(categories.some(c=>c.id===card.categoryId)&&!cards.some(c=>c.id===card.id||c.imageUrl===card.imageUrl||c.categoryId===card.categoryId&&normalizeGuessText(c.label)===normalizeGuessText(card.label)))cards.push({...card});
 }
 const seeds=[...guessAssetCards,...newGuessFlagCards];
 return {...guessDefaults,...settings,guessCategories:categories,guessCards:cards.map(card=>seeds.some(seed=>seed.id===card.id&&seed.label===card.label)?withAliases(card):card)};
}
