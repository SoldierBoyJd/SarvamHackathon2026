import { useEffect, useRef, type RefObject } from 'react';

type Props = {
  name:string; feminine:boolean; audio:RefObject<{readonly currentTime:number}|null>; levels:string; speaking:boolean;
  phase?:string; mood?:string;
};

// Only one demo call is mounted. Its portrait is drawn in layers so the eyes,
// head and mouth can move independently of the landscape and clothing.
export function FamilyAvatar({name,feminine,audio,levels,speaking,phase,mood}:Props) {
  const mouth = useRef<SVGGElement>(null);
  useEffect(() => {
    const lips = mouth.current!;
    const player = audio.current!;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    let frame = 0, prev = -1;
    function animate() {
      if (reduced.matches || document.documentElement.dataset.motion === 'reduced') {
        lips.setAttribute('transform','scale(1 .12)');
        return;
      }
      const sample = Math.floor(player.currentTime*24);
      if (sample !== prev) {
        prev = sample;
        const open = parseInt(levels[sample] ?? '0',16)/15;
        lips.setAttribute('transform','scale(1,'+(.12+open)+')');
      }
      frame = requestAnimationFrame(animate);
    }
    if (speaking) animate();
    return () => { cancelAnimationFrame(frame); lips.setAttribute('transform','scale(1 .12)'); };
  },[audio,levels,speaking]);

  const elder = name==='Aaji', baba = name==='Baba', young = name==='Diya';
  const hair = elder?'#595054':baba?'#3e3130':'#311f23';
  const fabric = elder?'#186359':young?'#aa4555':name==='Aai'?'#bd5028':
    baba?'#895235':name==='Rohan'?'#45736c':'#30537b';
  return <svg viewBox="0 0 420 420" className={'demo-avatar'+(speaking?' speaking':'')}
    data-phase={phase} data-mood={mood} role="img" aria-label={name+' · illustrated caller'}>
    <defs>
      <clipPath id="dc-scene"><circle cx="210" cy="210" r="198"/></clipPath>
      <linearGradient id="dc-sky" x2="0" y2="1">
        <stop stopColor="#d77a48"/><stop offset=".52" stopColor="#ffe3a5"/><stop offset="1" stopColor="#b75b33"/>
      </linearGradient>
      <radialGradient id="dc-face" cx=".42" cy=".35" r=".66">
        <stop stopColor="#ffc58b"/><stop offset=".75" stopColor="#e99b64"/><stop offset="1" stopColor="#c37149"/>
      </radialGradient>
      <linearGradient id="dc-silver" x2=".36" y2="1">
        <stop stopColor="#fff0da"/><stop offset=".55" stopColor="#cbc1b6"/><stop offset="1" stopColor="#87797a"/>
      </linearGradient>
      <linearGradient id="dc-shirt" x2=".9" y2=".5">
        <stop stopColor={fabric}/><stop offset="1" stopColor="#19111e" stopOpacity=".5"/>
      </linearGradient>
    </defs>
    <circle cx="210" cy="210" r="208" fill="none" stroke="#f8ce8a" opacity=".68" strokeDasharray="1 6" strokeWidth="2.5"/>
    <g clipPath="url(#dc-scene)">
      <path fill="url(#dc-sky)" d="M0 0H420V420H0Z"/>
      <circle cx="322" cy="162" r="54" fill="#fff4bc"/>
      <circle cx="322" cy="162" r="64" fill="none" stroke="#fff4bc" opacity=".62"/>
      <path d="M0 230Q30 188 66 210T130 202T307 230Q376 169 430 206V420H0" fill="#bd674a" opacity=".6"/>
      <path d="M0 251Q62 227 128 278T307 253Q351 214 430 237V420H0" fill="#994831"/>
      <path d="M0 310H420V420H0Z M23 310V264H58V310 M332 310V254H368V310 M337 254Q340 240 350 237Q360 240 363 254 M350 240V227 M372 310V276H400V310" stroke="#693528" strokeWidth="3" fill="#693528"/>
      <path d="M52 149q8-4 14 4 4-10 14-10 M74 118q6-3 10 3 4-8 11-8" stroke="#643530" strokeWidth="2.6" fill="none" strokeLinecap="round"/>
      {young && <path fill={hair} d="M112 167Q99 230 82 310L339 327Q318 257 314 165Z"/>}
      <path fill="#bc6742" d="M176 247V305L140 320Q210 410 280 320L244 305V247Z"/>
      <path d="M34 435Q41 325 164 303Q210 375 256 303Q381 326 386 435" fill={fabric}/>
      <path d="M34 435Q41 325 164 303Q210 375 256 303Q381 326 386 435" fill="url(#dc-shirt)"/>
      {feminine ? <>
        <path d="M163 301Q210 393 257 301" stroke="#ffd485" strokeWidth="4" fill="none"/>
        <path d="M176 293Q210 345 244 293" fill="none" stroke="#fdd581" strokeWidth="3"/>
        <circle cx="210" cy="321" r="6" fill="#ffd578"/>
        <path d="M266 298Q213 377 97 388L166 438Q274 389 316 319Z" fill={fabric}/>
        <path d="M266 298Q213 377 97 388 M311 317Q260 396 161 426" fill="none" stroke="#f6c77a" strokeWidth="7"/>
        <path d="M279 303Q230 376 121 404" fill="none" stroke="#ffdb86" strokeWidth="6" strokeDasharray="2 13"/>
      </> : <>
        <path d="M168 285L147 311L207 353L210 324Z M251 285L273 311L213 353L210 324Z" fill={fabric} stroke="#ffda9e" strokeWidth="2"/>
        <path d="M210 351V420" stroke="#fff2ce" opacity=".38" strokeWidth="2"/>
        <circle cx="200" cy="365" r="4" fill="#f7d297"/><circle cx="200" cy="390" r="4" fill="#f7d297"/>
      </>}
      <g className="dc-head">
        {feminine && !young && <circle cx="259" cy="88" r="49" fill={elder?'url(#dc-silver)':hair}/>}
        <ellipse cx="210" cy="155" rx="106" ry="102" fill={hair}/>
        {[111,309].map(x=><g key={x}>
          <ellipse cx={x} cy="205" rx="16" ry="25" fill="#d88656"/>
          <ellipse cx={x} cy="204" rx="8" ry="13" fill="#b55c40"/>
          {feminine && <><circle cx={x} cy="224" r="6" fill="#fff0a4"/>
            <path transform={'translate('+x+' 229)'} d="M0 0Q-16 17 0 19Q16 17 0 0" fill="#fbd170"/></>}
        </g>)}
        <path fill="url(#dc-face)" d="M115 170Q116 76 210 75Q305 76 305 170L300 216C294 268 247 299 210 299C173 299 126 268 120 216Z"/>
        {feminine ? <>
          <path fill={elder?'url(#dc-silver)':hair} d="M111 190C72 101 140 43 210 56C280 43 346 105 309 190Q300 129 263 125Q222 115 210 85Q198 115 157 125Q120 129 111 190"/>
          <path d="M210 61Q205 102 151 113Q124 120 114 151 M213 63Q220 100 269 112Q295 121 305 152" fill="none" stroke="#fff2db" strokeWidth="3" opacity=".36"/>
          <circle cx="210" cy="153" r={young?4:7} fill="#a22b22"/>
        </> : <path fill={hair} d="M111 184Q76 127 115 97L93 97Q115 58 172 54L153 43Q230 24 272 69Q334 76 308 187L279 116Q245 146 160 123L181 109Q141 105 111 184"/>}
        {[1,-1].map(sign=><g key={sign} transform={sign===1?'':'translate(420 0) scale(-1 1)'}>
          <ellipse cx="152" cy="219" rx="21" ry="11" fill="#c44538" opacity=".23"/>
          <path d={mood==='curious'||phase==='hearing'?'M140 164Q157 142 185 161':mood==='gentle'?'M140 169Q157 156 185 157':'M140 169Q157 150 185 164'} stroke={hair} strokeWidth={feminine?6:9} fill="none" strokeLinecap="round"/>
          <g className="dc-eye">
            <path d="M142 191Q160 166 186 188Q169 207 142 191" fill="#fff9e4"/>
            <circle cx="165" cy="189" r="11" fill="#442620"/>
            <circle cx="165" cy="190" r="7" fill="#201416"/>
            <circle cx="162" cy="185" r="3.4" fill="white"/>
            <path d="M141 189Q163 167 186 188" fill="none" stroke="#492d25" strokeWidth="4" strokeLinecap="round"/>
          </g>
          {elder && <path d="M146 208q15 9 33 2 M137 204l-8 3" fill="none" stroke="#b66747" strokeWidth="2"/>}
        </g>)}
        {(elder || baba || name==='Rohan') && <g fill="#fffbea" fillOpacity=".09" stroke="#603b30" strokeWidth="4">
          <circle cx="164" cy="191" r="33"/><circle cx="256" cy="191" r="33"/>
          <path d="M197 186Q210 179 223 186 M131 185L109 179 M289 185L311 179" fill="none"/>
        </g>}
        <path d="M207 194L200 219Q208 226 219 221" stroke="#b66346" strokeWidth="4" fill="none" strokeLinecap="round"/>
        {baba && <path d="M210 230Q184 219 169 248Q195 245 210 239Q225 245 251 248Q236 219 210 230" fill={hair}/>}
        <g transform={mood==='happy'?'translate(210 246) scale(1.18 1.13)':'translate(210 248)'}>
          <path d="M-29 -6Q0 8 29 -6Q0 17 -29 -6" fill="#943e31"/>
          <g ref={mouth} transform="scale(1 .12)">
            <path d="M-26 -3Q0 5 26 -3C20 25 -20 25 -26 -3" fill="#68232a"/>
            <path d="M-23 -2Q0 4 23 -2L19 4Q0 10 -19 4" fill="#fffae6"/>
            <path d="M-13 14Q0 7 13 14Q0 21 -13 14" fill="#ef8170"/>
          </g>
        </g>
      </g>
    </g>
    <circle cx="210" cy="210" r="198" stroke="#ffdca6" strokeWidth="3" fill="none"/>
  </svg>;
}
