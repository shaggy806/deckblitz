import { expect, test } from '@playwright/test'

// The Game menu's "Report a problem…" (ui/ReportProblem.tsx): the player's
// words go to the room server's `POST /report` naming the room and game, so
// the kept game can be played again beside the report. dev-rooms keeps
// reports in the OS temp folder, with no hourly cap.

const CONTROL = `http://127.0.0.1:${process.env.E2E_CONTROL_PORT ?? 4099}`

test('a report names its game, keeps its draft while the menu is closed, and says it was sent', async ({ page, request }) => {
  await request.post(CONTROL, { data: { op: 'reset', room: 'TWOAA' } })
  await page.goto('/?room=TWOAA')
  await expect(page.getByRole('button', { name: 'Pass (space)' })).toBeEnabled({ timeout: 20_000 })

  const menu = page.getByRole('button', { name: 'Game', exact: true })
  await menu.click()
  await page.getByRole('button', { name: 'Report a problem…' }).click()
  const box = page.locator('.report-problem textarea')
  await box.fill('The bot attacked with a tapped creature.')
  // Nothing to send without words.
  await expect(page.getByRole('button', { name: 'Send' })).toBeEnabled()

  // A click on the board closes the menu; the words are still there after.
  await page.mouse.click(10, 300)
  await expect(box).toBeHidden()
  await menu.click()
  await page.getByRole('button', { name: 'Report a problem…' }).click()
  await expect(box).toHaveValue('The bot attacked with a tapped creature.')

  const sent = page.waitForRequest((r) => r.url().endsWith('/report') && r.method() === 'POST')
  await page.getByRole('button', { name: 'Send' }).click()
  const body = JSON.parse((await sent).postData() ?? '{}') as Record<string, unknown>
  expect(body).toMatchObject({ note: 'The bot attacked with a tapped creature.', roomId: 'TWOAA', gameNumber: 1 })
  expect(body.screen).toMatchObject({ touch: false })
  await expect(page.getByRole('status')).toContainText('your report was sent')
})
