import Dexie, { type Table } from 'dexie';
import { e2eeAdapter, syncFamilyKeys } from '@/crypto/e2eeAdapter';
import { apnaaApi, ensureLiveContext, request, type EntryView } from '@/services/apnaaApi';
import { MemoryUploads, readFiles } from '@/services/memoryMedia';
import type { MemoryFile } from '@/types/domain';

export const types = {
  person:'Relative', profile:'My profile', connection:'Relationship', binding:'Account link',
  tradition:'Tradition', origin:'Origin', recipe:'Recipe', milestone:'Milestone',
  question:'Question', story:'Story', theme:'Courtyard',
};
export type Kind = keyof typeof types;
export type Fields = Record<string,string>;
export type Leaf = {
  id:string; author:string; version:number; kind:Kind; data:Fields; files:MemoryFile[];
  locked?:boolean;
};
export type Scope = {self:string; family:string; live:boolean};
export const today = () => {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0,10);
};
export function blank(kind:Kind, data:Fields = {}): Leaf {
  return {id:crypto.randomUUID(), author:'', version:0, kind, data, files:[]};
}
const preview = new Dexie('apnaa-roots-demo');
preview.version(1).stores({entries:'id'});
const demo:Table<Leaf,string> = preview.table('entries');

export async function loadRoots(scope:Scope): Promise<Leaf[]> {
  if (!scope.live) return demo.toArray();
  const ctx = await ensureLiveContext();
  if (ctx.familyId !== scope.family || ctx.userId !== scope.self) throw Error('context_changed');
  const [entries] = await Promise.all([apnaaApi.entries(scope.family, 'roots'), syncFamilyKeys()]);
  if (await ensureLiveContext() !== ctx) throw Error('context_changed');
  return Promise.all(entries.map(async (e):Promise<Leaf> => {
    const base = {id:e.id, version:e.version, author:e.author_id, kind:e.kind as Kind};
    try {
      const plain = await e2eeAdapter.decryptPayloadFromStorage(e.ciphertext);
      const payload = JSON.parse(plain);
      if (typeof payload.data !== 'object' || !payload.data ||
          !Object.values(payload.data).every(v => typeof v === 'string')) throw Error();
      return {...base, data:payload.data, files:readFiles(payload.files,e)};
    } catch {
      return {...base, locked:true, data:{}, files:[]};
    }
  }));
}

export async function saveRoot(scope:Scope, item:Leaf, uploads:MemoryUploads, progress:(s:string)=>void) {
  const {data,kind} = item;
  if (!scope.live) {
    const saved = {...item,author:item.author || scope.self,version:item.version+1};
    await demo.put(saved);
    return saved;
  }
  const {ctx,files} = await uploads.prepare(item.files,scope.self,scope.family,progress);
  const ciphertext = await e2eeAdapter.encryptPayloadForStorage(JSON.stringify({data,files}));
  if (ciphertext.length > 90000) throw Error('too_large');
  if (await ensureLiveContext() !== ctx) throw Error('context_changed');
  // Keep family dates and details inside the encrypted payload.
  const body = {kind,day:today(),ciphertext,protocol:'mls10' as const,
    attachment_ids:files.flatMap(file => file.remote!.parts)};
  const result = item.version
    ? await request<EntryView>('roots/'+item.id,{...body,version:item.version},'PATCH')
    : await apnaaApi.createEntry(scope.family,'roots',body);
  return {...item,id:result.id,version:result.version,author:result.author_id,files};
}
export async function deleteRoot(scope:Scope,id:string) {
  if (!scope.live) return demo.delete(id);
  const ctx = await ensureLiveContext();
  if (ctx.familyId !== scope.family || ctx.userId !== scope.self) throw Error('context_changed');
  return request<boolean>('roots/'+id,undefined,'DELETE');
}

export function canChange(item:Leaf,self:string,admin:boolean) {
  if (item.locked) return false;
  if (item.kind === 'profile') return item.author === self;
  if (['theme','binding','connection'].includes(item.kind)) return admin;
  return admin || item.author === self;
}
