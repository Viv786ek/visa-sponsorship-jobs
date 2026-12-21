export const QUEUES = {
  RESUME: 'resume',
  JOBS: 'jobs',
  PIPELINE: 'pipeline',
  NOTIFICATIONS: 'notifications',
} as const;

export const JOBS = {
  PARSE_RESUME: 'parse-resume',
  SEARCH_FOR_USER: 'search-for-user',
  SCHEDULED_SWEEP: 'scheduled-sweep',
  HARVEST_ALL: 'harvest-all',
  REMATCH_USER: 'rematch-user',
  MATCH_NEW_JOBS: 'match-new-jobs',
  AUTO_DOCS: 'auto-docs',
  DIGEST_SWEEP: 'digest-sweep',
  INTERVIEW_REMINDERS: 'interview-reminders',
  FOLLOW_UP_SWEEP: 'follow-up-sweep',
} as const;
