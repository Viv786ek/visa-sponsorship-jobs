/**
 * End-to-end test of the running API: real HTTP, Postgres, Redis, object storage and background jobs.
 *   API_URL=http://localhost:4000 node --test test/api.e2e.mjs
 * The API must run with RUN_WORKER=true and JOB_SOURCES_MODE=mock. Uses throwaway accounts and deletes them.
 * Email: start the API with SMTP_URL=smtp://localhost:2525 and this file with E2E_SMTP_PORT=2525; it receives the mail itself.
 */
import assert from 'node:assert/strict';
import { createServer } from 'node:net';
import { after, before, test } from 'node:test';

const BASE = process.env.API_URL ?? 'http://localhost:4000';
const KEY = process.env.INTERNAL_API_KEY ?? '';
const run = Date.now().toString(36);
const PASSWORD = `Pw-${run}-correct`;
const RESUME = `Asha Verma
Senior Backend Engineer
asha.${run}@example.com | +44 7700 900123 | London, UK | linkedin.com/in/asha-example | github.com/asha-example

SUMMARY
Backend engineer with 8 years of experience building APIs and data platforms.

SKILLS
TypeScript, Node.js, NestJS, PostgreSQL, Redis, Docker, Kubernetes, AWS, Python, React, GraphQL, CI/CD

EXPERIENCE
Senior Backend Engineer, Northwind Ltd
Jan 2021 - Present
- Led the migration of a monolith to NestJS services, cutting deploy time by 60%.
- Designed PostgreSQL schemas handling 40 million rows.

Software Engineer, Contoso
Jun 2016 - Dec 2020
- Built Node.js and React features used by 200,000 customers.

EDUCATION
BSc Computer Science, University of Leeds, 2016
`;

async function call(path, { token, method = 'GET', body, form, headers } = {}) {
  const res = await fetch(`${BASE}/api/v1${path}`, {
    method,
    headers: { ...(form ? {} : { 'content-type': 'application/json' }), ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers },
    body: form ?? (body === undefined ? undefined : JSON.stringify(body)),
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : undefined };
}
const internal = { 'x-internal-key': KEY };

async function until(what, fn, ms = 45_000) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) throw new Error(`Timed out waiting for ${what}`);
    await new Promise((r) => setTimeout(r, 500));
  }
}

/** Just enough SMTP to receive what the API sends. */
const inbox = [];
const smtp = createServer((socket) => {
  let data = null;
  let rest = '';
  const reply = (line) => socket.write(`${line}\r\n`);
  socket.setEncoding('utf8').on('error', () => {});
  reply('220 test');
  socket.on('data', (chunk) => {
    const lines = (rest + chunk).split('\r\n');
    rest = lines.pop();
    for (const line of lines) {
      if (data) {
        if (line !== '.') data.push(line);
        else {
          // Undo the quoted-printable wrapping so links are in one piece.
          inbox.push(data.join('\n').replace(/=\n/g, '').replace(/=([0-9A-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16))));
          data = null;
          reply('250 ok');
        }
      } else if (/^DATA/i.test(line)) {
        data = [];
        reply('354 go on');
      } else if (/^QUIT/i.test(line)) {
        reply('221 bye');
        socket.end();
      } else reply('250 ok');
    }
  });
});
const SMTP_PORT = Number(process.env.E2E_SMTP_PORT ?? 0);
const emailedToken = (to, path) =>
  until(`the ${path} email`, () => inbox.filter((m) => m.includes(`To: ${to}`)).map((m) => new RegExp(`${path}\\?token=([\\w-]+)`).exec(m)?.[1]).filter(Boolean).pop(), 10_000);

async function signUp(name, headers) {
  const email = `e2e-${name}-${run}@example.com`;
  const reg = await call('/auth/register', { method: 'POST', headers, body: { email, password: PASSWORD, name, acceptTerms: true } });
  assert.equal(reg.status, 201, JSON.stringify(reg.body));
  const login = await call('/auth/login', { method: 'POST', headers, body: { email, password: PASSWORD } });
  assert.ok([200, 201].includes(login.status), JSON.stringify(login.body));
  return { email, token: login.body.accessToken };
}

let alice;
let bob;
let job;
let application;

before(async () => {
  if (SMTP_PORT) await new Promise((r) => smtp.listen(SMTP_PORT, r));
  alice = await signUp('alice');
  bob = await signUp('bob');
});
after(async () => {
  smtp.close();
  for (const u of [alice, bob]) if (u) await call('/account', { token: u.token, method: 'DELETE', body: { confirmEmail: u.email, password: PASSWORD } });
});

test('registration needs consent and a unique email; wrong passwords are refused', async () => {
  assert.equal((await call('/auth/register', { method: 'POST', body: { email: `x-${run}@example.com`, password: PASSWORD } })).status, 400);
  assert.equal((await call('/auth/register', { method: 'POST', body: { email: alice.email, password: PASSWORD, acceptTerms: true } })).status, 409);
  assert.equal((await call('/auth/login', { method: 'POST', body: { email: alice.email, password: 'wrong-password' } })).status, 401);
  assert.equal((await call('/profile')).status, 401);
  assert.equal((await call('/auth/oauth', { method: 'POST', body: { email: alice.email, emailVerified: true, provider: 'google', providerAccountId: '1' } })).status, 401);
});

test('jobs are collected in the background', async () => {
  // A worker that starts on an empty database collects by itself.
  const stats = await until('jobs', async () => {
    const s = (await call('/public/stats')).body;
    return s.totalJobs > 0 && s;
  });
  assert.ok(stats.countries.length > 0);
});

test('anyone can list sponsoring employers, each with its own words', async () => {
  const { status, body } = await call('/public/sponsors');
  assert.equal(status, 200);
  assert.ok(body.employers.length > 0);
  for (const e of body.employers) assert.match(e.quote, /visa|sponsor|permit|immigration|h-?1b/i);
  assert.ok(body.countries.every((c) => c.employers > 0));
});

test('without a resume jobs are listed unscored', async () => {
  const { body } = await call('/jobs/feed?sort=recent', { token: alice.token });
  assert.equal(body.hasProfile, false);
  assert.ok(body.items.length > 0);
  assert.equal(body.items[0].score, null);
});

test('an uploaded resume is read and every job is scored', async () => {
  const form = new FormData();
  form.append('file', new Blob([RESUME], { type: 'text/plain' }), 'asha.txt');
  const up = await call('/resumes', { token: alice.token, method: 'POST', form });
  assert.equal(up.status, 201, JSON.stringify(up.body));
  const resume = await until('the resume', async () => {
    const r = (await call(`/resumes/${up.body.id}`, { token: alice.token })).body;
    return ['PARSED', 'FAILED'].includes(r.status) && r;
  });
  assert.equal(resume.status, 'PARSED', resume.errorMessage);
  assert.equal(resume.storageKey, undefined);
  const { profile } = (await call('/profile', { token: alice.token })).body;
  for (const s of ['TypeScript', 'PostgreSQL', 'Kubernetes']) assert.ok(profile.skills.includes(s), `${s} in ${profile.skills}`);
  assert.ok(profile.totalYearsExp >= 9, `years: ${profile.totalYearsExp}`);

  const feed = await until('scores', async () => {
    const f = (await call('/jobs/feed?sort=score', { token: alice.token })).body;
    return !f.matching && f.items.some((m) => m.score > 0) && f;
  });
  const scores = feed.items.map((m) => m.score);
  assert.deepEqual(scores, [...scores].sort((a, b) => b - a));
  assert.ok(feed.items[0].reasons.length > 0);
  job = feed.items[0].job;
});

test('files that are not resumes are refused', async () => {
  const form = new FormData();
  form.append('file', new Blob([Buffer.from('MZ\x90\x00 not a document')]), 'resume.pdf');
  assert.equal((await call('/resumes', { token: alice.token, method: 'POST', form })).status, 400);
});

test('preferences change the scores and filters narrow the list', async () => {
  const patch = await call('/profile/preferences', { token: alice.token, method: 'PATCH', body: { countries: ['DE'], authorizedCountries: ['GB'], workModes: [], titles: ['Backend Engineer'] } });
  assert.equal(patch.status, 200, JSON.stringify(patch.body));
  await until('rescoring', async () => !(await call('/jobs/feed', { token: alice.token })).body.matching);
  const all = (await call('/jobs/feed?minScore=0', { token: alice.token })).body.total;
  const some = (await call('/jobs/feed?visa=sponsors&minScore=0', { token: alice.token })).body;
  assert.ok(some.total <= all);
  assert.ok(some.items.every((m) => m.job.visaStatus === 'SPONSORS'));
  assert.equal((await call('/jobs/feed?page=-1', { token: alice.token })).status, 400);
});

test('a job can be opened, saved and hidden', async () => {
  const d = await call(`/jobs/${job.id}`, { token: alice.token });
  assert.equal(d.status, 200, JSON.stringify(d.body));
  assert.ok(d.body.match.breakdown && d.body.insights);
  assert.equal((await call(`/jobs/${job.id}`, { token: alice.token, method: 'PATCH', body: { saved: true } })).status, 200);
  const saved = (await call('/jobs/feed?saved=true', { token: alice.token })).body.items.map((m) => m.job.id);
  assert.deepEqual(saved, [job.id]);
  assert.deepEqual((await call('/jobs/feed?saved=true', { token: bob.token })).body.items, []);
});

test('an application is tracked through an interview', async () => {
  const made = await call('/applications', { token: alice.token, method: 'POST', body: { jobId: job.id, company: job.companyName, role: job.title, source: job.source } });
  assert.equal(made.status, 201, JSON.stringify(made.body));
  application = made.body;
  assert.equal((await call('/applications', { token: alice.token, method: 'POST', body: { jobId: job.id, company: 'x', role: 'y', source: 'MANUAL' } })).status, 409);
  assert.equal((await call('/applications', { token: alice.token, method: 'POST', body: { company: 'x', role: 'y', source: 'MANUAL', jobUrl: 'javascript:alert(1)' } })).status, 400);
  const applied = (await call(`/applications/${application.id}`, { token: alice.token, method: 'PATCH', body: { status: 'APPLIED', notes: 'Sent via site' } })).body;
  assert.ok(applied.appliedAt && applied.followUpAt);
  const iv = await call(`/applications/${application.id}/interviews`, { token: alice.token, method: 'POST', body: { round: 'Technical', scheduledAt: new Date(Date.now() + 3 * 86_400_000).toISOString() } });
  assert.equal(iv.status, 201, JSON.stringify(iv.body));
  assert.equal((await call('/applications/interviews/upcoming', { token: alice.token })).body.length, 1);
  assert.equal((await call(`/applications/interviews/${iv.body.id}`, { token: bob.token, method: 'DELETE' })).status, 404);
  const full = (await call(`/applications/${application.id}`, { token: alice.token })).body;
  assert.equal(full.status, 'INTERVIEWING');
  const cleared = (await call(`/applications/${application.id}`, { token: alice.token, method: 'PATCH', body: { notes: null } })).body;
  assert.equal(cleared.notes, null);
  const dash = (await call('/dashboard', { token: alice.token })).body;
  assert.equal(dash.pipeline.INTERVIEWING, 1);
  assert.equal(dash.hasResume, true);
});

test('documents are written from the resume and stay private', async () => {
  const doc = await call('/documents/tailored-resume', { token: alice.token, method: 'POST', body: { jobId: job.id } });
  assert.equal(doc.status, 201, JSON.stringify(doc.body));
  const text = JSON.stringify(doc.body.content);
  assert.ok(text.includes('Northwind'));
  const file = await call(`/documents/${doc.body.id}/docx`, { token: alice.token });
  assert.equal(file.status, 200, JSON.stringify(file.body));
  assert.equal((await fetch(file.body.url)).status, 200);
  assert.equal((await call(`/documents/${doc.body.id}`, { token: bob.token })).status, 404);
});

test('an imported job is visible only to the person who added it', async () => {
  const body = { title: 'Platform Engineer', company: `Private ${run}`, description: 'We need a platform engineer with Kubernetes, AWS, TypeScript and PostgreSQL. 5+ years of experience. We sponsor visas and offer relocation to Berlin, Germany. '.repeat(2) };
  const r = await call('/jobs/import', { token: alice.token, method: 'POST', body });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.equal((await call(`/jobs/${r.body.jobId}`, { token: alice.token })).status, 200);
  assert.equal((await call(`/jobs/${r.body.jobId}`, { token: bob.token })).status, 404);
  assert.equal((await call(`/jobs/feed?q=${encodeURIComponent(`Private ${run}`)}`, { token: bob.token })).body.total, 0);
  for (const url of ['http://127.0.0.1:4000/health', 'http://169.254.169.254/latest/meta-data/', 'file:///etc/passwd']) {
    const blocked = await call('/jobs/import', { token: alice.token, method: 'POST', body: { url } });
    assert.equal(blocked.status, 400, `${url} → ${blocked.status}`);
  }
});

test('no one can read or change another user’s records', async () => {
  const resumes = (await call('/resumes', { token: alice.token })).body;
  for (const [path, method, body] of [
    [`/resumes/${resumes[0].id}`, 'GET'],
    [`/resumes/${resumes[0].id}/download`, 'GET'],
    [`/resumes/${resumes[0].id}`, 'DELETE'],
    [`/applications/${application.id}`, 'GET'],
    [`/applications/${application.id}`, 'PATCH', { status: 'REJECTED' }],
    [`/applications/${application.id}`, 'DELETE'],
  ]) {
    assert.equal((await call(path, { token: bob.token, method, body })).status, 404, `${method} ${path}`);
  }
});

test('an unverified Google identity cannot take over an existing account', { skip: !KEY && 'INTERNAL_API_KEY not set' }, async () => {
  const r = await call('/auth/oauth', { method: 'POST', headers: internal, body: { email: alice.email, emailVerified: false, provider: 'google', providerAccountId: `evil-${run}` } });
  assert.ok(r.status >= 400, JSON.stringify(r.body));
});

test('export holds the user’s data and no secrets; signing out everywhere ends sessions', async () => {
  const data = await call('/account/export', { token: alice.token });
  assert.equal(data.status, 200, JSON.stringify(data.body));
  const text = JSON.stringify(data.body);
  assert.ok(text.includes('Northwind'));
  assert.ok(!/passwordHash|storageKey|tokenHash/.test(text));
  assert.equal((await call('/account/sign-out-everywhere', { token: alice.token, method: 'POST' })).status, 200);
  assert.equal((await call('/profile', { token: alice.token })).status, 401);
  alice.token = (await call('/auth/login', { method: 'POST', body: { email: alice.email, password: PASSWORD } })).body.accessToken;
});

test('deleting an account needs the password and removes everything', async () => {
  const c = await signUp('carol');
  assert.ok((await call('/account', { token: c.token, method: 'DELETE', body: { confirmEmail: c.email, password: 'nope' } })).status >= 400);
  assert.equal((await call('/account', { token: c.token, method: 'DELETE', body: { confirmEmail: c.email, password: PASSWORD } })).status, 204);
  assert.equal((await call('/profile', { token: c.token })).status, 401);
  assert.equal((await call('/auth/login', { method: 'POST', body: { email: c.email, password: PASSWORD } })).status, 401);
});

test('emailed links confirm the address and reset the password, once', { skip: (!SMTP_PORT || !KEY) && 'E2E_SMTP_PORT or INTERNAL_API_KEY not set' }, async () => {
  const headers = { ...internal, 'x-client-ip': `198.51.100.${1 + (Date.now() % 250)}` };
  const post = (path, body) => call(path, { method: 'POST', headers, body });
  const d = await signUp('dave', headers);
  const verify = await emailedToken(d.email, '/verify-email');
  assert.equal((await call('/auth/me', { token: d.token })).body.emailVerified, null);
  assert.equal((await post('/auth/verify-email', { token: verify })).status, 200);
  assert.ok((await call('/auth/me', { token: d.token })).body.emailVerified);
  assert.equal((await post('/auth/verify-email', { token: verify })).status, 400, 'a used link is refused');

  // Unknown addresses get the same answer as known ones.
  const known = await post('/auth/forgot-password', { email: d.email });
  const unknown = await post('/auth/forgot-password', { email: `nobody-${run}@example.com` });
  assert.deepEqual([unknown.status, unknown.body], [known.status, known.body]);

  const token = await emailedToken(d.email, '/reset-password');
  const next = `${PASSWORD}-new`;
  assert.equal((await post('/auth/verify-email', { token })).status, 400, 'a reset link is not a confirmation link');
  assert.equal((await post('/auth/reset-password', { token, password: next })).status, 200);
  assert.equal((await post('/auth/reset-password', { token, password: next })).status, 400, 'a used link is refused');
  assert.equal((await call('/profile', { token: d.token })).status, 401, 'old sessions end');
  assert.equal((await post('/auth/login', { email: d.email, password: PASSWORD })).status, 401);
  const again = await post('/auth/login', { email: d.email, password: next });
  assert.equal(again.status, 200);
  assert.equal((await call('/account', { token: again.body.accessToken, method: 'DELETE', body: { confirmEmail: d.email, password: next } })).status, 204);
});

test('repeated sign-in attempts are slowed down', async () => {
  const codes = [];
  for (let i = 0; i < 40 && !codes.includes(429); i++) codes.push((await call('/auth/login', { method: 'POST', headers: { ...internal, 'x-client-ip': `203.0.113.${run.length}` }, body: { email: `nobody-${run}@example.com`, password: 'x' } })).status);
  assert.ok(codes.includes(429), codes.join());
});
