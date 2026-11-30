import { createContext } from 'react'
import {
  getPoolAbilityTags,
  type PoolCategory,
  type PoolTagOverrides,
} from '@shared/pool-ability-tags'
import type { OverlayDataPayload } from '@shared/types'

export type TagLookup = (name?: string | null, displayName?: string) => readonly PoolCategory[]

export function poolTagLookup(
  scan?: OverlayDataPayload['scanData'],
  overrides?: PoolTagOverrides,
): TagLookup {
  // Some synergy and build-reason payloads only contain localized display names.
  // Resolve those against this board, and leave ambiguous names unmarked.
  const byDisplay = new Map<string, string | null>()
  if (scan) {
    for (const slot of [...scan.ultimates, ...scan.standard, ...scan.selectedAbilities]) {
      if (!slot.name || slot.isUnknown) continue
      const existing = byDisplay.get(slot.displayName)
      byDisplay.set(
        slot.displayName,
        existing === undefined || existing === slot.name ? slot.name : null,
      )
    }
  }
  return (name, displayName) => {
    const key = name ?? (displayName && byDisplay.get(displayName))
    return key ? (getPoolAbilityTags(key, overrides) ?? []) : []
  }
}

export const PoolTagContext = createContext<TagLookup>(poolTagLookup())
