import { memo, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowDown, ArrowUp, ArrowUpDown, CircleHelp, Search, Shield, Swords } from 'lucide-react'
import { PoolTagMark } from '@/components/abilities/ability-pool-tag-editor'
import { Input } from '@/components/ui/input'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import {
  DEFAULT_RANKING_SORT,
  selectRankingRows,
  type RankingKind,
  type RankingMetric,
  type RankingRow,
  type RankingSort,
} from '@/lib/ggxgg-ranking'
import { rankingIcon } from '@/lib/ranking-icons'
import type { AbilityPrioritySettings } from '@shared/ability-priority'
import { POOL_CATEGORIES, type PoolCategory } from '@shared/pool-ability-tags'
import type { AbilityDetail } from '@shared/types'
import './ranking-table.css'

interface RankingTableProps {
  rows: RankingRow[]
  config: AbilityPrioritySettings
  onEdit: (ability: AbilityDetail) => void
}

const metrics = [
  ['priority', 'ranking.priority'],
  ['winrate', 'abilities.columns.winrate'],
  ['highSkillWinrate', 'abilities.columns.hsWinrate'],
  ['pickRate', 'ranking.pickRate'],
] as const

const position = (value: number | null) => (value === null ? '—' : value.toFixed(2))
const percent = (value: number | null) => (value === null ? '—' : `${(value * 100).toFixed(1)}%`)

const RankingEntry = memo(function RankingEntry({
  row,
  onEdit,
  eager,
}: {
  row: RankingRow
  onEdit: RankingTableProps['onEdit']
  eager: boolean
}) {
  const { t } = useTranslation('data')
  const { ability, displayName, tags, kind } = row
  const icon = rankingIcon(row)
  const Fallback = kind === 'hero' ? Shield : Swords
  return (
    <tr data-kind={kind} data-entry={row.key}>
      <td>
        <span className="gg-rank" data-rank={row.rank}>
          {row.rank ?? '—'}
        </span>
      </td>
      <th scope="row">
        <div className="gg-item">
          {icon ? (
            <img
              src={icon}
              loading={eager ? 'eager' : 'lazy'}
              decoding="async"
              width="32"
              height="32"
              alt=""
            />
          ) : (
            <Fallback className="size-7 shrink-0 text-muted-foreground" aria-hidden="true" />
          )}
          <div className="min-w-0">
            {ability ? (
              <button
                type="button"
                className="gg-edit"
                title={t('abilities.tags.edit', { name: displayName })}
                aria-label={t('abilities.tags.edit', { name: displayName })}
                onClick={() => onEdit({ ...ability, displayName })}
              >
                <span>{displayName}</span>
                {tags.map((tag) => (
                  <PoolTagMark key={tag} category={tag} />
                ))}
              </button>
            ) : (
              <span>{displayName}</span>
            )}
            <div className="gg-detail">
              <span>{t(`ranking.${kind}`)}</span>
              {row.owner && <span> · {row.owner}</span>}
            </div>
          </div>
        </div>
      </th>
      <td>
        <span className="gg-priority">{position(row.priority)}</span>
      </td>
      <td>{percent(row.winrate)}</td>
      <td>{percent(row.highSkillWinrate)}</td>
      <td>{position(row.pickRate)}</td>
    </tr>
  )
})

export function RankingTable({ rows, config, onEdit }: RankingTableProps) {
  const { t } = useTranslation(['data', 'common'])
  const [query, setQuery] = useState('')
  const [kind, setKind] = useState<RankingKind | 'all'>('all')
  const [category, setCategory] = useState<PoolCategory | null>(null)
  const [sort, setSort] = useState<RankingSort>(DEFAULT_RANKING_SORT)
  const scroller = useRef<HTMLDivElement>(null)
  const counts = useMemo(() => {
    const totals = { all: rows.length, ability: 0, ultimate: 0, hero: 0 }
    for (const row of rows) totals[row.kind]++
    return totals
  }, [rows])
  const visible = useMemo(
    () => selectRankingRows(rows, { query, kind, category, sort }),
    [rows, query, kind, category, sort],
  )
  useLayoutEffect(() => {
    if (scroller.current) scroller.current.scrollTop = 0
  }, [query, kind, category, sort])

  function sortBy(metric: RankingMetric) {
    const desc =
      metric === sort.metric
        ? sort.direction === 'asc'
        : metric === 'winrate' || metric === 'highSkillWinrate'
    setSort({ metric, direction: desc ? 'desc' : 'asc' })
  }

  return (
    <section className="gg-board" aria-label={t('common:nav.ranking')}>
      <div className="gg-toolbar">
        <div className="gg-kinds">
          {(['all', 'ability', 'ultimate', 'hero'] as const).map((type) => (
            <button
              key={type}
              type="button"
              aria-pressed={kind === type}
              onClick={() => {
                setKind(type)
                if (type === 'hero') setCategory(null)
              }}
            >
              {t(`ranking.${type}`)}
              <span aria-hidden="true">{counts[type]}</span>
            </button>
          ))}
        </div>
        <div className="gg-search">
          <Search aria-hidden="true" className="size-4 text-muted-foreground" />
          <Input
            type="search"
            placeholder={t('ranking.search')}
            aria-label={t('ranking.search')}
            value={query}
            className="h-9 pl-9 text-sm"
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
      </div>
      <div className="gg-toolbar">
        <div className="gg-categories">
          {POOL_CATEGORIES.map((tag) => (
            <button
              key={tag}
              type="button"
              aria-pressed={category === tag}
              disabled={kind === 'hero'}
              onClick={() => setCategory(category === tag ? null : tag)}
            >
              <span aria-hidden="true">
                <PoolTagMark category={tag} />
              </span>
              {t(`abilities.tags.categories.${tag}`)}
            </button>
          ))}
        </div>
        <Tooltip>
          <TooltipTrigger asChild>
            <button type="button" className="gg-hint">
              {t('ranking.hint')}
              <CircleHelp aria-hidden="true" className="size-3.5" />
            </button>
          </TooltipTrigger>
          <TooltipContent side="bottom" align="end" className="max-w-72 leading-relaxed">
            {t('ranking.explanation', { win: config.winWeight, pick: config.pickWeight })}
          </TooltipContent>
        </Tooltip>
      </div>
      <div className="gg-scroll" ref={scroller}>
        <table aria-label={t('common:nav.ranking')}>
          <thead>
            <tr>
              <th scope="col">{t('ranking.rank')}</th>
              <th scope="col">{t('ranking.item')}</th>
              {metrics.map(([metric, label]) => {
                const active = sort.metric === metric
                const Icon = !active ? ArrowUpDown : sort.direction === 'asc' ? ArrowUp : ArrowDown
                return (
                  <th
                    key={metric}
                    scope="col"
                    aria-sort={
                      active ? (sort.direction === 'asc' ? 'ascending' : 'descending') : 'none'
                    }
                  >
                    <button type="button" onClick={() => sortBy(metric)}>
                      {t(label)}
                      <Icon aria-hidden="true" className="size-3.5 shrink-0" />
                    </button>
                  </th>
                )
              })}
            </tr>
          </thead>
          <tbody>
            {visible.map((row, index) => (
              <RankingEntry key={row.key} row={row} onEdit={onEdit} eager={index < 20} />
            ))}
            {!visible.length && (
              <tr>
                <td className="gg-empty" colSpan={6}>
                  {t('noResults')}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <footer className="gg-toolbar">
        <span role="status">
          {t('ranking.results', { shown: visible.length, total: rows.length })}
        </span>
        {(query || kind !== 'all' || category) && (
          <button
            type="button"
            onClick={() => {
              setKind('all')
              setCategory(null)
              setQuery('')
            }}
          >
            {t('ranking.clear')}
          </button>
        )}
      </footer>
    </section>
  )
}
