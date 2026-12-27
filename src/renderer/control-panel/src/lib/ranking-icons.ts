/// <reference types="vite/client" />
import { heroCdnNameFromDisplayName } from '@core/stream/hero-cdn-names'
import type { RankingRow } from './ggxgg-ranking'

// Only bundle image URLs from the website. Its historical ranking data is not
// part of the desktop board. Lazy images work offline under Electron's file://.
const images = import.meta.glob<string>(
  '../../../../../sites/ggxgg-ranking/dist/assets/{heroes,icons}/*.webp',
  { eager: true, query: '?url&no-inline', import: 'default' },
)
const icons = new Map<string, string>()
for (const [path, url] of Object.entries(images)) {
  const key = path.slice(path.lastIndexOf('/assets/') + 8, -'.webp'.length)
  icons.set(key, url)
  if (key.startsWith('heroes/')) icons.set(key.replaceAll('_', ''), url)
}

export function rankingIcon({ name, kind, englishName }: RankingRow): string | undefined {
  if (kind !== 'hero') return icons.get(`icons/${name}`)
  const short = name.replace(/^npc_dota_hero_/, '')
  return (
    icons.get(`heroes/${short}`) ?? icons.get(`heroes/${heroCdnNameFromDisplayName(englishName)}`)
  )
}
