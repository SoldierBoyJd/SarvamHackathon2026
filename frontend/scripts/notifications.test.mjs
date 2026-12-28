import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

test('scheduled Worker needs a secret and contacts the configured backend only', async () => {
  const source = await readFile(new URL('../worker.ts', import.meta.url), 'utf8');
  const code = ts.transpileModule(source, {
    compilerOptions: {module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022},
  }).outputText;
  const calls = [], exports = {};
  vm.runInNewContext(code, {exports, fetch: async (url, init) => {
    calls.push({url, init});
    return { ok: true };
  }});
  const env = { BACKEND_URL:'https://backend.test/', REMINDER_ORIGIN:'https://app.test' };
  await exports.default.scheduled({}, env);
  assert.equal(calls.length, 0);
  await exports.default.scheduled({}, {...env, REMINDER_SECRET:'test-secret'});
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://backend.test/api/v1/push/reminders/dispatch');
  assert.equal(calls[0].init.redirect, 'error');
  assert.equal(calls[0].init.headers.Authorization, 'Bearer test-secret');
  assert.equal(calls[0].init.headers.Origin, env.REMINDER_ORIGIN);
  assert.equal(calls[0].init.headers['X-Apnaa'], '1');
});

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
  listeners.push({ data: { json: () => ({ type: 'reminder', card: 2, path: 'https://other.example' }) }, waitUntil });
  await task;
  assert.equal(shown[1].options.icon, '/apnaa-192.png');
  listeners.notificationclick({ notification: { ...shown[1].options, close() {} }, waitUntil });
  await task;
  assert.equal(opened[1], '/roots');
  listeners.push({ data: { json: () => ({ type: 'reminder', card: 900 }) }, waitUntil });
  assert.equal(shown.length, 2);
});
