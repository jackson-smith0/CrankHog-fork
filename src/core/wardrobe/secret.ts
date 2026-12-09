// The one word that opens the Roman set: typed on the Wardrobe page, or (on
// the iPhone, which has no keyboard) written into the field a long press on
// the rider brings up. Kept out of What's new and the README; it's meant to
// be found.

export const ROMAN_SECRET = 'spqr'

/** Feeds keys one at a time; true on the key that completes the word. Keys that aren't single letters are ignored. */
export function keyMatcher(word = ROMAN_SECRET): (key: string) => boolean {
  let typed = ''
  return (key) => {
    if (!/^[a-z]$/i.test(key)) return false
    typed = (typed + key.toLowerCase()).slice(-word.length)
    return typed === word
  }
}

/** Whether an inscription spells the word, whatever the spaces, dots or case. */
export function inscribes(text: string, word = ROMAN_SECRET): boolean {
  return text.toLowerCase().replace(/[^a-z]/g, '') === word
}
