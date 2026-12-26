import {createFileRoute,notFound} from '@tanstack/react-router';
import {getPublicCatalog} from '@/lib/public-catalog.functions';
import {GAME_SLUGS,gameHead,pageHead,publicGames} from '@/lib/seo';
import GameLanding from '@/components/GameLanding';

export const Route=createFileRoute('/games/$slug')({
  loader:async({params})=>{
    if(!Object.values(GAME_SLUGS).includes(params.slug))throw notFound();
    const catalog=await getPublicCatalog();
    const game=publicGames(catalog.data.games).find(g=>GAME_SLUGS[g.engine]===params.slug);
    if(!game)throw notFound();
    return {catalog,game};
  },
  head:({loaderData})=>loaderData?gameHead(loaderData.game):pageHead({title:'اللعبة غير متاحة | ألعاب سمرة',description:'عد إلى ألعاب سمرة لاختيار لعبة متاحة.',index:false}),
  component:GamePage,
});
function GamePage(){const {catalog,game}=Route.useLoaderData();return <GameLanding catalog={catalog} game={game}/>;}
