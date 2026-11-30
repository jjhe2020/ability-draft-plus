import { useContext, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { PoolCategory } from '@shared/pool-ability-tags'
import { PoolTagContext, type TagLookup } from '../pool-tag-context'
import { AbilityTagMarks, TaggedAbilityName } from './AbilityTagMarks'
import type { OverlayDataPayload } from '@shared/types'
import { useMousePassthrough } from '../hooks/use-mouse-passthrough'
import './pool-scarcity-panel.css'

type Summary = NonNullable<OverlayDataPayload['poolScarcity']>
type Scan = NonNullable<OverlayDataPayload['scanData']>

function availableSkills(scan: Scan, category: PoolCategory, lookup: TagLookup) {
  const picked = new Set(scan.selectedAbilities.map((slot) => slot.name))
  const skills = new Map<string, string>()
  for (const slot of [...scan.ultimates, ...scan.standard]) {
    if (!slot.name || slot.isUnknown || picked.has(slot.name)) continue
    if (lookup(slot.name).includes(category)) skills.set(slot.name, slot.displayName)
  }
  return skills
}

function draftAdvice(row: Summary['categories'][number], missing: number) {
  if (row.remaining === 0) {
    if (missing > 0) return 'uncertain'
    return row.count === 0 ? 'absent' : 'allPicked'
  }
  return row.mean === null ? 'noBaseline' : row.status
}

export function PoolScarcityPanel({
  summary,
  scan,
}: {
  summary: Summary
  scan: Scan
}): React.ReactElement {
  const { t, i18n } = useTranslation('overlay')
  const passthrough = useMousePassthrough()
  const [expanded, setExpanded] = useState<PoolCategory | null>(null)
  const lookup = useContext(PoolTagContext)
  const skills = expanded ? availableSkills(scan, expanded, lookup) : null
  const missing = summary.total - summary.recognized
  const prefix = missing > 0 ? '≥' : ''
  const meanFormat = new Intl.NumberFormat(i18n.language, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  })

  return (
    <details className="pool-scarcity-panel overlay-interactive" open {...passthrough}>
      <summary>
        {t('poolScarcity.title')}
        {summary.categories.some((row) => row.mean !== null) && (
          <span className="pool-scarcity-source">
            {t(`poolScarcity.source.${summary.baseline}`)}
          </span>
        )}
      </summary>
      <table aria-label={t('poolScarcity.title')}>
        <thead>
          <tr>
            <th scope="col">{t('poolScarcity.category')}</th>
            <th scope="col">{t('poolScarcity.total')}</th>
            <th scope="col">{t('poolScarcity.remaining')}</th>
            <th scope="col" title={t('poolScarcity.model')}>
              {t('poolScarcity.mean')}
            </th>
            <th scope="col">{t('poolScarcity.advice')}</th>
          </tr>
        </thead>
        <tbody>
          {summary.categories.map((row) => {
            const advice = draftAdvice(row, missing)
            return (
              <tr key={row.category}>
                <th scope="row">
                  <button
                    type="button"
                    className="pool-scarcity-category"
                    aria-label={t(`poolScarcity.categories.${row.category}`)}
                    aria-expanded={expanded === row.category}
                    aria-controls={expanded === row.category ? 'pool-scarcity-skills' : undefined}
                    onClick={() => setExpanded(expanded === row.category ? null : row.category)}
                  >
                    <span className="pool-scarcity-chevron" aria-hidden="true">
                      ▸
                    </span>
                    {t(`poolScarcity.categories.${row.category}`)}
                    <AbilityTagMarks categories={[row.category]} />
                  </button>
                </th>
                <td>
                  {prefix}
                  {row.count}
                </td>
                <td>
                  {prefix}
                  {row.remaining}
                </td>
                <td>{row.mean === null ? '—' : meanFormat.format(row.mean)}</td>
                <td className="pool-scarcity-advice" data-advice={advice}>
                  {t(`poolScarcity.verdict.${advice}`)}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
      {expanded && skills && (
        <section
          id="pool-scarcity-skills"
          className="pool-scarcity-skills"
          aria-labelledby="pool-scarcity-skills-title"
        >
          <h3 id="pool-scarcity-skills-title">
            {t('poolScarcity.available', { category: t(`poolScarcity.categories.${expanded}`) })}
          </h3>
          {skills.size > 0 ? (
            <ul>
              {Array.from(skills, ([name, displayName]) => (
                <li key={name}>
                  <TaggedAbilityName name={name} displayName={displayName} />
                </li>
              ))}
            </ul>
          ) : (
            <p>{t('poolScarcity.noneAvailable')}</p>
          )}
        </section>
      )}
      {missing > 0 && (
        <p className="pool-scarcity-warning" role="status">
          {t('poolScarcity.incomplete', { missing })}
        </p>
      )}
    </details>
  )
}
