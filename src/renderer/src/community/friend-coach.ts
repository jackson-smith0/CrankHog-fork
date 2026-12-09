// A friend's coach, as this build may show it. The iPhone build leaves out
// the coaches that parody real people (coach/available.ts, for App Review), so
// one a friend rides with on a Mac shows there as a plain monogram and "Their
// coach": never the head, never the name.
import { personaHidden } from '../coach/available'

export interface FriendCoach {
  /** What PersonaAvatar draws: the coach, or a neutral monogram. */
  avatar: { id: string; name: string }
  /** The coach's name, or "Their coach". */
  label: string
  hidden: boolean
}

export function friendCoach(coach: { id: string; name: string }): FriendCoach {
  return personaHidden(coach.id) ? { avatar: { id: 'their-coach', name: 'Coach' }, label: 'Their coach', hidden: true } : { avatar: coach, label: coach.name, hidden: false }
}
