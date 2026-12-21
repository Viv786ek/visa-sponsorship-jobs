import { LegalPage, LOCAL } from '@/components/marketing/chrome';

export const metadata = { title: 'Privacy policy' };

const CONTACT = process.env.NEXT_PUBLIC_CONTACT_EMAIL;

export default function Privacy() {
  return (
    <LegalPage title="Privacy policy" updated="20 December 2026">
      {LOCAL ? (
        <>
          <p>This edition of Job Copilot runs in your browser. It has no accounts and no server that receives your personal data.</p>
          <h2>What is stored, and where</h2>
          <p>Your resume text, preferences, saved jobs, applications and generated documents are kept in this browser’s local storage. “Clear my data” in the menu removes them.</p>
          <h2>When data leaves your browser</h2>
          <ul>
            <li>The site and its job list are loaded from GitHub Pages, which sees your IP address like any web host.</li>
            <li>If you add your own Google Gemini key, your resume and the job text are sent to Google under your agreement with them. The key is stored only in this browser.</li>
          </ul>
        </>
      ) : (
        <>
          <p>This policy explains what Job Copilot collects, why, and how you stay in control of it.</p>
          <h2>What we collect</h2>
          <ul>
            <li>Account: your email, name and a hashed password, or your Google or GitHub identity if you sign in that way.</li>
            <li>Resume: the file you upload and what we read from it, such as roles, skills, education and contact details.</li>
            <li>Preferences: the countries, roles and work authorization you tell us.</li>
            <li>Activity: saved jobs, applications, interviews, notes and generated documents, including recruiter details you add.</li>
            <li>Technical logs: request times, errors and IP addresses, to keep the service secure.</li>
          </ul>
          <h2>How we use it</h2>
          <p>To score jobs against your profile, write documents you ask for, remind you about follow-ups and interviews, and send match emails if you want them. We do not sell your data, show ads, or share your profile with employers.</p>
          <h2>Who processes it for us</h2>
          <p>Our hosting, database, file storage and email providers. When AI writing is enabled, the resume and job text needed for your request is sent to the configured AI provider. Providers may be in other countries.</p>
          <h2>How long we keep it</h2>
          <p>Until you delete it or your account. Deleting your account removes your profile, files, applications and documents. Copies in backups are overwritten on the backup schedule.</p>
          <h2>Your choices</h2>
          <p>In Settings you can download all your data as a file, change your email preferences, sign out everywhere, and delete your account. Depending on where you live you may have further rights, including complaining to a data protection authority.</p>
          <h2>Cookies</h2>
          <p>We use the cookies needed to keep you signed in. We do not use advertising or cross-site tracking cookies.</p>
        </>
      )}
      <h2>Contact</h2>
      {CONTACT ? (
        <p>
          <a className="text-primary underline" href={`mailto:${CONTACT}`}>
            {CONTACT}
          </a>
        </p>
      ) : (
        <p>
          <a className="text-primary underline" href="https://github.com/Viv786ek/visa-sponsorship-jobs/issues">
            Open an issue on GitHub
          </a>
          . Issues are public, so leave personal details out.
        </p>
      )}
    </LegalPage>
  );
}
