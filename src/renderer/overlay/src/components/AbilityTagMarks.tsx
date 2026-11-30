import { useContext } from 'react'
import { useTranslation } from 'react-i18next'
import { POOL_TAG_MARKS, type PoolCategory } from '@shared/pool-ability-tags'
import { PoolTagContext } from '../pool-tag-context'
import './ability-tag-marks.css'

export function AbilityTagMarks({
  name,
  displayName,
  categories,
}: {
  name?: string | null
  displayName?: string
  categories?: readonly PoolCategory[]
}): React.ReactElement | null {
  const lookup = useContext(PoolTagContext)
  const { t } = useTranslation('overlay')
  const tags = categories ?? lookup(name, displayName)
  if (!tags.length) return null
  return (
    <span className="ability-tag-marks">
      {tags.map((category) => {
        const label = t(`poolScarcity.categories.${category}`)
        return (
          <span
            className={`ability-tag-mark mark-${category}`}
            key={category}
            role="img"
            aria-label={label}
            title={label}
          >
            {POOL_TAG_MARKS[category]}
          </span>
        )
      })}
    </span>
  )
}

export function TaggedAbilityName({
  name,
  displayName,
}: {
  name?: string | null
  displayName: string
}): React.ReactElement {
  return (
    <>
      <span>{displayName}</span>
      <AbilityTagMarks name={name} displayName={displayName} />
    </>
  )
}
