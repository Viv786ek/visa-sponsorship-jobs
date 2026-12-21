import { analyzeJdHeuristic, parseResumeText, templates } from '@copilot/shared';

// As a PDF gives it: the blank lines between roles are gone.
const PDF_TEXT = `Asha Verma
Senior Full Stack Engineer
asha@example.com
SKILLS
TypeScript, Node.js, PostgreSQL, CI/CD, TCP/IP, HTML/CSS
EXPERIENCE
Senior Software Engineer, Northwind Systems
Jan 2021 - Present
- Led a team of 5 building a SaaS used by 120,000 people.
- Moved deployments to Kubernetes, reducing release time from 2 hours to 12 minutes.
Software Engineer, Contoso Labs
Jul 2018 - Dec 2020
- AWS costs cut by 35%.
EDUCATION
B.Tech Computer Science, NIT, 2018`;
const job = { title: 'Backend Engineer', companyName: 'Acme' };
const jd = analyzeJdHeuristic('We need a backend engineer with TypeScript, Node.js and PostgreSQL. 5+ years of experience.', job.title);

describe('resume text from a PDF', () => {
  const r = parseResumeText(PDF_TEXT);
  it('keeps each role’s title out of the previous role’s bullets', () => {
    expect(r.experience.map((e) => [e.title, e.company, e.startDate, e.endDate])).toEqual([
      ['Senior Software Engineer', 'Northwind Systems', '2021-01', null],
      ['Software Engineer', 'Contoso Labs', '2018-07', '2020-12'],
    ]);
    expect(r.experience[0].bullets).toHaveLength(2);
    expect(r.experience[0].bullets[1]).toMatch(/12 minutes\.$/);
  });
  it('splits skills on slashes without breaking names that contain one', () => {
    expect(r.skills).toEqual(expect.arrayContaining(['CI/CD', 'TCP/IP', 'HTML', 'CSS']));
    expect(r.skills).not.toContain('CD');
  });
});

describe('documents written without AI', () => {
  const r = parseResumeText(PDF_TEXT);
  it('writes a cover letter with clean sentences', () => {
    const { body } = templates.coverLetter(r, job, jd);
    expect(body).toContain('I led a team of 5 building a SaaS used by 120,000 people.');
    expect(body).toContain('I AWS costs cut by 35%.');
    expect(body).not.toMatch(/\.\./);
  });
  it('never states more experience than the dates show', () => {
    const none = { ...r, experience: r.experience.map((e) => ({ ...e, startDate: null, endDate: null, current: false })) };
    expect(templates.tailorResume(none, PDF_TEXT, jd).resume.summary).not.toMatch(/years/);
    expect(templates.tailorResume(r, PDF_TEXT, jd).resume.summary).toMatch(/ with \d\+ years/);
  });
});
