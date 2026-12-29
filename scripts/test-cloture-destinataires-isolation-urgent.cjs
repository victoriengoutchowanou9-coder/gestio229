/**
 * GESTIO229 — Suite de Tests Obligatoires : Isolation Destinataires, Envoi Rapports & Renvoyer
 * Teste les 6 scénarios impératifs sur le vrai code compilé (esbuild) :
 *  1. Clôturer une caisse avec un destinataire actif -> PDF généré et reçu
 *  2. Clôturer une caisse sans destinataire -> clôture validée + message explicite
 *  3. Désactiver un destinataire -> ne reçoit plus les rapports (rejeté client & serveur)
 *  4. Clôture dans deux secteurs différents (POISSONNERIE vs BAR RESTAURANT, DÉPÔT SOBEBRA vs LOCATION) -> isolation totale
 *  5. Clôture sur deux sites différents + deux entreprises différentes -> zéro confusion
 *  6. Utiliser « Renvoyer » après correction d'adresse email -> retransmission du rapport initial sans nouvelle clôture ni modification de montants
 */
const fs = require('fs')
const path = require('path')
const assert = require('assert')
const esbuild = require('esbuild')

const rootDir = path.resolve(__dirname, '..')

let passed = 0
async function test(name, fn) {
  await fn()
  passed++
  console.log(`  ✅ ${name}`)
}

function createMockRes() {
  return {
    statusCode: 200,
    headers: {},
    body: null,
    ended: false,
    setHeader(k, v) {
      this.headers[k] = v
    },
    status(code) {
      this.statusCode = code
      return this
    },
    json(data) {
      this.body = data
      this.ended = true
      return this
    },
    end() {
      this.ended = true
      return this
    },
  }
}

function createInMemorySupabase() {
  const tables = {
    parametres_destinataires: [],
    email_delivery_logs: [],
    email_dispatch_queue: [],
    audit_logs: [],
    company_activities: [],
    clotures_caisse: [],
  }

  let idSeq = 1

  function makeBuilder(tableName) {
    const state = {
      op: 'select',
      filters: [],
      inFilters: [],
      containsFilters: [],
      orExpr: null,
      orderCol: null,
      orderAsc: true,
      limitCount: null,
      payload: null,
      singleMode: false,
    }

    const applyFilters = (rows) => {
      return rows.filter((row) => {
        for (const [k, v] of state.filters) {
          if (row[k] !== v) return false
        }
        for (const [k, vals] of state.inFilters) {
          if (!vals.includes(row[k])) return false
        }
        for (const [k, obj] of state.containsFilters) {
          const cur = row[k] || {}
          for (const [ck, cv] of Object.entries(obj)) {
            if (cur[ck] !== cv) return false
          }
        }
        return true
      })
    }

    const exec = async () => {
      const store = tables[tableName] || []
      if (state.op === 'insert') {
        const items = Array.isArray(state.payload) ? state.payload : [state.payload]
        const inserted = items.map((item) => ({
          id: item.id || `uuid-${idSeq++}`,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          ...item,
        }))
        store.push(...inserted)
        return {
          data: state.singleMode ? inserted[0] : inserted,
          error: null,
        }
      }
      if (state.op === 'update') {
        const matched = applyFilters(store)
        matched.forEach((row) => Object.assign(row, state.payload))
        return { data: matched, error: null }
      }
      if (state.op === 'delete') {
        const matched = applyFilters(store)
        const matchedIds = new Set(matched.map((r) => r.id))
        tables[tableName] = store.filter((r) => !matchedIds.has(r.id))
        return { data: matched, error: null }
      }

      // select
      let res = [...applyFilters(store)]
      if (state.orderCol) {
        res.sort((a, b) => {
          const av = a[state.orderCol] || ''
          const bv = b[state.orderCol] || ''
          return state.orderAsc ? String(av).localeCompare(String(bv)) : String(bv).localeCompare(String(av))
        })
      }
      if (typeof state.limitCount === 'number') {
        res = res.slice(0, state.limitCount)
      }
      if (state.singleMode) {
        return { data: res[0] || null, error: null }
      }
      return { data: res, error: null }
    }

    const builder = {
      select() { return builder },
      insert(payload) { state.op = 'insert'; state.payload = payload; return builder },
      update(payload) { state.op = 'update'; state.payload = payload; return builder },
      delete() { state.op = 'delete'; return builder },
      eq(k, v) { state.filters.push([k, v]); return builder },
      in(k, vals) { state.inFilters.push([k, vals]); return builder },
      contains(k, obj) { state.containsFilters.push([k, obj]); return builder },
      or(expr) { state.orExpr = expr; return builder },
      order(col, opts) { state.orderCol = col; state.orderAsc = opts?.ascending !== false; return builder },
      limit(n) { state.limitCount = n; return builder },
      single() { state.singleMode = true; return exec() },
      maybeSingle() { state.singleMode = true; return exec() },
      then(resolve, reject) { return exec().then(resolve, reject) },
    }
    return builder
  }

  return {
    tables,
    from: (tableName) => makeBuilder(tableName),
  }
}

async function main() {
  console.log('=== TESTS OBLIGATOIRES GESTIO229 — CLÔTURE, ISOLATION & RENVOI ===')

  const cacheDir = path.join(rootDir, 'node_modules', '.cache', 'urgent-caisse-tests')
  fs.mkdirSync(cacheDir, { recursive: true })

  // Mock localStorage / window
  const lsStore = {}
  global.localStorage = {
    getItem: (k) => (k in lsStore ? lsStore[k] : null),
    setItem: (k, v) => { lsStore[k] = String(v) },
    removeItem: (k) => { delete lsStore[k] },
    clear: () => { for (const k of Object.keys(lsStore)) delete lsStore[k] },
  }
  global.window = { localStorage: global.localStorage, dispatchEvent: () => {} }
  global.Event = function (n) { this.type = n }

  // 1. Build rapportCaissePdf
  const jspdfShim = path.join(cacheDir, 'jspdf-node-shim.cjs')
  fs.writeFileSync(
    jspdfShim,
    `const { jsPDF } = require(${JSON.stringify(path.join(rootDir, 'node_modules/jspdf/dist/jspdf.node.min.js'))});\nmodule.exports = jsPDF;\nmodule.exports.default = jsPDF;\nmodule.exports.jsPDF = jsPDF;\n`
  )
  const pdfBundle = path.join(cacheDir, 'rapportCaissePdf.cjs')
  await esbuild.build({
    entryPoints: [path.join(rootDir, 'src/utils/rapportCaissePdf.ts')],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    outfile: pdfBundle,
    alias: {
      jspdf: jspdfShim,
      'jspdf-autotable': path.join(rootDir, 'node_modules/jspdf-autotable/dist/jspdf.plugin.autotable.mjs'),
    },
    define: {
      'import.meta.env': JSON.stringify({
        VITE_SUPABASE_URL: 'https://inknljnhqmrykcrgglts.supabase.co',
        VITE_SUPABASE_ANON_KEY: 'sb_publishable_GxeQWvSKrMpnH9VkAEfGFQ_I_uKxaXr',
      }),
    },
  })
  const pdfMod = require(pdfBundle)

  // Générer un vrai PDF de clôture réutilisable
  function makeRealPdfBase64({ secteurNom, sectorSlug, ca = 125000, date = '2026-12-28T18:00:00.000Z' }) {
    const { doc, blob } = pdfMod.genererRapportCaissePDF(
      {
        entreprise: 'GESTIO 229 TEST SARL',
        secteur: { nom: secteurNom, slug: sectorSlug },
        caissiere: 'Aïcha',
        date,
        heure: '18:00',
        synthese: {
          caDuJour: ca,
          especesDuJour: ca,
          momoDuJour: 0,
          fondInitialEspeces: 25000,
          fondReelEspeces: 25000 + ca,
          fondReelMomo: 0,
          fondActuel: 25000 + ca,
        },
      },
      { save: false }
    )
    const dataUri = doc.output('datauristring')
    return { base64: dataUri.split(',')[1], size: blob.size, doc }
  }

  // 2. Build destinatairesReportService avec mock Supabase
  const mockSb = createInMemorySupabase()
  global.__TEST_MOCK_SB = mockSb
  const sbMockShim = path.join(cacheDir, 'supabase-mock-shim.cjs')
  fs.writeFileSync(
    sbMockShim,
    `module.exports.supabase = new Proxy({}, { get: (_, prop) => global.__TEST_MOCK_SB[prop] });\n`
  )
  const destBundle = path.join(cacheDir, 'destinatairesReportService.cjs')
  await esbuild.build({
    entryPoints: [path.join(rootDir, 'src/services/destinatairesReportService.ts')],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    outfile: destBundle,
    define: {
      'import.meta.env': JSON.stringify({
        VITE_SUPABASE_URL: 'https://inknljnhqmrykcrgglts.supabase.co',
        VITE_SUPABASE_ANON_KEY: 'sb_publishable_GxeQWvSKrMpnH9VkAEfGFQ_I_uKxaXr',
      }),
    },
    plugins: [
      {
        name: 'mock-supabase',
        setup(build) {
          build.onResolve({ filter: /^\.\.\/lib\/supabase$/ }, () => ({ path: sbMockShim }))
        },
      },
    ],
  })
  const destSvc = require(destBundle)

  // 3. Build api/send-rapport-pdf.ts avec mock emailHelper getSupabaseClient + nodemailer/Resend intercepté
  const sentDispatches = []
  const nodemailerShim = path.join(cacheDir, 'nodemailer-shim.cjs')
  fs.writeFileSync(
    nodemailerShim,
    `module.exports = {
      createTransport: () => ({
        sendMail: async (mail) => {
          global.__TEST_SENT_MAILS.push(mail);
          return { accepted: mail.to.split(',').map((s) => s.trim()), messageId: 'msg-' + Date.now() };
        },
        close: () => {},
      }),
    };`
  )
  const supabaseJsShim = path.join(cacheDir, 'supabase-js-shim.cjs')
  fs.writeFileSync(
    supabaseJsShim,
    `module.exports.createClient = () => global.__TEST_MOCK_SB;`
  )
  global.__TEST_MOCK_SB = mockSb
  global.__TEST_SENT_MAILS = sentDispatches

  const apiBundle = path.join(cacheDir, 'send-rapport-pdf.cjs')
  await esbuild.build({
    entryPoints: [path.join(rootDir, 'api/send-rapport-pdf.ts')],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    outfile: apiBundle,
    external: ['@vercel/node'],
    alias: {
      nodemailer: nodemailerShim,
      '@supabase/supabase-js': supabaseJsShim,
    },
  })
  const handler = require(apiBundle).default

  // Configurer un transport SMTP factice local (sans réseau externe)
  process.env.SMTP_HOST = 'smtp.test.local'
  process.env.SMTP_PORT = '465'
  process.env.SMTP_USER = 'noreply@gestio229.test'
  process.env.SMTP_PASS = 'test-app-pass'
  delete process.env.RESEND_API_KEY
  delete process.env.BREVO_API_KEY

  const COMP_1 = '11111111-1111-4111-8111-111111111111'
  const COMP_2 = '22222222-2222-4222-8222-222222222222'

  // ── TEST 1 : Clôturer une caisse avec un destinataire actif -> PDF reçu ──────
  await test('TEST 1 : Clôturer une caisse avec un destinataire actif -> PDF généré et transmis', async () => {
    sentDispatches.length = 0
    const scopePoi = { companyId: COMP_1, siteId: 'site-cotonou', sectorId: 'poissonnerie', sectorSlug: 'poissonnerie' }
    const addRes = await destSvc.ajouterDestinataireRapport(COMP_1, 'dir.poisson@gestio.bj', 'Dir Poissonnerie', true, scopePoi)
    assert.strictEqual(addRes.success, true)

    const actifs = await destSvc.getDestinatairesActifs(COMP_1, scopePoi, true)
    assert.deepStrictEqual(actifs.map((d) => d.email), ['dir.poisson@gestio.bj'])

    const pdf = makeRealPdfBase64({ secteurNom: 'POISSONNERIE', sectorSlug: 'poissonnerie', ca: 185000 })
    const res = createMockRes()
    await handler(
      {
        method: 'POST',
        url: '/api/send-rapport-pdf',
        query: {},
        body: {
          companyId: COMP_1,
          siteId: 'site-cotonou',
          secteurId: 'poissonnerie',
          sectorSlug: 'poissonnerie',
          clotureId: 'cloture-poi-1',
          date: '28/12/2026',
          pdfBase64: pdf.base64,
          emails: actifs.map((d) => d.email),
          metadata: { caDuJour: 185000, fondActuel: 210000, secteurNom: 'POISSONNERIE' },
        },
      },
      res
    )

    assert.strictEqual(res.body.success, true)
    assert.deepStrictEqual(res.body.recipients, ['dir.poisson@gestio.bj'])
    assert.strictEqual(sentDispatches.length, 1)
    assert.strictEqual(sentDispatches[0].to, 'dir.poisson@gestio.bj')
    assert.strictEqual(sentDispatches[0].attachments.length, 1)
    assert(sentDispatches[0].attachments[0].filename.endsWith('.pdf'))
    assert(Buffer.isBuffer(sentDispatches[0].attachments[0].content) && sentDispatches[0].attachments[0].content.length > 1000)
  })

  // ── TEST 2 : Clôturer une caisse sans destinataire -> clôture validée + message explicite ──
  await test('TEST 2 : Clôturer une caisse sans destinataire -> clôture validée, 0 envoi, message explicite', async () => {
    sentDispatches.length = 0
    const scopeEmpty = { companyId: COMP_1, siteId: 'site-cotonou', sectorId: 'boulangerie', sectorSlug: 'boulangerie' }
    const actifs = await destSvc.getDestinatairesActifs(COMP_1, scopeEmpty, true)
    assert.strictEqual(actifs.length, 0)

    const pdf = makeRealPdfBase64({ secteurNom: 'BOULANGERIE', sectorSlug: 'boulangerie', ca: 45000 })
    const res = createMockRes()
    await handler(
      {
        method: 'POST',
        url: '/api/send-rapport-pdf',
        query: {},
        body: {
          companyId: COMP_1,
          siteId: 'site-cotonou',
          secteurId: 'boulangerie',
          sectorSlug: 'boulangerie',
          clotureId: 'cloture-boul-1',
          date: '28/12/2026',
          pdfBase64: pdf.base64,
          metadata: { caDuJour: 45000, fondActuel: 70000, secteurNom: 'BOULANGERIE' },
        },
      },
      res
    )

    assert.strictEqual(res.body.success, false)
    assert(res.body.error.includes('Aucun destinataire actif configuré'))
    assert.strictEqual(sentDispatches.length, 0)
  })

  // ── TEST 3 : Désactiver un destinataire -> ne reçoit plus les rapports ─────
  await test('TEST 3 : Désactiver un destinataire -> exclu côté client ET bloqué côté serveur', async () => {
    sentDispatches.length = 0
    const scopePoi = { companyId: COMP_1, siteId: 'site-cotonou', sectorId: 'poissonnerie', sectorSlug: 'poissonnerie' }
    const list = await destSvc.getDestinatairesRapport(COMP_1, scopePoi, true)
    const target = list.find((d) => d.email === 'dir.poisson@gestio.bj')
    assert(target, 'Destinataire poissonnerie doit exister')

    const toggled = await destSvc.modifierDestinataireRapport(COMP_1, target.id, { actif: false }, scopePoi)
    assert.strictEqual(toggled, true)

    const actifsApres = await destSvc.getDestinatairesActifs(COMP_1, scopePoi, true)
    assert.strictEqual(actifsApres.length, 0, 'Un destinataire désactivé ne doit plus apparaître dans getDestinatairesActifs')

    // Même si un client obsolète tentait d'envoyer vers cette adresse, le serveur DOIT refuser
    const pdf = makeRealPdfBase64({ secteurNom: 'POISSONNERIE', sectorSlug: 'poissonnerie', ca: 90000 })
    const res = createMockRes()
    await handler(
      {
        method: 'POST',
        url: '/api/send-rapport-pdf',
        query: {},
        body: {
          companyId: COMP_1,
          siteId: 'site-cotonou',
          secteurId: 'poissonnerie',
          sectorSlug: 'poissonnerie',
          clotureId: 'cloture-poi-2',
          date: '28/12/2026',
          pdfBase64: pdf.base64,
          emails: ['dir.poisson@gestio.bj'],
          metadata: { caDuJour: 90000, fondActuel: 90000 },
        },
      },
      res
    )
    assert.strictEqual(res.body.success, false)
    assert.strictEqual(sentDispatches.length, 0)
  })

  // ── TEST 4 : Clôture dans deux secteurs différents (POISSONNERIE vs BAR RESTAURANT, DÉPÔT SOBEBRA vs LOCATION) ──
  await test('TEST 4 : Isolation stricte entre secteurs (POISSONNERIE vs BAR RESTAURANT, DÉPÔT SOBEBRA vs LOCATION)', async () => {
    sentDispatches.length = 0
    const scopePoi = { companyId: COMP_1, siteId: 'site-cotonou', sectorId: 'poissonnerie', sectorSlug: 'poissonnerie' }
    const scopeBar = { companyId: COMP_1, siteId: 'site-cotonou', sectorId: 'bar-restaurant', sectorSlug: 'bar-restaurant' }
    const scopeSob = { companyId: COMP_1, siteId: 'site-cotonou', sectorId: 'depot-sobebra', sectorSlug: 'depot-sobebra' }
    const scopeLoc = { companyId: COMP_1, siteId: 'site-cotonou', sectorId: 'location', sectorSlug: 'location' }

    await destSvc.ajouterDestinataireRapport(COMP_1, 'poisson.actif@gestio.bj', 'Poisson', true, scopePoi)
    await destSvc.ajouterDestinataireRapport(COMP_1, 'bar.resto@gestio.bj', 'Bar Resto', true, scopeBar)
    await destSvc.ajouterDestinataireRapport(COMP_1, 'depot.sobebra@gestio.bj', 'Dépôt Sobebra', true, scopeSob)
    await destSvc.ajouterDestinataireRapport(COMP_1, 'location.immo@gestio.bj', 'Location', true, scopeLoc)

    assert.deepStrictEqual((await destSvc.getDestinatairesActifs(COMP_1, scopePoi, true)).map((d) => d.email), ['poisson.actif@gestio.bj'])
    assert.deepStrictEqual((await destSvc.getDestinatairesActifs(COMP_1, scopeBar, true)).map((d) => d.email), ['bar.resto@gestio.bj'])
    assert.deepStrictEqual((await destSvc.getDestinatairesActifs(COMP_1, scopeSob, true)).map((d) => d.email), ['depot.sobebra@gestio.bj'])
    assert.deepStrictEqual((await destSvc.getDestinatairesActifs(COMP_1, scopeLoc, true)).map((d) => d.email), ['location.immo@gestio.bj'])

    // Envoi Bar Restaurant -> uniquement bar.resto@gestio.bj (si poisson.actif est injecté, il est rejeté)
    const pdfBar = makeRealPdfBase64({ secteurNom: 'BAR RESTAURANT', sectorSlug: 'restaurant', ca: 310000 })
    const resBar = createMockRes()
    await handler(
      {
        method: 'POST',
        url: '/api/send-rapport-pdf',
        query: {},
        body: {
          companyId: COMP_1,
          siteId: 'site-cotonou',
          secteurId: 'bar-restaurant',
          sectorSlug: 'bar-restaurant',
          clotureId: 'cloture-bar-1',
          date: '28/12/2026',
          pdfBase64: pdfBar.base64,
          emails: ['bar.resto@gestio.bj', 'poisson.actif@gestio.bj'],
          metadata: { caDuJour: 310000, fondActuel: 310000, secteurNom: 'BAR RESTAURANT' },
        },
      },
      resBar
    )
    assert.strictEqual(resBar.body.success, true)
    assert.deepStrictEqual(resBar.body.recipients, ['bar.resto@gestio.bj'])
    assert.strictEqual(sentDispatches[0].to, 'bar.resto@gestio.bj')

    // Envoi Location -> uniquement location.immo@gestio.bj (jamais depot.sobebra@gestio.bj)
    const pdfLoc = makeRealPdfBase64({ secteurNom: 'LOCATION', sectorSlug: 'immobilier', ca: 450000 })
    const resLoc = createMockRes()
    await handler(
      {
        method: 'POST',
        url: '/api/send-rapport-pdf',
        query: {},
        body: {
          companyId: COMP_1,
          siteId: 'site-cotonou',
          secteurId: 'location',
          sectorSlug: 'location',
          clotureId: 'cloture-loc-1',
          date: '28/12/2026',
          pdfBase64: pdfLoc.base64,
          metadata: { caDuJour: 450000, fondActuel: 450000, secteurNom: 'LOCATION' },
        },
      },
      resLoc
    )
    assert.strictEqual(resLoc.body.success, true)
    assert.deepStrictEqual(resLoc.body.recipients, ['location.immo@gestio.bj'])
    assert.strictEqual(sentDispatches[1].to, 'location.immo@gestio.bj')
  })

  // ── TEST 5 : Clôture sur deux sites différents + deux entreprises différentes ──
  await test('TEST 5 : Isolation multi-site (Cotonou vs Parakou vs default) et multi-entreprise', async () => {
    sentDispatches.length = 0
    const scopeParakou = { companyId: COMP_1, siteId: 'site-parakou', sectorId: 'poissonnerie', sectorSlug: 'poissonnerie' }
    const scopeDefault = { companyId: COMP_1, siteId: 'default', sectorId: 'poissonnerie', sectorSlug: 'poissonnerie' }
    const scopeComp2 = { companyId: COMP_2, siteId: 'site-cotonou', sectorId: 'poissonnerie', sectorSlug: 'poissonnerie' }

    await destSvc.ajouterDestinataireRapport(COMP_1, 'parakou.poisson@gestio.bj', 'Parakou', true, scopeParakou)
    await destSvc.ajouterDestinataireRapport(COMP_2, 'autre.ent@gestio.bj', 'Autre Ent', true, scopeComp2)

    assert.deepStrictEqual((await destSvc.getDestinatairesActifs(COMP_1, scopeParakou, true)).map((d) => d.email), ['parakou.poisson@gestio.bj'])
    assert.strictEqual((await destSvc.getDestinatairesActifs(COMP_1, scopeDefault, true)).length, 0, 'default ne doit jamais récupérer les destinataires de site-cotonou ou site-parakou')
    assert.deepStrictEqual((await destSvc.getDestinatairesActifs(COMP_2, scopeComp2, true)).map((d) => d.email), ['autre.ent@gestio.bj'])

    // Envoi Parakou -> ne reçoit pas Cotonou
    const pdfPk = makeRealPdfBase64({ secteurNom: 'POISSONNERIE PARAKOU', sectorSlug: 'poissonnerie', ca: 75000 })
    const resPk = createMockRes()
    await handler(
      {
        method: 'POST',
        url: '/api/send-rapport-pdf',
        query: {},
        body: {
          companyId: COMP_1,
          siteId: 'site-parakou',
          secteurId: 'poissonnerie',
          sectorSlug: 'poissonnerie',
          clotureId: 'cloture-pk-1',
          date: '28/12/2026',
          pdfBase64: pdfPk.base64,
          metadata: { caDuJour: 75000, fondActuel: 75000 },
        },
      },
      resPk
    )
    assert.strictEqual(resPk.body.success, true)
    assert.deepStrictEqual(resPk.body.recipients, ['parakou.poisson@gestio.bj'])
  })

  // ── TEST 6 : Bouton « Renvoyer » après correction d'adresse email ─────────
  await test('TEST 6 : « Renvoyer » après correction email retransmet le rapport initial sans nouvelle clôture', async () => {
    sentDispatches.length = 0
    const scopeQuinc = { companyId: COMP_1, siteId: 'site-cotonou', sectorId: 'quincaillerie', sectorSlug: 'quincaillerie' }

    // 1. Adresse erronée au moment de la clôture initiale
    const badAdd = await destSvc.ajouterDestinataireRapport(COMP_1, 'typo.quinc@gestio.bj', 'Gérant', true, scopeQuinc)
    assert.strictEqual(badAdd.success, true)

    const initialClosureId = 'cloture-quinc-initiale'
    const initialCa = 540000
    const initialPdf = makeRealPdfBase64({ secteurNom: 'QUINCAILLERIE', sectorSlug: 'quincaillerie', ca: initialCa, date: '2026-12-27T19:00:00.000Z' })

    // Sauvegarder le snapshot du rapport initial (comme le fait CaissePage.tsx)
    pdfMod.saveClosureReportSnapshot(COMP_1, 'quincaillerie', initialClosureId, {
      donneesPDF: {
        entreprise: 'GESTIO 229 TEST SARL',
        secteur: { nom: 'QUINCAILLERIE', slug: 'quincaillerie' },
        date: '2026-12-27T19:00:00.000Z',
        synthese: { caDuJour: initialCa, especesDuJour: initialCa, momoDuJour: 0, fondActuel: 565000 },
      },
      metadata: { caDuJour: initialCa, fondActuel: 565000, clotureId: initialClosureId },
    })

    // Envoi initial vers la mauvaise adresse
    const resInit = createMockRes()
    await handler(
      {
        method: 'POST',
        url: '/api/send-rapport-pdf',
        query: {},
        body: {
          companyId: COMP_1,
          siteId: 'site-cotonou',
          secteurId: 'quincaillerie',
          sectorSlug: 'quincaillerie',
          clotureId: initialClosureId,
          date: '27/12/2026',
          pdfBase64: initialPdf.base64,
          emails: ['typo.quinc@gestio.bj'],
          metadata: { caDuJour: initialCa, fondActuel: 565000 },
        },
      },
      resInit
    )
    assert.strictEqual(resInit.body.success, true)

    // 2. L'administrateur désactive/supprime la mauvaise adresse et ajoute l'adresse corrigée
    await destSvc.modifierDestinataireRapport(COMP_1, badAdd.destinataire.id, { actif: false }, scopeQuinc)
    await destSvc.ajouterDestinataireRapport(COMP_1, 'gerant.quinc@gestio.bj', 'Gérant Corrigé', true, scopeQuinc)

    // 3. Clic sur « Renvoyer » : récupère les destinataires actuellement actifs et le snapshot initial
    const actifsActuels = await destSvc.getDestinatairesActifs(COMP_1, scopeQuinc, true)
    assert.deepStrictEqual(actifsActuels.map((d) => d.email), ['gerant.quinc@gestio.bj'])

    const loadedSnap = pdfMod.loadClosureReportSnapshot(COMP_1, 'quincaillerie', initialClosureId)
    assert(loadedSnap && loadedSnap.donneesPDF.synthese.caDuJour === initialCa, 'Le snapshot initial doit être conservé intact')

    const resendPdf = pdfMod.genererRapportCaissePDF(loadedSnap.donneesPDF, { save: false })
    const resendBase64 = resendPdf.doc.output('datauristring').split(',')[1]

    const resResend = createMockRes()
    await handler(
      {
        method: 'POST',
        url: '/api/send-rapport-pdf',
        query: {},
        body: {
          companyId: COMP_1,
          siteId: 'site-cotonou',
          secteurId: 'quincaillerie',
          sectorSlug: 'quincaillerie',
          clotureId: initialClosureId,
          forceResend: true,
          date: '27/12/2026',
          pdfBase64: resendBase64,
          emails: actifsActuels.map((d) => d.email),
          metadata: loadedSnap.metadata,
        },
      },
      resResend
    )

    assert.strictEqual(resResend.body.success, true)
    assert.deepStrictEqual(resResend.body.recipients, ['gerant.quinc@gestio.bj'])
    assert.strictEqual(sentDispatches.length, 2)
    assert.strictEqual(sentDispatches[1].to, 'gerant.quinc@gestio.bj')
    // Aucune nouvelle clôture créée
    assert.strictEqual(mockSb.tables.clotures_caisse.length, 0)
    // Les deux tentatives sont journalisées dans email_delivery_logs pour le même clotureId
    const logsQuinc = mockSb.tables.email_delivery_logs.filter((l) => l.metadata?.clotureId === initialClosureId)
    assert.strictEqual(logsQuinc.length, 2)
    assert.strictEqual(logsQuinc[0].recipient_email, 'typo.quinc@gestio.bj')
    assert.strictEqual(logsQuinc[1].recipient_email, 'gerant.quinc@gestio.bj')
  })

  console.log(`\n🎉 ${passed}/${passed} tests obligatoires réussis.`)
}

main().catch((err) => {
  console.error('❌ ÉCHEC TEST :', err)
  process.exit(1)
})
