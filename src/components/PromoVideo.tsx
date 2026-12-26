import {useEffect,useState} from 'react';
import {Play} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {Dialog,DialogContent,DialogTitle} from '@/components/ui/dialog';
import landVideo from '@/assets/samra-promo-landscape.mp4.asset.json';
import vertVideo from '@/assets/samra-promo-vertical.mp4.asset.json';
import landPoster from '@/assets/samra-promo-land.jpg.asset.json';
import vertPoster from '@/assets/samra-promo-vert.jpg.asset.json';

/** Small play button opening the Samra intro video; nothing loads until opened. Vertical on phones, landscape otherwise. */
export default function PromoVideo(){
  const [open,setOpen]=useState(false);
  const [mobile,setMobile]=useState(false);
  useEffect(()=>{const mq=window.matchMedia('(max-width: 700px)');const f=()=>setMobile(mq.matches);f();mq.addEventListener('change',f);return()=>mq.removeEventListener('change',f);},[]);
  return <>
    <Button variant="ghost" type="button" className="home-help-button promo-play" onClick={()=>setOpen(true)} aria-haspopup="dialog">
      <span className="home-help-icon promo-play-icon" aria-hidden="true"><Play size={18} fill="currentColor"/></span><span>شوف سمرة</span>
    </Button>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className={'promo-dialog'+(mobile?' is-vertical':'')}>
        <DialogTitle className="sr-only">فيديو تعريفي بألعاب سمرة</DialogTitle>
        {open&&<video src={mobile?vertVideo.url:landVideo.url} poster={mobile?vertPoster.url:landPoster.url} autoPlay controls playsInline preload="auto"/>}
      </DialogContent>
    </Dialog>
  </>;
}
