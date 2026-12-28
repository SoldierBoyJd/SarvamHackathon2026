import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Download, Minus, Plus, Printer, Search, Network, TreeDeciduous, Link2, Scan } from 'lucide-react';
import { Banyan } from './Courtyard';
import { familyLine, layout, parent, relationship, type Person, type Edge } from './kin';
import { blank, type Leaf } from './archive';

type Props = {
  people:Map<string,Person>; edges:Edge[]; self:string; language:number; customNames:Record<string,string>;
  open:(p:Person)=>void; edit:(l:Leaf)=>void; detailed:boolean; setDetailed:(v:boolean)=>void;
};

export function FamilyTree({people,edges,self,language,customNames,open,edit,detailed,setDetailed}:Props) {
  const [zoom,scale] = useState(1);
  const [manual,adjust] = useState(false);
  const [branch,filter] = useState('');
  const [focus,setFocus] = useState(self);
  const [search,find] = useState('');
  const [folded,fold] = useState<string[]>([]);
  const screen = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<{x:number;y:number;left:number;top:number} | null>(null);
  const list = [...people.values()];
  const selected = people.has(focus) ? focus : self;
  const hidden = new Set(folded.flatMap(id=>[...familyLine(edges,id,false)].filter(i=>i!==id)));
  const subset = new Set([selected]);
  if (branch === 'above' || branch === 'below') {
    for (const id of familyLine(edges,selected,branch === 'above')) subset.add(id);
  } else if (branch) {
    for (const id of familyLine(edges,branch,true)) subset.add(id);
  }
  const visible = list.filter(p => (!branch || subset.has(p.id)) && !hidden.has(p.id));
  const {width,height,points} = layout(visible,edges,selected);
  useLayoutEffect(()=>{
    if(manual)return;
    const el=screen.current!;
    const fit=()=>scale(Math.min(1,Math.max(.68,(el.clientWidth-2)/width)));
    fit();
    const observer=new ResizeObserver(fit);
    observer.observe(el);
    return ()=>observer.disconnect();
  },[width,manual]);
  const names = useMemo(()=>new Map([...people.values()].map(p=>[p.id,relationship(p,self,people,edges,language)])),[people,self,edges,language]);
  function center(id:string) {
    const el = screen.current, point = points.get(id);
    if (point && el) {
      el.scrollLeft = point.x*zoom - el.clientWidth/2;
      el.scrollTop = point.y*zoom - el.clientHeight/2;
    }
  }
  useLayoutEffect(()=>center(selected),[selected,zoom,branch,width,height]);
  function exportSvg(){
    const clone = svg.current!.cloneNode(true) as SVGSVGElement;
    clone.removeAttribute('style');
    clone.setAttribute('width',String(width));
    clone.setAttribute('height',String(height));
    const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(clone)],{type:'image/svg+xml'}));
    const a = document.createElement('a');
    a.href=url;
    a.download='our-family-tree.svg';
    a.click();
    setTimeout(()=>URL.revokeObjectURL(url),3000);
  }
  const options = list.map(p=><option key={p.id} value={p.id}>{p.name}</option>);
  const matching=list.filter(p=>(p.name+' '+(p.data.nickname||'')).toLowerCase().includes(search.trim().toLowerCase()));
  return <section className="root-tree">
    <div className="root-tools">
      <div className="root-switch">
        <button aria-pressed={!detailed} onClick={()=>setDetailed(false)}><TreeDeciduous/>Artistic</button>
        <button aria-pressed={detailed} onClick={()=>setDetailed(true)}><Network/>Detailed</button>
      </div>
      <div className="root-search"><Search/>
        <input type="search" aria-label="Find a relative" placeholder="Find a relative" value={search} onChange={e=>find(e.target.value)}/>
        {search.trim() && <div>{!matching.length && <p className="root-hint">No relatives found.</p>}{matching.map(p=>
          <button key={p.id} onClick={()=>{filter('');fold([]);find('');setFocus(p.id);center(p.id);}}>{p.name}</button>)}
        </div>}
      </div>
      <button onClick={()=>edit(blank('connection',{from:selected,relation:'parent'}))} disabled={list.length<2}><Link2/>Connect people</button>
      <button className="root-primary" onClick={()=>edit(blank('person'))}><Plus/>Add relative</button>
    </div>
    <div className={'root-viewport'+(detailed?' precise':'')} ref={screen}
      onPointerDown={e=>{
        if (e.pointerType!=='mouse' || (e.target as Element).closest('[role=button]')) return;
        const el=e.currentTarget;
        drag.current={x:e.clientX,y:e.clientY,top:el.scrollTop,left:el.scrollLeft};
        el.setPointerCapture(e.pointerId);
      }}
      onPointerMove={e=>{
        const d=drag.current;
        if (d) {
          e.currentTarget.scrollLeft=d.left+d.x-e.clientX;
          e.currentTarget.scrollTop=d.top+d.y-e.clientY;
        }
      }} onLostPointerCapture={()=>drag.current=null}>
      <div className="root-map" style={{width:width*zoom,height:height*zoom}}>
        {!detailed && <Banyan/>}
        <svg ref={svg} className="root-chart" viewBox={'0 0 '+width+' '+height}
          style={{width:width*zoom,height:height*zoom}} aria-label="Family relationships" fontFamily="Georgia,serif">
          {edges.map(e=>{
            const a=points.get(e.from), b=points.get(e.to);
            if (!a || !b) return null;
            const y = a.y===b.y ? a.y-72 : (a.y+b.y)/2;
            const path = 'M'+a.x+' '+a.y+' V'+y+' H'+b.x+' V'+b.y;
            return <g key={e.leaf.id}>
              <path d={path} fill="none" stroke="#ffefce" strokeWidth={detailed?5:9}/>
              <path d={path} fill="none" stroke={parent(e.relation)?'#6c4224':'#9f4834'} strokeWidth={detailed?2:5}
                strokeDasharray={['sibling','adoptive','step'].includes(e.relation)?'6 4':undefined}/>
              <circle cx={(a.x+b.x)/2} cy={y} r="4" fill="#ca8336"/>
            </g>;
          })}
          {visible.map(p=>{
            const {x,y}=points.get(p.id)!;
            const initials=p.name.split(/\s+/).map(s=>s[0]).slice(0,2).join('');
            const label = customNames[p.id]?.trim() || names.get(p.id) || '';
            const cut = (t:string,n:number)=>t.length>n?t.slice(0,n-1)+'…':t;
            return <g role="button" tabIndex={0} key={p.id} aria-label={p.name+' · '+label}
              transform={'translate('+x+' '+y+')'} onClick={()=>open(p)}
              onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();open(p);}}}>
              <title>{p.name+' · '+label}</title>
              <rect x="-76" y="-57" width="152" height="114" rx={detailed?9:30}
                fill={p.id===selected?'#294638':'#fff4db'} stroke={p.id===selected?'#fdd495':'#ba8244'} strokeWidth="2"/>
              <circle cy="-23" r="25" fill="#efc38c" stroke="#c88f4e" strokeWidth="2"/>
              {p.photo ? <><clipPath id={'p'+p.id}><circle cy="-23" r="24"/></clipPath>
                <image href={p.photo} clipPath={'url(#p'+p.id+')'} x="-24" y="-47" width="48" height="48" preserveAspectRatio="xMidYMid slice"/></> :
                <text textAnchor="middle" y="-16" fontSize="19" fill="#4b2919">{initials}</text>}
              <text textAnchor="middle" y="24" fontSize="16" fill={p.id===selected?'#fff5df':'#472516'}>{cut(p.data.nickname||p.name,17)}</text>
              <text textAnchor="middle" y="43" fontFamily="sans-serif" fontSize="11" fill={p.id===selected?'#f8dfbb':'#794229'}>{cut(label,22)}</text>
              {p.data.passed && <text x="45" y="-24" fill="#b87827">✧</text>}
            </g>;
          })}
        </svg>
      </div>
    </div>
    <div className="root-tools root-options">
      <select aria-label="Centre tree on" value={selected} onChange={e=>{filter('');fold([]);setFocus(e.target.value);}}>{options}</select>
      <select aria-label="Show branch" value={branch} onChange={e=>{filter(e.target.value);fold([]);}}>
        <option value="">All branches</option><option value="above">Ancestors</option><option value="below">Descendants</option>
        {edges.filter(e=>parent(e.relation)&&e.to===selected).map(e=>
          <option key={e.from} value={e.from}>{people.get(e.from)?.name}’s branch</option>)}
      </select>
      {edges.some(e=>e.from===selected && parent(e.relation)) && <button onClick={()=>fold(folded.includes(selected)?[]:[selected])}>
        {folded.includes(selected)?'Expand':'Collapse'} descendants</button>}
      <div className="root-zoom">
        <button aria-label="Zoom out" disabled={zoom<=.4} onClick={()=>{adjust(true);scale(Math.max(.4,zoom-.2));}}><Minus/></button>
        <button aria-label="Centre tree" onClick={()=>{adjust(false);center(selected);}}><Scan/></button>
        <button aria-label="Zoom in" disabled={zoom>=2} onClick={()=>{adjust(true);scale(Math.min(2,zoom+.2));}}><Plus/></button>
        <button aria-label="Download tree" title="Download tree as SVG" onClick={exportSvg}><Download/></button>
        <button aria-label="Print tree" title="Print or save as PDF" onClick={()=>window.print()}><Printer/></button>
      </div>
    </div>
    {detailed && <ul className="root-links">{edges.map(e=><li key={e.leaf.id}>{people.get(e.from)?.name} · {e.relation} {parent(e.relation)?'of':'with'} {people.get(e.to)?.name}</li>)}</ul>}
    <p className="root-hint">Select a person for their story. Drag to move the tree. Downloaded trees include names and portraits.</p>
  </section>;
}
