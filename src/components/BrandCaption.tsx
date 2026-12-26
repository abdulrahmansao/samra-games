import './brand-caption.css';

export default function BrandCaption({tagline}:{tagline?:string}){
  return <span className="brand-caption"><span className="brand-beta" lang="en" title="نسخة تجريبية">Beta</span>{tagline&&<small>{tagline}</small>}</span>;
}
