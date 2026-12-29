import { demoRoots, roots as demo } from '@/demo/space';
import { e2eeAdapter, syncFamilyKeys } from '@/crypto/e2eeAdapter';
import { apnaaApi, ensureLiveContext, request, type EntryView } from '@/services/apnaaApi';
import { MemoryUploads, readFiles } from '@/services/memoryMedia';
import { needsFamilyKeys, sharedContent } from '@/services/familyContent';
import type { MemoryFile } from '@/types/domain';

export const types = {
  person:'Relative', profile:'My profile', connection:'Relationship', binding:'Account link',
  tradition:'Tradition', origin:'Origin', recipe:'Recipe', milestone:'Milestone',
  question:'Question', story:'Story', theme:'Courtyard',
};
export type Kind = keyof typeof types;
export const sharedRoot = (kind:Kind) => ['recipe','tradition','question','theme'].includes(kind);
export type Fields = Record<string,string>;
export type Leaf = {
  id:string; author:string; version:number; kind:Kind; data:Fields; files:MemoryFile[];
  locked?:boolean; mediaLocked?:boolean;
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

export async function loadRoots(scope:Scope): Promise<Leaf[]> {
  if (!scope.live) return demoRoots();
  const ctx = await ensureLiveContext();
  if (ctx.familyId !== scope.family || ctx.userId !== scope.self) throw Error('context_changed');
  const entries = await apnaaApi.entries(scope.family, 'roots');
  if (needsFamilyKeys(entries)) await syncFamilyKeys().catch(() => false);
  if (await ensureLiveContext() !== ctx) throw Error('context_changed');
  return Promise.all(entries.map(async (e):Promise<Leaf> => {
    const base = {id:e.id, version:e.version, author:e.author_id, kind:e.kind as Kind};
    try {
      if (e.protocol === 'family-v1' && !sharedRoot(base.kind)) throw Error('invalid_content');
      let payload: {data?:Fields; files?:unknown} = {};
      if (e.ciphertext) {
        const plain = await e2eeAdapter.decryptPayloadFromStorage(e.ciphertext);
        if (plain !== e.ciphertext) payload = JSON.parse(plain);
      }
      if (e.protocol === 'family-v1') payload.data = e.shared.data as Fields;
      if (typeof payload.data !== 'object' || !payload.data ||
          !Object.values(payload.data).every(v => typeof v === 'string')) throw Error();
      const files = readFiles(payload.files,e);
      const parts = files.flatMap(file => file.remote?.parts ?? []);
      return {...base, data:payload.data, files, mediaLocked:e.attachment_ids.some(id=>!parts.includes(id))};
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
  if (item.locked || item.mediaLocked) throw Error('locked');
  const shared = sharedRoot(kind);
  if (!shared || item.files.length) await syncFamilyKeys();
  const {ctx,files} = await uploads.prepare(item.files,scope.self,scope.family,progress);
  const encrypt = (payload:object) => e2eeAdapter.encryptPayloadForStorage(JSON.stringify(payload));
  const content = shared
    ? sharedContent({data}, files.length ? await encrypt({files}) : null)
    : {protocol:'mls10' as const, ciphertext:await encrypt({data,files})};
  if ((content.ciphertext?.length ?? 0) > 90000) throw Error('too_large');
  if (await ensureLiveContext() !== ctx) throw Error('context_changed');
  const body = {kind,day:today(),...content,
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
  if (item.locked || item.mediaLocked) return false;
  if (item.kind === 'profile') return item.author === self;
  if (['theme','binding','connection'].includes(item.kind)) return admin;
  return admin || item.author === self;
}
