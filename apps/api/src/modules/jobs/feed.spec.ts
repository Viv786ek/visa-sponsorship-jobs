import { createServer, type Server } from 'http';
import type { AddressInfo } from 'net';
import { gzipSync } from 'zlib';
import { feedRecords } from './feed';

const records = Array.from({ length: 2000 }, (_, i) => ({ id: i, title: `Entwickler für Zürich – ${i}\nLine two` }));
const file = gzipSync(records.map((r) => JSON.stringify(r)).join('\n'));

describe('job feed', () => {
  let server: Server;
  let base: string;
  beforeAll(async () => {
    server = createServer((req, res) => {
      if (req.url === '/ok') res.end(file);
      else if (req.url === '/cut') res.end(file.subarray(0, file.length / 2));
      else res.writeHead(404).end();
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => new Promise((r) => server.close(r)));

  const all = async (path: string) => {
    const out: unknown[] = [];
    for await (const r of feedRecords(base + path)) out.push(r);
    return out;
  };

  it('reads every record', async () => expect(await all('/ok')).toEqual(records));
  it('fails on a download that breaks off, so it is tried again', () => expect(all('/cut')).rejects.toThrow());
  it('fails on a missing file', () => expect(all('/none')).rejects.toThrow('404'));
});
