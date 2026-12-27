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
const user = { id: 'test-user', name: 'Test' };
const device = { id: 'current', user_id: user.id };
const stub = handler => {
  globalThis.fetch = async (url, init) => {
    assert.ok(url.startsWith('/api/v1/'));
    const path = url.slice(8).split('?')[0];
    if (path === 'devices/current') return Response.json(device);
    return Response.json(await handler(path, init.body && JSON.parse(init.body)));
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
      const list = path.endsWith('/responses') ? responses : entries;
      if (!body) return list;
      const row = { ...body, id: 'id', author_id: user.id, created_at: new Date().toISOString() };
      list.push(row);
      return row;
    });
    await publishEntry(section, kind, '2027-01-17', value);
    await respond(section, 'id', reply);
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
