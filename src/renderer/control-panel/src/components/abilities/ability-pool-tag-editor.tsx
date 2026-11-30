import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  getPoolAbilityTags,
  POOL_CATEGORIES,
  POOL_TAG_MARKS,
  type PoolCategory,
  type PoolTagOverrides,
} from '@shared/pool-ability-tags'
import type { AbilityDetail } from '@shared/types'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'

const markColors: Record<PoolCategory, string> = {
  physicalCarry: 'text-amber-800 dark:text-amber-300',
  control: 'text-violet-800 dark:text-violet-300',
  spellAoe: 'text-sky-800 dark:text-sky-300',
}

export function PoolTagMark({ category }: { category: PoolCategory }) {
  const { t } = useTranslation('data')
  const label = t(`abilities.tags.categories.${category}`)
  return (
    <Badge
      variant="outline"
      className={`h-5 min-w-5 justify-center rounded px-1 ${markColors[category]}`}
      title={label}
      aria-label={label}
    >
      {POOL_TAG_MARKS[category]}
    </Badge>
  )
}

interface EditorProps {
  ability: AbilityDetail
  overrides: PoolTagOverrides
  onClose: () => void
  onSaved: (overrides: PoolTagOverrides) => void
}

export function AbilityPoolTagEditor({ ability, overrides, onClose, onSaved }: EditorProps) {
  const { t } = useTranslation(['data', 'common'])
  // null follows the shipped classification, including future revisions. An
  // explicit empty array keeps the ability out of all categories.
  const [draft, setDraft] = useState<readonly PoolCategory[] | null>(
    overrides[ability.name] ?? null,
  )
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState(false)
  const selected = draft ?? getPoolAbilityTags(ability.name) ?? []

  async function save() {
    setSaving(true)
    setFailed(false)
    try {
      const updated = await window.electronApi.invoke('ability:setPoolTags', {
        name: ability.name,
        categories: draft === null ? null : [...draft],
      })
      onSaved(updated)
    } catch {
      setFailed(true)
      setSaving(false)
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !saving) onClose()
      }}
    >
      <DialogContent className="sm:max-w-md" showCloseButton={!saving}>
        <DialogHeader>
          <DialogTitle>{t('abilities.tags.edit', { name: ability.displayName })}</DialogTitle>
          <DialogDescription>{t('abilities.tags.description')}</DialogDescription>
        </DialogHeader>
        <fieldset className="grid gap-2" disabled={saving}>
          {POOL_CATEGORIES.map((category) => (
            <label
              key={category}
              className="flex cursor-pointer items-center gap-3 rounded-md border px-3 py-2 hover:bg-muted/50"
            >
              <input
                type="checkbox"
                checked={selected.includes(category)}
                onChange={(event) => {
                  const checked = event.currentTarget.checked
                  setDraft(
                    POOL_CATEGORIES.filter((tag) =>
                      tag === category ? checked : selected.includes(tag),
                    ),
                  )
                }}
              />
              <span aria-hidden="true">
                <PoolTagMark category={category} />
              </span>
              {t(`abilities.tags.categories.${category}`)}
            </label>
          ))}
        </fieldset>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={saving}
            onClick={() => setDraft([])}
          >
            {t('abilities.tags.clear')}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={saving}
            onClick={() => setDraft(null)}
          >
            {t('abilities.tags.restore')}
          </Button>
        </div>
        {failed && (
          <p role="alert" className="text-sm text-destructive">
            {t('abilities.tags.saveError')}
          </p>
        )}
        <DialogFooter>
          <Button type="button" variant="ghost" disabled={saving} onClick={onClose}>
            {t('common:actions.cancel')}
          </Button>
          <Button type="button" disabled={saving} onClick={save}>
            {t('common:actions.save')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
