import { timerRemaining, timerText, adjustTimer } from './timer.js?v=138'
import { optionsFor, normalizeExclusions, maxRounds, movementDetails, createPlan, encountersFor, tableVisitsFor, drawSlotsFor, drawGroupSizesFor, positionsFor, seats, drawOrderWithNorth, exchangeAndRecalculate, applyRoundOrders } from './engine.js?v=138'

const $ = id => document.getElementById(id)
const storageKey = 'rotations-tarot-v1'
let plan = null
let mode = 'normal'
let view = 'player'
let round = 0
let selectedPlayer = 0
let manualExclusions = []
let drawSeed = null
let manualDrawOrder = null
let northAssignments = {}
let chipDrag = null
let selectedChip = null
let selectedChipContainer = null
let manualRoundOrders = {}
let swapUndo = []
let swapRedo = []
let manualRoundBasis = null
let drawing = false
let drawAudio = null
let drawSound = true
let showDrawResult = false
const chipSuits = new Map()
let luckyRemoved = new Set()
let luckyStarted = false
let luckyTimer = null
let luckyCount = 0
let luckyLastRemoved = null
let luckySound = true
let luckyWinner = null
let luckyTarget = 1
// Reserve 1.3 seconds for the final reveal within the 15-second budget.
let luckyBudget = 13700
let luckySegmentStart = null

function prepareLuckyAudio() {
  if (!luckySound) return
  try {
    const Audio = window.AudioContext || window.webkitAudioContext
    if (Audio) { drawAudio ||= new Audio(); drawAudio.resume().catch(() => {}) }
  } catch { /* Animation remains available when audio is blocked. */ }
}

function renderLuckySound() {
  $('lucky-sound-label').textContent = luckySound ? 'Son actif' : 'Son coupé'
  const button = $('lucky-sound')
  button.setAttribute('aria-pressed', String(luckySound))
  button.setAttribute('aria-label', luckySound ? 'Couper le son du tirage' : 'Activer le son du tirage')
  button.title = luckySound ? 'Couper le son' : 'Activer le son'
}

$('lucky-sound').addEventListener('click', () => {
  luckySound = !luckySound
  renderLuckySound(); prepareLuckyAudio(); persist()
})

function animateLuckyRemoval(id) {
  const chip = $('lucky-chips').querySelector(`[data-lucky-player="${id}"]`)
  chip?.classList.add('lucky-leaving')
  if (chip && luckyStarted) {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) chip.remove()
    else chip.addEventListener('animationend', () => chip.remove(), { once: true })
  }
  drawTone(260 + luckyPlayers().length % 8 * 45, 0.1, 0, luckySound)
}

function luckyPlayers() {
  return Array.from({ length: plan.count }, (_, index) => index + 1).filter(id => !luckyRemoved.has(id))
}

function pauseLucky() {
  if (luckySegmentStart !== null) {
    luckyBudget = Math.max(0, luckyBudget - (performance.now() - luckySegmentStart))
    luckySegmentStart = null
  }
  clearTimeout(luckyTimer)
  luckyTimer = null
}

function luckyChip(id, interactive = true) {
  const chip = document.createElement(interactive ? 'button' : 'div')
  chip.className = 'draw-chip lucky-chip'
  chip.style.setProperty('--lucky-delay', `${(id % 7) * -0.17}s`)
  if (interactive) {
    chip.type = 'button'
    chip.disabled = luckyStarted
    chip.dataset.luckyPlayer = id
    chip.classList.toggle('lucky-removed', luckyRemoved.has(id))
    chip.setAttribute('aria-pressed', String(!luckyRemoved.has(id)))
    chip.setAttribute('aria-label', luckyStarted ? `Joueur ${id}` : `Joueur ${id} : ${luckyRemoved.has(id) ? 'réintégrer' : 'retirer du tirage'}`)
    chip.title = luckyStarted ? `Joueur ${id}` : luckyRemoved.has(id) ? 'Réintégrer au tirage' : 'Retirer du tirage'
  } else chip.setAttribute('aria-label', `Jeton du joueur ${id}`)
  const suit = chipSuits.get(id) || ['♠', '♥', '♦', '♣'][(id - 1) % 4]
  const symbol = document.createElement('span')
  symbol.className = `chip-suit ${suit === '♥' || suit === '♦' ? 'red' : 'black'}`
  symbol.textContent = suit; symbol.setAttribute('aria-hidden', 'true')
  const number = document.createElement('span'); number.className = 'chip-number'; number.textContent = id
  chip.append(symbol, number)
  return chip
}

function renderLucky(leavingId = null) {
  if (!plan) return
  if (luckyCount !== plan.count) {
    pauseLucky(); luckyCount = plan.count; luckyRemoved.clear(); luckyStarted = false; luckyLastRemoved = null; luckyBudget = 13700
  }
  const remaining = luckyPlayers()
  if (!luckyStarted) luckyTarget = Math.min(luckyTarget, Math.max(1, remaining.length))
  const selector = $('lucky-target')
  const limit = luckyStarted ? plan.count : Math.max(1, remaining.length)
  selector.replaceChildren()
  for (let i = 1; i <= limit; i++) selector.add(new Option(String(i), i))
  selector.value = String(luckyTarget)
  selector.disabled = luckyStarted
  const finished = luckyStarted && remaining.length === luckyTarget
  if (remaining.length <= luckyTarget) pauseLucky()
  const startLabel = luckyTimer !== null ? 'Mettre en pause' : luckyStarted && remaining.length > luckyTarget ? 'Continuer le tirage' : 'Lancer le tirage'
  $('lucky-start').setAttribute('aria-label', startLabel)
  $('lucky-start').title = startLabel
  $('lucky-start-label').textContent = luckyTimer !== null ? 'Pause' : luckyStarted && !finished ? 'Reprendre' : 'Lancer'
  $('lucky-start').classList.toggle('is-playing', luckyTimer !== null)
  $('lucky-start').disabled = remaining.length < luckyTarget || finished
  $('lucky-status').textContent = finished ? 'Tirage terminé !' : `${remaining.length} jeton${remaining.length > 1 ? 's' : ''} en jeu sur ${plan.count}.${luckyLastRemoved !== null ? ` Dernier jeton retiré : N° ${luckyLastRemoved}.` : ''}${remaining.length === 0 ? ' Réintégrez des jetons pour lancer le tirage.' : ''}`
  $('lucky').classList.toggle('lucky-running', luckyTimer !== null)
  $('lucky').classList.toggle('lucky-suspense', luckyStarted && !finished && remaining.length <= luckyTarget + 4)
  const winner = finished ? remaining.join(',') : null
  const newWinner = winner !== null && winner !== luckyWinner
  luckyWinner = winner
  $('lucky-winner').classList.toggle('lucky-reveal', newWinner)
  $('lucky-winner').hidden = !finished
  $('lucky-chips').hidden = finished
  $('lucky-winner-chip').replaceChildren()
  if (finished) {
    $('lucky-winner-title').textContent = luckyTarget === 1 ? `Le chanceux est le N° ${remaining[0]}` : `Les ${luckyTarget} chanceux sont les N° ${remaining.join(', ')}`
    $('lucky-winner-chip').append(...remaining.map(id => luckyChip(id, false)))
    if (newWinner) {
      drawTone(523, 0.18, 0, luckySound); drawTone(659, 0.18, 0.16, luckySound)
      drawTone(784, 0.22, 0.32, luckySound); drawTone(1047, 0.55, 0.5, luckySound)
      $('lucky-winner').scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'center' })
    }
  }
  const focused = document.activeElement?.dataset.luckyPlayer
  const visible = Array.from({ length: plan.count }, (_, index) => index + 1).filter(id => !luckyStarted || !luckyRemoved.has(id) || id === leavingId)
  $('lucky-chips').replaceChildren(...visible.map(id => luckyChip(id)))
  if (focused) $('lucky-chips').querySelector(`[data-lucky-player="${focused}"]`)?.focus({ preventScroll: true })
}

function scheduleLucky() {
  const elapsed = performance.now() - luckySegmentStart
  const left = Math.max(0, luckyBudget - elapsed)
  const excess = luckyPlayers().length - luckyTarget
  // Reserve time for the last four removals, with progressively longer pauses.
  const finale = 4440
  const desired = excess <= 4 ? 1500 - (excess - 1) * 260 : Math.min(180, Math.max(0, left - finale) / (excess - 4))
  const finalWeights = excess <= 4 ? Array.from({ length: excess }, (_, i) => 1500 - i * 260).reduce((sum, value) => sum + value, 0) : 0
  const delay = excess <= 4 ? Math.min(desired, left * desired / finalWeights) : desired
  luckyTimer = setTimeout(() => {
    const remaining = luckyPlayers()
    const timeLeft = Math.max(0, luckyBudget - (performance.now() - luckySegmentStart))
    const extra = remaining.length - luckyTarget
    const toRemove = timeLeft <= 0 ? extra : extra <= 4 ? 1 : Math.min(extra - 4, Math.max(1, Math.ceil((extra - 4) * 150 / Math.max(150, timeLeft - finale + 150))))
    for (let i = 0; i < toRemove; i++) {
      const random = new Uint32Array(1)
      const limit = Math.floor(0x100000000 / remaining.length) * remaining.length
      do { crypto.getRandomValues(random) } while (random[0] >= limit)
      const index = random[0] % remaining.length
      luckyLastRemoved = remaining.splice(index, 1)[0]
      luckyRemoved.add(luckyLastRemoved)
    }
    if (remaining.length > luckyTarget) scheduleLucky()
    else pauseLucky()
    renderLucky(luckyLastRemoved); animateLuckyRemoval(luckyLastRemoved); persist()
  }, Math.max(0, delay))
}

$('lucky-target').addEventListener('change', () => {
  if (luckyStarted) return
  luckyTarget = Number($('lucky-target').value)
  renderLucky(); persist()
})

$('lucky-start').addEventListener('click', () => {
  if (luckyTimer !== null) pauseLucky()
  else if (luckyPlayers().length >= luckyTarget) {
    prepareLuckyAudio(); luckyStarted = true
    if (luckyPlayers().length > luckyTarget) { luckySegmentStart = performance.now(); scheduleLucky() }
  }
  renderLucky(); persist()
})
$('lucky-reset').addEventListener('click', () => {
  pauseLucky(); luckyRemoved.clear(); luckyStarted = false; luckyLastRemoved = null; luckyBudget = 13700
  renderLucky(); persist()
})
$('lucky-chips').addEventListener('click', event => {
  if (luckyStarted) return
  const chip = event.target.closest('[data-lucky-player]')
  if (!chip) return
  const id = Number(chip.dataset.luckyPlayer)
  const removing = !luckyRemoved.has(id)
  if (removing) luckyRemoved.add(id)
  else luckyRemoved.delete(id)
  luckyLastRemoved = null
  prepareLuckyAudio(); renderLucky()
  if (removing) animateLuckyRemoval(id)
  else $('lucky-chips').querySelector(`[data-lucky-player="${id}"]`)?.classList.add('lucky-returning')
  persist()
})

for (let count = 4; count <= 400; count++) $('count').add(new Option(`${count} joueurs`, count))
$('count').value = '16'

function updateOptions() {
  const count = Number($('count').value)
  const options = optionsFor(count)
  if (!options.some(option => option.value === mode && !option.disabled)) mode = options.find(option => !option.disabled)?.value || ''
  const excludedField = $('excluded-field')
  excludedField.remove()
  $('modes').replaceChildren()
  for (const option of options) {
    const label = document.createElement('label')
    label.className = 'mode-option'
    const input = document.createElement('input')
    input.type = 'radio'; input.name = 'mode'; input.value = option.value
    input.checked = mode === option.value; input.disabled = !!option.disabled
    const text = document.createElement('span')
    const title = document.createElement('strong'); title.textContent = option.label
    text.append(title); label.append(input, text)
    if (option.value === 'excluded') {
      const row = document.createElement('div'); row.className = 'mode-option excluded-option'
      label.className = 'excluded-option-choice'
      row.append(label, excludedField); $('modes').append(row)
    } else $('modes').append(label)
    input.addEventListener('change', () => { mode = input.value; updateOptions(); recalculate() })
  }
  if (!excludedField.isConnected) $('modes').append(excludedField)
  $('mode-field').hidden = options.length === 1
  $('excluded-field').hidden = mode !== 'excluded'
  const old = Number($('rounds').value) || 4
  const limit = options.length ? maxRounds(count, mode) : 7
  $('rounds').replaceChildren()
  for (let i = 1; i <= limit; i++) $('rounds').add(new Option(`${i} manche${i > 1 ? 's' : ''}`, i))
  $('rounds').value = String(Math.min(old, limit))
  renderMovementDetails(count)
  renderExclusionSelectors()
}

function renderMovementDetails(count) {
  const info = movementDetails(count, mode)
  const container = $('movement-info')
  container.replaceChildren()
  const summary = document.createElement('p')
  summary.className = 'movement-summary'
  summary.textContent = `${info.tables} table${info.tables > 1 ? 's' : ''} · ${info.limit} rotations maximum${info.limit === 7 ? ' dans l’app' : ''}`
  const title = document.createElement('strong')
  title.textContent = info.label
  const description = document.createElement('p')
  description.textContent = info.description
  container.append(summary, title, description)
  if (info.exceptions.length) {
    const list = document.createElement('ul')
    for (const exception of info.exceptions) {
      const item = document.createElement('li')
      item.textContent = exception; list.append(item)
    }
    container.append(list)
  }
  if (info.note) {
    const note = document.createElement('p')
    note.textContent = info.note; container.append(note)
  }
}

function renderExclusionSelectors() {
  $('exclusion-selectors').replaceChildren()
  if (mode !== 'excluded') return
  const count = Number($('count').value)
  const rounds = Number($('rounds').value)
  manualExclusions = normalizeExclusions(count, manualExclusions.slice(0, 1), rounds)
  const used = new Set()
  for (let index = 0; index < 1; index++) {
    if (manualExclusions[index] > count) manualExclusions[index] = null
    const label = document.createElement('label')
    label.className = 'inline-excluded-label'
    const select = document.createElement('select')
    select.setAttribute('aria-label', `Exclu de la manche ${index + 1}`)
    select.add(new Option('—', ''))
    for (let id = 1; id <= count; id++) if (!used.has(id)) select.add(new Option(`J${id}`, id))
    select.value = manualExclusions[index] ? String(manualExclusions[index]) : ''
    if (manualExclusions[index]) used.add(manualExclusions[index])
    select.addEventListener('change', () => { manualExclusions[index] = select.value ? Number(select.value) : null; round = index; recalculate() })
    label.append(select); $('exclusion-selectors').append(label)
  }
}

function persist() {
  try {
    localStorage.setItem(storageKey, JSON.stringify({ count: plan.count, rounds: plan.rounds, mode: plan.mode, exclusions: manualExclusions, drawSeed, manualDrawOrder, northAssignments, manualRoundOrders, manualRoundBasis, swapUndo, swapRedo, drawSound: drawSound, view, round, selectedPlayer, luckyRemoved: [...luckyRemoved], luckyStarted, luckySound, luckyTarget, luckyBudget: Math.max(0, luckyBudget - (luckySegmentStart === null ? 0 : performance.now() - luckySegmentStart)) }))
  } catch { /* Device storage may be unavailable. */ }
}

const pages = { reglages: 'Réglages', placements: 'Placements', rencontres: 'Rencontres', chanceux: 'Tirage au sort du chanceux', minuteur: 'Minuteur', arbitrage: 'Arbitrage', aide: 'Aide' }

function showPage(focus = false) {
  const requested = location.hash.slice(1)
  const page = Object.hasOwn(pages, requested) ? requested : 'reglages'
  if (!['reglages', 'arbitrage', 'minuteur', 'aide'].includes(page) && !plan) { location.hash = 'reglages'; return }
  $('setup').hidden = page !== 'reglages'
  $('results').hidden = page !== 'placements'
  $('encounters').hidden = page !== 'rencontres'
  $('lucky').hidden = page !== 'chanceux'
  $('timer-panel').hidden = page !== 'minuteur'
  $('arbitrage-panel').hidden = page !== 'arbitrage'
  $('help-panel').hidden = page !== 'aide'
  if (page === 'arbitrage') queueMicrotask(loadArbitration)
  if (page !== 'chanceux' && luckyTimer !== null) { pauseLucky(); renderLucky(); persist() }
  const heading = document.querySelector('.page-heading')
  const controls = document.querySelector('.result-controls')
  heading.classList.toggle('placements-heading', page === 'placements')
  heading.classList.toggle('settings-heading', page === 'reglages')
  if (page === 'placements') heading.append(controls)
  else $('results').prepend(controls)
  $('page-title').textContent = pages[page]
  document.querySelector('.page-heading').classList.toggle('lucky-heading', ['chanceux', 'minuteur', 'arbitrage', 'aide'].includes(page))
  $('tournament-summary').hidden = ['chanceux', 'minuteur', 'arbitrage', 'aide'].includes(page)
  document.title = `${pages[page]} · Rotations tarot`
  for (const link of document.querySelectorAll('[data-page]')) {
    if (link.dataset.page === page) link.setAttribute('aria-current', 'page')
    else link.removeAttribute('aria-current')
  }
  if (focus) { $('page-title').focus(); window.scrollTo(0, 0) }
}

function showPlan() {
  $('draw-status').textContent = manualDrawOrder !== null ? 'Placement manuel enregistré.' : drawSeed === null ? 'Première manche : ordre des numéros.' : 'Tirage enregistré pour ce tournoi.'
  renderNorthSelectors()
  renderDrawOrder()
  $('tournament-summary').textContent = `${plan.count} joueurs · ${plan.rounds} manches · ${optionsFor(plan.count).find(option => option.value === plan.mode).label}`
  renderPlayers(); renderRound(); renderEncounters(); renderLucky(); selectView(view); persist(); showPage()
}

function renderEncounters() {
  const rows = encountersFor(plan), visits = tableVisitsFor(plan)
  const pending = plan.excluded.some(id => id === null)
  $('encounters-note').textContent = `Seules les rencontres répétées sont affichées. J7 (3) = trois manches à la même table que le joueur 7. Exempts compris, morts exclus.${pending ? ' Les manches sans exclu choisi ne sont pas comptées.' : ''}`
  const summary = $('encounters-summary')
  summary.replaceChildren()
  const repeats = rows.reduce((sum, row) => sum + row.reduce((s, player) => s + player.times - 1, 0), 0) / 2
  const parts = [`${repeats} rencontre${repeats > 1 ? 's' : ''} répétée${repeats > 1 ? 's' : ''} au total`]
  for (const [key, label] of [['mort', 'Tables avec mort'], ['five', 'Tables de cinq']]) {
    const values = visits.map(v => v[key])
    if (Math.max(...values)) parts.push(`${label} : ${Math.min(...values)} à ${Math.max(...values)} passages par joueur`)
  }
  for (const part of parts) { const p = document.createElement('p'); p.textContent = part; summary.append(p) }
  const container = $('encounter-cards')
  container.replaceChildren()
  for (const [index, encounters] of rows.entries()) {
    const row = encounters.filter(encounter => encounter.times > 1)
    if (!row.length) continue
    const card = document.createElement('article'); card.className = 'encounter-card'
    const title = document.createElement('h3'); title.textContent = `Joueur ${index + 1}`
    const list = document.createElement('p'); list.className = 'encounter-list'
    list.textContent = row.length ? row.map(({ id, times }) => `J${id} (${times})`).join(', ') : 'Aucune rencontre'
    const total = document.createElement('p'); total.className = 'encounter-meta'
    const repeated = row.reduce((sum, encounter) => sum + encounter.times - 1, 0)
    total.textContent = `${row.length} joueur${row.length > 1 ? 's' : ''} rencontré${row.length > 1 ? 's' : ''} plusieurs fois · ${repeated} rencontre${repeated > 1 ? 's' : ''} répétée${repeated > 1 ? 's' : ''}`
    card.append(title, list, total)
    if (plan.mode === 'morts' || plan.mode === 'mixed') {
      const passage = document.createElement('p'); passage.className = 'encounter-meta'
      passage.textContent = plan.mode === 'morts' ? `Tables avec mort : ${visits[index].mort} passages` : `Tables de cinq : ${visits[index].five} passages`
      card.append(passage)
    }
    container.append(card)
  }
  if (!container.children.length) {
    const message = document.createElement('p'); message.textContent = 'Pas de rencontre répétée'; container.append(message)
  }
}

function renderNavigation() {
  const playerView = view === 'player'
  const select = $('current-placement')
  select.replaceChildren()
  select.setAttribute('aria-label', playerView ? 'Joueur' : 'Manche')
  select.add(new Option(playerView ? 'Tous' : 'Toutes', 0))
  const total = playerView ? plan.count : plan.rounds
  for (let i = 1; i <= total; i++) {
    const option = new Option(String(i), i)
    option.setAttribute('aria-label', `${playerView ? 'Joueur' : 'Manche'} ${i}`)
    select.add(option)
  }
  select.value = String(playerView ? selectedPlayer : round + 1)
  $('previous').setAttribute('aria-label', playerView ? 'Joueur précédent' : 'Manche précédente')
  $('next').setAttribute('aria-label', playerView ? 'Joueur suivant' : 'Manche suivante')
  updateNavigationButtons()
}

function updateNavigationButtons() {
  const current = view === 'player' ? selectedPlayer : round + 1
  const last = view === 'player' ? plan.count : plan.rounds
  $('previous').disabled = current === 0
  $('next').disabled = current === last
}

function changePlacement(value) {
  clearChipSelection()
  if (view === 'player') { selectedPlayer = value; renderPlayers() }
  else { round = value - 1; renderRound() }
  $('current-placement').value = String(value)
  updateNavigationButtons(); persist()
}

function renderPrintSheets(playerId = 0) {
  const container = $('print-sheets')
  container.replaceChildren()
  if (!plan) return
  let page
  let printed = 0
  for (let id = 1; id <= plan.count; id++) {
    if (playerId && id !== playerId) continue
    if (printed % 4 === 0) {
      page = document.createElement('div')
      page.className = 'tracking-page'
      container.append(page)
    }
    const card = document.createElement('article')
    card.className = 'tracking-sheet'
    card.innerHTML = `<h2>Fiche de suivi · Joueur ${id}</h2>
      <p>Rotations tarot · ${plan.count} joueurs · ${plan.rounds} manches</p>
      <p class="sheet-name">Nom : __________________________________</p>
      <div class="sheet-scores"><table><colgroup><col class="sheet-round"><col class="sheet-position"><col><col></colgroup>
      <thead><tr><th scope="col">Manche</th><th scope="col">Place</th><th scope="col">Score de la manche</th><th scope="col">Total</th></tr></thead>
      <tbody>${positionsFor(plan, id).map((position, index) => {
        const place = position.pending ? '<span class="sheet-status">À définir</span>' : position.excluded ? '<span class="sheet-status">Exclu</span>' : position.seat.startsWith('Exempt') ? `<span class="sheet-status">${position.seat}<br>Table ${position.table}</span>` : `${position.short}${position.table}`
        return `<tr><th scope="row">${index + 1}</th><td>${place}</td><td></td><td></td></tr>`
      }).join('')}${'<tr class="sheet-unused"><td></td><td></td><td></td><td></td></tr>'.repeat(Math.max(0, 6 - plan.rounds))}</tbody><tfoot><tr><th scope="row" colspan="3">Total général</th><td></td></tr></tfoot></table></div>`
    page.append(card)
    printed++
  }
}

let printPlayerId = 0
function printPlayerSheets(id = 0) {
  if (!plan || drawing) return
  printPlayerId = id
  renderPrintSheets(id)
  try { window.print() } finally { printPlayerId = 0 }
}
$('print-all-players').addEventListener('click', () => printPlayerSheets())
$('print-selected-player').addEventListener('click', () => printPlayerSheets(selectedPlayer))
window.addEventListener('beforeprint', () => renderPrintSheets(printPlayerId))

let pdfGeneration = 0
let pdfFile = null
let pdfUrl = null
function updatePdfButton() {
  $('export-player-pdf').textContent = view === 'player' && selectedPlayer ? `PDF du joueur ${selectedPlayer}` : 'PDF / Canon PRINT'
}
$('export-player-pdf').addEventListener('click', async () => {
  if (!plan || drawing) return
  const generation = ++pdfGeneration
  const id = view === 'player' ? selectedPlayer : 0
  const snapshot = structuredClone(plan)
  pdfFile = null
  if (pdfUrl) { URL.revokeObjectURL(pdfUrl); pdfUrl = null }
  $('share-pdf').hidden = true
  $('download-pdf').hidden = true
  $('pdf-instructions').hidden = true
  $('pdf-title').textContent = id ? `Fiche du joueur ${id} en PDF` : 'Toutes les fiches en PDF'
  $('pdf-status').textContent = 'Préparation du PDF…'
  $('pdf-dialog').showModal()
  try {
    const { createTrackingSheetsPdf } = await import('./print-pdf.js?v=138')
    const bytes = await createTrackingSheetsPdf(snapshot, id)
    if (generation !== pdfGeneration) return
    const name = id ? `rotations-joueur-${id}.pdf` : `rotations-${snapshot.count}-joueurs.pdf`
    pdfFile = new File([bytes], name, { type: 'application/pdf' })
    pdfUrl = URL.createObjectURL(pdfFile)
    $('download-pdf').href = pdfUrl
    $('download-pdf').download = name
    $('download-pdf').hidden = false
    let canShare = false
    try { canShare = !!navigator.share && !!navigator.canShare?.({ files: [pdfFile] }) } catch { /* Saving the PDF remains available. */ }
    $('share-pdf').hidden = !canShare
    $('share-pdf').disabled = false
    $('pdf-instructions').hidden = !canShare
    const count = id ? 1 : snapshot.count
    const pages = Math.ceil(count / 4)
    $('pdf-status').textContent = `${count} fiche${count > 1 ? 's' : ''} · ${pages} page${pages > 1 ? 's' : ''} A4. ${canShare ? 'Le PDF est prêt à partager.' : 'Enregistrez le PDF, puis ouvrez-le dans Canon PRINT ou votre application d’impression.'}`
  } catch {
    if (generation === pdfGeneration) $('pdf-status').textContent = 'Le PDF n’a pas pu être préparé. Réessayez ou utilisez le bouton Imprimer.'
  }
})
$('share-pdf').addEventListener('click', async () => {
  if (!pdfFile) return
  const file = pdfFile
  $('share-pdf').disabled = true
  try {
    // This second tap gives iOS a fresh user gesture after PDF generation.
    await navigator.share({ files: [file] })
  } catch (error) {
    if (file === pdfFile && error.name !== 'AbortError') $('pdf-status').textContent = 'Utilisez Enregistrer le PDF, puis ouvrez le fichier dans Canon PRINT.'
  } finally {
    if (file === pdfFile) $('share-pdf').disabled = false
  }
})
$('close-pdf').addEventListener('click', () => $('pdf-dialog').close())
$('pdf-dialog').addEventListener('close', () => { pdfGeneration++ })

function renderPlayers() {
  updatePdfButton()
  $('print-selected-player').hidden = view !== 'player' || !selectedPlayer
  $('print-selected-player').textContent = `Imprimer la fiche du joueur ${selectedPlayer}`
  $('player-cards').replaceChildren()
  for (let id = 1; id <= plan.count; id++) {
    if (selectedPlayer && selectedPlayer !== id) continue
    const card = document.createElement('article'); card.className = 'player-card'
    card.innerHTML = `<h3 class="player-card-header"><span>Joueur</span><span class="player-number">${id}</span></h3><div class="itinerary">${positionsFor(plan, id).map((position, index) => `<div class="position-row"><span class="round-label">Manche <span class="round-number">${index + 1}</span></span>${position.pending ? '<span>À définir</span>' : position.excluded ? '<span class="excluded-label">Exclu</span>' : `<span class="destination">Table ${position.table} ${{ Nord: 'N', Sud: 'S', Est: 'E', Ouest: 'O' }[position.seat] || position.seat}</span>`}</div>`).join('')}</div>`
    $('player-cards').append(card)
  }
  if (!$('player-cards').children.length) {
    const message = document.createElement('p'); message.textContent = 'Joueur introuvable'; $('player-cards').append(message)
  }
}

function renderRound() {
  $('undo-swaps').disabled = swapUndo.length === 0
  $('redo-swaps').disabled = swapRedo.length === 0
  $('reset-swaps').disabled = Object.keys(manualRoundOrders).length === 0
  for (const [index, label] of [...$('exclusion-selectors').children].entries()) label.classList.toggle('current-round', index === round)
  const container = $('table-cards')
  container.classList.add('all-rounds')
  container.replaceChildren()
  delete container.dataset.round
  const encounteredPairs = new Map()
  let repetitions = 0
  Object.values(plan.rotations).forEach((tables, index) => {
    for (const table of tables) {
      const ids = table.joueurs.filter(player => player.id !== null).map(player => player.id)
      for (let a = 0; a < ids.length; a++) for (let b = a + 1; b < ids.length; b++) {
        const key = `${Math.min(ids[a], ids[b])}:${Math.max(ids[a], ids[b])}`
        const previous = encounteredPairs.get(key) || 0
        if (previous) repetitions++
        encounteredPairs.set(key, previous + 1)
      }
    }
    if (round !== -1 && index !== round) return
    const section = document.createElement('section'); section.className = 'round-plan'
    const title = document.createElement('h3')
    const label = document.createElement('span'); label.textContent = `Manche ${index + 1}`
    const total = document.createElement('span'); total.className = 'round-repetitions'
    total.textContent = repetitions === 0 ? 'Pas de répétition' : `${repetitions} répétition${repetitions > 1 ? 's' : ''} au total`
    total.title = 'Rencontres répétées cumulées jusqu’à cette manche, chaque paire comptée une seule fois par rencontre'
    title.append(label)
    if (index > 0) {
      title.append(total)
      const repeated = [...encounteredPairs].filter(([, times]) => times > 1)
      if (repeated.length) {
        const details = document.createElement('span'); details.className = 'round-repeat-details'
        details.textContent = repeated.map(([key, times]) => {
          const [a, b] = key.split(':')
          return `J${a}–J${b} (${times})`
        }).join(' · ')
        details.title = 'Nombre de rencontres de chaque paire jusqu’à cette manche'
        title.append(details)
      }
    }
    const grid = document.createElement('div'); grid.className = 'table-grid'; grid.dataset.round = index
    buildDrawTables(tables, grid)
    section.append(title, grid); container.append(section)
  })
}

function selectView(nextView) {
  view = nextView
  updatePdfButton()
  $('print-selected-player').hidden = view !== 'player' || !selectedPlayer
  const toggle = $('toggle-placement-view')
  const target = view === 'player' ? 'round' : 'player'
  toggle.replaceChildren($(`by-${target}`).querySelector('svg').cloneNode(true))
  const label = document.createElement('span'); label.className = 'action-label'
  label.textContent = view === 'player' ? 'Par joueur' : 'Par table'
  toggle.append(label)
  toggle.setAttribute('aria-label', target === 'round' ? 'Afficher par table' : 'Afficher par joueur')
  toggle.title = toggle.getAttribute('aria-label')
  $('player-view').hidden = view !== 'player'; $('round-view').hidden = view !== 'round'
  for (const name of ['player', 'round']) {
    $(`by-${name}`).classList.toggle('active', name === view)
    $(`by-${name}`).setAttribute('aria-selected', String(name === view))
    $(`by-${name}`).tabIndex = name === view ? 0 : -1
  }
  if (plan) { renderNavigation(); persist() }
}

function roundOrderBasis() {
  return JSON.stringify([plan.count, plan.rounds, plan.mode, manualExclusions, drawSeed, manualDrawOrder])
}
function recalculate() {
  try {
    renderExclusionSelectors()
    plan = createPlan(Number($('count').value), Number($('rounds').value), mode, manualExclusions, true, drawSeed, manualDrawOrder)
    const basis = roundOrderBasis()
    if (manualRoundBasis !== basis) { manualRoundOrders = {}; swapUndo = []; swapRedo = []; manualRoundBasis = basis }
    applyRoundOrders(plan, manualRoundOrders)
    round = Math.min(round, plan.rounds - 1)
    if (selectedPlayer > plan.count) selectedPlayer = 0
    $('error').textContent = ''; showPlan()
  } catch (error) { $('error').textContent = error.message; plan = null; $('tournament-summary').textContent = ''; location.hash = 'reglages'; showPage() }
}

$('count').addEventListener('change', () => { manualExclusions = []; northAssignments = {}; drawSeed = null; manualDrawOrder = null; showDrawResult = false; chipSuits.clear(); updateOptions(); recalculate() })
$('rounds').addEventListener('change', () => { manualExclusions = manualExclusions.slice(0, Number($('rounds').value)); renderExclusionSelectors(); recalculate() })
function buildDrawChips(order, container) {
  selectedChip = null
  container.replaceChildren()
  let group, groupIndex = -1, groupStart = 0, groupEnd = 0
  const sizes = drawGroupSizesFor(Number($('count').value), mode, manualExclusions)
  for (const [index, id] of order.entries()) {
    if (index === groupEnd) {
      groupIndex++; groupStart = index; groupEnd = index + sizes[groupIndex]
      group = document.createElement('div'); group.className = 'chip-group'
      group.setAttribute('role', 'group')
      group.dataset.size = sizes[groupIndex]
      group.style.gridTemplateColumns = `repeat(${sizes[groupIndex] === 6 ? 3 : sizes[groupIndex]}, minmax(0, 1fr))`
      group.setAttribute('aria-label', mode === 'excluded' && groupIndex === sizes.length - 1 ? 'Joueur exclu' : `Table ${groupIndex + 1}`)
      container.append(group)
    }
    const excluded = mode === 'excluded' && id === manualExclusions[0]
    const slot = document.createElement('div'); slot.className = 'chip-slot'
    if (id !== null && !excluded) slot.dataset.slot = index
    else slot.classList.add('fixed-chip-slot')
    const chip = document.createElement('span'); chip.className = 'draw-player draw-chip'; chip.dataset.player = id === null ? 'mort' : id
    if (id !== null && !excluded) { chip.tabIndex = 0; chip.setAttribute('role', 'button'); chip.setAttribute('aria-pressed', 'false'); chip.title = 'Toucher deux jetons ou les faire glisser pour échanger les places' }
    chip.setAttribute('aria-label', id === null ? 'Mort au Nord' : excluded ? `Joueur ${id} exclu` : `Joueur ${id}`)
    if (!chipSuits.has(id)) {
      const random = new Uint32Array(1); crypto.getRandomValues(random)
      chipSuits.set(id, ['♠', '♥', '♦', '♣'][random[0] % 4])
    }
    const suit = chipSuits.get(id)
    const diamond = document.createElement('span'); diamond.className = `chip-suit ${suit === '♥' || suit === '♦' ? 'red' : 'black'}`; diamond.textContent = suit; diamond.setAttribute('aria-hidden', 'true')
    const number = document.createElement('span'); number.className = 'chip-number'; number.textContent = id
    if (id === null) {
      chip.classList.add('mort-chip')
      chip.innerHTML = '<svg viewBox="0 0 32 32" class="special-chip-icon" aria-hidden="true"><path d="M7 18C1 6 9 2 16 2s15 4 9 16l-3 3v7H10v-7Z" fill="currentColor"/><circle cx="11" cy="13" r="3" fill="#fff8e9"/><circle cx="21" cy="13" r="3" fill="#fff8e9"/><path d="m16 17-2 4h4Z" fill="#fff8e9"/><path d="M13 25v4m6-4v4" stroke="#fff8e9" stroke-width="2"/></svg>'
    } else if (excluded) {
      chip.classList.add('excluded-chip')
      chip.innerHTML = '<svg viewBox="0 0 32 32" class="special-chip-icon" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2"><circle cx="16" cy="9" r="4"/><path d="M7 25c0-10 18-10 18 0M4 4l24 24"/></svg>'
      number.className = 'excluded-chip-number'; chip.append(number)
    } else chip.append(number, diamond)
    const position = document.createElement('span'); position.className = 'chip-position'; position.textContent = excluded ? 'Exclu' : ['N', 'S', 'E', 'O', 'X1', 'X2'][index - groupStart]
    position.setAttribute('aria-label', excluded ? 'Exclu' : seats[index - groupStart])
    slot.append(chip, position); group.append(slot)
  }
}

function renderNorthSelectors() {
  const container = $('north-selectors'); container.replaceChildren()
  const available = Object.values(plan.rotations)[0].filter(table => table.joueurs[0]?.id !== null)
  const used = new Set()
  const valid = {}
  for (const table of available) {
    const id = Number(northAssignments[table.table])
    if (Number.isInteger(id) && id >= 1 && id <= plan.count && id !== plan.excluded[0] && !used.has(id)) { valid[table.table] = id; used.add(id) }
  }
  northAssignments = valid
  $('north-options').hidden = !available.length
  for (const table of available) {
    const label = document.createElement('label'); label.textContent = `Nord · Table ${table.table}`
    const select = document.createElement('select'); select.add(new Option('Au hasard', '0'))
    for (let id = 1; id <= plan.count; id++) {
      if (id === plan.excluded[0]) continue
      const option = new Option(`Joueur ${id}`, id)
      option.disabled = used.has(id) && valid[table.table] !== id
      select.add(option)
    }
    select.value = String(valid[table.table] || 0)
    select.addEventListener('change', () => {
      if (Number(select.value)) northAssignments[table.table] = Number(select.value)
      else delete northAssignments[table.table]
      renderNorthSelectors(); persist()
    })
    label.append(select); container.append(label)
  }
}

function renderDrawOrder() {
  if (drawing) return
  $('draw-result').hidden = false
  buildDrawChips(drawSlotsFor(plan.count, mode, manualExclusions, showDrawResult ? drawSeed : null, showDrawResult ? manualDrawOrder : null), $('draw-order'))
}

function exchangeChips(firstId, secondId, container = $('draw-order')) {
  if (drawing || firstId === secondId) return
  if (container.closest('#table-cards')) {
    const roundIndex = Number(container.dataset.round)
    const previousOrders = structuredClone(manualRoundOrders)
    if (!exchangeAndRecalculate(plan, roundIndex, firstId, secondId)) return
    swapUndo.push(previousOrders); swapRedo = []
    Object.values(plan.rotations).forEach((tables, index) => {
      if (index >= roundIndex) manualRoundOrders[index] = tables.flatMap(table => table.joueurs.map(player => player.id))
    })
    manualRoundBasis = roundOrderBasis()
    clearChipSelection()
    renderPlayers(); renderRound(); renderEncounters(); persist()
    return
  }
  const chips = [...$('draw-order').querySelectorAll('[data-player]')]
  const order = chips.map(chip => chip.dataset.player === 'mort' ? null : Number(chip.dataset.player))
  const a = order.indexOf(firstId), b = order.indexOf(secondId)
  if (a < 0 || b < 0 || !chips[a].parentElement.hasAttribute('data-slot') || !chips[b].parentElement.hasAttribute('data-slot')) return
  ;[order[a], order[b]] = [order[b], order[a]]
  const canonical = drawSlotsFor(plan.count, mode, manualExclusions)
  const mapped = Array.from({ length: plan.count }, (_, index) => index + 1)
  canonical.forEach((id, index) => { if (id !== null) mapped[id - 1] = order[index] })
  manualDrawOrder = mapped
  showDrawResult = true
  recalculate()
}

function startChipDrag(event) {
  const chip = event.target.closest('.draw-player') || event.target.closest('[data-slot]')?.querySelector('.draw-player')
  if (drawing || chipDrag || !chip || !chip.parentElement.hasAttribute('data-slot') || event.button !== 0) return
  event.preventDefault()
  chipDrag = { container: chip.closest('[data-round], #draw-order'), chip, id: Number(chip.dataset.player), pointer: event.pointerId, x: event.clientX, y: event.clientY, ghost: null, target: null }
  chip.setPointerCapture(event.pointerId)
}
$('draw-order').addEventListener('pointerdown', startChipDrag)
$('table-cards').addEventListener('pointerdown', startChipDrag)
document.addEventListener('pointermove', event => {
  if (!chipDrag || event.pointerId !== chipDrag.pointer) return
  if (!chipDrag.ghost && Math.hypot(event.clientX - chipDrag.x, event.clientY - chipDrag.y) < 6) return
  if (!chipDrag.ghost) {
    chipDrag.ghost = chipDrag.chip.cloneNode(true)
    chipDrag.ghost.classList.add('chip-drag-ghost'); chipDrag.ghost.removeAttribute('tabindex'); chipDrag.ghost.setAttribute('aria-hidden', 'true')
    document.body.append(chipDrag.ghost); chipDrag.chip.classList.add('chip-drag-source')
  }
  chipDrag.ghost.style.left = `${event.clientX}px`; chipDrag.ghost.style.top = `${event.clientY}px`
  chipDrag.target?.classList.remove('chip-drop-target')
  chipDrag.target = chipDropTarget(event.clientX, event.clientY, chipDrag.chip)
  chipDrag.target?.classList.add('chip-drop-target')
})
function chipDropTarget(x, y, source) {
  // Accept the entire destination slot, including its symbol, number and label.
  // Hit-testing geometry also avoids pointer-capture and floating-clone issues.
  for (const slot of chipDrag.container.querySelectorAll('[data-slot]')) {
    const bounds = slot.getBoundingClientRect()
    const token = slot.querySelector('.draw-player')
    if (token !== source && x >= bounds.left && x <= bounds.right && y >= bounds.top && y <= bounds.bottom) return token
  }
  return null
}
function endChipDrag(event) {
  if (!chipDrag || event.pointerId !== chipDrag.pointer) return
  const drag = chipDrag
  if (event.type === 'pointerup') drag.target = chipDropTarget(event.clientX, event.clientY, drag.chip)
  chipDrag = null
  drag.ghost?.remove(); drag.chip.classList.remove('chip-drag-source'); drag.target?.classList.remove('chip-drop-target')
  if (drag.chip.hasPointerCapture(event.pointerId)) drag.chip.releasePointerCapture(event.pointerId)
  if (event.type === 'pointerup') {
    if (drag.ghost && drag.target) exchangeChips(drag.id, Number(drag.target.dataset.player), drag.container)
    else if (!drag.ghost) selectChipForExchange(drag.chip)
  }
}
document.addEventListener('pointerup', endChipDrag)
document.addEventListener('pointercancel', endChipDrag)
function clearChipSelection() {
  selectedChip = null
  selectedChipContainer = null
  for (const chip of document.querySelectorAll('#draw-order .chip-selected, #table-cards .chip-selected')) {
    chip.classList.remove('chip-selected')
    chip.setAttribute('aria-pressed', 'false')
  }
}
function selectChipForExchange(chip) {
  if (drawing || !chip.parentElement.hasAttribute('data-slot')) return
  const id = Number(chip.dataset.player)
  const container = chip.closest('[data-round], #draw-order')
  if (selectedChipContainer !== container) clearChipSelection()
  if (selectedChip === id) { clearChipSelection(); return }
  if (selectedChip !== null) {
    const first = selectedChip
    clearChipSelection()
    exchangeChips(first, id, container)
  } else {
    selectedChip = id
    selectedChipContainer = container
    chip.classList.add('chip-selected')
    chip.setAttribute('aria-pressed', 'true')
  }
}
function handleChipKey(event) {
  const chip = event.target.closest('.draw-player')
  if (event.key === 'Escape') { clearChipSelection(); return }
  if (drawing || !chip || !chip.parentElement.hasAttribute('data-slot') || !['Enter', ' '].includes(event.key)) return
  event.preventDefault()
  const id = Number(chip.dataset.player)
  const roundIndex = chip.closest('[data-round]')?.dataset.round
  selectChipForExchange(chip)
  const context = roundIndex === undefined ? event.currentTarget : event.currentTarget.matches('[data-round]') ? event.currentTarget : event.currentTarget.querySelector(`[data-round="${roundIndex}"]`)
  context?.querySelector(`[data-player="${id}"]`)?.focus()
}
$('draw-order').addEventListener('keydown', handleChipKey)
$('table-cards').addEventListener('keydown', handleChipKey)

function buildDrawTables(tables, container) {
  clearChipSelection()
  container.replaceChildren()
  for (const table of tables) {
    const card = document.createElement('article'); card.className = 'table-card'
    card.setAttribute('aria-label', `Table ${table.table}`)
    const layout = document.createElement('div'); layout.className = 'table-layout'
    const extras = document.createElement('div'); extras.className = 'extra-seats'
    for (const [index, player] of table.joueurs.entries()) {
      const seat = document.createElement('div'); seat.className = `seat ${['north', 'south', 'east', 'west'][index] || ''}`
      const label = document.createElement('small'); label.textContent = seats[index]
      const token = document.createElement('strong'); token.className = 'draw-player'
      token.textContent = player.id === null ? 'Mort' : `J${player.id}`
      if (player.id === null) token.classList.add('table-mort')
      if (player.id !== null) {
        seat.dataset.slot = `${table.table}:${index}`; token.dataset.player = player.id
        token.tabIndex = 0; token.setAttribute('role', 'button'); token.setAttribute('aria-label', `Joueur ${player.id}`)
        token.setAttribute('aria-pressed', 'false'); token.title = 'Toucher deux joueurs ou les faire glisser pour échanger les places'
      }
      seat.append(label, token); (index < 4 ? layout : extras).append(seat)
    }
    const center = document.createElement('span'); center.className = 'table-center'; center.setAttribute('aria-hidden', 'true')
    const spade = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    spade.classList.add('table-spade'); spade.setAttribute('viewBox', '0 0 32 32')
    const shape = document.createElementNS('http://www.w3.org/2000/svg', 'path')
    shape.setAttribute('d', 'M16 2C13 7 3 12 3 18C3 26 12 27 16 21C20 27 29 26 29 18C29 12 19 7 16 2ZM16 19 11 30H21Z')
    shape.setAttribute('fill', 'currentColor')
    const number = document.createElementNS('http://www.w3.org/2000/svg', 'text')
    number.classList.add('table-number'); number.setAttribute('x', '16'); number.setAttribute('y', '17')
    number.setAttribute('text-anchor', 'middle'); number.setAttribute('dominant-baseline', 'central')
    number.textContent = table.table
    spade.append(shape, number); center.append(spade); layout.append(center)
    card.append(layout)
    if (extras.children.length) card.append(extras)
    container.append(card)
  }
}

async function moveDrawPlayers(moves, reduced, duration) {
  const rectangles = moves.map(([token, destination]) => {
    const from = token.getBoundingClientRect(), to = destination.querySelector('.draw-player').getBoundingClientRect()
    return { token, destination, dx: to.x - from.x, dy: to.y - from.y }
  })
  if (!reduced) await Promise.all(rectangles.map(({ token, dx, dy }) => {
    token.classList.add('moving')
    return token.animate([{ transform: 'translate(0, 0)' }, { transform: `translate(${dx}px, ${dy}px)` }], { duration, easing: 'ease-in-out' }).finished.catch(() => {})
  }))
  else await new Promise(resolve => setTimeout(resolve, duration))
  rectangles.forEach(({ token, destination }) => { token.classList.remove('moving'); destination.append(token) })
}

function drawTone(frequency, duration = 0.05, delay = 0, enabled = drawSound) {
  if (!drawAudio || drawAudio.state !== 'running' || !enabled) return
  const oscillator = drawAudio.createOscillator(), volume = drawAudio.createGain()
  const start = drawAudio.currentTime + delay
  oscillator.type = 'sine'; oscillator.frequency.value = frequency
  volume.gain.setValueAtTime(0, start)
  volume.gain.linearRampToValueAtTime(0.045, start + 0.01)
  volume.gain.exponentialRampToValueAtTime(0.001, start + duration)
  oscillator.connect(volume); volume.connect(drawAudio.destination)
  oscillator.start(start); oscillator.stop(start + duration + 0.02)
  oscillator.onended = () => { oscillator.disconnect(); volume.disconnect() }
}

function renderSoundToggle() {
  $('draw-sound-label').textContent = drawSound ? 'Son actif' : 'Son coupé'
  const button = $('draw-sound')
  button.setAttribute('aria-pressed', String(drawSound))
  button.setAttribute('aria-label', drawSound ? 'Couper le son du tirage' : 'Activer le son du tirage')
  button.title = drawSound ? 'Couper le son' : 'Activer le son'
}
$('draw-sound').addEventListener('click', () => { drawSound = !drawSound; renderSoundToggle(); if (plan) persist() })
function confirmRedraw() {
  const dialog = $('redraw-dialog')
  return new Promise(resolve => {
    dialog.returnValue = 'cancel'
    dialog.addEventListener('close', () => resolve(dialog.returnValue === 'confirm'), { once: true })
    dialog.showModal()
  })
}
$('draw').addEventListener('click', async () => {
  if (drawing) return
  drawing = true
  if ((drawSeed !== null || manualDrawOrder !== null) && !(await confirmRedraw())) { drawing = false; return }
  const controls = [...$('setup-form').querySelectorAll('button, select, input')].filter(control => control.id !== 'draw-sound')
  const previous = controls.map(control => control.disabled)
  controls.forEach(control => { control.disabled = true })
  $('draw-result').hidden = false
  $('draw-status').textContent = 'Tirage en cours…'
  $('draw-label').textContent = 'En cours…'
  $('draw').setAttribute('aria-label', 'Tirage en cours')
  try {
    if (drawSound) {
      try {
        const Audio = window.AudioContext || window.webkitAudioContext
        if (Audio) { drawAudio ||= new Audio(); await drawAudio.resume() }
      } catch { /* The visual draw remains available if audio is blocked. */ }
    }
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const count = Number($('count').value)
    const seed = new Uint32Array(1); crypto.getRandomValues(seed)
    const constrainedOrder = Object.keys(northAssignments).length ? drawOrderWithNorth(count, mode, manualExclusions, seed[0], northAssignments) : null
    const finalOrder = drawSlotsFor(count, mode, manualExclusions, seed[0], constrainedOrder)
    const startingOrder = drawSlotsFor(count, mode, manualExclusions, drawSeed, manualDrawOrder)
    const fixedNorthSlots = new Set()
    for (const id of Object.values(northAssignments)) {
      const destination = finalOrder.indexOf(Number(id))
      const source = startingOrder.indexOf(Number(id))
      if (destination < 0 || source < 0) continue
      ;[startingOrder[destination], startingOrder[source]] = [startingOrder[source], startingOrder[destination]]
      fixedNorthSlots.add(destination)
    }
    const visibleOrder = [...$('draw-order').querySelectorAll('[data-player]')].map(token => token.dataset.player === 'mort' ? null : Number(token.dataset.player))
    if (visibleOrder.length !== startingOrder.length || visibleOrder.some((id, index) => id !== startingOrder[index])) buildDrawChips(startingOrder, $('draw-order'))
    await new Promise(resolve => setTimeout(resolve, 600))
    $('draw-status').textContent = 'Mélange des jetons…'
    const slots = [...$('draw-order').querySelectorAll('[data-slot]')].filter(slot => !fixedNorthSlots.has(Number(slot.dataset.slot)))
    const started = performance.now()
    while (performance.now() - started < 4500) {
      const shuffled = [...slots]
      const choices = new Uint32Array(count); crypto.getRandomValues(choices)
      for (let i = slots.length - 1; i > 0; i--) {
        const j = choices[i] % (i + 1)
        ;[shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]]
      }
      const moves = slots.map((slot, index) => [slot.querySelector('.draw-player'), shuffled[index]])
      await moveDrawPlayers(moves, reduced, 220)
      drawTone(400 + choices[0] % 300)
      await new Promise(resolve => setTimeout(resolve, 70))
    }
    const tokens = new Map([...$('draw-order').querySelectorAll('[data-player]')].map(token => [Number(token.dataset.player), token]))
    const destinations = new Map(slots.map(slot => [Number(slot.dataset.slot), slot]))
    const moves = finalOrder.flatMap((id, index) => destinations.has(index) ? [[tokens.get(id), destinations.get(index)]] : [])
    await moveDrawPlayers(moves, reduced, Math.max(100, 5000 - (performance.now() - started)))
    drawSeed = seed[0]
    manualDrawOrder = constrainedOrder
    showDrawResult = true
    recalculate()
    drawTone(523, 0.15); drawTone(659, 0.15, 0.12); drawTone(784, 0.24, 0.24)
    $('draw-status').textContent = 'Tirage terminé et enregistré.'
  } finally {
    drawing = false
    controls.forEach((control, index) => { control.disabled = previous[index] })
    $('draw-result').hidden = false
    $('draw-label').textContent = 'Tirer au sort'
    $('draw').setAttribute('aria-label', 'Tirer au sort')
  }
})
$('reset-draw').addEventListener('click', () => { manualRoundOrders = {}; swapUndo = []; swapRedo = []; drawSeed = null; manualDrawOrder = null; showDrawResult = false; recalculate() })
$('setup-form').addEventListener('submit', event => { event.preventDefault(); recalculate(); if (plan) location.hash = 'placements' })
window.addEventListener('hashchange', () => showPage(true))
$('toggle-placement-view').addEventListener('click', () => selectView(view === 'player' ? 'round' : 'player'))
$('by-player').addEventListener('click', () => selectView('player'))
$('by-round').addEventListener('click', () => selectView('round'))
for (const id of ['by-player', 'by-round']) $(id).addEventListener('keydown', event => {
  if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') { event.preventDefault(); selectView(view === 'player' ? 'round' : 'player'); $(`by-${view}`).focus() }
})
$('undo-swaps').addEventListener('click', () => {
  if (!swapUndo.length) return
  clearChipSelection()
  swapRedo.push(structuredClone(manualRoundOrders))
  manualRoundOrders = swapUndo.pop()
  recalculate()
})
$('redo-swaps').addEventListener('click', () => {
  if (!swapRedo.length) return
  clearChipSelection()
  swapUndo.push(structuredClone(manualRoundOrders))
  manualRoundOrders = swapRedo.pop()
  recalculate()
})
$('reset-swaps').addEventListener('click', () => {
  if (!Object.keys(manualRoundOrders).length) return
  clearChipSelection()
  swapUndo.push(structuredClone(manualRoundOrders)); swapRedo = []
  manualRoundOrders = {}
  recalculate()
})
$('current-placement').addEventListener('change', () => changePlacement(Number($('current-placement').value)))
for (const [id, step] of [['previous', -1], ['next', 1]]) $(id).addEventListener('click', () => {
  const value = Number($('current-placement').value) + step
  const min = 0
  const max = view === 'player' ? plan.count : plan.rounds
  if (value >= min && value <= max) changePlacement(value)
})
updateOptions()
try {
  const saved = JSON.parse(localStorage.getItem(storageKey))
  if (saved) {
    let savedMode = ['morts2', 'morts3'].includes(saved.mode) ? 'morts' : saved.mode
    if (!optionsFor(saved.count).some(option => option.value === savedMode && !option.disabled)) savedMode = optionsFor(saved.count).find(option => !option.disabled)?.value
    manualExclusions = normalizeExclusions(saved.count, Array.isArray(saved.exclusions) ? saved.exclusions : [], saved.rounds)
    drawSound = saved.drawSound !== false
    renderSoundToggle()
    drawSeed = Number.isInteger(saved.drawSeed) && saved.drawSeed >= 0 && saved.drawSeed <= 0xffffffff ? saved.drawSeed : null
    manualDrawOrder = Array.isArray(saved.manualDrawOrder) && saved.manualDrawOrder.length === saved.count && new Set(saved.manualDrawOrder).size === saved.count && saved.manualDrawOrder.every(id => Number.isInteger(id) && id >= 1 && id <= saved.count) ? saved.manualDrawOrder : null
    manualRoundOrders = saved.manualRoundOrders && typeof saved.manualRoundOrders === 'object' && !Array.isArray(saved.manualRoundOrders) ? saved.manualRoundOrders : {}
    const validHistory = value => Array.isArray(value) && value.every(entry => entry && typeof entry === 'object' && !Array.isArray(entry))
    swapUndo = validHistory(saved.swapUndo) ? saved.swapUndo : Object.keys(manualRoundOrders).length ? [{}] : []
    swapRedo = validHistory(saved.swapRedo) ? saved.swapRedo : []
    manualRoundBasis = typeof saved.manualRoundBasis === 'string' ? saved.manualRoundBasis : null
    northAssignments = saved.northAssignments && typeof saved.northAssignments === 'object' && !Array.isArray(saved.northAssignments) ? saved.northAssignments : {}
    showDrawResult = drawSeed !== null || manualDrawOrder !== null
    plan = createPlan(saved.count, saved.rounds, savedMode, manualExclusions, true, drawSeed, manualDrawOrder)
    luckyCount = plan.count
    luckyRemoved = new Set(Array.isArray(saved.luckyRemoved) ? saved.luckyRemoved.filter(id => Number.isInteger(id) && id >= 1 && id <= plan.count) : [])
    luckyStarted = saved.luckyStarted === true
    luckyTarget = Number.isInteger(saved.luckyTarget) && saved.luckyTarget >= 1 && saved.luckyTarget <= plan.count ? saved.luckyTarget : 1
    luckyBudget = Number.isFinite(saved.luckyBudget) ? Math.max(0, Math.min(13700, saved.luckyBudget)) : 13700
    luckySound = saved.luckySound !== false
    renderLuckySound()
    mode = savedMode; $('count').value = saved.count; updateOptions(); $('rounds').value = saved.rounds; renderExclusionSelectors()
    view = saved.view === 'round' ? 'round' : 'player'; round = Math.max(-1, Math.min(plan.rounds - 1, Number(saved.round) || 0))
    selectedPlayer = Number.isInteger(saved.selectedPlayer) && saved.selectedPlayer >= 0 && saved.selectedPlayer <= plan.count ? saved.selectedPlayer : 0
  }
} catch { /* Invalid or unavailable device storage: start a new setup. */ }
recalculate()
if ('serviceWorker' in navigator) {
  const previouslyControlled = !!navigator.serviceWorker.controller
  let refreshing = false
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (previouslyControlled && navigator.onLine && !refreshing) { refreshing = true; location.reload() }
  })
  navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' })
    .then(async registration => {
      // A failed update must not hide the readiness of an installed offline copy.
      registration.update().catch(() => {})
      await navigator.serviceWorker.ready
      $('offline-status').textContent = 'Disponible hors ligne'
      navigator.storage?.persist?.().catch(() => {})
    })
    .catch(() => { $('offline-status').textContent = 'Ouvrir une fois avec Internet pour préparer le mode hors ligne.' })
}


const timerStorageKey = 'rotations-timer-v1'
let countdown = { duration: 50 * 60000, remaining: 50 * 60000, defaultDuration: 50 * 60000, deadline: null, finished: false }
let timerAudio = null
let alarmNodes = []
let alarmTimeout = null
try {
  const saved = JSON.parse(localStorage.getItem(timerStorageKey))
  if (saved && Number.isFinite(saved.duration) && saved.duration >= 1000 && saved.duration <= 180 * 60000 && Number.isFinite(saved.remaining) && saved.remaining >= 0 && saved.remaining <= 180 * 60000 && (saved.deadline === null || Number.isFinite(saved.deadline))) countdown = { ...saved, defaultDuration: Number.isFinite(saved.defaultDuration) && saved.defaultDuration >= 1000 && saved.defaultDuration <= 180 * 60000 ? saved.defaultDuration : 50 * 60000, finished: saved.finished === true }
} catch { /* Device storage may be unavailable. */ }
function saveTimer() {
  try { localStorage.setItem(timerStorageKey, JSON.stringify(countdown)) } catch { /* Local storage is optional. */ }
}
function prepareTimerAudio() {
  try {
    const Audio = window.AudioContext || window.webkitAudioContext
    if (Audio) { timerAudio ||= new Audio(); timerAudio.resume().catch(() => {}) }
  } catch { /* Visual alarm remains available. */ }
}
function stopTimerAlarm() {
  clearTimeout(alarmTimeout)
  for (const node of alarmNodes) { try { node.stop() } catch {} }
  alarmNodes = []
  $('timer-stop-alarm').hidden = true
}
function ringTimer() {
  stopTimerAlarm()
  if (!timerAudio || timerAudio.state !== 'running') return
  $('timer-stop-alarm').hidden = false
  // Repeated metallic strikes with inharmonic overtones, like a mechanical bell.
  for (let strike = 0; strike < 20; strike++) for (const [ratio, amplitude] of [[1, .1], [2.76, .045], [5.4, .018]]) {
    const oscillator = timerAudio.createOscillator(), gain = timerAudio.createGain()
    const start = timerAudio.currentTime + strike * .23
    oscillator.frequency.value = 820 * ratio
    gain.gain.setValueAtTime(0, start)
    gain.gain.linearRampToValueAtTime(amplitude, start + .004)
    gain.gain.exponentialRampToValueAtTime(.0001, start + .7)
    oscillator.connect(gain); gain.connect(timerAudio.destination)
    oscillator.start(start); oscillator.stop(start + .75)
    alarmNodes.push(oscillator)
    oscillator.onended = () => { oscillator.disconnect(); gain.disconnect() }
  }
  alarmTimeout = setTimeout(stopTimerAlarm, 5500)
}
function renderTimer() {
  const text = timerText(timerRemaining(countdown))
  $('timer-display').textContent = text
  $('menu-timer').textContent = text
  $('menu-timer').setAttribute('aria-label', `Minuteur : ${text} restantes`)
  $('menu-timer').classList.toggle('timer-running', countdown.deadline !== null)
  $('menu-timer').classList.toggle('timer-finished', countdown.finished)
  $('timer-panel').classList.toggle('timer-finished', countdown.finished)
  const running = countdown.deadline !== null
  $('timer-start').classList.toggle('is-playing', running)
  $('timer-start').setAttribute('aria-label', running ? 'Mettre le minuteur en pause' : 'Lancer le minuteur')
  $('timer-default').disabled = timerRemaining(countdown) <= 0
  $('timer-default').title = `Enregistrer la durée actuelle par défaut (actuellement ${timerText(countdown.defaultDuration)})`
  $('timer-start-label').textContent = running ? 'Pause' : 'Lancer'
  $('timer-status').textContent = countdown.finished ? 'Temps écoulé !' : ''
}
function tickTimer() {
  if (countdown.deadline !== null && timerRemaining(countdown) === 0) {
    countdown.deadline = null; countdown.remaining = 0; countdown.finished = true
    saveTimer(); ringTimer()
  }
  renderTimer()
}
$('timer-start').addEventListener('click', () => {
  stopTimerAlarm(); prepareTimerAudio()
  if (countdown.deadline !== null) { countdown.remaining = timerRemaining(countdown); countdown.deadline = null }
  else { if (countdown.remaining === 0) countdown.remaining = countdown.duration; countdown.deadline = Date.now() + countdown.remaining; countdown.finished = false }
  saveTimer(); tickTimer()
})
let timerHold = null
function stopTimerHold() {
  if (!timerHold) return
  clearTimeout(timerHold.timeout)
  const { button, pointer } = timerHold
  timerHold = null
  if (button.hasPointerCapture(pointer)) button.releasePointerCapture(pointer)
}
for (const [id, step] of [['timer-minus', -1], ['timer-plus', 1]]) {
  const button = $(id)
  const change = () => { stopTimerAlarm(); adjustTimer(countdown, step); countdown.finished = false; saveTimer(); tickTimer() }
  button.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return
    event.preventDefault()
    stopTimerHold()
    button.setPointerCapture(event.pointerId)
    timerHold = { button, pointer: event.pointerId, timeout: null, repeats: 0 }
    change()
    const repeat = () => {
      if (!timerHold || timerHold.button !== button) return
      change(); timerHold.repeats++
      timerHold.timeout = setTimeout(repeat, timerHold.repeats > 8 ? 80 : 150)
    }
    timerHold.timeout = setTimeout(repeat, 450)
  })
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) button.addEventListener(type, stopTimerHold)
  // Pointer presses are handled above; keyboard and assistive clicks remain supported.
  button.addEventListener('click', event => { if (event.detail === 0) change() })
  button.addEventListener('contextmenu', event => event.preventDefault())
}
window.addEventListener('blur', stopTimerHold)
window.addEventListener('hashchange', stopTimerHold)
document.addEventListener('visibilitychange', () => { if (document.hidden) stopTimerHold() })
$('timer-reset').addEventListener('click', () => {
  stopTimerHold(); stopTimerAlarm(); countdown.duration = countdown.defaultDuration; countdown.deadline = null; countdown.remaining = countdown.duration; countdown.finished = false; saveTimer(); renderTimer()
})
$('timer-default').addEventListener('click', () => {
  stopTimerHold()
  const remaining = Math.ceil(timerRemaining(countdown) / 1000) * 1000
  if (remaining <= 0) return
  countdown.defaultDuration = remaining
  saveTimer(); renderTimer()
  $('timer-default-label').textContent = 'Enregistré'
  setTimeout(() => { $('timer-default-label').textContent = 'Par défaut' }, 1800)
})
$('timer-stop-alarm').addEventListener('click', stopTimerAlarm)
document.addEventListener('visibilitychange', tickTimer)
window.addEventListener('pageshow', tickTimer)
setInterval(tickTimer, 250)
tickTimer()

let arbitrationDocuments = null
let arbitrationLoading = null
let arbitrationSelection = null
const normalizeArbitration = text => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[’'-]/g, ' ')
async function loadArbitration() {
  if (arbitrationDocuments) return
  if (arbitrationLoading) return arbitrationLoading
  arbitrationLoading = (async () => {
    try {
      const localLibrary = ['localhost','127.0.0.1','[::1]'].includes(location.hostname)
      $('library-manage').hidden = !localLibrary
      const response = await fetch(localLibrary ? '/api/library' : './arbitrage.json')
      if (!response.ok) throw new Error('Documents indisponibles')
      const data = await response.json()
      arbitrationDocuments = Array.isArray(data) ? data : data.library
      arbitrationDocuments.forEach((doc, index) => {
        const option = document.createElement('option'); option.value = index; option.textContent = doc.title
        $('arbitrage-filter').append(option)
      })
      renderArbitrationSearch()
    } catch {
      $('arbitrage-count').textContent = 'Impossible de charger les textes. Rechargez la page pour réessayer.'
    } finally { arbitrationLoading = null }
  })()
  return arbitrationLoading
}
function arbitrationTerms() {
  return normalizeArbitration($('arbitrage-search').value).trim().split(/\s+/).filter(Boolean)
}
function appendArbitrationText(target, text, terms) {
  // Highlight matches with text nodes: source documents are never interpreted as HTML.
  const normalized = normalizeArbitration(text)
  const ranges = []
  for (const term of terms) {
    let from = 0, index
    while ((index = normalized.indexOf(term, from)) !== -1) {
      ranges.push([index, index + term.length]); from = index + term.length
    }
  }
  ranges.sort((a,b) => a[0]-b[0])
  let cursor = 0
  for (const [start,end] of ranges) {
    if (start < cursor) continue
    target.append(document.createTextNode(text.slice(cursor,start)))
    const mark = document.createElement('mark'); mark.textContent = text.slice(start,end); target.append(mark); cursor = end
  }
  target.append(document.createTextNode(text.slice(cursor)))
}
function showArbitrationPage(documentIndex, pageIndex) {
  arbitrationSelection = {documentIndex, pageIndex}
  const doc = arbitrationDocuments[documentIndex]
  $('arbitrage-reader').hidden = false
  $('arbitrage-reader-title').textContent = doc.title
  $('arbitrage-page-number').textContent = `Page ${pageIndex+1} / ${doc.pages.length}`
  $('arbitrage-prev').disabled = pageIndex === 0
  $('arbitrage-next').disabled = pageIndex === doc.pages.length-1
  $('arbitrage-text').replaceChildren()
  appendArbitrationText($('arbitrage-text'), doc.pages[pageIndex], arbitrationTerms())
}
function renderArbitrationSearch() {
  if (!arbitrationDocuments) return
  const terms = arbitrationTerms(), filter = $('arbitrage-filter').value
  $('arbitrage-results').replaceChildren()
  $('arbitrage-reader').hidden = true
  let count = 0
  arbitrationDocuments.forEach((doc, documentIndex) => {
    if (filter !== '' && Number(filter) !== documentIndex) return
    doc.pages.forEach((text, pageIndex) => {
      const normalized = normalizeArbitration(text)
      if (terms.length && !terms.every(term => normalized.includes(term))) return
      if (!terms.length && pageIndex !== 0) return
      count++
      const button = document.createElement('button'); button.type = 'button'; button.className = 'arbitrage-result'
      const title = document.createElement('strong'); title.textContent = `${doc.title} · p. ${pageIndex+1}`; button.append(title)
      if (terms.length) {
        const first = Math.min(...terms.map(term => normalized.indexOf(term)))
        const start = Math.max(0,first-70), end = Math.min(text.length,first+200)
        const snippet = document.createElement('span')
        appendArbitrationText(snippet, `${start ? '…' : ''}${text.slice(start,end).replace(/\s/g,' ')}${end < text.length ? '…' : ''}`, terms)
        button.append(snippet)
      } else { const span = document.createElement('span'); span.textContent = `${doc.pages.length} pages · Lire le document`; button.append(span) }
      button.addEventListener('click', () => { showArbitrationPage(documentIndex,pageIndex); $('arbitrage-reader').scrollIntoView({block:'start'}); $('arbitrage-text').focus({preventScroll:true}) })
      $('arbitrage-results').append(button)
    })
  })
  $('arbitrage-count').textContent = terms.length ? `${count} page${count>1?'s':''} trouvée${count>1?'s':''}` : `${count} documents disponibles`
}
$('arbitrage-search').addEventListener('input', renderArbitrationSearch)
$('arbitrage-filter').addEventListener('change', renderArbitrationSearch)
$('arbitrage-prev').addEventListener('click', () => { if(arbitrationSelection && arbitrationSelection.pageIndex>0) showArbitrationPage(arbitrationSelection.documentIndex,arbitrationSelection.pageIndex-1) })
$('arbitrage-next').addEventListener('click', () => { if(arbitrationSelection && arbitrationSelection.pageIndex<arbitrationDocuments[arbitrationSelection.documentIndex].pages.length-1) showArbitrationPage(arbitrationSelection.documentIndex,arbitrationSelection.pageIndex+1) })
if (location.hash === '#arbitrage') loadArbitration()
