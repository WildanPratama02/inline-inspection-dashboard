import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

test('the dashboard server fetches both levels and proxies each soiling photo', async (t) => {
  const key = randomBytes(32).toString('base64url');
  const requests = [];
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);
  const api = createServer((req, res) => {
    if (req.headers.authorization !== `Bearer ${key}`) {
      res.writeHead(401).end();
      return;
    }
    requests.push(req.url);
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname.endsWith('/photos/revision/12')) {
      res.writeHead(200, { 'Content-Type': 'image/jpeg' }).end(jpeg);
      return;
    }
    if (!url.pathname.endsWith('/submissions')) {
      res.writeHead(404).end();
      return;
    }

    const level = url.searchParams.get('level');
    const page = Number(url.searchParams.get('page'));
    const isLv2 = level === 'lv2';
    const finding = { defect_id: '340.01', defect_name: 'CONTAMINATION', qty: 1, severity: 'MINOR' };
    const item = {
      id: `${level}-${page}`, inspection_date: '2026-12-03', username: 'CONTOH',
      level: isLv2 ? 'PSI lv.2' : 'PSI lv.1',
      qty_inspection: 20, qty_defect: isLv2 ? 2 : 0, rft: isLv2 ? 0.9 : 1,
      photo_rule: isLv2 ? 'ALL_SOILING' : null,
      findings: isLv2 ? [
        { ...finding, soiling_area_id: 'S05', soiling_area_name: 'TOE CAP' },
        { ...finding, soiling_area_id: 'S19', soiling_area_name: 'OVERLAY' },
      ] : [],
      photos: isLv2 ? [
        { id: 11, source: 'revision', defect_id: '340.01', soiling_area_id: 'S05' },
        { id: 12, source: 'revision', defect_id: '340.01', soiling_area_id: 'S19' },
      ] : [],
    };
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ level, page, pageSize: 1, total: isLv2 ? 2 : 1, items: [item] }));
  });
  api.listen(0, '127.0.0.1');
  await once(api, 'listening');
  t.after(() => new Promise(resolve => api.close(resolve)));

  const server = spawn(process.execPath, [fileURLToPath(new URL('./index.mjs', import.meta.url))], {
    env: {
      ...process.env,
      M100_API_BASE_URL: `http://127.0.0.1:${api.address().port}`,
      INLINE_DASHBOARD_API_KEY: key,
      PSI_API_PORT: '0',
      PSI_API_CACHE_SECONDS: '60',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  t.after(async () => {
    if (server.exitCode !== null) return;
    const exit = once(server, 'exit');
    server.kill();
    await exit;
  });
  const port = await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.once('exit', code => reject(new Error(`Dashboard exited with code ${code}`)));
    server.stdout.setEncoding('utf8').on('data', (chunk) => {
      const match = /http:\/\/localhost:(\d+)/.exec(chunk);
      if (match) resolve(match[1]);
    });
  });
  const origin = `http://127.0.0.1:${port}`;
  const list = async (level) => {
    const response = await fetch(`${origin}/api/psi/rows?level=${level}`);
    assert.equal(response.status, 200);
    return (await response.json()).rows;
  };
  const [lv1, lv2] = await Promise.all([list('lv1'), list('lv2')]);
  assert.deepEqual(lv1.map(row => [row.type_inspection, row.rft]), [['PSI LV.1', '100.0%']]);
  assert.equal(lv2.length, 2);
  assert.equal(lv2[0].type_inspection, 'PSI LV.2');
  assert.equal(lv2[0].total_minor, 2);
  assert.equal(lv2[0].soiling_area_1, 'TOE CAP');
  assert.equal(lv2[0].soiling_area_2, 'OVERLAY');
  assert.equal(lv2[0].link1, '/photos/m100/revision/11');
  assert.equal(lv2[0].link4, '/photos/m100/revision/12');
  const photo = await fetch(origin + lv2[0].link4);
  assert.equal(photo.status, 200);
  assert.deepEqual(Buffer.from(await photo.arrayBuffer()), jpeg);
  await list('lv2');
  assert.equal(requests.filter(url => url.includes('level=lv2')).length, 2);
  assert.ok(requests.includes('/v1/integrations/inline-inspection/submissions?level=lv2&page=2'));
});
