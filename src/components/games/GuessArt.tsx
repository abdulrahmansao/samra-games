import './guess-cover-art.css';

/** Lightweight vector cards, in the same illustrated style as the catalogue. */
export default function GuessArt({compact=false}:{compact?:boolean}){
  return <div className={'gi-art guess-illustration '+(compact?'gi-art-compact':'')} aria-hidden="true">
    <svg viewBox="0 0 400 250" fill="none" focusable="false">
      <circle cx="202" cy="126" r="98" stroke="#bda4e7" strokeOpacity=".16"/>
      <circle cx="202" cy="126" r="114" stroke="#bda4e7" strokeOpacity=".07"/>
      <ellipse cx="202" cy="219" rx="107" ry="12" fill="#20192c" fillOpacity=".2"/>
      <g className="guess-drawn-mystery">
        <g transform="rotate(12 250 127)">
          <rect x="188" y="49" width="124" height="166" rx="20" fill="#251d38" fillOpacity=".24"/>
          <rect x="188" y="43" width="124" height="166" rx="20" fill="#a9cbb9"/>
          <rect x="195" y="50" width="110" height="152" rx="14" stroke="#e4efe3" strokeWidth="1.5"/>
          <rect x="201" y="56" width="98" height="140" rx="10" stroke="#6d9882" strokeOpacity=".45" strokeDasharray="3 5"/>
          <path d="m250 71 42 55-42 55-42-55z" fill="#95bda5"/>
          <path d="M235 106c0-20 33-22 33-2 0 11-17 13-17 26" stroke="#fffaf0" strokeWidth="10" strokeLinecap="round"/>
          <circle cx="251" cy="147" r="5" fill="#fffaf0"/>
          <path d="m207 68 2 5 5 2-5 2-2 5-2-5-5-2 5-2zm87 109 2 5 5 2-5 2-2 5-2-5-5-2 5-2z" fill="#ecf3e8"/>
        </g>
      </g>
      <g className="guess-drawn-picture">
        <g transform="rotate(-12 158 125)">
          <rect x="94" y="43" width="127" height="170" rx="20" fill="#221b31" fillOpacity=".25"/>
          <rect x="94" y="37" width="127" height="170" rx="20" fill="#fff8e9"/>
          <rect x="102" y="45" width="111" height="132" rx="13" fill="#eadff4"/>
          <circle cx="158" cy="115" r="42" fill="#ddcee9"/>
          <ellipse cx="158" cy="151" rx="31" ry="5" fill="#6a457d" fillOpacity=".1"/>
          <path d="M157 91c-18-8-34 5-34 24 0 23 15 36 34 36 21 0 35-15 35-35 0-19-16-31-35-25Z" fill="#e8a34e"/>
          <path d="M157 94c-17-7-29 5-29 22 0 18 12 30 28 31-10-10-14-34 1-53Z" fill="#f5bf6f"/>
          <path d="M159 91c1-10 2-14 7-20" stroke="#647f51" strokeWidth="4" strokeLinecap="round"/>
          <path d="M161 85c1-17 17-23 31-20-3 16-14 26-31 20Z" fill="#729c79"/>
          <path d="m163 83 20-12" stroke="#a9c89c" strokeWidth="2" strokeLinecap="round"/>
          <path d="m173 116 1 1m-4 13 1 1m9-5 1 1" stroke="#ce8a3f" strokeWidth="3" strokeLinecap="round"/>
          <path d="M132 189h34" stroke="#bda9ce" strokeWidth="5" strokeLinecap="round"/>
          <circle cx="179" cy="189" r="3" fill="#bda9ce"/>
        </g>
      </g>
      <g className="guess-drawn-sparks" fill="#e9d49a"><path d="m315 67 4-12 4 12 12 4-12 4-4 12-4-12-12-4z"/><path d="m78 151 2-7 2 7 7 2-7 2-2 7-2-7-7-2z"/><circle cx="97" cy="71" r="3"/></g>
      <g transform="rotate(-7 272 207)"><rect x="242" y="191" width="60" height="29" rx="10" fill="#c0a0df"/><path d="m259 204 4 4 8-9" stroke="#4c365e" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/><path d="m282 201 6 6m0-6-6 6" stroke="#4c365e" strokeWidth="2.5" strokeLinecap="round"/></g>
    </svg>
  </div>;
}
