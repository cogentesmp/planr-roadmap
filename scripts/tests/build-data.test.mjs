import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, copyFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

test('published statuses respect issue completion and board columns', async () => {
  const cases = [
    ['CLOSED', 'COMPLETED', 'Todo', 'completed'],
    ['CLOSED', 'COMPLETED', 'In Progress', 'completed'],
    ['CLOSED', 'COMPLETED', 'Blocked', 'completed'],
    ['CLOSED', 'COMPLETED', null, 'completed'],
    ['CLOSED', null, 'Todo', 'completed'],
    ['CLOSED', 'NOT_PLANNED', 'Done', 'completed'],
    ['CLOSED', 'NOT_PLANNED', 'Todo', 'completed'],
    ['OPEN', 'REOPENED', 'Todo', 'scheduled'],
    ['OPEN', null, 'In Progress', 'in progress'],
    ['OPEN', null, 'Ready for Review', 'pending review'],
    ['OPEN', null, 'Blocked', 'on hold'],
    ['OPEN', null, 'Done', 'completed'],
    ['OPEN', null, null, 'on hold'],
  ];
  const dir = await mkdtemp(join(tmpdir(), 'planr-status-test-'));
  const originalFetch = globalThis.fetch;
  const originalToken = process.env.GH_TOKEN;
  const originalPassphrase = process.env.PLANR_PASSPHRASE;
  try {
    await mkdir(join(dir, 'scripts'));
    await copyFile(new URL('../build-data.mjs', import.meta.url), join(dir, 'scripts/build-data.mjs'));
    process.env.GH_TOKEN = 'test-only';
    delete process.env.PLANR_PASSPHRASE;
    globalThis.fetch = async (_url, options) => {
      assert.match(JSON.parse(options.body).query, /url state/);
      return { json: async () => ({ data: { node: { items: {
        pageInfo: { hasNextPage: false },
        nodes: cases.map(([state, stateReason, column], i) => ({
          fieldValueByName: column ? { name: column } : null,
          content: {
            number: i + 1, title: `T1.${i + 1} — Fixture`, body: '', state, stateReason,
            url: `https://example.test/issues/${i + 1}`,
            labels: { nodes: [] }, issueFieldValues: { nodes: [
              { field: { name: 'Start date' }, value: '2026-07-06' },
              { field: { name: 'Target date' }, value: '2026-07-10' },
              { field: { name: 'Effort' }, value: 'Small' },
            ] },
          },
        })),
      } } } }) };
    };
    await import(pathToFileURL(join(dir, 'scripts/build-data.mjs')));
    const { activities } = JSON.parse(await readFile(join(dir, 'planr-activities.json'), 'utf8'));
    assert.equal(activities.length, cases.length);
    for (const activity of activities) {
      assert.equal(activity.startDate, '2026-07-06');
      assert.equal(activity.endDate, '2026-07-10');
      assert.equal(activity.effort, 'Small');
    }
    for (const [i, fixture] of cases.entries()) {
      assert.equal(activities.find(a => a._issue === i + 1).status, fixture[3], JSON.stringify(fixture));
    }
  } finally {
    globalThis.fetch = originalFetch;
    if (originalToken === undefined) delete process.env.GH_TOKEN;
    else process.env.GH_TOKEN = originalToken;
    if (originalPassphrase === undefined) delete process.env.PLANR_PASSPHRASE;
    else process.env.PLANR_PASSPHRASE = originalPassphrase;
    await rm(dir, { recursive: true, force: true });
  }
});
