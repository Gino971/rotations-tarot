import test from 'node:test'
import assert from 'node:assert/strict'
import { inflateSync } from 'node:zlib'
import { PDFDocument } from './vendor/pdf-lib.esm.min.js'
import { createTrackingSheetsPdf } from './print-pdf.js'
import { createPlan, optionsFor, positionsFor, exchangeAndRecalculate } from './engine.js'

function pageTexts(document, page) {
  const contents = page.node.Contents().asArray().map(ref => {
    const stream = document.context.lookup(ref)
    return inflateSync(stream.getContents()).toString('latin1')
  }).join('\n')
  return [...contents.matchAll(/<([0-9A-F]+)> Tj/g)].map(match => Buffer.from(match[1], 'hex').toString('latin1'))
}

test('PDF export produces four distinct player sheets per A4 page without losing the last players', async () => {
  for (const count of [4, 5, 15, 16, 17, 400]) {
    const mode = optionsFor(count).find(option => !option.disabled).value
    const document = await PDFDocument.load(await createTrackingSheetsPdf(createPlan(count, 1, mode)))
    assert.equal(document.getPageCount(), Math.ceil(count / 4))
    const players = []
    for (const [index, page] of document.getPages().entries()) {
      assert.ok(Math.abs(page.getWidth() - 595.28) < 0.1)
      assert.ok(Math.abs(page.getHeight() - 841.89) < 0.1)
      const texts = pageTexts(document, page)
      const titles = texts.filter(text => text.startsWith('Fiche de suivi · Joueur '))
      assert.equal(titles.length, Math.min(4, count - index * 4))
      assert.equal(texts.filter(text => text === 'Total général').length, titles.length)
      players.push(...titles.map(title => Number(title.match(/(\d+)$/)[1])))
    }
    assert.deepEqual(players, Array.from({ length: count }, (_, index) => index + 1))
  }
})

test('an individual PDF contains only the chosen player and reflects manual seat exchanges', async () => {
  const plan = createPlan(16, 4, 'normal', [], true, 123)
  const tables = Object.values(plan.rotations)[0]
  const player = tables[0].joueurs[0].id
  exchangeAndRecalculate(plan, 0, player, tables[1].joueurs[1].id)
  const document = await PDFDocument.load(await createTrackingSheetsPdf(plan, player))
  assert.equal(document.getPageCount(), 1)
  const texts = pageTexts(document, document.getPages()[0])
  assert.deepEqual(texts.filter(text => text.startsWith('Fiche de suivi')), [`Fiche de suivi · Joueur ${player}`])
  for (const position of positionsFor(plan, player)) assert.ok(texts.includes(`${position.short}${position.table}`))
  assert.ok(texts.includes('Score de la'))
  assert.ok(texts.includes('Total'))
})

test('unused rounds stay blank and French excluded and pending labels survive PDF encoding', async () => {
  for (const [exclusions, label] of [[[2], 'Exclu'], [[], 'À définir']]) {
    const plan = createPlan(9, 3, 'excluded', exclusions)
    const document = await PDFDocument.load(await createTrackingSheetsPdf(plan, 2))
    const texts = pageTexts(document, document.getPages()[0])
    assert.equal(texts.filter(text => text === label).length, 3)
    assert.deepEqual(texts.filter(text => /^[1-6]$/.test(text)), ['1', '2', '3'])
    assert.ok(texts.includes('Total général'))
  }
})

test('PDF exports retain exempt seats and their table instead of confusing them with a compass position', async () => {
  const plan = createPlan(5, 3, 'mixed')
  const document = await PDFDocument.load(await createTrackingSheetsPdf(plan))
  const texts = document.getPages().flatMap(page => pageTexts(document, page))
  assert.ok(texts.includes('Exempt 1'))
  assert.ok(texts.includes('Table 1'))
})

test('an invalid player cannot silently produce an empty or wrong PDF', async () => {
  const plan = createPlan(16, 3, 'normal')
  for (const id of [-1, 17, 1.5]) await assert.rejects(createTrackingSheetsPdf(plan, id), /Joueur introuvable/)
})
