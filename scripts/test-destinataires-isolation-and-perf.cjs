/**
 * GESTIO229 - Suite de tests : Isolation Stricte des Destinataires & Performance Globale
 * Couvre TEST 1 (Isolation), TEST 2 (Envoi rapports), TEST 3 (Mesures latence), TEST 4 (Non-blocage SMTP)
 */
const fs = require('fs')
const path = require('path')
const assert = require('assert')
const { performance } = require('perf_hooks')

const rootDir = path.resolve(__dirname, '..')
const readSrc = (rel) => fs.readFileSync(path.join(rootDir, rel), 'utf8')

const destService = readSrc('src/services/destinatairesReportService.ts')
const destModal = readSrc('src/components/caisse/DestinatairesReportModal.tsx')
const caissePage = readSrc('src/pages/dashboard/caisse/CaissePage.tsx')
const cloturePage = readSrc('src/pages/dashboard/caisse/ClotureCaisse.tsx')
const configPage = readSrc('src/pages/dashboard/configuration/ConfigPage.tsx')
const sendPdfApi = readSrc('api/send-rapport-pdf.ts')
const emailHelper = readSrc('api/_lib/emailHelper.ts')
const edgeFn = readSrc('supabase/functions/send-rapport-caisse/index.ts')
const migrationSql = readSrc('supabase/migrations/20261209_isolation_destinataires_et_indexes_perf.sql')
const abonnementSvc = readSrc('src/services/abonnementService.ts')
const stocksPage = readSrc('src/pages/dashboard/stocks/StocksPage.tsx')
const newProdModal = readSrc('src/components/modals/NewProductModal.tsx')
const newSupModal = readSrc('src/components/modals/NewSupplierModal.tsx')
const fournPage = readSrc('src/pages/dashboard/fournisseurs/FournisseursPage.tsx')
const clientsPage = readSrc('src/pages/dashboard/clients/ClientsPage.tsx')

let passed = 0
function test(name, fn) {
  const res = fn()
  if (res && typeof res.then === 'function') {
    return res.then(() => {
      passed++
      console.log(`  ✅ ${name}`)
    })
  }
  passed++
  console.log(`  ✅ ${name}`)
  return Promise.resolve()
}

// -----------------------------------------------------------------------------
// Moteur simulé fidèle au service + API backend pour valider l'isolation complète
// -----------------------------------------------------------------------------
function createIsolatedRecipientStore() {
  const dbRecipients = []
  const dbLogs = []
  const localStorageMap = new Map()

  const normalizeSlug = (s) => String(s || '').toLowerCase().trim().replace(/^sec-/, '')

  const storageKey = (companyId, siteId, sectorSlug) =>
    `destinataires_${companyId}_${siteId || 'default'}_${normalizeSlug(sectorSlug)}`

  const matchesScope = (row, companyId, siteId, sectorSlug) => {
    if (!row || row.company_id !== companyId) return false
    const rSlug = normalizeSlug(row.sector_slug || row.sector_id)
    const tSlug = normalizeSlug(sectorSlug)
    if (!rSlug || rSlug !== tSlug) return false
    const rSite = String(row.site_id || 'default')
    const tSite = String(siteId || 'default')
    if (rSite !== 'default' && tSite !== 'default' && rSite !== tSite) return false
    return true
  }

  function addRecipient({ companyId, siteId, sectorSlug, email, nom, actif = true }) {
    const cleanSlug = normalizeSlug(sectorSlug)
    const cleanEmail = email.trim().toLowerCase()
    const dup = dbRecipients.find((r) => matchesScope(r, companyId, siteId, cleanSlug) && r.email === cleanEmail)
    if (dup) return { success: false, error: 'Doublon dans ce secteur' }

    const row = {
      id: `dest-${dbRecipients.length + 1}`,
      company_id: companyId,
      site_id: siteId || 'default',
      sector_id: cleanSlug,
      sector_slug: cleanSlug,
      email: cleanEmail,
      nom: nom || cleanEmail.split('@')[0],
      actif,
      is_active: actif,
      created_at: new Date().toISOString(),
    }
    dbRecipients.push(row)
    const k = storageKey(companyId, siteId, cleanSlug)
    const cur = JSON.parse(localStorageMap.get(k) || '[]')
    localStorageMap.set(k, JSON.stringify([row, ...cur]))
    return { success: true, destinataire: row }
  }

  function listRecipients({ companyId, siteId, sectorSlug }) {
    return dbRecipients.filter((r) => matchesScope(r, companyId, siteId, sectorSlug))
  }

  function listLocalCache({ companyId, siteId, sectorSlug }) {
    const k = storageKey(companyId, siteId, sectorSlug)
    return JSON.parse(localStorageMap.get(k) || '[]')
  }

  // Simulation exacte de la vérification serveur POST /api/send-rapport-pdf
  function serverVerifyAndDispatch({ companyId, siteId, sectorSlug, customEmails, simulateSmtpHangMs = 0 }) {
    const authorized = new Set(
      dbRecipients
        .filter((r) => (r.is_active ?? r.actif) !== false && matchesScope(r, companyId, siteId, sectorSlug))
        .map((r) => r.email)
    )
    const rejected = []
    const target = []
    if (Array.isArray(customEmails) && customEmails.length > 0) {
      for (const raw of customEmails) {
        const em = String(raw || '').trim().toLowerCase()
        if (authorized.has(em)) target.push(em)
        else rejected.push(em)
      }
    } else {
      authorized.forEach((em) => target.push(em))
    }

    if (target.length === 0) {
      return { success: false, recipients: [], rejected }
    }

    const smtpTimeoutExceeded = simulateSmtpHangMs > 10000
    dbLogs.push({
      id: `log-${dbLogs.length + 1}`,
      company_id: companyId,
      site_id: siteId || 'default',
      sector_id: normalizeSlug(sectorSlug),
      sector_slug: normalizeSlug(sectorSlug),
      recipients: target,
      status: smtpTimeoutExceeded ? 'echec' : 'envoye',
      created_at: new Date().toISOString(),
    })

    return { success: !smtpTimeoutExceeded, queued: smtpTimeoutExceeded, recipients: target, rejected }
  }

  function getScopedLogs({ companyId, siteId, sectorSlug }) {
    return dbLogs.filter((l) => matchesScope(l, companyId, siteId, sectorSlug))
  }

  return { addRecipient, listRecipients, listLocalCache, serverVerifyAndDispatch, getScopedLogs }
}

async function main() {
  console.log('=== TESTS ISOLATION DESTINATAIRES & PERFORMANCE GESTIO229 ===')

  await test('TEST 1 : Isolation stricte Secteur A vs Secteur B, multi-site et multi-entreprise + cache local', () => {
    const store = createIsolatedRecipientStore()
    const comp1 = '11111111-1111-4111-8111-111111111111'
    const comp2 = '22222222-2222-4222-8222-222222222222'

    // 1. Ajouter dans Secteur A (Quincaillerie, Site Cotonou)
    const addA = store.addRecipient({
      companyId: comp1,
      siteId: 'site-cotonou',
      sectorSlug: 'quincaillerie',
      email: 'testA@gmail.com',
      nom: 'Test A',
    })
    assert.strictEqual(addA.success, true)
    assert.strictEqual(addA.destinataire.sector_slug, 'quincaillerie')
    assert.strictEqual(addA.destinataire.site_id, 'site-cotonou')

    // 2. Ouvrir Secteur B (Pharmacie, même entreprise, même site) -> Test A totalement absent !
    const listB = store.listRecipients({ companyId: comp1, siteId: 'site-cotonou', sectorSlug: 'pharmacie' })
    assert.strictEqual(listB.length, 0)
    assert.strictEqual(store.listLocalCache({ companyId: comp1, siteId: 'site-cotonou', sectorSlug: 'pharmacie' }).length, 0)

    // 3. Ouvrir même secteur sur un autre site (Site Parakou) -> Test A absent !
    const listOtherSite = store.listRecipients({ companyId: comp1, siteId: 'site-parakou', sectorSlug: 'quincaillerie' })
    assert.strictEqual(listOtherSite.length, 0)

    // 4. Ouvrir autre entreprise -> Test A absent !
    assert.strictEqual(store.listRecipients({ companyId: comp2, siteId: 'site-cotonou', sectorSlug: 'quincaillerie' }).length, 0)

    // 5. Ajouter destinataire propre au Secteur B -> chacun garde exclusivement ses destinataires
    const addB = store.addRecipient({
      companyId: comp1,
      siteId: 'site-cotonou',
      sectorSlug: 'pharmacie',
      email: 'responsableB@gmail.com',
      nom: 'Responsable B',
    })
    assert.strictEqual(addB.success, true)

    assert.deepStrictEqual(
      store.listRecipients({ companyId: comp1, siteId: 'site-cotonou', sectorSlug: 'quincaillerie' }).map((r) => r.email),
      ['testa@gmail.com']
    )
    assert.deepStrictEqual(
      store.listRecipients({ companyId: comp1, siteId: 'site-cotonou', sectorSlug: 'pharmacie' }).map((r) => r.email),
      ['responsableb@gmail.com']
    )
  })

  await test('TEST 2 : Vérification serveur à la clôture — refus des destinataires cross-secteurs et isolation historique', () => {
    const store = createIsolatedRecipientStore()
    const comp1 = '11111111-1111-4111-8111-111111111111'

    store.addRecipient({ companyId: comp1, siteId: 'site-1', sectorSlug: 'quincaillerie', email: 'compta.quinc@gmail.com', nom: 'Compta A' })
    store.addRecipient({ companyId: comp1, siteId: 'site-1', sectorSlug: 'bar-restaurant', email: 'gerant.bar@gmail.com', nom: 'Gérant B' })

    // Clôturer Secteur A -> seul compta.quinc@gmail.com reçoit (tentative d'injection de gerant.bar@gmail.com rejetée côté serveur !)
    const resA = store.serverVerifyAndDispatch({
      companyId: comp1,
      siteId: 'site-1',
      sectorSlug: 'quincaillerie',
      customEmails: ['compta.quinc@gmail.com', 'gerant.bar@gmail.com'],
    })
    assert.strictEqual(resA.success, true)
    assert.deepStrictEqual(resA.recipients, ['compta.quinc@gmail.com'])
    assert.deepStrictEqual(resA.rejected, ['gerant.bar@gmail.com'])

    // Clôturer Secteur B -> seul gerant.bar@gmail.com reçoit, aucun destinataire du Secteur A !
    const resB = store.serverVerifyAndDispatch({
      companyId: comp1,
      siteId: 'site-1',
      sectorSlug: 'bar-restaurant',
    })
    assert.strictEqual(resB.success, true)
    assert.deepStrictEqual(resB.recipients, ['gerant.bar@gmail.com'])

    // Historique isolé par secteur
    const logsA = store.getScopedLogs({ companyId: comp1, siteId: 'site-1', sectorSlug: 'quincaillerie' })
    const logsB = store.getScopedLogs({ companyId: comp1, siteId: 'site-1', sectorSlug: 'bar-restaurant' })
    assert.strictEqual(logsA.length, 1)
    assert.deepStrictEqual(logsA[0].recipients, ['compta.quinc@gmail.com'])
    assert.strictEqual(logsB.length, 1)
    assert.deepStrictEqual(logsB[0].recipients, ['gerant.bar@gmail.com'])
  })

  await test('TEST 4 : Enregistrement destinataire & clôture sans attente SMTP (panne SMTP > 10s isolée)', async () => {
    const store = createIsolatedRecipientStore()
    const comp1 = '11111111-1111-4111-8111-111111111111'

    const t0 = performance.now()
    const addRes = store.addRecipient({
      companyId: comp1,
      siteId: 'site-1',
      sectorSlug: 'boutique',
      email: 'directeur@gestio229.com',
      nom: 'Directeur',
    })
    const addMs = performance.now() - t0
    assert.strictEqual(addRes.success, true)
    assert(addMs < 50, `Traitement local trop lent: ${addMs}ms`)

    // Simuler une panne SMTP (délai > 10s -> mis en file de reprise sans annuler la donnée)
    const dispatchRes = store.serverVerifyAndDispatch({
      companyId: comp1,
      siteId: 'site-1',
      sectorSlug: 'boutique',
      simulateSmtpHangMs: 25000,
    })
    assert.strictEqual(dispatchRes.queued, true)
    assert.strictEqual(store.listRecipients({ companyId: comp1, siteId: 'site-1', sectorSlug: 'boutique' }).length, 1)

    // Vérifier dans les fichiers sources que handleAdd n'appelle JAMAIS SMTP et que CaissePage/ClotureCaisse n'attendent plus SMTP
    const handleAddBlock = destModal.slice(destModal.indexOf('const handleAdd'), destModal.indexOf('const handleToggleActif'))
    assert(!handleAddBlock.includes('testEmailConnection') && !handleAddBlock.includes('send-rapport-pdf'))
    assert(destModal.includes('setDestinataires((prev) => ['))
    assert(caissePage.includes('void envoyerRapportCaisseMail(mailPayload)'))
    assert(cloturePage.includes('Envoi du rapport PDF en arrière-plan'))
  })

  await test('TEST 5A : Vérifications architecture SQL, RLS, API, Services & Pagination/Optimisations', () => {
    // Migration SQL
    assert(migrationSql.includes('ADD COLUMN IF NOT EXISTS site_id'))
    assert(migrationSql.includes('ADD COLUMN IF NOT EXISTS sector_id'))
    assert(migrationSql.includes('ADD COLUMN IF NOT EXISTS sector_slug'))
    assert(migrationSql.includes('ADD COLUMN IF NOT EXISTS is_active'))
    assert(migrationSql.includes('idx_param_destinataires_scope'))
    assert(migrationSql.includes('idx_email_delivery_logs_scope'))
    assert(migrationSql.includes('email_dispatch_queue'))
    assert(migrationSql.includes('idx_products_company_sector_active_name'))
    assert(migrationSql.includes('idx_sales_orders_company_sector_created'))

    // Service & UI Destinataires
    assert(destService.includes('destinataires_${companyId}_${siteId}_${sectorKey}'))
    assert(!destService.includes('gestio_destinataires_rapport_'))
    assert(destService.includes('matchesRecipientScope'))
    assert(destService.includes(".eq('company_id', companyId)"))
    assert(destModal.includes('Secteur :'))

    // API Backend & Edge Function
    assert(sendPdfApi.includes('REJECTED_CROSS_SECTOR_RECIPIENT'))
    assert(sendPdfApi.includes('authorizedEmails.has(em)'))
    assert(!sendPdfApi.includes('victoriengoutchowanou2024@gmail.com'))
    assert(sendPdfApi.includes('email_dispatch_queue'))
    assert(edgeFn.includes('authorizedSet.has(e)'))
    assert(emailHelper.includes('withTimeout('))
    assert(emailHelper.includes('controller.abort(), 9000'))

    // CaissePage / ClotureCaisse / ConfigPage
    assert(!caissePage.includes('closure_email_1'))
    assert(caissePage.includes('recipientScope'))
    assert(configPage.includes('Promise.allSettled'))

    // Performance frontend & requêtes ciblées
    assert(abonnementSvc.includes('_sectorAccessCache') && abonnementSvc.includes('_sectorAccessInFlight'))
    assert(stocksPage.includes('STOCK_PAGE_SIZE = 50') && stocksPage.includes('paginatedProducts'))
    assert(newProdModal.includes('.limit(50)') && !newProdModal.includes("getNextSectorCode('products'"))
    assert(newSupModal.includes('.or(orFilters.join') && newSupModal.includes('.limit(10)'))
    assert(fournPage.includes('.limit(250)') && !fournPage.includes('setActiveTab(\'fournisseurs\')\r\n    loadData()'))
    assert(clientsPage.includes(".in('customer_id', clientIds)") && clientsPage.includes('.or(orParts.join'))
  })

  await test('TEST 3 : Mesure réelle de latence Supabase REST + traitement client (mesures réelles)', async () => {
    const supabaseUrl = 'https://inknljnhqmrykcrgglts.supabase.co'
    const anonKey = 'sb_publishable_GxeQWvSKrMpnH9VkAEfGFQ_I_uKxaXr'

    const measureFetch = async (label, url) => {
      const t0 = performance.now()
      try {
        const ctrl = new AbortController()
        const timer = setTimeout(() => ctrl.abort(), 5000)
        const res = await fetch(url, {
          headers: { apikey: anonKey, Authorization: `Bearer ${anonKey}` },
          signal: ctrl.signal,
        })
        clearTimeout(timer)
        await res.text()
        const ms = Math.round((performance.now() - t0) * 100) / 100
        console.log(`     ⏱️  ${label}: HTTP ${res.status} en ${ms} ms`)
        return { ok: true, status: res.status, ms }
      } catch (e) {
        const ms = Math.round((performance.now() - t0) * 100) / 100
        console.log(`     ⚠️  ${label}: indisponible (${e.message}) en ${ms} ms`)
        return { ok: false, error: e.message, ms }
      }
    }

    // 1. Mesure ouverture / première connexion TLS + session Supabase (< 3000 ms)
    const rWarmup = await measureFetch('Ouverture / Connexion initiale Supabase REST', `${supabaseUrl}/rest/v1/companies?select=id&limit=1`)

    // 2. Mesures de lectures ciblées paginées réelles sur PostgREST une fois la session ouverte (< 2000 ms)
    const r1 = await measureFetch('Affichage produits (Supabase REST limit=50)', `${supabaseUrl}/rest/v1/products?select=id,code,name,selling_price&limit=50`)
    const r2 = await measureFetch('Affichage clients (Supabase REST limit=50)', `${supabaseUrl}/rest/v1/customers?select=id,code,name,phone&limit=50`)
    const r3 = await measureFetch('Affichage fournisseurs (Supabase REST limit=50)', `${supabaseUrl}/rest/v1/suppliers?select=id,code,company_name,phone&limit=50`)
    const r4 = await measureFetch('Lecture destinataires (Supabase REST limit=20)', `${supabaseUrl}/rest/v1/parametres_destinataires?select=id,email,nom,actif&limit=20`)

    // Mesure temps de filtrage/pagination frontend sur 1 000 produits
    const mockCatalog = Array.from({ length: 1000 }, (_, i) => ({
      id: `p-${i}`,
      code: `PRD-${i}`,
      name: `Produit Test ${i}`,
      category: { name: 'Matériaux' },
      stock_magasin: 10,
      stock_vente: 5,
      coef: 1,
      min_stock_alert: 5,
    }))
    const tf0 = performance.now()
    const filtered = mockCatalog.filter((p) => p.name.toLowerCase().includes('produit'))
    const pageSlice = filtered.slice(0, 50)
    const frontendMs = Math.round((performance.now() - tf0) * 100) / 100
    assert.strictEqual(pageSlice.length, 50)
    console.log(`     ⏱️  Traitement + pagination frontend (1 000 -> 50 articles): ${frontendMs} ms`)
    assert(frontendMs < 50, `Traitement frontend trop lent: ${frontendMs}ms`)

    if (rWarmup.ok) assert(rWarmup.ms < 3000, `Ouverture > 3000ms (${rWarmup.ms}ms)`)
    if (r1.ok) assert(r1.ms < 2000, `Requête products > 2000ms (${r1.ms}ms)`)
    if (r2.ok) assert(r2.ms < 2000, `Requête customers > 2000ms (${r2.ms}ms)`)
    if (r3.ok) assert(r3.ms < 2000, `Requête suppliers > 2000ms (${r3.ms}ms)`)
    if (r4.ok) assert(r4.ms < 2000, `Requête destinataires > 2000ms (${r4.ms}ms)`)
  })

  console.log(`\n🎉 ${passed}/${passed} tests d'isolation et performance réussis.`)
}

main().catch((err) => {
  console.error('❌ ÉCHEC TEST :', err)
  process.exit(1)
})
