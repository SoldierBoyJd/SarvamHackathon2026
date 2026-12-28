import type { FamilyMember } from '@/types/domain';
import type { Fields, Leaf } from './archive';

export type Person = {id:string; name:string; member?:string; leaf?:Leaf; photo?:string; data:Fields};
export type Edge = {from:string; to:string; relation:string; leaf:Leaf};
export const relations = {
  parent:'Parent', adoptive:'Adoptive parent', step:'Step-parent', partner:'Partner / spouse', sibling:'Sibling',
};
export const parent = (r:string) => ['parent','adoptive','step'].includes(r);
export function buildTree(items:Leaf[], members:FamilyMember[]) {
  const people = new Map<string,Person>();
  const alias = new Map<string,string>();
  for (const m of members) {
    const leaf = items.find(l => l.kind === 'profile' && l.author === m.id);
    people.set(m.id,{id:m.id,name:m.name,member:m.id,leaf,photo:leaf?.files[0]?.thumbnail,data:leaf?.data ?? {}});
  }
  for (const leaf of items.filter(l => l.kind === 'person')) {
    const {id,data} = leaf;
    people.set(id,{id,name:data.title,leaf,data,photo:leaf.files[0]?.thumbnail});
  }
  for (const l of items.filter(l => l.kind === 'binding')) {
    const {from,to} = l.data;
    const relative = people.get(from), account = people.get(to);
    if (!relative || relative.member || !account?.member || alias.has(from) || alias.has(to)) continue;
    // Use the account as the stable node. Its owner retains control of their profile.
    alias.set(from,to);
    account.photo ??= relative.photo;
    account.data = {...relative.data,...account.data};
    people.delete(from);
  }
  const resolve = (id:string) => alias.get(id) ?? id;
  const edges:Edge[] = [];
  for (const leaf of items.filter(l => l.kind === 'connection')) {
    const {relation} = leaf.data;
    const from = resolve(leaf.data.from), to = resolve(leaf.data.to);
    if (people.has(from) && people.has(to) && !problem(edges,from,to,relation)) {
      edges.push({from,to,relation,leaf});
    }
  }
  return {people,edges,resolve};
}

export function familyLine(edges:Edge[],start:string,up:boolean) {
  const seen = new Set([start]);
  for (const id of seen) {
    for (const e of edges) if (parent(e.relation) && (up ? e.to : e.from) === id)
      seen.add(up ? e.from : e.to);
  }
  return seen;
}

export function problem(edges:Edge[],from:string,to:string,relation:string) {
  if (!from || !to || from === to || !Object.hasOwn(relations,relation)) return 'Choose two different people.';
  if (edges.some(e => (e.from === from && e.to === to) || (e.to === from && e.from === to))) return 'These people already have a link.';
  if (parent(relation) && familyLine(edges,to,false).has(from)) return 'This would make someone their own ancestor.';
  return '';
}

export const languages = ['English','ગુજરાતી','हिन्दी'];
const labels: Record<string,string[]> = {
  you:['You','તમે','आप'], father:['Father','પપ્પા','पापा'], mother:['Mother','મમ્મી','माँ'],
  parent:['Parent','માતા કે પિતા','माता या पिता'], sibling:['Sibling','ભાઈ કે બહેન','भाई या बहन'],
  child:['Child','સંતાન','संतान'], partner:['Partner','જીવનસાથી','जीवनसाथी'],
  grandfather:['Grandfather','દાદા / નાના','दादा / नाना'], grandmother:['Grandmother','દાદી / નાની','दादी / नानी'],
  grandparent:['Grandparent','દાદા-દાદી / નાના-નાની','दादा-दादी / नाना-नानी'],
  ff:['Paternal grandfather','દાદા','दादाजी'], fm:['Paternal grandmother','દાદી','दादीजी'],
  mf:['Maternal grandfather','નાના','नानाजी'], mm:['Maternal grandmother','નાની','नानीजी'],
  uncle:['Maternal uncle','મામા','मामाजी'], aunt:['Paternal aunt','ફોઈ','बुआजी'],
  grandchild:['Grandchild','પૌત્ર / દોહિત્ર','नाती / पोता'],
  family:['Family','પરિવાર','परिवार'], step:['Step-parent','સાવકા વાલી','सौतेले माता-पिता'],
  adoptive:['Adoptive parent','દત્તક વાલી','दत्तक माता-पिता'],
};
export function relationship(p:Person,self:string,people:Map<string,Person>,edges:Edge[],language:number) {
  const label = (key:string) => labels[key]?.[language] ?? labels.family[language];
  if (self === p.id) return label('you');
  const parents = (id:string) => edges.filter(e => parent(e.relation) && e.to === id).map(e => e.from);
  const sibling = (a:string,b:string) => a !== b && (parents(a).some(id => parents(b).includes(id)) ||
    edges.some(e => e.relation === 'sibling' && [e.from,e.to].includes(a) && [e.from,e.to].includes(b)));
  const direct = edges.find(e => [e.from,e.to].includes(self) && [e.from,e.to].includes(p.id));
  const g = p.data.gender;
  if (direct) {
    if (!parent(direct.relation)) return label(direct.relation);
    if (direct.to === p.id) return label('child');
    if (direct.relation !== 'parent') return label(direct.relation);
    return label(g === 'f' ? 'mother' : g === 'm' ? 'father' : 'parent');
  }
  if (sibling(self,p.id)) return label('sibling');
  for (const id of parents(self)) {
    const side = people.get(id)?.data.gender;
    if (parents(id).includes(p.id)) {
      if (side && g) return label((side === 'm' ? 'f' : 'm') + (g === 'm' ? 'f' : 'm'));
      return label(g === 'm' ? 'grandfather' : g === 'f' ? 'grandmother' : 'grandparent');
    }
    if (sibling(id,p.id)) {
      if (side === 'f' && g === 'm') return label('uncle');
      if (side === 'm' && g === 'f') return label('aunt');
    }
  }
  if (parents(p.id).some(id => parents(id).includes(self))) return label('grandchild');
  return label('family');
}

// Assign generations relative to the focus person. Walk each component only once.
export function layout(nodes:Person[],edges:Edge[],focus:string) {
  const levels = new Map<string,number>();
  const ids = new Set(nodes.map(p => p.id));
  for (const root of [focus,...ids]) {
    if (!ids.has(root) || levels.has(root)) continue;
    const queue = [root];
    levels.set(root,0);
    for (const id of queue) {
      for (const e of edges) {
        if (e.from !== id && e.to !== id) continue;
        const next = e.from === id ? e.to : e.from;
        if (!ids.has(next) || levels.has(next)) continue;
        levels.set(next,levels.get(id)! + (parent(e.relation) ? (id === e.from ? 1 : -1) : 0));
        queue.push(next);
      }
    }
  }
  const rows = [...new Set(levels.values())].sort((a,b) => a-b)
    .map(level => nodes.filter(p => levels.get(p.id) === level));
  const width = Math.max(420,...rows.map(row => row.length*174+36));
  const height = Math.max(330,rows.length*162+48);
  const points = new Map<string,{x:number;y:number}>();
  rows.forEach((row,y) => row.forEach((p,x) => points.set(p.id,{
    x:width/2 + (x-(row.length-1)/2)*174,
    y:height/2 + (y-(rows.length-1)/2)*162,
  })));
  return {width,height,points};
}
