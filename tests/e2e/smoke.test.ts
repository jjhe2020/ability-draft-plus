import {
  test as base,
  expect,
  _electron as electron,
  type ElectronApplication,
} from '@playwright/test'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const test = base.extend<{ isolatedApp: ElectronApplication }>({
  // Playwright requires destructuring here, even without browser fixture dependencies.
  // eslint-disable-next-line no-empty-pattern
  isolatedApp: async ({}, use) => {
    const profile = await mkdtemp(join(tmpdir(), 'ability-draft-plus-smoke-'))
    const entry = join(profile, 'entry.cjs')
    const env = { ...process.env }
    delete env.ELECTRON_RUN_AS_NODE
    let app: ElectronApplication | undefined
    try {
      await writeFile(
        entry,
        [
          "const { app, BrowserWindow } = require('electron');",
          `app.setPath('userData', ${JSON.stringify(profile)});`,
          "app.on('browser-window-created', (_, win) => win.webContents.setBackgroundThrottling(false));",
          'BrowserWindow.prototype.show = function () {};',
          'BrowserWindow.prototype.showInactive = function () {};',
          `require(${JSON.stringify(resolve(__dirname, '../../out/main/index.js'))});`,
        ].join('\n'),
      )
      app = await electron.launch({ args: [entry], env })
      await use(app)
    } finally {
      await app?.close()
      await rm(profile, { recursive: true, force: true })
    }
  },
})

async function getAvailablePort(): Promise<number> {
  const server = createServer()
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('Could not allocate a test port')
  const port = address.port
  await new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  )
  return port
}

test('app launches and shows control panel', async ({ isolatedApp: app }) => {
  const window = await app.firstWindow()
  await window.waitForLoadState('domcontentloaded')

  const title = await window.title()
  expect(title).toContain('Ability Draft Plus')
})

async function importDraftSample(app: ElectronApplication) {
  const panel = await app.firstWindow()
  const directory = await app.evaluate(({ app }) => app.getPath('userData'))
  const file = join(directory, 'abilities (1).json')
  const abilityStats = [5441, 1968, -150, -84].map((abilityId, index) => ({
    abilityId,
    numPicks: 100,
    wins: 50 + index,
    avgPickPosition: [28, 4, 20, 12][index],
    winrate: (50 + index) / 100,
    pickRate: 0.8,
  }))
  await writeFile(
    file,
    JSON.stringify({
      data: { patches: { overall: ['7.42'] }, _lastUpdated: '2026-12-01T00:00:00Z', abilityStats },
    }),
  )
  // Only the native picker is stubbed. Exercise the real button, IPC, database
  // swap and table query in this test's isolated Electron profile.
  await app.evaluate(({ dialog }, path) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] })
  }, file)
  await panel.getByRole('button', { name: '导入 Windrun JSON' }).click()
  await expect(panel.getByText('已更新 2 个技能和 2 个英雄的整体统计。')).toBeVisible()
  return panel
}

test('dashboard imports new Windrun skills and shows their Chinese names', async ({
  isolatedApp: app,
}) => {
  const panel = await importDraftSample(app)
  await panel.getByRole('button', { name: '技能', exact: true }).click()
  await panel.getByPlaceholder('筛选技能...').fill('寰宇魔物')
  await expect(panel.getByRole('row').filter({ hasText: '寰宇魔物' })).toContainText('贝格至友')
  await panel.getByPlaceholder('筛选技能...').fill('多重施法')
  await expect(panel.getByRole('row').filter({ hasText: '多重施法' })).toContainText('食人魔魔法师')
})

test('GGXGG ranks the imported pool, retains ranks under filters and shares edited tags', async ({
  isolatedApp: app,
}) => {
  const panel = await importDraftSample(app)
  // The saved formula reverses the four average picks about their mean of 16.
  await panel.evaluate(() =>
    window.electronApi.invoke('settings:set', {
      abilityPriority: { mode: 'custom', formula: '-avgPick', winWeight: -1, pickWeight: 10 },
    }),
  )
  const nav = panel.getByRole('navigation')
  const open = nav.getByRole('button', { name: 'GGXGG 榜单', exact: true })
  await open.click()
  await expect(open).toHaveAttribute('aria-current', 'page')
  const board = panel.getByRole('region', { name: 'GGXGG 榜单' })
  const button = (name: string) => board.getByRole('button', { name, exact: true })
  const rows = board.locator('tbody tr')
  const ranks = rows.locator('td:first-child')
  await expect(rows.locator('th')).toHaveText([/多重施法/, /贝格至友/, /食人魔魔法师/, /寰宇魔物/])
  await expect(rows.locator('td:nth-child(3)')).toHaveText(['4.00', '12.00', '20.00', '28.00'])
  await expect(rows.first().locator('td')).toHaveText(['1', '4.00', '50.0%', '—', '28.00'])
  await expect(rows.last().locator('[data-slot="badge"]')).toHaveText(['控', 'A'])
  await expect
    .poll(() =>
      rows
        .locator('img')
        .evaluateAll(
          (icons) => icons.filter((icon) => (icon as HTMLImageElement).naturalWidth > 0).length,
        ),
    )
    .toBe(4)
  await button('英雄').click()
  await expect(ranks).toHaveText(['2', '3'])
  await button('胜率').click()
  await expect(ranks).toHaveText(['3', '2'])
  await button('全部').click()
  await button('控制').click()
  await expect(ranks).toHaveText(['4'])
  await button('编辑寰宇魔物的分类').click()
  const dialog = panel.getByRole('dialog')
  await dialog.getByRole('button', { name: '清空分类' }).click()
  await dialog.getByRole('checkbox', { name: '物理后期' }).check()
  await dialog.getByRole('button', { name: '保存', exact: true }).click()
  await expect(board.getByText('没有结果。')).toBeVisible()
  await button('物理后期').click()
  await expect(ranks).toHaveText(['4'])
  await expect(rows.locator('[data-slot="badge"]')).toHaveText(['后'])
  await button('重置筛选').click()
  await board.getByRole('searchbox').fill('Multicast')
  await expect(ranks).toHaveText(['1'])
  await nav.getByRole('button', { name: '技能', exact: true }).click()
  await panel.getByPlaceholder('筛选技能...').fill('寰宇魔物')
  await expect(panel.getByRole('button', { name: '编辑寰宇魔物的分类' })).toContainText('后')
})

test('stream server serves the board and SSE endpoint', async ({ isolatedApp: app }) => {
  const window = await app.firstWindow()
  await window.waitForLoadState('domcontentloaded')
  // The user's real app may already own the default stream port.
  const port = await getAvailablePort()
  const origin = `http://127.0.0.1:${port}`

  // Start the stream server through the same IPC surface the Streaming page uses
  const startResult = await window.evaluate(async (port) => {
    const api = (
      window as unknown as {
        electronApi: {
          invoke: (channel: string, args?: unknown) => Promise<unknown>
        }
      }
    ).electronApi
    return api.invoke('stream:start', { port })
  }, port)
  expect(startResult).toMatchObject({ success: true })

  // The board SPA is served from out/renderer
  const pageResponse = await fetch(`${origin}/stream`)
  expect(pageResponse.status).toBe(200)
  const html = await pageResponse.text()
  expect(html).toContain('Stream Board')

  // SSE endpoint pushes a versioned state envelope on connect
  const sseResponse = await fetch(`${origin}/events`, {
    headers: { Accept: 'text/event-stream' },
  })
  expect(sseResponse.status).toBe(200)
  expect(sseResponse.headers.get('content-type')).toContain('text/event-stream')
  const reader = sseResponse.body?.getReader()
  expect(reader).toBeDefined()
  const { value } = await reader!.read()
  const firstChunk = new TextDecoder().decode(value)
  expect(firstChunk).toContain('"type":"state"')
  expect(firstChunk).toContain('"phase":"waiting"')
  await reader!.cancel()
})
