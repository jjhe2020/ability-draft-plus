import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { PageProps } from '@/App'
import { AbilityPoolTagEditor } from '@/components/abilities/ability-pool-tag-editor'
import { RankingTable } from '@/components/ranking/ranking-table'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useAppStore } from '@/hooks/use-app-store'
import { useIpcQuery } from '@/hooks/use-ipc-query'
import { buildGgxggRanking } from '@/lib/ggxgg-ranking'
import type { PoolTagOverrides } from '@shared/pool-ability-tags'
import type { AbilityDetail } from '@shared/types'

export function RankingPage(props: PageProps) {
  // An import can finish after the user has already left the dashboard.
  const updating = useAppStore((state) => state.scraperStatus === 'running')
  const [attempt, setAttempt] = useState(0)
  return (
    <RankingContent
      key={`${updating}-${attempt}`}
      {...props}
      retry={() => setAttempt((n) => n + 1)}
    />
  )
}

function RankingContent({ onNavigate, retry }: PageProps & { retry: () => void }) {
  const { t, i18n } = useTranslation(['data', 'common'])
  const abilities = useIpcQuery('ability:getAll')
  const heroes = useIpcQuery('hero:getAll')
  const population = useIpcQuery('ability:getPriorityPopulation')
  const settings = useIpcQuery('settings:get')
  const tags = useIpcQuery('ability:getPoolTagOverrides')
  const [editedTags, setEditedTags] = useState<PoolTagOverrides | null>(null)
  const [editing, setEditing] = useState<AbilityDetail | null>(null)
  const overrides = editedTags ?? tags.data
  const queries = [abilities, heroes, population, settings, tags]
  const loading = queries.some((query) => query.loading)
  const failed = queries.some((query) => query.error !== null)
  const config = settings.data?.abilityPriority
  const ranking = useMemo(() => {
    if (loading || failed || !abilities.data || !heroes.data || !config || !overrides) return null
    try {
      return buildGgxggRanking({
        abilities: abilities.data,
        heroes: heroes.data,
        population: population.data,
        config,
        overrides,
        language: i18n.language,
      })
    } catch (error) {
      return error instanceof Error ? error : new Error(String(error))
    }
  }, [
    abilities.data,
    heroes.data,
    population.data,
    config,
    overrides,
    i18n.language,
    loading,
    failed,
  ])

  if (loading) {
    return (
      <div aria-busy="true" className="space-y-4">
        <Skeleton className="h-9 w-full" />
        <Skeleton className="h-80" />
      </div>
    )
  }
  if (!ranking || !config || !overrides) {
    return (
      <div role="alert" className="flex items-center gap-3 text-sm text-destructive">
        {t('ranking.loadError')}
        <Button variant="outline" size="sm" onClick={retry}>
          {t('common:actions.retry')}
        </Button>
      </div>
    )
  }
  if (ranking instanceof Error) {
    return (
      <div role="alert" className="space-y-3 text-sm">
        <p>{t('ranking.formulaError')}</p>
        <p className="text-muted-foreground">{ranking.message}</p>
        <Button variant="outline" size="sm" onClick={() => onNavigate?.('settings')}>
          {t('common:nav.settings')}
        </Button>
      </div>
    )
  }
  return (
    <div className="flex h-full min-h-72 flex-col gap-3">
      {!ranking.some((row) => row.priority !== null) && (
        <div role="status" className="flex items-center gap-3 text-sm">
          {t('ranking.noData')}
          <Button variant="outline" size="sm" onClick={() => onNavigate?.('scraping')}>
            {t('common:nav.scraping')}
          </Button>
        </div>
      )}
      {config.mode === 'standard' && (
        <p className="text-sm text-muted-foreground">{t('ranking.standard')}</p>
      )}
      <RankingTable rows={ranking} config={config} onEdit={setEditing} />
      {editing && (
        <AbilityPoolTagEditor
          ability={editing}
          overrides={overrides}
          onClose={() => setEditing(null)}
          onSaved={(updated) => {
            setEditedTags(updated)
            setEditing(null)
          }}
        />
      )}
    </div>
  )
}
