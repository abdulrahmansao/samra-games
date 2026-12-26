import type { SiteContent } from './site-content';
import type {AudioLibrary} from './audio-catalog';
import type {AnnouncementSettings} from './announcement';
export type Difficulty = 'easy' | 'medium' | 'hard';
export type GameId = 'letters' | 'quiz' | 'crime' | 'live' | 'jarimah' | 'words' | 'hive' | 'salfa' | 'guess';
export interface Question { id: string; game: 'letters' | 'quiz' | 'live'; options?: string[]; hint?:string; explanation?:string; points?:number; format?:'charade'; categoryId: string; difficulty: Difficulty; question: string; answer: string; letter?: string; enabled: boolean; source?: string; }
export interface Category { id: string; name: string; icon: string; color: string; enabled: boolean; }
export interface GameConfig { coverImage?:string; coverAlt?:string; id: string; engine: GameId; title: string; description: string; enabled: boolean; badge: string; players: string; duration: string; color: string; order: number; settings: Record<string, any>; }
export interface SiteSettings extends Partial<SiteContent> { siteName: string; tagline: string; heroTitle: string; heroSubtitle: string; footerText: string; logoText: string; logoUrl: string; primaryColor: string; defaultDark: boolean; soundEnabled: boolean;
  footerWhatsApp?:string; footerLinkedIn?:string; footerAvatar?:string;
  buttonSounds?: boolean; stormSounds?: boolean; soundVolume?: number;
  audioLibrary?:AudioLibrary;
  announcement?:AnnouncementSettings;
  catalogTitle?: string; catalogSubtitle?: string; joinBannerTitle?: string; joinBannerText?: string;
  showStats?: boolean; showJoinBanner?: boolean; showHowTo?: boolean;
}
export interface AppData { settings: SiteSettings; games: GameConfig[]; categories: Category[]; questions: Question[]; liveCounts?: Record<string, Partial<Record<Difficulty, number>>>; quizCounts?: Record<string, Partial<Record<Difficulty, number>>>; quizBellCounts?: Record<string, Partial<Record<Difficulty, number>>>; hiveCounts?:Record<string,Partial<Record<Difficulty,number>>>; }
export interface GameProps { data: AppData; config: GameConfig; onExit: () => void; onComplete?: (winner: string) => void; }
export const difficultyLabels: Record<Difficulty,string> = {easy:'سهل',medium:'متوسط',hard:'صعب'};
export function shuffle<T>(items:T[]):T[] { const a=[...items];for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a; }
export function arabicNumber(n:number):string { return n.toLocaleString('ar-SA'); }
