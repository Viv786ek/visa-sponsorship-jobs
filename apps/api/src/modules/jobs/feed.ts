import { Readable } from 'stream';
import type { ReadableStream } from 'stream/web';
import { createGunzip } from 'zlib';

/** Reads a gzipped file of one JSON record per line without holding it in memory. Throws if the download breaks off. */
export async function* feedRecords<T>(url: string): AsyncGenerator<T> {
  const res = await fetch(url, { signal: AbortSignal.timeout(20 * 60_000) });
  if (!res.ok || !res.body) throw new Error(`Job feed answered ${res.status}`);
  const source = Readable.fromWeb(res.body as ReadableStream);
  const text = createGunzip();
  text.setEncoding('utf8');
  source.on('error', (e) => text.destroy(e));
  source.pipe(text);
  let rest = '';
  for await (const chunk of text) {
    const lines = (rest + chunk).split('\n');
    rest = lines.pop()!;
    for (const line of lines) if (line) yield JSON.parse(line) as T;
  }
  if (rest) yield JSON.parse(rest) as T;
}
