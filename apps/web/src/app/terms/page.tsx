import { LegalPage } from '@/components/marketing/chrome';

export const metadata = { title: 'Terms of use' };

export default function Terms() {
  return (
    <LegalPage title="Terms of use" updated="20 December 2026">
      <p>By using Job Copilot you agree to these terms.</p>
      <h2>What the service does</h2>
      <p>Job Copilot collects public job postings, scores them against the profile you provide, and helps you prepare and track applications. We are not an employer, recruiter, immigration adviser or law firm, and we do not submit applications for you.</p>
      <h2>Check before you rely on it</h2>
      <ul>
        <li>Visa labels are estimates from the posting text and public sponsor registers. They can be wrong or out of date. Confirm sponsorship with the employer and immigration rules with the official authority.</li>
        <li>Scores are guidance, not a prediction that you will be hired.</li>
        <li>Postings belong to the employers who publish them and can change or close at any time.</li>
        <li>Review every generated document before you send it. You are responsible for what you submit.</li>
      </ul>
      <h2>Your account and content</h2>
      <p>Keep your sign-in details private. Your resume and documents remain yours; you allow us to process them to provide the service. Only upload information you have the right to use.</p>
      <h2>Fair use</h2>
      <p>Don’t disrupt the service, probe it for other people’s data, resell its output in bulk, or use it to send misleading applications. We may limit or close accounts that do.</p>
      <h2>Availability and liability</h2>
      <p>The service is provided as is, without a guarantee that it will be uninterrupted or error-free. To the extent the law allows, we are not liable for indirect losses, such as a missed opportunity, from using it.</p>
      <h2>Changes</h2>
      <p>We will update the date above when these terms change, and tell you in the app about changes that matter.</p>
    </LegalPage>
  );
}
