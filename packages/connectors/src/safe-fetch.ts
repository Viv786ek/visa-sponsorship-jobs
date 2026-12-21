import { lookup as dnsLookup } from 'dns';
import { request as httpRequest } from 'http';
import { request as httpsRequest } from 'https';
import { BlockList, isIP } from 'net';
import { USER_AGENT } from './http';

const blocked = new BlockList();
for (const [net, prefix] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24],
  ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 4], ['240.0.0.0', 4],
] as const) blocked.addSubnet(net, prefix, 'ipv4');
for (const [net, prefix] of [['::', 127], ['64:ff9b::', 96], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8]] as const) blocked.addSubnet(net, prefix, 'ipv6');

/** True for loopback, private, link-local, cloud-metadata and other non-public addresses. */
export function isPrivateAddress(ip: string): boolean {
  const mapped = /^::ffff:(?:(\d+\.\d+\.\d+\.\d+)|([0-9a-f]{1,4}):([0-9a-f]{1,4}))$/i.exec(ip);
  if (mapped) {
    if (mapped[1]) return isPrivateAddress(mapped[1]);
    const [hi, lo] = [parseInt(mapped[2], 16), parseInt(mapped[3], 16)];
    return isPrivateAddress(`${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`);
  }
  const v = isIP(ip);
  return v === 0 || blocked.check(ip, v === 6 ? 'ipv6' : 'ipv4');
}

export function assertPublicUrl(raw: string): URL {
  const u = new URL(raw);
  if (!['http:', 'https:'].includes(u.protocol)) throw new Error('Only http(s) URLs are supported');
  if (u.username || u.password) throw new Error('URLs with credentials are not supported');
  const h = u.hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (h === 'localhost' || /\.(localhost|local|internal)$/.test(h) || (isIP(h) !== 0 && isPrivateAddress(h))) throw new Error('Private or local addresses are not allowed');
  return u;
}

const MAX_BYTES = 4 * 1024 * 1024;

/**
 * GET for URLs that came from a user. The address is checked inside the socket's own DNS lookup, so
 * a hostname cannot pass the check and then resolve somewhere else, and every redirect is re-checked.
 */
export async function safeGetText(rawUrl: string, timeoutMs = 20_000, redirects = 5): Promise<string> {
  const url = assertPublicUrl(rawUrl);
  const request = url.protocol === 'https:' ? httpsRequest : httpRequest;
  const next = await new Promise<{ body: string } | { redirect: string }>((resolve, reject) => {
    const req = request(
      url,
      {
        headers: { 'user-agent': USER_AGENT, accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5' },
        signal: AbortSignal.timeout(timeoutMs),
        lookup: (host, opts, cb) =>
          dnsLookup(host, { ...opts, all: true }, (err, addrs) => {
            if (err) return cb(err, '', 0);
            if (!addrs.length || addrs.some((a) => isPrivateAddress(a.address))) return cb(new Error('Private or local addresses are not allowed'), '', 0);
            if ((opts as { all?: boolean }).all) (cb as unknown as (e: null, a: typeof addrs) => void)(null, addrs);
            else cb(null, addrs[0].address, addrs[0].family);
          }),
      },
      (res) => {
        const status = res.statusCode ?? 0;
        if (status >= 300 && status < 400 && res.headers.location) {
          res.resume();
          return resolve({ redirect: new URL(res.headers.location, url).toString() });
        }
        if (status !== 200) {
          res.resume();
          return reject(new Error(`The site answered with HTTP ${status}`));
        }
        const chunks: Buffer[] = [];
        let size = 0;
        res.on('data', (c: Buffer) => {
          size += c.length;
          if (size > MAX_BYTES) req.destroy(new Error('That page is too large'));
          else chunks.push(c);
        });
        res.on('end', () => resolve({ body: Buffer.concat(chunks).toString('utf8') }));
        res.on('error', reject);
      },
    );
    req.on('error', reject);
    req.end();
  });
  if ('body' in next) return next.body;
  if (redirects <= 0) throw new Error('Too many redirects');
  return safeGetText(next.redirect, timeoutMs, redirects - 1);
}
