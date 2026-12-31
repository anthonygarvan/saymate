import { expect, test } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    class FakeRecognition {
      continuous = false
      interimResults = false
      lang = ''
      onresult: ((event: unknown) => void) | null = null
      onerror: ((event: unknown) => void) | null = null
      onend: (() => void) | null = null
      start() {
        ;(window as unknown as { __recognition?: FakeRecognition }).__recognition = this
      }
      stop() {}
      abort() {}
    }
    ;(window as unknown as { SpeechRecognition: typeof FakeRecognition }).SpeechRecognition = FakeRecognition
    ;(window as unknown as { webkitSpeechRecognition: typeof FakeRecognition }).webkitSpeechRecognition = FakeRecognition
  })
})

test('menu, play HUD, and board modal', async ({ page }) => {
  await page.goto('/?e2e=1')
  await expect(page.getByRole('button', { name: 'Start Game' })).toBeVisible()
  const startBox = await page.getByRole('button', { name: 'Start Game' }).boundingBox()
  const viewport = page.viewportSize()
  expect(startBox && viewport && viewport.height - (startBox.y + startBox.height)).toBeLessThan(48)
  const ratingLabel = await page.getByText('Rating', { exact: true }).boundingBox()
  const stepper = await page.locator('.stepper').boundingBox()
  expect(ratingLabel).toBeTruthy()
  expect(stepper).toBeTruthy()
  expect(stepper!.y).toBeGreaterThan(ratingLabel!.y)
  await page.getByLabel('Increase rating').click()
  await page.getByLabel('Side').selectOption('black')
  await page.getByRole('button', { name: 'Start Game' }).click()
  await expect(page.getByTestId('listen-status')).toBeVisible()
  const pauseBox = await page.getByRole('button', { name: 'Pause' }).boundingBox()
  expect(pauseBox && viewport && pauseBox.y).toBeGreaterThan(viewport.height * 0.55)
  await page.getByRole('button', { name: 'View Board' }).click()
  await expect(page.getByRole('dialog', { name: 'Board view' })).toBeVisible()
  await expect(page.locator('.move-list')).toHaveCount(0)
  const square = await page.locator('.square').first().boundingBox()
  expect(square).toBeTruthy()
  expect(Math.abs(square!.width - square!.height)).toBeLessThan(1)
  await expect(page.locator('.board-files')).toContainText('a')
  await expect(page.locator('.board-ranks')).toContainText('8')
  await page.getByRole('button', { name: 'Close' }).click()
  await page.getByRole('button', { name: 'Pause' }).click()
  await expect(page.getByTestId('listen-status')).toHaveText('Paused')
  await expect(page.getByRole('button', { name: 'Quit to Main Menu' })).toBeVisible()
  await expect(page.getByText(/Say a move/)).toHaveCount(0)
  await page.getByRole('button', { name: 'Commands' }).click()
  await expect(page.getByRole('dialog', { name: 'Commands' })).toBeVisible()
  await page.getByRole('button', { name: 'Close' }).click()
})

test('random test game auto-plays into review', async ({ page }) => {
  await page.goto('/?e2e=1&randomTestGame=true')
  await expect(page.getByText('Audio-first chessbot for distraction free play on IRL boards.')).toBeVisible()
  await page.getByRole('button', { name: 'Start Game' }).click()
  await expect(page.getByTestId('accuracy-table')).toBeVisible({ timeout: 20000 })
})

test('an unfinished game survives a reload and can be resumed', async ({ page }) => {
  await page.goto('/?e2e=1')
  await page.getByLabel('Side').selectOption('black')
  await page.getByRole('button', { name: 'Start Game' }).click()
  await expect(page.getByText(/White moves pawn/)).toBeVisible()
  await page.reload()
  await page.getByRole('button', { name: 'Previous Games' }).click()
  await page.getByRole('button', { name: /Resume game/ }).click()
  await expect(page.getByText(/Game resumed. You are Black/)).toBeVisible()
})

test('built assets include the manifest and stockfish wasm', async ({ request }) => {
  const manifest = await request.get('/manifest.webmanifest')
  expect(manifest.ok()).toBeTruthy()
  const wasm = await request.get('/stockfish/stockfish-19-lite-single.wasm')
  expect(wasm.ok()).toBeTruthy()
})
