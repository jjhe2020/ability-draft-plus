import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { DataTable } from '@/components/data-table/data-table'
import { Skeleton } from '@/components/ui/skeleton'
import { useAbilityColumns } from '@/components/abilities/ability-columns'
import { AbilityPoolTagEditor, PoolTagMark } from '@/components/abilities/ability-pool-tag-editor'
import { Button } from '@/components/ui/button'
import { useIpcQuery } from '@/hooks/use-ipc-query'
import { localizeAbilityName, localizeHeroName } from '@shared/localization/dota-names'
import { POOL_CATEGORIES, type PoolTagOverrides } from '@shared/pool-ability-tags'
import type { AbilityDetail } from '@shared/types'

export function AbilitiesPage() {
  const { t, i18n } = useTranslation(['data', 'common'])
  const { data: abilities, loading: abilitiesLoading } = useIpcQuery('ability:getAll')
  const { data: heroes, loading: heroesLoading } = useIpcQuery('hero:getAll')
  const tagsQuery = useIpcQuery('ability:getPoolTagOverrides')
  const [savedOverrides, setSavedOverrides] = useState<PoolTagOverrides | null>(null)
  const [editing, setEditing] = useState<AbilityDetail | null>(null)
  const overrides = savedOverrides ?? tagsQuery.data

  const heroMap = useMemo(() => {
    if (!heroes) return new Map<number, string>()
    return new Map(
      heroes.map((h) => [h.heroId, localizeHeroName(h.name, h.displayName, i18n.language)]),
    )
  }, [heroes, i18n.language])
  const localizedAbilities = useMemo(
    () =>
      (abilities ?? []).map((ability) => ({
        ...ability,
        displayName: localizeAbilityName(ability.name, ability.displayName, i18n.language),
      })),
    [abilities, i18n.language],
  )

  const columns = useAbilityColumns(heroMap, overrides, setEditing)

  if (abilitiesLoading || heroesLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-96" />
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
        {POOL_CATEGORIES.map((category) => (
          <span key={category} className="inline-flex items-center gap-1.5">
            <PoolTagMark category={category} />
            {t(`abilities.tags.categories.${category}`)}
          </span>
        ))}
      </div>
      {tagsQuery.error && (
        <div role="alert" className="flex items-center gap-2 text-sm text-destructive">
          {t('abilities.tags.loadError')}
          <Button type="button" variant="outline" size="sm" onClick={tagsQuery.refetch}>
            {t('common:actions.retry')}
          </Button>
        </div>
      )}
      <DataTable
        columns={columns}
        data={localizedAbilities}
        searchKey="displayName"
        searchPlaceholder={t('abilities.filterPlaceholder')}
      />
      {editing && overrides && (
        <AbilityPoolTagEditor
          ability={editing}
          overrides={overrides}
          onClose={() => setEditing(null)}
          onSaved={(updated) => {
            setSavedOverrides(updated)
            setEditing(null)
          }}
        />
      )}
    </div>
  )
}
