import { reportError } from './error-report';

describe('error reports', () => {
  const sent: Array<{ text: string }> = [];
  const realFetch = global.fetch;
  beforeEach(() => {
    sent.length = 0;
    process.env.ERROR_WEBHOOK_URL = 'https://hooks.example.com/x';
    global.fetch = (async (_u: string, init: RequestInit) => {
      sent.push(JSON.parse(String(init.body)));
      return new Response('ok');
    }) as typeof fetch;
  });
  afterEach(() => {
    global.fetch = realFetch;
    delete process.env.ERROR_WEBHOOK_URL;
  });

  it('never sends emails, ids or query strings', async () => {
    await reportError('GET /api/v1/resumes/clx0a1b2c3d4e5f6g7h8i9j0k?token=secret', new Error('no mailbox for asha@example.com'));
    expect(sent[0].text).toContain('/resumes/<id>');
    expect(sent[0].text).toContain('<email>');
    expect(sent[0].text).not.toMatch(/secret|asha@/);
  });
  it('sends a repeated error once every ten minutes', async () => {
    const t = Date.now();
    expect(await reportError('job harvest', new Error('boom'), t)).toBe(true);
    expect(await reportError('job harvest', new Error('boom'), t + 60_000)).toBe(false);
    expect(await reportError('job harvest', new Error('boom'), t + 11 * 60_000)).toBe(true);
  });
  it('does nothing without a webhook', async () => {
    delete process.env.ERROR_WEBHOOK_URL;
    expect(await reportError('x', new Error('y'))).toBe(false);
    expect(sent).toHaveLength(0);
  });
});
