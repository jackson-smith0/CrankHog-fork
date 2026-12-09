// A duel's, crew's or challenge's metric in the rider's own units.
import type { AwardUnit } from '@core/awards/catalog'
import type { SocialMetric } from '@core/community/social'
import { displayElevation, distanceUnit, elevationUnit, formatLongDistance, type UnitSystem } from '@core/units'
import { formatDurationShort } from '../../ui/format'

export function formatMetric(m: SocialMetric, v: number, units: UnitSystem): string {
  switch (m) {
    case 'distance':
      return `${Number(formatLongDistance(v, units, v >= 100_000 ? 0 : 1)).toLocaleString()} ${distanceUnit(units)}`
    case 'time':
      return formatDurationShort(v)
    case 'climb':
      return `${Math.round(displayElevation(v, units)).toLocaleString()} ${elevationUnit(units)}`
    case 'kj':
      return `${Math.round(v).toLocaleString()} kJ`
    case 'tss':
      return `${Math.round(v).toLocaleString()} TSS`
    case 'rides':
      return `${Math.round(v)} ${Math.round(v) === 1 ? 'ride' : 'rides'}`
  }
}

/** What a goal is typed in: km or mi, hours, m or ft, kJ, TSS, rides. */
export function goalUnit(m: SocialMetric, units: UnitSystem): string {
  return m === 'distance' ? distanceUnit(units) : m === 'time' ? 'hours' : m === 'climb' ? elevationUnit(units) : m === 'kj' ? 'kJ' : m === 'tss' ? 'TSS' : 'rides'
}

/** A typed goal into the metric's own unit (metres, seconds…). */
export function goalValue(m: SocialMetric, typed: number, units: UnitSystem): number {
  if (m === 'distance') return typed * (units === 'imperial' ? 1609.344 : 1000)
  if (m === 'time') return typed * 3600
  if (m === 'climb') return units === 'imperial' ? typed * 0.3048 : typed
  return typed
}

/** A tiered award's threshold in the rider's units. */
export function amountOf(unit: AwardUnit | undefined, v: number, units: UnitSystem): string {
  switch (unit) {
    case 'distance':
    case 'swim':
    case 'run':
      return v < 10_000 && unit !== 'distance' ? `${Math.round(v).toLocaleString()} m` : `${Number(formatLongDistance(v, units, v < 1_000_000 ? 1 : 0)).toLocaleString()} ${distanceUnit(units)}`
    case 'climb':
      return `${Math.round(displayElevation(v, units)).toLocaleString()} ${elevationUnit(units)}`
    case 'hours':
      return `${Math.round(v / 3600).toLocaleString()} h`
    case 'kj':
      return `${Math.round(v).toLocaleString()} kJ`
    case 'wkg':
      return `${v.toFixed(1)} W/kg`
    case 'percent':
      return `+${Math.round(v)} %`
    case 'weeks':
      return `${Math.round(v)} weeks`
    case 'years':
      return `${Math.round(v)} ${Math.round(v) === 1 ? 'year' : 'years'}`
    default:
      return Math.round(v).toLocaleString()
  }
}

