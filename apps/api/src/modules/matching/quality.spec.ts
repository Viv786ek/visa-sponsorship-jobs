import { parseLocation, titleLevel } from '@copilot/shared';
import { type CandidateFeatures, computeMatch, type JobFeatures } from './matching.engine';

/**
 * Labelled quality set. Each case is a job a person with this profile would (true) or would not
 * (false) want near the top of their list. The thresholds are the ones the product uses: 75 and
 * above is called a strong match. Add a case here whenever a user reports a bad recommendation.
 */
const backend: CandidateFeatures = {
  skills: ['TypeScript', 'Node.js', 'NestJS', 'PostgreSQL', 'Redis', 'Docker', 'Kubernetes', 'AWS', 'Python', 'React'],
  totalYearsExp: 7,
  targetTitles: ['Senior Software Engineer', 'Backend Engineer'],
  embedding: [],
  resumeText: 'TypeScript Node.js NestJS PostgreSQL Redis Docker Kubernetes AWS Python React',
  preferredLocations: [],
  remoteOnly: false,
  needsVisaSponsorship: true,
  targetCountries: ['DE', 'NL'],
  authorizedCountries: ['IN'],
  openToRelocation: true,
};
const analyst: CandidateFeatures = { ...backend, skills: ['SQL', 'Excel', 'Tableau', 'Python', 'Power BI'], totalYearsExp: 2, targetTitles: ['Data Analyst'], resumeText: 'SQL Excel Tableau Python Power BI', targetCountries: ['GB'], authorizedCountries: ['GB'], needsVisaSponsorship: false };

const pm: CandidateFeatures = { ...backend, skills: ['Product Management', 'Agile', 'SQL', 'Jira', 'Figma'], totalYearsExp: 6, targetTitles: ['Product Manager'], targetCountries: ['NL'] };

const job = (title: string, where: string, requiredSkills: string[], over: Partial<JobFeatures> = {}): JobFeatures => {
  const l = parseLocation(where);
  return {
    title, requiredSkills, preferredSkills: [], atsKeywords: requiredSkills, minYears: null, maxYears: null, embedding: [], location: where,
    workMode: l.remote ? 'REMOTE' : 'ONSITE', visaSponsorship: null, visaStatus: 'UNKNOWN', country: l.countries[0] ?? null, countries: l.countries, regions: l.regions, remoteScope: l.remoteScope, ...over,
  };
};
const CORE = ['TypeScript', 'Node.js', 'PostgreSQL', 'AWS'];

const CASES: Array<[CandidateFeatures, JobFeatures, boolean]> = [
  [backend, job('Senior Backend Engineer', 'Berlin, Germany', CORE, { visaStatus: 'SPONSORS', minYears: 5 }), true],
  [backend, job('Software Engineer, Platform', 'Amsterdam, Netherlands', ['Kubernetes', 'Docker', 'AWS', 'Python'], { visaStatus: 'LIKELY' }), true],
  [backend, job('Senior Software Engineer', 'Remote (Worldwide)', CORE), true],
  [backend, job('Backend Developer', 'Bengaluru, India', ['Node.js', 'PostgreSQL', 'Redis'], { minYears: 4 }), false], // not a country they asked for
  [backend, job('Staff Backend Engineer', 'Munich, Germany', CORE, { visaStatus: 'SPONSORS', minYears: 8 }), true],
  [backend, job('Senior Backend Engineer', 'Berlin, Germany', CORE, { visaStatus: 'NO_SPONSORSHIP' }), false],
  [backend, job('Senior Software Engineer', 'Remote (USA Only)', CORE), false],
  [backend, job('Senior Software Engineer', 'Remote US | Remote US', CORE), false],
  [backend, job('Software Engineering Intern', 'Berlin, Germany', CORE, { visaStatus: 'SPONSORS' }), false],
  [backend, job('Junior Backend Developer', 'Berlin, Germany', CORE, { visaStatus: 'SPONSORS', minYears: 1, maxYears: 2 }), false],
  [backend, job('VP of Engineering', 'Berlin, Germany', CORE, { visaStatus: 'SPONSORS', minYears: 15 }), false],
  [backend, job('Mechanical Design Engineer', 'Munich, Germany', ['SolidWorks', 'AutoCAD', 'Python'], { visaStatus: 'SPONSORS' }), false],
  [backend, job('Senior Java Developer', 'Hamburg, Germany', ['Java', 'Spring Boot', 'Kafka', 'Oracle'], { visaStatus: 'SPONSORS' }), false],
  [backend, job('Full-Cycle Sales & Success Manager', 'Remote (Worldwide)', [], { preferredSkills: ['Python', 'SQL'] }), false],
  [backend, job('Software Engineer Interviewer', 'Remote (Worldwide)', [], { preferredSkills: ['Java', 'C++', 'Go', 'Python'] }), false],
  [backend, job('Backend Engineer', 'Wherever', CORE), false], // no country stated and not remote
  [backend, job('Account Executive', 'Remote (Worldwide)', ['Salesforce']), false],
  [backend, job('Manager, Backend Engineering Specialists', 'Berlin, Germany', CORE, { visaStatus: 'SPONSORS' }), false], // leads people; they write code
  [backend, job('Engineering Manager', 'Berlin, Germany', CORE, { visaStatus: 'SPONSORS' }), false],
  [{ ...backend, targetTitles: ['Engineering Manager'] }, job('Engineering Manager', 'Berlin, Germany', CORE, { visaStatus: 'SPONSORS' }), true],
  [analyst, job('Data Analyst', 'London, UK', ['SQL', 'Tableau', 'Python'], { minYears: 1 }), true],
  [analyst, job('Business Intelligence Analyst', 'Manchester, UK', ['SQL', 'Power BI', 'Excel'], { visaStatus: 'NO_SPONSORSHIP' }), true], // British work rights: the refusal does not matter
  [pm, job('Senior Product Manager', 'Amsterdam, Netherlands', ['SQL', 'Agile'], { visaStatus: 'LIKELY' }), true],
  [pm, job('Senior Product Designer', 'Amsterdam, Netherlands', ['Figma', 'Jira', 'Agile'], { visaStatus: 'SPONSORS' }), false],
  [pm, job('Backend Product Software Engineer', 'Remote (Worldwide)', [], { preferredSkills: ['SQL', 'Jira'] }), false],
  [analyst, job('Head of Data', 'London, UK', ['SQL', 'Python', 'Tableau'], { minYears: 10 }), false],
  [analyst, job('Senior Data Scientist', 'London, UK', ['Python', 'PyTorch', 'TensorFlow', 'Spark'], { minYears: 6 }), false],
  [analyst, job('Data Analyst', 'Sydney, Australia', ['SQL', 'Tableau', 'Python']), false],
];

describe('match quality', () => {
  const scored = CASES.map(([c, j, good]) => ({ good, score: computeMatch(c, j).score, name: `${j.title} · ${j.location}` }));

  it.each(scored.map((s) => [s.name, s.good, s.score] as const))('%s → strong match: %s (%i)', (_n, good, score) => {
    expect(score >= 75).toBe(good);
  });

  it('ranks every good job above every bad one for the same person', () => {
    const good = Math.min(...scored.filter((s) => s.good).map((s) => s.score));
    const bad = Math.max(...scored.filter((s) => !s.good).map((s) => s.score));
    expect(good).toBeGreaterThan(bad);
  });

  it('warns when a visa is needed but not offered or not mentioned', () => {
    expect(computeMatch(backend, CASES[5][1]).recommendations[0]).toMatch(/does not sponsor/);
    expect(computeMatch(backend, job('Backend Engineer', 'Berlin, Germany', CORE)).recommendations[0]).toMatch(/does not mention sponsorship/);
  });
});

describe('titleLevel', () => {
  it.each([
    ['Software Engineering Intern', 0], ['Werkstudent Softwareentwicklung', 0], ['Jr. Developer', 1], ['Software Engineer II', 2], ['Sr. Software Engineer', 3],
    ['Staff Engineer', 4], ['Engineering Manager', 4], ['Lead Generation Specialist', null], ['Director of Product', 5], ['Product Manager', null], ['Software Engineer', null],
  ])('%s → %s', (title, level) => expect(titleLevel(title)).toBe(level));
});

describe('remote scope', () => {
  it.each([
    ['Remote (USA Only)', 'COUNTRY', 'US'], ['Remote US | Remote US', 'COUNTRY', 'US'], ['Anywhere in France', 'COUNTRY', 'FR'], ['Remote (CET (+/- 3 hours))', 'REGION', ''],
    ['Remote (Anywhere in the World)', 'GLOBAL', ''], ['Remote, Global', 'GLOBAL', ''], ['Remote', null, ''], ['Berlin | Global Team', null, 'DE'], ['Remote (Bosnia and Herzegovina)', 'COUNTRY', 'BA'],
  ])('%s → %s %s', (text, scope, countries) => {
    const l = parseLocation(text);
    expect(l.remoteScope).toBe(scope);
    expect(l.countries.join()).toBe(countries);
  });
});
