import { describe, expect, it } from 'vitest'
import { DEFAULT_OUTFIT, resolveLook } from './outfit'
import { itemById } from './catalog'

describe('resolveLook', () => {
  it('dresses the default rider as the Pixel Road always has', () => {
    const look = resolveLook({}, '#1e59cd')
    expect(look.helmet).toMatchObject({ shape: 'road', shell: '#f2f6fb', trim: '#77c3ff' })
    expect(look.jersey).toMatchObject({ pattern: 'plain', base: '#1e59cd' })
    expect(look.pants).toMatchObject({ pattern: 'bibs', base: '#2e3a5c' })
    expect(look.bike).toMatchObject({ frame: 'road', colour: '#dfe5ee', wheels: 'spoked' })
  })

  it('takes the theme accent wherever an item asks for it', () => {
    expect(resolveLook({}, '#1e59cd').jersey.base).toBe('#1e59cd')
    expect(JSON.stringify(resolveLook({ jersey: 'jersey.band' }, '#1e59cd'))).not.toContain('accent')
  })

  it('wears what is chosen', () => {
    expect(resolveLook({ ...DEFAULT_OUTFIT, bike: 'bike.chariot' }, '#77c3ff').bike).toEqual(itemById('bike.chariot')!.look)
  })

  it('falls back to the default for an unknown id, or one from another slot', () => {
    const look = resolveLook({ helmet: 'helmet.gone', pants: 'jersey.hoops' }, '#77c3ff')
    expect(look.helmet.shape).toBe('road')
    expect(look.pants.pattern).toBe('bibs')
  })

  it('names a free item in every slot as the default', () => {
    for (const id of Object.values(DEFAULT_OUTFIT)) expect(itemById(id)?.unlock.kind).toBe('free')
  })
})
