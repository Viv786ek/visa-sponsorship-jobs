/**
 * Visa sponsorship & relocation intelligence.
 *
 * Reads the posting sentence by sentence: refusals win over offers, offers win over a general
 * "must be authorized to work", and sentences that use the same words about something else
 * (executive sponsors, Visa and Mastercard, equal-opportunity text) are skipped. The result is a
 * status + 0–100 confidence with the sentences that produced it.
 * Accuracy is measured on labelled real postings: packages/shared/eval, docs/EVALUATION.md.
 * Official sponsor registers (UK Home Office, NL IND) add an independent signal.
 */

export type VisaStatus = 'SPONSORS' | 'LIKELY' | 'UNKNOWN' | 'NO_SPONSORSHIP';

export interface VisaAssessment {
  status: VisaStatus;
  confidence: number;
  visaTypes: string[];
  relocation: boolean;
  evidence: string[];
  /** Countries whose work authorization the posting explicitly demands. */
  requiresAuthorizationIn: string[];
  sponsorRegister: string | null;
}

interface Rule {
  re: RegExp;
  weight: number;
  label?: string;
}

const POSITIVE: Rule[] = [
  { re: /visa sponsorship (is |will be )?(available|provided|offered|possible|supported)/i, weight: 60 },
  { re: /\b(we|company|employer) (will |can |do |are able to |is able to |offer to )?(provide |offer )?sponsor(s|ship)?\b[^.]{0,60}\b(visa|work permit|immigration|h-?1b|relocat)/i, weight: 50 },
  { re: /\b(visa|work permit|immigration)\b[^.]{0,40}\b(we|company|employer) (will |can |do )?sponsor/i, weight: 50 },
  { re: /\b(offer|provide|including|includes|with) (full )?(visa|work permit|immigration) (sponsorship|support|assistance)/i, weight: 55 },
  { re: /sponsorship (is )?(available|offered|provided|possible)/i, weight: 50 },
  { re: /\bvisa (support|assistance|help|processing)\b/i, weight: 40 },
  { re: /\bh-?1b\b[^.]{0,40}\b(sponsor|transfer|support)/i, weight: 60, label: 'H-1B' },
  { re: /\b(sponsor|transfer)\b[^.]{0,40}\bh-?1b\b/i, weight: 60, label: 'H-1B' },
  { re: /\bskilled worker (visa|route|sponsorship)\b/i, weight: 55, label: 'UK Skilled Worker' },
  { re: /\btier ?2 (visa|sponsorship)\b/i, weight: 50, label: 'UK Skilled Worker' },
  { re: /\b(eu )?blue card\b/i, weight: 50, label: 'EU Blue Card' },
  { re: /\b(highly skilled migrant|kennismigrant|hsm visa|30% ruling)\b/i, weight: 50, label: 'NL Highly Skilled Migrant' },
  { re: /\b(golden visa|employment visa|residence visa)\b[^.]{0,40}\b(provided|sponsor|support|arranged)/i, weight: 45, label: 'UAE / GCC Employment Visa' },
  { re: /\b(provided|sponsor|support|arranged)\b[^.]{0,40}\b(employment|residence|work) visa\b/i, weight: 45, label: 'Employment Visa' },
  { re: /\b(work permit|work authori[sz]ation) (sponsorship|support|assistance|will be (provided|arranged))/i, weight: 50, label: 'Work Permit' },
  { re: /\b(tss|482|subclass 482|186 visa|skilled employer sponsored)\b/i, weight: 45, label: 'Australia TSS/482' },
  { re: /\baccredited employer work visa\b|\baewv\b/i, weight: 50, label: 'NZ AEWV' },
  { re: /\b(l-?1|o-?1|tn visa|e-?3)\b[^.]{0,30}\b(sponsor|support)/i, weight: 45, label: 'US Work Visa' },
  { re: /\bsponsor(s|ing)? (your |a |the )?((us|uk|uae|eu|work|employment|international|dutch|german) ){0,2}(visas?|work authori[sz]ation|work permits?|(international )?(candidates|applicants|talent))\b/i, weight: 55 },
  { re: /\b(will|can|happy to|able to|open to|willing to) sponsor(ing)?\b/i, weight: 50 },
  { re: /^(full |us |uk |h-?1b |work )?visa (& relocation )?sponsorship\b/i, weight: 55 },
  { re: /\bvisa sponsorship\b[^.]{0,30}\b(where|when|if|for) (applicable|necessary|needed|required|eligible)/i, weight: 55 },
  { re: /\bvisa sponsorship (&|and) relocation|relocation[^.]{0,40}\b(and|&|including)[^.]{0,25}\bvisas?\b/i, weight: 50 },
  { re: /\b(open to|happy to|we) support(ing)? (your |work |h-?1b )?visas?\b/i, weight: 50 },
  { re: /\bneed a visa\?/i, weight: 40 },
  { re: /\b(tech visa|recogni[sz]ed sponsor|licen[sc]ed sponsor)\b/i, weight: 50 },
  { re: /\bopen to (international|global|overseas) (candidates|applicants|talent)/i, weight: 20 },
];

const RELOCATION: RegExp[] = [
  /\breloca(tion|te)\b[^.]{0,40}\b(package|support|assistance|bonus|help|stipend|allowance|provided|covered|paid)/i,
  /\b(package|support|assistance|help) (for|with) (your )?relocat/i,
  /\bwe (will |can )?(help you |support you to )?relocate\b/i,
  /\brelocation (is )?(available|offered|possible)/i,
];

/** The employer says no, or only citizens and permanent residents may apply. Outweighs any offer in the posting. */
const REFUSAL: RegExp[] = [
  // "We are unable to sponsor…", "we don't offer visa sponsorship", "will not now or in the future sponsor…"
  /\b(no|not|unable|cannot|never|without|nor|\w+n['’]t)\b[^.!?]{0,90}\bsponsor(s|ship|ing|ed)?\b/i,
  // "Visa sponsorship is not available", "sponsorship and support are not provided", "sponsorship: unavailable"
  /\bsponsorship\b[^.!?,]{0,60}\b(not|unavailable|never|\w+n['’]t)\b/i,
  /\b(no|not|unable|cannot|\w+n['’]t)\b[^.!?]{0,40}\b(offer|provide|support|include|give)\b[^.!?]{0,30}\bvisas?\b/i,
  /\bno h-?1b\b/i,
  /\b(must|only|restricted to|restricts hiring to|limited to|status:?)(?=\W)[^.!?]{0,40}\b(citizens?|citizenship|permanent residents?|green card)\b/i,
  /\bcitizens?( or [\w ]{0,30}residents?)? only\b/i,
  /\b(citizenship|permanent residency)\b[^.!?]{0,60}\brequired\b|\brequires?\b[^.!?]{0,20}\bcitizenship\b/i,
];

/** The posting expects people to have the right to work already. An explicit offer to sponsor outweighs it. */
const EXPECTS_RIGHTS: RegExp[] = [
  /\b(authori[sz]ed|eligible|entitled|permitted) to work\b(?! from)/i,
  /\b(right|eligibility|authori[sz]ation|permission) to work\b/i,
  /\b(valid|unrestricted|existing|active|full) (\w+ ){0,3}(work (permit|visa|authori[sz]ation)|right to work)\b/i,
  /\b(security|government|ts\/sci|secret) clearance (is )?required\b/i,
];

/** Sentences that use the same words about something else. */
const UNRELATED =
  /regardless of|\bworkday\b|payroll|without regard|discriminat|equal (employment )?opportunit|\bmaster ?card\b|e-verify|form i-9|(executive|event|state|company|employer|sponsor)[- ]sponsor(ed|ship)? (benefit|event|health|medical|life|401|retirement|insurance|actor|threat)|export (licen[sc]e|control|laws?)/i;
/** Verifying documents after an offer says nothing about who may apply. */
const VERIFICATION = /\b(verif(y|ies|ication)|proof|confirm(ation)?|contingent|conditional|posters?|notice)\b|\(english/i;
/** Work the job involves, such as an HR role that runs the immigration programme, is not a benefit of the job. */
const DUTY = /\b(manag(e|ing)|own|coordinat\w+|process(ing)?|handl\w+|prepar\w+|experience|guid(e|ing)|lead|run|partner|plan(ning)?|knowledge|arrang(e|ing)|requirements|applications)\b/i;
/** Who a requirement is about, which tells it apart from work on the same subject. */
const APPLICANT = /\b(you|your|must|applicants?|candidates?|require[ds]?|need(ed)?|authori[sz](ed|ation) to work|legal(ly)?|valid)\b/i;
/** "We can't sponsor every role or every candidate" follows an offer; it does not withdraw it. */
const CAVEAT = /\b(every|all) (single )?(role|candidate|case|position|applicant)|\bguarantee\b/i;

const AUTH_COUNTRY: Array<[RegExp, string]> = [
  [/\b(authori[sz]ed|eligible|right) to work in the (us|u\.s\.|united states)/i, 'US'],
  [/\b(authori[sz]ed|eligible|right) to work in the (uk|united kingdom)/i, 'GB'],
  [/\b(authori[sz]ed|eligible|right) to work in (canada)/i, 'CA'],
  [/\b(authori[sz]ed|eligible|right) to work in (australia)/i, 'AU'],
  [/\b(authori[sz]ed|eligible|right) to work in (the )?(eu|european union|germany|netherlands)/i, 'EU'],
];

function sentences(text: string): string[] {
  return text
    .split(/\n+|•/)
    .flatMap((line) => line.replace(/\s+/g, ' ').split(/(?<=[.!?])\s+/))
    .map((s) => s.replace(/^[\s*·–—-]+/, '').trim())
    .filter((s) => s.length > 7);
}

export function assessVisa(text: string, opts: { sponsorRegister?: string | null } = {}): VisaAssessment {
  let score = 0;
  const visaTypes = new Set<string>();
  const evidence: string[] = [];
  const requires = new Set<string>();
  let refused = false;
  let offered = false;
  let expectsRights = false;
  let relocation = false;

  // "U.S." would otherwise end a sentence in the middle.
  const clean = text.replace(/\bU\.\s?S\.(\s?A\.)?/g, 'US').replace(/\b(e\.g|i\.e|ex|incl)\. ?/gi, '$1 ').replace(/\bnot limited to\b/gi, '');
  for (const s of sentences(clean)) {
    if (UNRELATED.test(s)) continue;
    let hit = false;
    if (REFUSAL.some((re) => re.test(s)) && !CAVEAT.test(s)) {
      refused = true;
      hit = true;
    } else {
      for (const r of POSITIVE) {
        if (!r.re.test(s) || DUTY.test(s)) continue;
        score += r.weight;
        offered = offered || r.weight >= 40;
        if (r.label) visaTypes.add(r.label);
        hit = true;
      }
      if (!hit && !VERIFICATION.test(s) && (!DUTY.test(s) || APPLICANT.test(s)) && EXPECTS_RIGHTS.some((re) => re.test(s))) {
        expectsRights = true;
        hit = true;
      }
    }
    if (RELOCATION.some((re) => re.test(s)) && !/\b(no|not|unable|without)\b/i.test(s)) {
      relocation = true;
      score += 15;
      hit = true;
    }
    for (const [re, cc] of AUTH_COUNTRY) if (re.test(s)) requires.add(cc);
    if (hit && evidence.length < 4) evidence.push(s.length > 220 ? `${s.slice(0, 217)}…` : s);
  }
  const negative = refused || (expectsRights && !offered);
  if (negative) score = refused ? -80 : -45;

  if (opts.sponsorRegister && !negative) {
    score += 30;
    evidence.push(`Company is on the ${opts.sponsorRegister}.`);
  }

  let status: VisaStatus;
  if (negative) status = 'NO_SPONSORSHIP';
  else if (score >= 50) status = 'SPONSORS';
  else if (score >= 25) status = 'LIKELY';
  else status = 'UNKNOWN';

  const confidence =
    status === 'UNKNOWN' ? 0 : Math.min(98, Math.round(status === 'NO_SPONSORSHIP' ? 50 + Math.min(48, -score / 2) : 35 + score / 1.6));

  return {
    status,
    confidence,
    visaTypes: [...visaTypes],
    relocation,
    evidence,
    requiresAuthorizationIn: [...requires],
    sponsorRegister: opts.sponsorRegister ?? null,
  };
}

/** Normalizes company names so "Acme Ltd." and "ACME LIMITED" match the sponsor registers. */
export function normalizeCompanyName(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/&/g, ' and ')
    .replace(/\b(the|ltd|limited|llc|inc|incorporated|corp|corporation|plc|gmbh|ag|bv|b\.v|nv|sa|sas|sarl|srl|pty|co|company|holdings?|group|uk|europe|international|technologies|technology|labs?)\b\.?/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}
