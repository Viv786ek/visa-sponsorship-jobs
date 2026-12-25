import { clearFilters, writeFilters } from './saved-filters';

/**
 * A made-up candidate, so a visitor can see real jobs scored before sharing a resume of their own.
 * Name, employers and numbers are fictional. The jobs and the scoring are the real ones.
 * Browser edition only: accounts hold real people's profiles.
 */
export const SAMPLE_RESUME = `Asha Verma
Senior Backend Engineer
asha.verma@example.com | Bengaluru, India

SUMMARY
Backend engineer with experience building APIs, data pipelines and AI features for product teams. Looking to relocate.

EXPERIENCE
Senior Backend Engineer, Northwind Labs
Mar 2021 - Present
- Built Python and FastAPI services on AWS that handle 4 million requests a day
- Added retrieval-augmented search with LLMs, PostgreSQL and vector search
- Moved 12 services to Kubernetes with Terraform and cut deploy time from 40 to 8 minutes

Software Engineer, Bluepeak Systems
Jul 2018 - Feb 2021
- Developed REST APIs in Node.js and TypeScript with Redis caching
- Wrote a React dashboard used by 300 support agents
- Set up CI/CD with GitHub Actions and Docker

SKILLS
Python, FastAPI, TypeScript, Node.js, React, PostgreSQL, Redis, AWS, Docker, Kubernetes, Terraform, LLM, RAG, REST APIs, CI/CD

EDUCATION
B.Tech in Computer Science, Example Institute of Technology, 2018
`;

export const SAMPLE_PREFERENCES = {
  titles: ['Senior Backend Engineer', 'AI Engineer'],
  countries: ['DE', 'GB', 'NL', 'US'],
  authorizedCountries: ['IN'],
  openToRelocation: true,
  needsVisaSponsorship: true,
};

const NO_PREFERENCES = { titles: [], countries: [], authorizedCountries: [], openToRelocation: false, needsVisaSponsorship: false, discoveryCompletedAt: null };

export const SAMPLE_KEY = 'job-copilot-sample';
type Api = <T>(path: string, init?: RequestInit) => Promise<T>;

/** Id of the sample resume while it is in use, or null. */
export function sampleId(): string | null {
  try {
    return window.localStorage.getItem(SAMPLE_KEY);
  } catch {
    return null;
  }
}

export async function addSample(api: Api): Promise<{ id: string }> {
  const r = await api<{ id: string }>('/resumes/text', { method: 'POST', body: JSON.stringify({ text: SAMPLE_RESUME, source: 'paste' }) });
  await api('/profile/preferences', { method: 'PATCH', body: JSON.stringify({ ...SAMPLE_PREFERENCES, discoveryCompletedAt: new Date().toISOString() }) });
  try {
    window.localStorage.setItem(SAMPLE_KEY, r.id);
  } catch {
    /* storage blocked: the sample works, without the notice */
  }
  writeFilters('local', { countries: SAMPLE_PREFERENCES.countries, includeRemote: true, sort: 'score', minScore: '0', visa: 'exclude-no' });
  return r;
}

/** Removes the sample person and the answers that came with them, so they never mix with a real profile. */
export async function removeSample(api: Api) {
  const id = sampleId();
  if (!id) return;
  await api(`/resumes/${id}`, { method: 'DELETE' }).catch((e: { status?: number }) => {
    if (e.status !== 404) throw e;
  });
  await api('/profile/preferences', { method: 'PATCH', body: JSON.stringify(NO_PREFERENCES) });
  window.localStorage.removeItem(SAMPLE_KEY);
  clearFilters();
}
