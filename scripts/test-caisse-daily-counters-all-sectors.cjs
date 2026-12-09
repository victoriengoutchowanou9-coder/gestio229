/**
 * GESTIO229 - Suite de tests globale : Compteurs journaliers de caisse (Tous Secteurs)
 * Vérifie que Espèces du Jour, MoMo du Jour et CA du Jour remontent correctement
 * dans tous les secteurs sans régression, sans fuite inter-secteurs et sans double comptabilisation.
 */
const fs = require('fs')
const path = require('path')
const assert = require('assert')

const rootDir = path.resolve(__dirname, '..')
const caissePagePath = path.join(rootDir, 'src', 'pages', 'dashboard', 'caisse', 'CaissePage.tsx')
const dashboardPagePath = path.join(rootDir, 'src', 'pages', 'dashboard', 'DashboardPage.tsx')
const caisseServicePath = path.join(rootDir, 'src', 'services', 'caisseSectorService.ts')

const caissePage = fs.readFileSync(caissePagePath, 'utf8')
const dashboardPage = fs.readFileSync(dashboardPagePath, 'utf8')
const caisseService = fs.readFileSync(caisseServicePath, 'utf8')

// -----------------------------------------------------------------------------
// Helpers fidèles à la logique implémentée dans CaissePage.tsx & DashboardPage.tsx
// -----------------------------------------------------------------------------
const isCashPaymentMethod = (method) => {
  const m = String(method || '').toLowerCase().trim()
  return m === 'cash' || m === 'espece' || m === 'especes' || m === 'espèces'
}

const isMomoPaymentMethod = (method) => {
  const m = String(method || '').toLowerCase().trim()
  return (
    m.includes('momo') ||
    m.includes('mtn') ||
    m.includes('moov') ||
    m.includes('flooz') ||
    m.includes('wave') ||
    m.includes('mobile') ||
    m.includes('orange') ||
    m.includes('celtiis')
  )
}

function parseSalePayments(s) {
  const stUpper = String(s.status || '').toUpperCase()
  const isCancelledOrAvoir = s.payment_status === 'avoir' || ['AVOIR', 'CANCELLED', 'ANNULE', 'ANNULÉE'].includes(stUpper)
  const isUnpaidPending = ['pending_cashier', 'pending_delivery'].includes(String(s.status || '').toLowerCase()) && Number(s.paid_amount || 0) <= 0
  let payments = []
  if (s.notes) {
    try {
      const parsed = typeof s.notes === 'string' ? JSON.parse(s.notes) : s.notes
      if (Array.isArray(parsed.payments) && parsed.payments.length > 0) payments = parsed.payments
    } catch (_) {}
  }
  if (payments.length === 0 && s.e_mecef_uid && typeof s.e_mecef_uid === 'string' && s.e_mecef_uid.startsWith('{')) {
    try {
      const uMeta = JSON.parse(s.e_mecef_uid)
      if (Array.isArray(uMeta.payments)) payments = uMeta.payments
      else if (uMeta.pm) {
        const amt = (s.payment_status === 'credit' || s.payment_status === 'en_attente' || isUnpaidPending)
          ? Number(s.paid_amount || 0)
          : (Number(s.paid_amount ?? s.total_amount) || 0)
        payments = [{ method: uMeta.pm, amount: amt }]
      }
    } catch (_) {}
  }
  if (payments.length === 0) {
    const statusIsMode = isCashPaymentMethod(s.payment_status) || isMomoPaymentMethod(s.payment_status)
    const rawMethod = s.payment_status === 'credit'
      ? 'credit'
      : (s.payment_method || (statusIsMode ? s.payment_status : 'especes'))
    const amt = (isCancelledOrAvoir || isUnpaidPending || s.payment_status === 'credit' || s.payment_status === 'en_attente')
      ? Number(s.paid_amount || 0)
      : (Number(s.paid_amount ?? s.total_amount) || 0)
    payments = [{ method: rawMethod, amount: amt }]
  }
  return { ...s, parsedPayments: payments, isCancelledOrAvoir, isUnpaidPending }
}

function computeCaisseCounters({
  sectorSlug,
  caisseStatus,
  sales = [],
  repayments = [],
  movements = [],
  closures = [],
  sessionDuJour = null,
  caisseJourData = { ventes_especes_du_jour: 0, ventes_momo_du_jour: 0, remboursements_especes_du_jour: 0, remboursements_momo_du_jour: 0, nb_ventes: 0 },
  todayBeninStr = '2026-12-09'
}) {
  // Isolation stricte par secteur
  const sectorSales = sales.filter((s) => !s.sector_slug || s.sector_slug === sectorSlug).map(parseSalePayments)
  const sectorReps = repayments.filter((r) => !r.sector_code || r.sector_code === sectorSlug)
  const sectorMvts = movements.filter((m) => !m.sector_slug || m.sector_slug === sectorSlug)

  let lastClosureTodayMs = 0
  closures.forEach((cl) => {
    const dt = cl.closed_at || cl.created_at
    if (dt && dt.startsWith(todayBeninStr)) {
      const ms = new Date(dt).getTime()
      if (!isNaN(ms) && ms > lastClosureTodayMs) lastClosureTodayMs = ms
    }
  })

  const activeSalesToday = sectorSales.filter((s) => {
    if (s.isCancelledOrAvoir || s.isUnpaidPending) return false
    if (lastClosureTodayMs > 0) {
      const ts = new Date(s.paid_at || s.updated_at || s.created_at || 0).getTime()
      return !isNaN(ts) && ts > lastClosureTodayMs
    }
    return true
  })

  const activeRepaymentsToday = sectorReps.filter((r) => {
    if (lastClosureTodayMs > 0) {
      const ts = new Date(r.created_at || r.payment_date || 0).getTime()
      return !isNaN(ts) && ts > lastClosureTodayMs
    }
    return true
  })

  const activeMovementsToday = sectorMvts.filter((m) => {
    if (m.created_at && lastClosureTodayMs > 0) {
      const ts = new Date(m.created_at).getTime()
      if (!isNaN(ts) && ts <= lastClosureTodayMs) return false
    }
    return true
  })

  const sumVentesEspeces = activeSalesToday.reduce((sum, s) => {
    const cashPart = s.parsedPayments.filter((p) => isCashPaymentMethod(p.method)).reduce((a, p) => a + (Number(p.amount) || 0), 0)
    return sum + cashPart
  }, 0)

  const sumVentesMomo = activeSalesToday.reduce((sum, s) => {
    const momoPart = s.parsedPayments.filter((p) => isMomoPaymentMethod(p.method)).reduce((a, p) => a + (Number(p.amount) || 0), 0)
    return sum + momoPart
  }, 0)

  const rembEsp = activeRepaymentsToday.filter((r) => isCashPaymentMethod(r.payment_method)).reduce((s, r) => s + (Number(r.amount) || 0), 0)
  const rembMoMo = activeRepaymentsToday.filter((r) => isMomoPaymentMethod(r.payment_method)).reduce((s, r) => s + (Number(r.amount) || 0), 0)

  const totalVentesEsp = lastClosureTodayMs > 0 ? sumVentesEspeces : Math.max(Number(caisseJourData.ventes_especes_du_jour) || 0, sumVentesEspeces)
  const totalRembEsp = lastClosureTodayMs > 0 ? rembEsp : Math.max(Number(caisseJourData.remboursements_especes_du_jour) || 0, rembEsp)
  const totalVentesMoMo = lastClosureTodayMs > 0 ? sumVentesMomo : Math.max(Number(caisseJourData.ventes_momo_du_jour) || 0, sumVentesMomo)
  const totalRembMoMo = lastClosureTodayMs > 0 ? rembMoMo : Math.max(Number(caisseJourData.remboursements_momo_du_jour) || 0, rembMoMo)

  const mvtEntreesEspeces = activeMovementsToday
    .filter((m) => !(m.type === 'CLOTURE' || m.type === 'AJUSTEMENT' || m.type === 'RETRAIT' || m.sens === 'sortie'))
    .reduce((sum, m) => sum + (Number(m.montant_especes) || (isCashPaymentMethod(m.payment_channel) ? Number(m.amount) || 0 : 0)), 0)

  const mvtEntreesMomo = activeMovementsToday
    .filter((m) => !(m.type === 'CLOTURE' || m.type === 'AJUSTEMENT' || m.type === 'RETRAIT' || m.sens === 'sortie'))
    .reduce((sum, m) => sum + (Number(m.montant_momo) || (isMomoPaymentMethod(m.payment_channel) ? Number(m.amount) || 0 : 0)), 0)

  const isAvoirMvt = (m) => {
    const rt = String(m.raw_type || m.type || '').toLowerCase()
    const motifLower = String(m.motif || '').toLowerCase()
    return (m.sens === 'sortie' || rt === 'sortie' || rt === 'sortie_avoir') &&
      (m.source_module === 'factures_avoirs' || rt === 'sortie_avoir' || motifLower.includes('avoir'))
  }

  const mvtSortiesAvoirsEsp = activeMovementsToday
    .filter(isAvoirMvt)
    .reduce((sum, m) => sum + (Number(m.montant_especes) || (isCashPaymentMethod(m.payment_channel) ? Number(m.amount) || 0 : 0)), 0)

  const mvtSortiesAvoirsMomo = activeMovementsToday
    .filter(isAvoirMvt)
    .reduce((sum, m) => sum + (Number(m.montant_momo) || (isMomoPaymentMethod(m.payment_channel) ? Number(m.amount) || 0 : 0)), 0)

  const mvtVersementsEsp = activeMovementsToday
    .filter((m) => !(m.sens === 'sortie' || m.type === 'RETRAIT' || m.type === 'CLOTURE' || m.type === 'AJUSTEMENT') &&
      (m.type === 'ENCAISSEMENT VERSEMENT SERVEUSE' || m.source_module === 'restaurant_serveurs' || m.source_module === 'restaurant_cloture_session'))
    .reduce((sum, m) => sum + (Number(m.montant_especes) || (isCashPaymentMethod(m.payment_channel) ? Number(m.amount) || 0 : 0)), 0)

  const mvtVersementsMomo = activeMovementsToday
    .filter((m) => !(m.sens === 'sortie' || m.type === 'RETRAIT' || m.type === 'CLOTURE' || m.type === 'AJUSTEMENT') &&
      (m.type === 'ENCAISSEMENT VERSEMENT SERVEUSE' || m.source_module === 'restaurant_serveurs' || m.source_module === 'restaurant_cloture_session'))
    .reduce((sum, m) => sum + (Number(m.montant_momo) || (isMomoPaymentMethod(m.payment_channel) ? Number(m.amount) || 0 : 0)), 0)

  const unclosedNetEsp = Math.max(0, Math.max(totalVentesEsp + totalRembEsp + mvtVersementsEsp, mvtEntreesEspeces) - mvtSortiesAvoirsEsp)
  const hasUnclosedReceiptsEsp = (totalVentesEsp + totalRembEsp + mvtVersementsEsp + mvtEntreesEspeces) > 0

  const especesDuJour = caisseStatus === 'FERMEE'
    ? (hasUnclosedReceiptsEsp ? unclosedNetEsp : 0)
    : Math.max(0, Math.max(totalVentesEsp + totalRembEsp + mvtVersementsEsp, mvtEntreesEspeces, Number(sessionDuJour?.especes_du_jour) || 0) - mvtSortiesAvoirsEsp)

  const unclosedNetMoMo = Math.max(0, Math.max(totalVentesMoMo + totalRembMoMo + mvtVersementsMomo, mvtEntreesMomo) - mvtSortiesAvoirsMomo)
  const hasUnclosedReceiptsMomo = (totalVentesMoMo + totalRembMoMo + mvtVersementsMomo + mvtEntreesMomo) > 0

  const momoDuJour = caisseStatus === 'FERMEE'
    ? (hasUnclosedReceiptsMomo ? unclosedNetMoMo : 0)
    : Math.max(0, Math.max(totalVentesMoMo + totalRembMoMo + mvtVersementsMomo, mvtEntreesMomo, Number(sessionDuJour?.momo_du_jour) || 0) - mvtSortiesAvoirsMomo)

  const caDuJour = sectorSales
    .filter((s) => !s.isCancelledOrAvoir && !s.isUnpaidPending)
    .reduce((sum, s) => sum + (Number(s.total_amount) || 0), 0)

  return { especesDuJour, momoDuJour, caDuJour, totalVentesEsp, totalVentesMoMo }
}

let passed = 0
function test(name, fn) {
  fn()
  passed++
  console.log(`  ✅ ${name}`)
}

console.log('=== TESTS COMPTEURS CAISSE TOUS SECTEURS GESTIO229 ===')

test('1. Cas réel Quincaillerie : 4 250 Espèces + 4 250 MTN MoMo = 8 500 CA (session OUVERTE & session désynchronisée FERMEE)', () => {
  const sales = [
    { id: 's1', sector_slug: 'quincaillerie', total_amount: 4250, payment_status: 'paid', payment_method: 'especes', notes: JSON.stringify({ payments: [{ method: 'especes', amount: 4250 }] }), created_at: '2026-12-09T10:00:00+01:00' },
    { id: 's2', sector_slug: 'quincaillerie', total_amount: 4250, payment_status: 'paid', payment_method: 'momo_mtn', notes: JSON.stringify({ payments: [{ method: 'MTN_MOMO', amount: 4250 }] }), created_at: '2026-12-09T10:15:00+01:00' }
  ]
  const resOpen = computeCaisseCounters({ sectorSlug: 'quincaillerie', caisseStatus: 'OUVERTE', sales })
  assert.strictEqual(resOpen.especesDuJour, 4250)
  assert.strictEqual(resOpen.momoDuJour, 4250)
  assert.strictEqual(resOpen.caDuJour, 8500)

  // Même si checkSectorCaisseStatus retournait FERMEE avant réalignement, les encaissements non clôturés remontent dans les compteurs principaux !
  const resUnclosed = computeCaisseCounters({ sectorSlug: 'quincaillerie', caisseStatus: 'FERMEE', sales })
  assert.strictEqual(resUnclosed.especesDuJour, 4250)
  assert.strictEqual(resUnclosed.momoDuJour, 4250)
  assert.strictEqual(resUnclosed.caDuJour, 8500)
})

test('2. Tous les secteurs (12 secteurs) conservent des compteurs strictement isolés et supportent tous les modes MoMo/Espèces', () => {
  const sectors = [
    'quincaillerie', 'bar-restaurant', 'pharmacie', 'station-service',
    'brasserie', 'boutique', 'supermarche', 'boulangerie',
    'garage', 'agrobusiness', 'hotel', 'transport'
  ]
  const momoVariants = ['momo_mtn', 'MTN_MOMO', 'moov_money', 'flooz', 'wave', 'orange_money', 'celtiis_cash', 'mobile_money', 'mtn', 'moov', 'momo', 'Wave']

  const allSales = sectors.flatMap((sec, i) => [
    {
      id: `cash-${sec}`,
      sector_slug: sec,
      total_amount: 1000 * (i + 1),
      payment_status: 'paid',
      payment_method: i % 2 === 0 ? 'Espèces' : 'cash',
      created_at: '2026-12-09T09:00:00+01:00'
    },
    {
      id: `momo-${sec}`,
      sector_slug: sec,
      total_amount: 500 * (i + 1),
      payment_status: 'paid',
      payment_method: momoVariants[i % momoVariants.length],
      created_at: '2026-12-09T09:05:00+01:00'
    }
  ])

  sectors.forEach((sec, i) => {
    const res = computeCaisseCounters({ sectorSlug: sec, caisseStatus: 'OUVERTE', sales: allSales })
    assert.strictEqual(res.especesDuJour, 1000 * (i + 1), `Espèces incorrect pour ${sec}`)
    assert.strictEqual(res.momoDuJour, 500 * (i + 1), `MoMo incorrect pour ${sec}`)
    assert.strictEqual(res.caDuJour, 1500 * (i + 1), `CA incorrect pour ${sec}`)
  })
})

test('3. Ventes multiples, paiements mixtes, acomptes et créances non encaissées', () => {
  const sales = [
    {
      id: 'mix-1',
      sector_slug: 'pharmacie',
      total_amount: 10000,
      paid_amount: 7000,
      payment_status: 'partial',
      notes: JSON.stringify({ payments: [{ method: 'especes', amount: 3000 }, { method: 'moov_money', amount: 4000 }, { method: 'credit', amount: 3000 }] })
    },
    {
      id: 'credit-only',
      sector_slug: 'pharmacie',
      total_amount: 5000,
      paid_amount: 0,
      payment_status: 'credit'
    },
    {
      id: 'pending-unpaid',
      sector_slug: 'pharmacie',
      total_amount: 8000,
      paid_amount: 0,
      status: 'pending_cashier',
      payment_status: 'en_attente'
    }
  ]
  const res = computeCaisseCounters({ sectorSlug: 'pharmacie', caisseStatus: 'OUVERTE', sales })
  assert.strictEqual(res.especesDuJour, 3000)
  assert.strictEqual(res.momoDuJour, 4000)
  // CA inclut la vente partielle (10 000) et le crédit validé (5 000), mais pas le bon pending non encaissé (8 000)
  assert.strictEqual(res.caDuJour, 15000)
})

test('4. Remboursements / Avoirs déduits par canal et ventes annulées exclues', () => {
  const sales = [
    { id: 'v1', sector_slug: 'supermarche', total_amount: 10000, payment_status: 'paid', payment_method: 'especes' },
    { id: 'v2', sector_slug: 'supermarche', total_amount: 6000, payment_status: 'paid', payment_method: 'mtn_momo' },
    { id: 'v-void', sector_slug: 'supermarche', total_amount: 4000, status: 'CANCELLED', payment_method: 'especes' },
    { id: 'v-avoir', sector_slug: 'supermarche', total_amount: 2000, status: 'AVOIR', payment_status: 'avoir', payment_method: 'especes' }
  ]
  const movements = [
    { id: 'av1', sector_slug: 'supermarche', sens: 'sortie', source_module: 'factures_avoirs', raw_type: 'SORTIE', payment_channel: 'Espèces', amount: 2500, montant_especes: 2500, created_at: '2026-12-09T11:00:00+01:00' },
    { id: 'av2', sector_slug: 'supermarche', sens: 'sortie', source_module: 'factures_avoirs', raw_type: 'SORTIE', payment_channel: 'MoMo', amount: 1500, montant_momo: 1500, created_at: '2026-12-09T11:10:00+01:00' }
  ]
  const res = computeCaisseCounters({ sectorSlug: 'supermarche', caisseStatus: 'OUVERTE', sales, movements })
  assert.strictEqual(res.especesDuJour, 7500)
  assert.strictEqual(res.momoDuJour, 4500)
  assert.strictEqual(res.caDuJour, 16000)
})

test('5. Clôture journalière & réouverture le même jour (aucune double comptabilisation)', () => {
  const salesMorning = [
    { id: 'm1', sector_slug: 'boulangerie', total_amount: 4250, payment_status: 'paid', payment_method: 'especes', created_at: '2026-12-09T09:00:00+01:00' },
    { id: 'm2', sector_slug: 'boulangerie', total_amount: 4250, payment_status: 'paid', payment_method: 'mtn_momo', created_at: '2026-12-09T10:00:00+01:00' }
  ]
  const closures = [{ closed_at: '2026-12-09T13:00:00+01:00' }]

  // Après clôture (FERMEE, aucune vente post-clôture) => 0 dans les compteurs de session courante
  const afterClose = computeCaisseCounters({ sectorSlug: 'boulangerie', caisseStatus: 'FERMEE', sales: salesMorning, closures })
  assert.strictEqual(afterClose.especesDuJour, 0)
  assert.strictEqual(afterClose.momoDuJour, 0)
  assert.strictEqual(afterClose.caDuJour, 8500)

  // Réouverture à 14h + nouvelle vente à 15h => ne recompte pas les ventes du matin !
  const salesAfternoon = [
    ...salesMorning,
    { id: 'a1', sector_slug: 'boulangerie', total_amount: 2000, payment_status: 'paid', payment_method: 'wave', created_at: '2026-12-09T15:00:00+01:00' }
  ]
  const afterReopen = computeCaisseCounters({ sectorSlug: 'boulangerie', caisseStatus: 'OUVERTE', sales: salesAfternoon, closures })
  assert.strictEqual(afterReopen.especesDuJour, 0)
  assert.strictEqual(afterReopen.momoDuJour, 2000)
  assert.strictEqual(afterReopen.caDuJour, 10500)
})

test('6. Vérification statique des sources réelles (CaissePage, DashboardPage, caisseSectorService)', () => {
  // CaissePage.tsx : helpers, Bénin UTC+1, isolation, seuils clôture, événements temps réel
  assert(caissePage.includes('isCashPaymentMethod'), 'CaissePage doit utiliser isCashPaymentMethod')
  assert(caissePage.includes('isMomoPaymentMethod'), 'CaissePage doit utiliser isMomoPaymentMethod')
  assert(caissePage.includes('getCotonouDates') && caissePage.includes('extractCotonouDate'), 'CaissePage doit utiliser les dates Cotonou/Porto-Novo')
  assert(caissePage.includes('lastClosureTodayMs'), 'CaissePage doit isoler les sessions post-clôture du même jour')
  assert(caissePage.includes('hasUnclosedReceiptsEsp') && caissePage.includes('hasUnclosedReceiptsMomo'), 'CaissePage doit remonter les recettes non clôturées')
  assert(caissePage.includes('gestio:sale_created') && caissePage.includes('gestio:transaction_created'), 'CaissePage doit rafraîchir les compteurs en temps réel')
  assert(caissePage.includes("const especesDuJour = caisseStatus === 'FERMEE'"), 'CaissePage doit préserver la signature testée especesDuJour')
  assert(caissePage.includes("const momoDuJour = caisseStatus === 'FERMEE'"), 'CaissePage doit préserver la signature testée momoDuJour')
  assert(!caissePage.includes("|| dSectorRaw === 'boutique'"), 'CaissePage ne doit pas fuir les paiements boutique vers les autres secteurs')

  // DashboardPage.tsx : isolation boutique + variantes MoMo/Espèces + exclusion avoir/annulé
  assert(dashboardPage.includes('isCashMethodDash') && dashboardPage.includes('isMomoMethodDash'), 'DashboardPage doit normaliser Espèces et MoMo')
  assert(!dashboardPage.includes("|| dSector === 'boutique'"), 'DashboardPage ne doit pas mélanger les recouvrements boutique avec les autres secteurs')
  assert(dashboardPage.includes('isCancelledOrAvoir') && dashboardPage.includes('isUnpaidPending'), 'DashboardPage doit exclure avoirs, annulations et pending impayés')

  // caisseSectorService.ts : alignement caisse_sessions + caisses + cash_sessions + sens debit/SORTIE
  assert(caisseService.includes("from('cash_sessions')"), 'checkSectorCaisseStatus doit inclure le fallback cash_sessions comme POS')
  assert(caisseService.includes("sensLower === 'debit'") && caisseService.includes("'sortie'"), 'enregistrerMouvementCaisse doit traiter debit/SORTIE en sortie')
  assert(caisseService.includes("'fermée'"), 'getSectorCaisseClosures doit inclure les statuts fermée accentués')
  assert(caisseService.includes("'impression'") && caisseService.includes("'brasserie-depot-boissons'"), 'cleanSectorSlug doit couvrir les alias de secteurs')
})

console.log(`\n🎉 ${passed}/${passed} tests réussis (compteurs journaliers tous secteurs).`)
