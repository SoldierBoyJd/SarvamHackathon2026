import 'fake-indexeddb/auto';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { createServer } from 'vite';

const data = new Map();
Object.defineProperty(globalThis, 'localStorage', { value: {
  getItem: key => data.get(key) ?? null,
  setItem: (key, value) => data.set(key, value),
  removeItem: key => data.delete(key),
}, configurable: true });
const vite = await createServer({
  configFile: false, envFile: false, resolve: { alias: { '@': resolve('src') } },
  server: { middlewareMode: true, hmr: false, watch: null }, optimizeDeps: { noDiscovery: true },
});
after(() => vite.close());
const api = await vite.ssrLoadModule('/src/services/apnaaApi.ts');
const { familyService, publishEntry, respond } = await vite.ssrLoadModule('/src/services/familyService.ts');
const kin = await vite.ssrLoadModule('/src/features/roots/kin.ts');
const calendar = await vite.ssrLoadModule('/src/services/calendar.ts');
const copies = await vite.ssrLoadModule('/src/offline/questionCopies.ts');
const scope = await vite.ssrLoadModule('/src/offline/questionScope.ts');

test('saved questions are scoped to the active account and family and stop at logout or expiry', async () => {
  const user = {id:'reader', expires:new Date(Date.now()+60000).toISOString()};
  const entry = {id:'one',ciphertext:'sealed'};
  scope.selectQuestions(user,'home');
  await copies.saveQuestions(user.id,'home',[entry]);
  assert.equal(await copies.savedQuestions('other','home'),undefined);
  assert.equal(await copies.savedQuestions(user.id,'other'),undefined);
  assert.deepEqual((await copies.savedQuestions(user.id,'home')).rows,[entry]);
  await copies.updateQuestions(user.id,'home',rows => rows.splice(0,1));
  assert.deepEqual((await copies.savedQuestions(user.id,'home')).rows,[]);
  scope.selectQuestions();
  assert.equal(await copies.savedQuestions(user.id,'home'),undefined);
  scope.selectQuestions({...user,expires:new Date(0).toISOString()},'home');
  assert.equal(scope.currentQuestions(),undefined);
});

test('calendar links and files preserve civil dates, UTC times, recurrence and privacy', () => {
  const event = {id:'home', date:'2028-02-29', title:'चाय, tea;\r\nATTENDEE:x' + '🌞'.repeat(42),
    repeat:'WEEKLY', place:'New Delhi', notes:'private'};
  const file = calendar.calendarFile(event);
  assert.ok(file.includes('DTSTART;VALUE=DATE:20280229\r\nDTEND;VALUE=DATE:20280301'));
  assert.ok(file.includes('RRULE:FREQ=WEEKLY'));
  assert.ok(!file.includes('\r\nATTENDEE:') && !file.includes('private'));
  assert.ok(file.split('\r\n').every(line => Buffer.byteLength(line) <= 75));
  const google = new URL(calendar.googleCalendar(event));
  assert.equal(google.hostname, 'calendar.google.com');
  assert.equal(google.searchParams.get('dates'), '20280229/20280301');
  assert.equal(google.searchParams.get('text'), event.title);
  assert.equal(google.searchParams.get('recur'), 'RRULE:FREQ=WEEKLY');
  assert.ok(!google.href.includes('private'));
  const timed = {...event, startsAt:'2028-02-29T05:00:00+05:30',minutes:90};
  const dates = '20280228T233000Z/20280229T010000Z';
  assert.equal(new URL(calendar.googleCalendar(timed)).searchParams.get('dates'), dates);
  assert.ok(calendar.calendarFile(timed).includes('DTSTART:' + dates.replace('/','\r\nDTEND:')));
});
test('Roots resolves multilingual kinship from the viewer and prevents broken family links', () => {
  const person = (id,gender) => ({kind:'person',id,data:{title:id,gender},files:[]});
  const link = (from,to,relation='parent') => ({kind:'connection',id:from+to,data:{from,to,relation}});
  const family = [person('mother','f'),person('nani','f'),person('brother','m'),person('uncle','m'),
    link('mother','me'),link('mother','brother'),link('nani','mother'),link('uncle','mother','sibling')];
  const accounts = [{id:'me',name:'Nisha'}];
  const {people,edges} = kin.buildTree(family,accounts);
  const name = (id,language) => kin.relationship(people.get(id),'me',people,edges,language);
  assert.equal(name('mother',1),'મમ્મી');
  assert.equal(name('uncle',2),'मामाजी');
  assert.equal(name('nani',0),'Maternal grandmother');
  assert.equal(name('brother',0),'Sibling');
  assert(kin.problem(edges,'nani','nani','parent'));
  assert(kin.problem(edges,'me','nani','step'));
  assert(kin.problem(edges,'me','mother','adoptive'));
  assert.deepEqual([...kin.familyLine(edges,'me',true)],['me','mother','nani']);
  const {points} = kin.layout([...people.values()],edges,'me');
  assert(points.get('nani').y < points.get('mother').y);
  assert.equal(points.get('me').y,points.get('brother').y);
  const linked=kin.buildTree([...family,{kind:'binding',data:{from:'mother',to:'ma'}}],
    [...accounts,{id:'ma',name:'Maya'}]);
  assert(!linked.people.has('mother'));
  assert(linked.edges.find(e=>e.from==='ma'&&e.to==='me'));
  const removed=kin.buildTree(family.filter(l=>l.id!=='mother'),accounts);
  assert(!removed.edges.length);
});
const user = { id: 'test-user', name: 'Test' };
const device = { id: 'current', user_id: user.id };
const stub = handler => {
  globalThis.fetch = async (url, init) => {
    assert.ok(url.startsWith('/api/v1/'));
    const path = url.slice(8).split('?')[0];
    if (path === 'devices/current') return Response.json(device);
    return Response.json(await handler(path, init.body && JSON.parse(init.body), new URLSearchParams(url.split('?')[1])));
  };
};

test('empty accounts never create a default family and switching changes the active context', async () => {
  stub(path => assert.fail(path));
  api.setLiveSessionActive(true);
  await assert.rejects(api.ensureLiveContext(), /Choose/);
  for (const id of ['home-one', 'home-two']) {
    api.selectFamily(user, id);
    const ctx = await api.ensureLiveContext();
    assert.equal(ctx.familyId, id);
    assert.equal(ctx.deviceId, device.id);
  }
});

test('family management keeps permissions separate from labels and scopes changes to this home', async () => {
  api.selectFamily(user, 'garden');
  stub(path => {
    assert.equal(path, 'families/garden/members');
    return [
      { ...user, role: 'owner', relationship: 'Mom' },
      { id: 'second', name: 'Test B', role: 'member', relationship: 'Family Owner' },
    ];
  });
  const [owner, member] = await familyService.getMembers();
  assert.equal(owner.familyRole, 'owner');
  assert.equal(owner.relationshipLabel, 'Mom');
  assert.equal(member.familyRole, 'member');
  const changes = [];
  globalThis.fetch = async (url, init) => {
    assert.equal(init.headers['X-Apnaa'], '1');
    changes.push([init.method, url, init.body && JSON.parse(init.body)]);
    return Response.json(true);
  };
  await api.apnaaApi.renameFamily('garden', 'Our home');
  await api.apnaaApi.setRelationship('garden', 'second', 'Sister');
  await api.apnaaApi.removeMember('garden', 'second');
  await api.apnaaApi.deleteFamily('garden');
  assert.deepEqual(changes, [
    ['PATCH', '/api/v1/families/garden', { name: 'Our home' }],
    ['PATCH', '/api/v1/families/garden/members/second', { relationship: 'Sister' }],
    ['DELETE', '/api/v1/families/garden/members/second', undefined],
    ['DELETE', '/api/v1/families/garden', undefined],
  ]);
});

test('concurrent member reads share a request and timeline replies load by page', async () => {
  let reads = 0;
  stub(path => {
    reads++;
    if (path === 'families/home/members') return [user];
    if (path === 'families/home/events') return ['first','second'].map(id => ({id, has_responses:true}));
    if (path === 'families/home/events/responses') return [{entry_id:'second',id:'answer'}];
    assert.fail(path);
  });
  await Promise.all([api.apnaaApi.members('home'), api.apnaaApi.members('home')]);
  assert.equal(reads,1);
  const entries = await api.apnaaApi.entries('home','events');
  assert.equal(reads,3);
  assert.deepEqual(entries[0].responses,[]);
  assert.equal(entries[1].responses[0].id,'answer');
});

test('only the selected person is contacted', async () => {
  api.selectFamily(user, 'home');
  stub((path, body) => {
    assert.equal(path, 'conversations');
    if (body) return { ...body, id: 'created' };
    return ['first', 'second'].map(id => ({ id, kind: 'direct', participant_ids: [user.id, id] }));
  });
  assert.equal((await api.directChat('second')).id, 'second');
  assert.deepEqual((await api.directChat('third')).participant_ids, [user.id, 'third']);
  await assert.rejects(api.directChat(user.id));
});

test('queued messages survive a failed acknowledgement and retry with the same operation', async () => {
  api.selectFamily(user, 'queue-test');
  const message = { id: crypto.randomUUID(), conversationId: 'chat', text: 'Hello', senderName: user.name,
    replyTo: { messageId: 'previous', senderName: 'Test', excerpt: 'Hi' },
    attachments: [{ type: 'photo', url: 'data:image/jpeg;base64,AAAA', id: 'preview' }] };
  const attempts = [];
  let ack;
  stub((path, body) => {
    assert.equal(path, 'conversations/chat/messages');
    if (!body) return { items: [ack], cursor: 1 };
    attempts.push(body);
    if (attempts.length === 1) throw new Error('disconnected');
    ack = { ...body.payload, id: 'sent', operation_id: body.operation_id, device_id: body.device_id,
      conversation_id: body.resource_id, sender_id: user.id, created_at: body.client_timestamp };
    return ack;
  });
  assert.equal((await familyService.sendLiveMessage(message, true)).deliveryState, 'queued_offline');
  assert.equal(attempts.length, 0);
  await assert.rejects(familyService.flushMessages(), /disconnected/);
  assert.equal(await familyService.flushMessages(), 1);
  assert.deepEqual(attempts[0], attempts[1]);
  assert.equal(await familyService.flushMessages(), 0);
  const [sent] = await familyService.getMessages('chat');
  assert.equal(sent.text, message.text);
  assert.deepEqual(sent.attachments, message.attachments);
  assert.deepEqual(sent.replyTo, message.replyTo);
  const cursors = [];
  stub((path, body, params) => {
    if (path.endsWith('/members')) return [user];
    assert.equal(path, 'conversations/chat/messages');
    cursors.push(params.get('cursor'));
    const id = cursors.length === 1 ? 'first' : 'second';
    return { items: cursors.length > 2 ? [] : [{...ack,id}], cursor: 7 * cursors.length };
  });
  const previous = await familyService.getMessageHistory('chat');
  const appended = await familyService.getMessageHistory('chat',previous);
  const unchanged = await familyService.getMessageHistory('chat',appended);
  assert.deepEqual(cursors,['0','7','14']);
  assert.deepEqual(unchanged.items.map(m=>m.id), ['first','second']);
  assert.equal(unchanged.items,appended.items);
});

test('memory notes, offline copies, answers and attendance survive a refetch', async () => {
  api.selectFamily(user, 'content-test');
  for (const [section, kind, value, reply] of [
    ['events', 'gathering', { title: 'Lunch', locationOrMode: 'Garden' }, { attending: false }],
    ['activities', 'daily_question', { title: 'Ask', prompt: 'Where?' }, { text: 'Here' }],
    ['memories', 'everyday', { title: 'Story', story: 'Once' }, { text: 'Lovely' }],
  ]) {
    const entries = [], responses = [];
    stub((path, body) => {
      if (path.endsWith('/encryption-key')) return true;
      if (path.endsWith('/key-exchange')) return { devices: [], boxes: [], existing: [] };
      if (path.endsWith('/key-boxes')) return body.boxes.length;
      const list = path.endsWith('/responses') ? responses : entries;
      if (!body) return list;
      const row = { ...body, id: 'id', author_id: user.id, created_at: new Date().toISOString() };
      list.push(row);
      return row;
    });
    await publishEntry(section, kind, '2027-01-17', value);
    await respond(section, 'id', reply);
    assert.equal(entries[0].protocol,section==='memories'?'mls10':'family-v1');
    assert.equal(responses[0].protocol,entries[0].protocol);
    if (section==='memories') {
      assert(!JSON.stringify(entries).includes('Once'));
      assert(!JSON.stringify(responses).includes('Lovely'));
    }
    if (section === 'events') {
      const [event] = await familyService.getTogetherEvents();
      assert.equal(event.dateIso, '2027-01-17');
      assert.equal(event.locationOrMode, 'Garden');
      assert.equal(event.userRsvped, false);
    } else if (section === 'activities') {
      const [activity] = await familyService.getActivities();
      assert.equal(activity.responses[0].answerText, 'Here');
    } else {
      const [memory] = await familyService.getMemories();
      assert.equal(memory.notes[0].text, 'Lovely');
      await familyService.saveMemoryOffline({ ...memory, savedForOffline: true });
      assert.equal((await familyService.getMemories())[0].savedForOffline, true);
      await familyService.saveMemoryOffline(memory);
      assert.equal(entries.length, 1);
    }
  }
});

test('shared text is independent of family keys and attached voice stays sealed', async () => {
  const {encodeReply,readReply} = await vite.ssrLoadModule('/src/services/familyContent.ts');
  const calls=[];
  stub(path=>{
    calls.push(path);
    if (path.endsWith('/key-exchange')) return { devices:[],boxes:[],existing:[] };
    return true;
  });
  const plain=await encodeReply('activities',{text:'Come for tea'},'Maya');
  assert.equal(plain.ciphertext,null);
  assert.equal(plain.shared.text,'Come for tea');
  assert.deepEqual(calls,[]);
  const voiceUrl='data:audio/webm;base64,QUJD';
  const media=await encodeReply('activities',{text:'Listen',voiceUrl},'Maya');
  assert(!JSON.stringify(media).includes(voiceUrl));
  assert.equal((await readReply(media)).voiceUrl,voiceUrl);
  const missing=await readReply({...media,ciphertext:'no-key'});
  assert.equal(missing.text,'Listen');
  assert.equal(missing.mediaLocked,true);
  assert.equal(missing.locked,false);
});

test('family codes, private links and sign-in handoff preserve the exact secret', async () => {
  const { parseInvite, rememberInvite, pendingInvite } = await vite.ssrLoadModule('/src/features/families/inviteLink.ts');
  const origin = 'https://home.example';
  const token = 'a_1-'.repeat(10) + 'end';
  assert.equal(parseInvite('002 109', origin), '002109');
  assert.equal(parseInvite(origin + '/join#' + token, origin), token);
  for (const invalid of ['1234', '1234567', origin + '/join#short', origin + '.other/join#' + token,
    origin + '/family#' + token, 'javascript:alert(1)']) assert.equal(parseInvite(invalid, origin), '');
  globalThis.sessionStorage = globalThis.localStorage;
  rememberInvite(token);
  assert.equal(pendingInvite(), token);
  assert.equal(sessionStorage.getItem('apnaa:joining'), token);
  rememberInvite('');
  assert.equal(pendingInvite(), '');
  delete globalThis.sessionStorage;
});

test('preview and request submit the proof and relationship without a recipient ID', async () => {
  const steps = [];
  stub((path, body) => {
    steps.push([path,body]);
    return {id:'pass', proof:'proof'};
  });
  const preview = await api.apnaaApi.preview('000123');
  await api.apnaaApi.apply(preview,'Sister');
  await api.apnaaApi.invite('home','@sister');
  assert.deepEqual(steps, [
    ['sharing/preview', {secret:'000123'}],
    ['sharing/links/pass/request', {proof:'proof',relationship:'Sister'}],
    ['sharing/homes/home/direct', {address:'@sister'}],
  ]);
});

test('the QR encoder and offline reader agree on the complete private link', async () => {
  const { QRCodeSVG } = await import('qrcode.react');
  const { createElement } = await import('react');
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { default: read } = await import('jsqr');
  const value = 'https://home.example/join#' + 'ab-_9'.repeat(8) + 'XYZ';
  const svg = renderToStaticMarkup(createElement(QRCodeSVG, { value, marginSize:4, level:'M' }));
  // Rasterize the encoder's horizontal module runs without a browser or network service.
  const scale = 6;
  const size = Number(svg.match(/viewBox="0 0 (\d+)/)[1]) * scale;
  const pixels = new Uint8ClampedArray(size * size * 4).fill(255);
  for (const [, x, y, width] of svg.matchAll(/M(\d+)[ ,](\d+) ?h(\d+)v1H/g)) {
    for (let row = y * scale; row < (+y + 1) * scale; row++) {
      const start = (row * size + x * scale) * 4;
      pixels.fill(0, start, start + width * scale * 4);
    }
  }
  assert.equal(read(pixels, size, size)?.data, value);
});
