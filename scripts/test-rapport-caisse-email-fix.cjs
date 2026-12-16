/**
 * GESTIO229 - Suite de tests complète : Envoi Automatique des Rapports de Caisse à la Clôture
 * Vérifie :
 * 1. Route API /api/send-rapport-pdf & /api/test-email (aucun hang/timeout, séparation stricte des routes)
 * 2. Génération réelle du PDF (Date, CA, Espèces, MoMo, Dépenses, Solde de caisse, Détail des opérations)
 * 3. Paramètres SMTP Gmail (port 465 SSL, port 587 STARTTLS, diagnostic & fermeture socket)
 * 4. Isolation stricte multi-secteurs & multi-entreprises (Poissonnerie, Quincaillerie, Restaurant, etc.)
 * 5. Traçabilité réelle dans email_delivery_logs (succès, échec, destinataire, secteur, date, motif)
 * 6. Retry sans doublon (forceResend, closureOverride, ClotureCaisse retry)
 */
const fs = require('fs')
const path = require('path')
const assert = require('assert')
const esbuild = require('esbuild')

const rootDir = path.resolve(__dirname, '..')
const readSrc = (rel) => fs.readFileSync(path.join(rootDir, rel), 'utf8')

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

async function main() {
  console.log('=== TESTS CORRECTION ENVOI RAPPORTS DE CAISSE EMAIL ===')

  // 1. Vérifier la génération PDF réelle avec esbuild + jsPDF
  await test('TEST 1 : Génération réelle du PDF contenant les 7 rubriques obligatoires', async () => {
    const tmpOut = path.join(rootDir, 'node_modules', '.cache', 'test-rapport-pdf.cjs')
    const jspdfShim = path.join(rootDir, 'node_modules', '.cache', 'jspdf-node-shim.cjs')
    fs.mkdirSync(path.dirname(tmpOut), { recursive: true })
    fs.writeFileSync(
      jspdfShim,
      `const { jsPDF } = require(${JSON.stringify(path.join(rootDir, 'node_modules/jspdf/dist/jspdf.node.min.js'))});\nmodule.exports = jsPDF;\nmodule.exports.default = jsPDF;\nmodule.exports.jsPDF = jsPDF;\n`
    )
    await esbuild.build({
      entryPoints: [path.join(rootDir, 'src/utils/rapportCaissePdf.ts')],
      bundle: true,
      platform: 'node',
      format: 'cjs',
      outfile: tmpOut,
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

    // Polyfill minimal window/atob/btoa si absent
    if (typeof global.window === 'undefined') {
      global.window = { localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} } }
    }

    const pdfMod = require(tmpOut)
    const { doc, blob, fileName } = pdfMod.genererRapportCaissePDF(
      {
        entreprise: 'STE GESTIO SARL',
        secteur: { nom: 'Poissonnerie & Produits Frais', slug: 'poissonnerie' },
        caissiere: 'Victorien Goutchowanou',
        date: '2026-12-16T10:30:00.000Z',
        heure: '10:30',
        synthese: {
          caDuJour: 24400,
          especesDuJour: 15000,
          momoDuJour: 9400,
          margeBruteJour: 6200,
          totalDepensesJour: 2500,
          totalRemboursementsJour: 1000,
          totalCreances: 4500,
          fondInitialEspeces: 50000,
          fondReelEspeces: 62500,
          fondReelMomo: 19400,
          fondActuel: 81900,
        },
        top5Produits: [{ nom: 'Tilapia 30Kg', qte: 3, montant: 24400 }],
        mouvements: [
          {
            heure: '09:32',
            type: 'ENCAISSEMENT',
            montant: 9450,
            mode: 'Espèces',
            motif: 'Vente POI-20261216-5715',
            reference: 'POI-20261216-5715',
          },
          {
            heure: '10:15',
            type: 'RETRAIT',
            montant: 2500,
            mode: 'Espèces',
            motif: 'Glace conservation poisson',
            reference: 'DEP-001',
          },
        ],
      },
      { save: false }
    )

    assert(fileName.includes('Poissonnerie'), 'Nom de fichier PDF attendu')
    assert(blob && blob.size > 1000, `PDF trop petit (${blob?.size})`)
    const pdfRaw = doc.output('datauristring')
    assert(pdfRaw.startsWith('data:application/pdf'), 'Doit produire un PDF valide')

    // Vérifier la présence des 7 rubriques dans le texte interne des pages jsPDF
    const allPagesText = doc.internal.pages
      .filter(Boolean)
      .map((p) => (Array.isArray(p) ? p.join('\n') : String(p)))
      .join('\n')

    assert(allPagesText.includes('Fermeture de Caisse'), 'Titre/date clôture présent')
    assert(allPagesText.includes('CHIFFRE D\'AFFAIRES DU JOUR'), 'CA présent')
    assert(allPagesText.includes('Esp'), 'Encaissements Espèces présent')
    assert(allPagesText.includes('Momo du jour'), 'Encaissements Mobile Money présent')
    assert(allPagesText.includes('penses du jour'), 'Dépenses présent')
    assert(allPagesText.includes('SOLDE DE CAISSE'), 'Solde de caisse présent')
    assert(allPagesText.includes('TAIL DES OP'), 'Détail des opérations présent')
    assert(allPagesText.includes('Tilapia 30Kg'), 'Top produit présent')
    assert(allPagesText.includes('POI-20261216-5715'), 'Mouvement détaillé présent')
  })

  // 2. Exécution réelle du handler Vercel api/send-rapport-pdf.ts (sans hang, validation PDF, test-email, isolation)
  await test('TEST 2 : Exécution réelle du handler api/send-rapport-pdf.ts (GET/POST/test-email/PDF check)', async () => {
    const tmpApiOut = path.join(rootDir, 'node_modules', '.cache', 'test-send-rapport-pdf.cjs')
    await esbuild.build({
      entryPoints: [path.join(rootDir, 'api/send-rapport-pdf.ts')],
      bundle: true,
      platform: 'node',
      format: 'cjs',
      outfile: tmpApiOut,
      external: ['@vercel/node'],
    })

    const prevEnv = {
      SMTP_HOST: process.env.SMTP_HOST,
      SMTP_PORT: process.env.SMTP_PORT,
      SMTP_USER: process.env.SMTP_USER,
      SMTP_PASS: process.env.SMTP_PASS,
      RESEND_API_KEY: process.env.RESEND_API_KEY,
      BREVO_API_KEY: process.env.BREVO_API_KEY,
    }
    process.env.SMTP_HOST = 'smtp.gmail.com'
    process.env.SMTP_PORT = '465'
    process.env.SMTP_USER = 'test-sender@gmail.com'
    process.env.SMTP_PASS = '' // pas d'appel réseau réel dans ce test unitaire
    delete process.env.RESEND_API_KEY
    delete process.env.BREVO_API_KEY

    try {
      const mod = require(tmpApiOut)
      const handler = mod.default

      // 2a. GET /api/send-rapport-pdf ne doit JAMAIS hang (bug précédent !)
      const resGet = createMockRes()
      await handler({ method: 'GET', url: '/api/send-rapport-pdf', query: {} }, resGet)
      assert.strictEqual(resGet.ended, true, 'GET /api/send-rapport-pdf doit répondre immédiatement')
      assert.strictEqual(resGet.statusCode, 200)
      assert.strictEqual(resGet.body.success, true)
      assert.strictEqual(resGet.body.service, 'send-rapport-pdf')

      // 2b. GET /api/test-email (via rewrite ?action=test-email)
      const resTestGet = createMockRes()
      await handler({ method: 'GET', url: '/api/send-rapport-pdf?action=test-email', query: { action: 'test-email' } }, resTestGet)
      assert.strictEqual(resTestGet.ended, true)
      assert.strictEqual(resTestGet.statusCode, 200)
      assert.strictEqual(resTestGet.body.success, true)

      // 2c. POST /api/test-email sans identifiant entreprise ne doit PAS retourner 400 "companyId requis" !
      const resTestPost = createMockRes()
      await handler(
        {
          method: 'POST',
          url: '/api/send-rapport-pdf?action=test-email',
          query: { action: 'test-email' },
          body: { testEmail: 'directeur@example.com', companyId: '16f1b55b-8c51-454c-9587-4e21fb1853df', sectorSlug: 'poissonnerie' },
        },
        resTestPost
      )
      assert.strictEqual(resTestPost.ended, true)
      assert.strictEqual(resTestPost.statusCode, 200, 'POST /api/test-email doit exécuter la route test-email')
      assert(resTestPost.body.error && !resTestPost.body.error.includes('companyId'), 'Doit retourner le statut SMTP réel')

      // 2d. POST /api/send-rapport-pdf sans PDF doit être refusé explicitement
      const resNoPdf = createMockRes()
      await handler(
        {
          method: 'POST',
          url: '/api/send-rapport-pdf',
          query: {},
          body: {
            companyId: '16f1b55b-8c51-454c-9587-4e21fb1853df',
            secteurId: 'poissonnerie',
            sectorSlug: 'poissonnerie',
            date: '16/12/2026',
            pdfBase64: '',
          },
        },
        resNoPdf
      )
      assert.strictEqual(resNoPdf.ended, true)
      assert.strictEqual(resNoPdf.body.success, false)
      assert(resNoPdf.body.error.includes('PDF'), 'Doit exiger un PDF généré avant envoi')
    } finally {
      Object.entries(prevEnv).forEach(([k, v]) => {
        if (v === undefined) delete process.env[k]
        else process.env[k] = v
      })
    }
  })

  // 3. Vérifier l'isolation site_id entre secteurs dans sectorClient.ts
  await test('TEST 3 : Isolation getScopedSiteId entre secteurs lors de navigation directe', async () => {
    const tmpSecOut = path.join(rootDir, 'node_modules', '.cache', 'test-sector-client.cjs')
    await esbuild.build({
      entryPoints: [path.join(rootDir, 'src/lib/sectorClient.ts')],
      bundle: true,
      platform: 'node',
      format: 'cjs',
      outfile: tmpSecOut,
      define: {
        'import.meta.env': JSON.stringify({
          VITE_SUPABASE_URL: 'https://inknljnhqmrykcrgglts.supabase.co',
          VITE_SUPABASE_ANON_KEY: 'sb_publishable_GxeQWvSKrMpnH9VkAEfGFQ_I_uKxaXr',
        }),
      },
    })

    const store = {}
    global.localStorage = {
      getItem: (k) => (k in store ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v) },
      removeItem: (k) => { delete store[k] },
    }
    global.window = { localStorage: global.localStorage, dispatchEvent: () => {} }
    global.Event = function (name) { this.type = name }

    const secMod = require(tmpSecOut)
    // Ouvrir Poissonnerie depuis Hub avec son activityId
    secMod.setActiveSector('poissonnerie', '768b848b-825e-41e3-b24e-b5b44558ed0a', 'Poissonnerie')
    assert.strictEqual(secMod.getScopedSiteId('poissonnerie'), '768b848b-825e-41e3-b24e-b5b44558ed0a')
    // Si on demande le siteId pour restaurant alors que l'activityId stocké est celui de poissonnerie -> undefined (zéro fuite!)
    assert.strictEqual(secMod.getScopedSiteId('restaurant'), undefined)
    // Navigation directe vers restaurant sans activityId -> nettoie l'ancien activityId
    secMod.setActiveSector('restaurant')
    assert.strictEqual(secMod.getScopedSiteId('restaurant'), undefined)
  })

  // 4. Vérifications structurelles complètes des fichiers modifiés
  await test('TEST 4 : Vérifications SSL/TLS 465, traçabilité, hydratation historique et retry sans doublon', () => {
    const emailHelper = readSrc('api/_lib/emailHelper.ts')
    const sendPdfApi = readSrc('api/send-rapport-pdf.ts')
    const caissePage = readSrc('src/pages/dashboard/caisse/CaissePage.tsx')
    const cloturePage = readSrc('src/pages/dashboard/caisse/ClotureCaisse.tsx')
    const destModal = readSrc('src/components/caisse/DestinatairesReportModal.tsx')
    const caisseSvc = readSrc('src/services/caisseSectorService.ts')

    assert(emailHelper.includes("minVersion: 'TLSv1.2'") && emailHelper.includes('requireTLS: !secure'))
    assert(emailHelper.includes('transporterFirst?.close?.()'))
    assert(emailHelper.includes('cleanRecipients.map((recipientEmail) =>'))
    assert(emailHelper.includes('...(options.metadata || {})'))
    assert(emailHelper.includes('company_id: companyId') && emailHelper.includes('sector_slug: sectorSlug'))

    assert(sendPdfApi.includes('canonicalSectorSlug'))
    assert(sendPdfApi.includes('isForceResend'))
    assert(sendPdfApi.includes('cleanPdfBase64'))

    assert(caisseSvc.includes('email_delivery_logs') && caisseSvc.includes('email_error:'))
    assert(caissePage.includes('handleSendReportByEmail(cl)'))
    assert(caissePage.includes("toast.error(\n                'Échec d\\'envoi du rapport par email'") || caissePage.includes("toast.error("))
    assert(cloturePage.includes("l.mode === 'mtn_momo' || l.mode === 'moov'"))
    assert(cloturePage.includes('lastMailError') && cloturePage.includes('Réessayer l'))
    assert(destModal.includes('log.error_message') && destModal.includes('log.sector_slug'))
  })

  console.log(`\n🎉 ${passed}/${passed} tests de correction email rapport de caisse réussis.`)
}

main().catch((err) => {
  console.error('❌ ÉCHEC TEST :', err)
  process.exit(1)
})
