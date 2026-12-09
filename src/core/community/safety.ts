// Keeping Community safe (supabase/migrations/*_community_safety.sql): the
// terms a rider agrees to before using it, reporting a ride, comment or rider,
// and blocking. What the database does with each is described there.
import { CONTACT_EMAIL } from '../support/contact'

export type ReportKind = 'ride' | 'comment' | 'rider' | 'cheer' | 'gift' | 'crew' | 'challenge'
export type ReportReason = 'offensive' | 'harassment' | 'sexual' | 'spam' | 'other'

/** Why a rider reports something, in the order the report form lists them. */
export const REPORT_REASONS: readonly { id: ReportReason; label: string }[] = [
  { id: 'offensive', label: 'Hateful or offensive' },
  { id: 'harassment', label: 'Bullying or harassment' },
  { id: 'sexual', label: 'Sexual content' },
  { id: 'spam', label: 'Spam or a fake account' },
  { id: 'other', label: 'Something else' },
]

export const REPORT_NOTE_MAX = 500

/** What the report form says happens next. */
export const REPORT_PROMISE = 'It disappears for you straight away. The developer reads every report and acts on it within 24 hours.'

/**
 * The terms a rider agrees to. Bump the version when they change enough that
 * riders must agree again, and change the site's terms page (crankhog.app/terms)
 * to match.
 */
export const COMMUNITY_TERMS_VERSION = '2026-12-02'

export const COMMUNITY_TERMS: readonly string[] = [
  'No hate, harassment, threats, bullying, sexual content or spam: not in comments, names, photos, ride titles or notes. CrankHog has zero tolerance for objectionable content and abusive riders.',
  'Report anything that breaks these rules. It disappears for you at once, and the developer acts on every report within 24 hours: content that breaks them is removed, and so is the rider who posted it.',
  'Block anyone, any time. You stop seeing each other’s rides and comments, and they can’t find or add you again.',
  `Questions or problems: ${CONTACT_EMAIL}.`,
]

/** Whether a rider has agreed to the terms as they are now. */
export function agreedToTerms(version: string | null | undefined): boolean {
  return version === COMMUNITY_TERMS_VERSION
}

/** The Community settings the terms touch (settings.community). */
export interface TermsPrefs {
  shareRides: boolean
  termsAgreed: string | null
  termsAsked: string | null
  sharingPaused: boolean
}

/**
 * Whether to put the terms to a signed-in rider when the app opens: once for
 * each version, and never once they've agreed to it. New riders agree as they
 * sign up, so only riders who were already signed in get asked.
 */
export function shouldAskTerms(p: TermsPrefs): boolean {
  return !agreedToTerms(p.termsAgreed) && p.termsAsked !== COMMUNITY_TERMS_VERSION
}

/**
 * The settings after a rider answers. Agreeing turns sharing back on if "Not
 * now" turned it off; "Not now" stops sharing rides with friends until they
 * agree (on the Community page), and remembers whether sharing was on.
 */
export function answerTerms<T extends TermsPrefs>(p: T, agree: boolean): T {
  if (agree) {
    return { ...p, termsAgreed: COMMUNITY_TERMS_VERSION, termsAsked: COMMUNITY_TERMS_VERSION, shareRides: p.shareRides || p.sharingPaused, sharingPaused: false }
  }
  return { ...p, termsAsked: COMMUNITY_TERMS_VERSION, shareRides: false, sharingPaused: p.sharingPaused || p.shareRides }
}
