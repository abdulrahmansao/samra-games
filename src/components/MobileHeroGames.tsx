import {Link} from '@tanstack/react-router';
import {Hand,MessageCircleOff} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {GAME_SLUGS} from '@/lib/seo';
import type {GameConfig,GameId} from '@/lib/types';

const featured:GameId[]=['letters','quiz','crime','words'];

/** Public game pages only: these links never launch or consume a game. */
export default function MobileHeroGames({games}:{games:GameConfig[]}){
  return <nav className="mobile-game-stack" aria-label="اكتشف ألعاب سمرة" data-ambient="idle">
    {featured.map(engine=>{
      const game=games.find(item=>item.enabled&&item.engine===engine);
      if(!game)return null;
      return <div key={engine} className={`mobile-game-float mobile-game-${engine}`}>
        <Button asChild variant="ghost" className="mobile-game-link">
          <Link to="/games/$slug" params={{slug:GAME_SLUGS[engine]}} preload={false} aria-label={`اكتشف لعبة ${game.title}`}>
            <span className="mobile-game-art" aria-hidden="true">
              {engine==='letters'?<svg viewBox="0 0 48 48"><path d="M12 3h24l11 21-11 21H12L1 24Z" fill="currentColor"/><text x="24" y="33" textAnchor="middle" className="mobile-letter">ح</text></svg>:
              engine==='quiz'?<svg viewBox="0 0 48 48"><rect x="5" y="3" width="38" height="42" rx="8" fill="currentColor"/><text x="24" y="35" textAnchor="middle" className="mobile-letter">؟</text></svg>:
              engine==='crime'?<svg viewBox="0 0 48 48"><path d="M3 14Q24 7 45 14L41 30Q24 44 7 30Z" fill="currentColor"/><path d="m11 20 9 3-2 5-8-4Zm26 0-9 3 2 5 8-4Z" className="mobile-mask-eyes"/></svg>:
              <span className="mobile-word-art"><Hand/><MessageCircleOff/></span>}
            </span>
            <span className="mobile-game-name">{game.title}</span>
          </Link>
        </Button>
      </div>;
    })}
  </nav>;
}