import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import vm from 'node:vm';

test('push keeps previews private and opens only the intended local conversation', async () => {
  const listeners = {};
  const shown = [];
  const opened = [];
  const self = {
    addEventListener: (name, handler) => { listeners[name] = handler; },
    registration: { showNotification: (title, options) => shown.push({ title, options }) },
    clients: { matchAll: async () => [], openWindow: url => opened.push(url) },
  };
  vm.runInNewContext(await readFile(new URL('../public/sw.js', import.meta.url), 'utf8'), {
    self, encodeURIComponent,
  });
  const thread = crypto.randomUUID();
  let task;
  const waitUntil = promise => { task = promise; };
  listeners.push({ data: { json: () => ({ type: 'message', thread, body: 'private text' }) }, waitUntil });
  await task;
  assert.equal(shown.length, 1);
  assert.ok(!JSON.stringify(shown).includes('private text'));
  listeners.notificationclick({ notification: { ...shown[0].options, close() {} }, waitUntil });
  await task;
  assert.deepEqual(opened, ['/conversations?thread=' + thread]);
  listeners.push({ data: { json: () => ({ type: 'message', thread: 'https://other.example' }) }, waitUntil });
  assert.equal(shown.length, 1);
});
