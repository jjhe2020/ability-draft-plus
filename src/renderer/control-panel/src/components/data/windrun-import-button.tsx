import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { FileJson, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useAppStore } from '@/hooks/use-app-store'

export function WindrunImportButton({ variant }: { variant?: 'outline' }) {
  const { t } = useTranslation('data')
  const scraperStatus = useAppStore((s) => s.scraperStatus)
  const liquipediaStatus = useAppStore((s) => s.liquipediaStatus)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleImport = async () => {
    setError(null)
    setPending(true)
    try {
      await window.electronApi.invoke('scraper:importWindrun', {
        title: t('scraping.import.dialogTitle'),
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setPending(false)
    }
  }

  return (
    <>
      <Button
        size="sm"
        variant={variant}
        disabled={pending || scraperStatus === 'running' || liquipediaStatus === 'running'}
        onClick={handleImport}
      >
        {pending ? (
          <Loader2 className="h-4 w-4 mr-1 animate-spin" aria-hidden="true" />
        ) : (
          <FileJson className="h-4 w-4 mr-1" aria-hidden="true" />
        )}
        {t('scraping.import.button')}
      </Button>
      {error && (
        <div className="basis-full text-sm text-destructive" role="alert">
          <p>{t('scraping.import.requestFailed')}</p>
          <details>
            <summary>{t('scraping.progress.details')}</summary>
            {error}
          </details>
        </div>
      )}
    </>
  )
}
