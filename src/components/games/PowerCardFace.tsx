import {Clock3} from 'lucide-react';
import type {ReactNode} from 'react';
import './power-cards.css';

export default function PowerCardFace({icon,tone,name,timing,description,status}: {
  icon: ReactNode; tone: string; name: string; timing: string; description: string; status?: ReactNode;
}) {
  return <span className={'power-card-face power-tone-'+tone}>
    <span className="power-card-header"><span className="power-card-emblem" aria-hidden="true">{icon}</span><span className="power-card-timing"><Clock3 size={12}/>{timing}</span></span>
    <strong className="power-card-name">{name}</strong>
    <span className="power-card-desc">{description}</span>
    {status&&<span className="power-card-status">{status}</span>}
  </span>;
}
