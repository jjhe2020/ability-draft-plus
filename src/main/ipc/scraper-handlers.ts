import { app, dialog, ipcMain } from 'electron'
import log from 'electron-log/main'
import type { IpcInvokeMap } from '@shared/ipc/api'
import type { ScraperService } from '../services/scraper-service'
import type { WindowManager } from '../services/window-manager'

// @DEV-GUIDE: Scrape and import progress is pushed to the AppStore and synced to the control panel.
// The import handler owns the native file picker so only a path selected there can be imported.

const logger = log.scope('ipc:scraper')

export function registerScraperHandlers(
  scraperService: ScraperService,
  windowManager: WindowManager,
): void {
  let importInFlight = false
  ipcMain.handle(
    'scraper:importWindrun',
    async (event, request: IpcInvokeMap['scraper:importWindrun']['request']) => {
      const panel = windowManager.getControlPanelWindow()
      if (
        importInFlight ||
        !panel ||
        panel.isDestroyed() ||
        event.sender !== panel.webContents ||
        event.senderFrame !== panel.webContents.mainFrame
      ) {
        return
      }

      importInFlight = true
      try {
        const { canceled, filePaths } = await dialog.showOpenDialog(panel, {
          title: request.title,
          defaultPath: app.getPath('downloads'),
          properties: ['openFile'],
          filters: [{ name: 'JSON', extensions: ['json'] }],
        })
        if (!canceled && filePaths[0]) {
          await scraperService.importWindrunSnapshot(filePaths[0])
        }
      } catch (error) {
        logger.error('Could not open Windrun JSON import', { error })
        throw error
      } finally {
        importInFlight = false
      }
    },
  )

  ipcMain.on('scraper:start', () => {
    logger.info('Received scraper:start request')
    scraperService.startScrape()
  })

  ipcMain.on('scraper:startLiquipedia', () => {
    logger.info('Received scraper:startLiquipedia request')
    scraperService.startLiquipedia()
  })
}
