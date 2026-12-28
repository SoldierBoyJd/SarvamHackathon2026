import { memo } from 'react';
import { BookOpen, CookingPot, Lamp, MapPinned, MessageCircleHeart, TreeDeciduous, History, Flower2, Diamond as KiteIcon } from 'lucide-react';
import type { Leaf } from './archive';
import { today } from './archive';

export const themes = [
  ['Banyan garden','family','#355746','#e7ac52','leaves'],
  ['Gujarati haveli','courtyard','#96442d','#ffc050','diamond'],
  ['Rajasthani haveli','calls','#974831','#ffcd7a','arch'],
  ['Punjabi courtyard','together','#7e313e','#efb745','diamond'],
  ['Maharashtrian wada','memories','#91402a','#ffc986','leaves'],
  ['Bengali courtyard','conversations','#87382b','#fff2d2','flower'],
  ['Kerala nalukettu','courtyard','#254d44','#fcd578','leaves'],
  ['Tamil courtyard','memories','#7c392c','#ffdca8','flower'],
  ['Karnataka courtyard','family','#6c4221','#f2cc77','diamond'],
  ['Telugu ancestral home','conversations','#862d44','#f6c452','leaves'],
  ['North Indian courtyard','calls','#71422d','#f6c478','arch'],
  ['Himalayan home','courtyard','#33465a','#f7cf9f','diamond'],
  ['Northeastern home','family','#37514a','#eda15c','weave'],
  ['Contemporary home','settings','#554443','#efcfa8','weave'],
] as const;

export const objects = {
  'Lamp':Lamp, 'Flowers':Flower2, 'Recipe pot':CookingPot, 'Journal':BookOpen, 'Travel pin':MapPinned,
  'Family tree':TreeDeciduous, 'Conversation':MessageCircleHeart, 'Clock':History, 'Kite':KiteIcon,
};
export const decorations = ['Marigolds','Leaf toran','Kites','Lanterns','Stars','Flowers','Lights'];
export function due(item:Leaf,date = today()) {
  const {date:start,repeat} = item.data;
  if (!start || date < start) return false;
  if (repeat === 'YEARLY') return date.slice(5) === start.slice(5);
  if (repeat === 'MONTHLY') return date.slice(8) === start.slice(8);
  if (repeat === 'WEEKLY') return (Date.parse(date)-Date.parse(start)) % 604800000 === 0;
  return date === start;
}

export function Garland({style, ornaments}:{style:string;ornaments:string[]}) {
  return <svg aria-hidden="true" className="root-garland" viewBox="0 0 960 110" preserveAspectRatio="xMidYMin slice">
    <defs>
      <g id="rosette">{Array.from({length:8},(_,i) =>
        <ellipse key={i} cy="-5" rx="2.4" ry="5" transform={'rotate('+i*45+')'}/>)}
        <circle r="3" fill="#763514"/></g>
    </defs>
    {[0,1,2,3].map(n => <g key={n} transform={'translate('+n*240+',0)'}>
      <path d="M0 0 Q120 84 240 0" fill="none" stroke="currentColor" strokeWidth="2"/>
      {Array.from({length:21},(_,i)=>{
        const t=i/20;
        return <g key={i} transform={'translate('+i*12+','+(168*t*(1-t))+') rotate('+((.5-t)*70)+')'}>
          {style==='arch' ? <path d="M-6 0Q0 19 6 0" stroke="currentColor" fill="none"/> :
          style==='flower' ? <use href="#rosette" transform="scale(.62)" fill="currentColor"/> :
          style==='leaves' ? <path d="M0 0Q-9 9 0 17Q9 8 0 0" fill="#849a50"/> :
          <path d={style==='weave'?'M-6 0L0 10L6 0':'M0 -3L6 5L0 14L-6 5Z'} fill={i%2?'#c2512e':'currentColor'}/>}
          {ornaments.includes('Leaf toran') && <path d="M0 0 Q-6 16 4 26Q12 12 0 0" fill="#547740"/>}
          {ornaments.includes('Marigolds') && <use href="#rosette" fill={i%2?'#ffac2e':'#dc6017'}/>}
          {ornaments.includes('Lights') && <circle cy="18" r="2.2" fill="#ffefaf" className="root-glow"/>}
        </g>;
      })}
      {ornaments.filter(o=>['Lanterns','Kites','Stars','Flowers'].includes(o)).map((o,i,list)=>
        <g key={o} transform={'translate('+(240*(i+1)/(list.length+1))+',65)'} fill="currentColor">
          <path d="M0 -44V0" stroke="currentColor"/>
          {o==='Lanterns'? <path d="M-7 0H7L12 9L7 21H-7L-12 9Z" className="root-glow"/> :
          o==='Kites'? <path d="M0 -8L14 4L0 20L-14 4ZM0 20L5 27H-5Z" fill="#e67a53"/> :
          o==='Stars'? <path d="M0 -8L4 0L13 1L6 7L8 16L0 11L-8 16L-6 7L-13 1L-4 0Z"/> :
          <use href="#rosette" fill="#f7a294"/>}
        </g>)}
    </g>)}
  </svg>;
}

// A deterministic canopy keeps the tree still while the family edits its branches.
export const Banyan = memo(function Banyan() {
  let seed=41;
  function random(){ seed=seed*16807%2147483647; return seed/2147483647; }
  const crowns = Array.from({length:44},(_,i)=>{
    const angle = Math.PI*i/43;
    const x = 500+Math.cos(angle)*(295+random()*118), y=246-Math.sin(angle)*(129+random()*56);
    return {x,y};
  });
  return <svg className="root-banyan" aria-hidden="true" viewBox="0 0 1000 440" preserveAspectRatio="none">
    <defs>
      <linearGradient id="bark"><stop stopColor="#562e1e"/><stop offset=".55" stopColor="#aa7243"/><stop offset="1" stopColor="#522710"/></linearGradient>
      <radialGradient id="sun"><stop stopColor="#fffce1"/><stop offset="1" stopColor="#f5dda8" stopOpacity="0"/></radialGradient>
      <g id="sprig">
        <path d="M0 0 Q14 -7 23 7 Q5 11 0 0"/>
        <path d="M0 0 Q-9 -6 -13 6 Q-4 9 0 0"/>
        <path d="M0 0 Q14 9 3 21 Q-3 10 0 0"/>
      </g>
    </defs>
    <ellipse cx="500" cy="338" rx="460" ry="190" fill="url(#sun)"/>
    {crowns.map(({x,y},i)=><g key={i}>
      <path d={'M500 319 Q500 241 '+(x+500)/2+' '+(y+36)+' T'+x+' '+y} stroke="#785432" strokeWidth={3+random()*8} fill="none"/>
      {i%3===0 && <path d={'M'+x+' '+y+'q-9 26 1 '+(45+random()*136)} fill="none" stroke="#826338" strokeWidth="2"/>}
    </g>)}
    <path d="M292 427 Q475 398 455 303Q451 244 345 210 Q464 234 494 270 Q489 186 506 142 Q500 269 527 267Q578 211 727 199 Q539 240 547 310Q543 401 715 429L517 412L478 414Z" fill="url(#bark)"/>
    {Array.from({length:21},(_,i)=><path key={i} d={'M'+(453+random()*94)+' 266 Q'+(440+random()*119)+' 337 '+(423+random()*147)+' 394 L'+(285+random()*436)+' 430'} fill="none" stroke={i%3?'#4e321d':'#e8b872'} opacity=".52" strokeWidth="3"/>)}
    {crowns.map(({x,y},i)=><g key={i}>
      <ellipse cx={x} cy={y} rx="76" ry="43" fill={['#626c36','#40583e','#888444'][i%3]}/>
      {Array.from({length:19},(_,j)=><use key={j} href="#sprig" fill={['#ac9e48','#445b36','#7b8b45','#ada750','#65743a'][j%5]}
        transform={'translate('+(x+random()*142-71)+','+(y+random()*82-41)+') rotate('+random()*360+') scale('+(random()*.62+.6)+')'}/>)}
    </g>)}
  </svg>;
});
