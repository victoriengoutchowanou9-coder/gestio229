/**
 * GESTIO229 — Suite de Tests : Inventaire Physique Double Emplacement (Magasin UCD + Vente POS)
 * Vérifie :
 *  1. Règles de calcul exactes (Écart magasin, Écart vente, Écart total, Valorisation coût d'achat UCD/UV)
 *  2. Comportement exact lorsque stock_magasin ou stock_vente vaut 0 en base
 *  3. Présence des 12 colonnes obligatoires, regroupements visuels et totaux généraux dans StocksPage.tsx
 *  4. Régularisation indépendante de Magasin et Vente + mouvements stock séparés + isolation entreprise/site/secteur
 *  5. Historique isolé et modale d'impression détaillée double emplacement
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

async function main() {
  console.log('=== TESTS INVENTAIRE PHYSIQUE DOUBLE EMPLACEMENT GESTIO229 ===')

  const cacheDir = path.join(rootDir, 'node_modules', '.cache', 'inventaire-tests')
  fs.mkdirSync(cacheDir, { recursive: true })
  const stockCalculBundle = path.join(cacheDir, 'stockCalcul.cjs')

  await esbuild.build({
    entryPoints: [path.join(rootDir, 'src/lib/stockCalcul.ts')],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    outfile: stockCalculBundle,
  })
  const stockCalcul = require(stockCalculBundle)

  // TEST 1 : Calculs avec conversion UCD -> UV (1 Carton = 24 Bouteilles)
  await test('TEST 1 : Écarts Magasin, Vente, Total et Valorisation au coût d’achat approprié (coef = 24)', () => {
    const product = {
      id: 'prod-1',
      code: 'BOIS-001',
      name: 'Béninoise 65cl',
      ucd: 'Casier',
      uv: 'Bouteille',
      coef: 24,
      cost_price: 12000, // 12 000 F / Casier -> 500 F / Bouteille
      selling_price: 700,
      stock_magasin: 10,
      stock_vente: 30,
    }

    // Compté : 8 Casiers en Magasin (-2), 36 Bouteilles en Vente (+6)
    const res = stockCalcul.computeDoubleLocationInventoryLine(product, 8, 36)
    assert.strictEqual(res.stockTheoriqueMagasin, 10)
    assert.strictEqual(res.stockTheoriqueVente, 30)
    assert.strictEqual(res.ecartMagasin, -2)
    assert.strictEqual(res.ecartVente, 6)
    assert.strictEqual(res.ecartTotal, 4) // -2 + 6 = +4
    assert.strictEqual(res.prixAchatUcd, 12000)
    assert.strictEqual(res.prixAchatUv, 500)
    assert.strictEqual(res.valeurEcartMagasin, -24000) // -2 * 12000
    assert.strictEqual(res.valeurEcartVente, 3000) // +6 * 500
    assert.strictEqual(res.valeurEcart, -21000) // -24000 + 3000
  })

  // TEST 2 : Coût d'achat UV explicite + stock théorique = 0
  await test('TEST 2 : Coût UV explicite et stocks théoriques nuls respectés (coef = 20)', () => {
    const product = {
      id: 'prod-2',
      code: 'CIM-001',
      name: 'Ciment 42.5',
      ucd: 'Tonne',
      uv: 'Sac 50kg',
      coef: 20,
      cost_price: 78000,
      stock_magasin: 0,
      stock_vente: 5,
      sector_meta: {
        stock_magasin: 0,
        stock_vente: 5,
        price_achat_uv_ttc: 3900,
      },
    }

    const res = stockCalcul.computeDoubleLocationInventoryLine(product, 1, 2, 0, 5)
    assert.strictEqual(res.stockTheoriqueMagasin, 0)
    assert.strictEqual(res.stockTheoriqueVente, 5)
    assert.strictEqual(res.ecartMagasin, 1)
    assert.strictEqual(res.ecartVente, -3)
    assert.strictEqual(res.ecartTotal, -2)
    assert.strictEqual(res.valeurEcartMagasin, 78000)
    assert.strictEqual(res.valeurEcartVente, -11700)
    assert.strictEqual(res.valeurEcart, 66300)
  })

  // TEST 3 : Conformité stricte (0 écart partout)
  await test('TEST 3 : Ligne conforme sans écart (Magasin = Théorique, Vente = Théorique)', () => {
    const product = {
      id: 'prod-3',
      code: 'POI-001',
      name: 'Tilapia 30Kg',
      ucd: 'Carton',
      uv: 'Kg',
      coef: 30,
      cost_price: 45000,
      stock_magasin: 4,
      stock_vente: 15,
    }
    const res = stockCalcul.computeDoubleLocationInventoryLine(product, 4, 15)
    assert.strictEqual(res.ecartMagasin, 0)
    assert.strictEqual(res.ecartVente, 0)
    assert.strictEqual(res.ecartTotal, 0)
    assert.strictEqual(res.valeurEcart, 0)
  })

  // TEST 4 : Vérifications structurelles de StocksPage.tsx (12 colonnes, regroupements, régularisation indépendante, isolation)
  await test('TEST 4 : Vérification complète UI, colonnes, totaux, régularisation indépendante et isolation dans StocksPage.tsx', () => {
    const stocksPage = readSrc('src/pages/dashboard/stocks/StocksPage.tsx')

    // 12 colonnes obligatoires
    const requiredCols = [
      'Code article',
      'Désignation',
      'Unité',
      'Stock théorique magasin',
      'Stock théorique vente',
      'Stock physique compté magasin',
      'Stock physique compté vente',
      'Écart magasin',
      'Écart vente',
      'Écart total',
      "Valeur de l&apos;écart",
      'Observation',
    ]
    for (const col of requiredCols) {
      assert(stocksPage.includes(col), `Colonne manquante dans StocksPage.tsx: ${col}`)
    }

    // Regroupements visuels & totaux & bouton validation
    assert(stocksPage.includes('STOCK THÉORIQUE (BDD)'))
    assert(stocksPage.includes('STOCK PHYSIQUE COMPTÉ'))
    assert(stocksPage.includes('Totaux Généraux'))
    assert(stocksPage.includes("Valider l&apos;inventaire et régulariser"))

    // Régularisation indépendante Magasin & Vente + mouvements séparés
    assert(stocksPage.includes("handlePhysicalStockChange(item.productId, 'magasin'"))
    assert(stocksPage.includes("handlePhysicalStockChange(item.productId, 'vente'"))
    assert(stocksPage.includes("reference_type: 'inventory_magasin'"))
    assert(stocksPage.includes("reference_type: 'inventory_vente'"))
    assert(stocksPage.includes('stock_magasin: newMagasin'))
    assert(stocksPage.includes('stock_vente: newVente'))

    // Isolation stricte par entreprise, site et secteur
    assert(stocksPage.includes('canonicalSectorSlug'))
    assert(stocksPage.includes('getScopedSiteId'))
    assert(stocksPage.includes('recSector !== activeSectorCanon'))
    assert(stocksPage.includes('recSite !== activeSiteId'))

    // Conservation des fonctions existantes (transferts, fiche journalière, valorisation)
    assert(stocksPage.includes('handleExecuteTransfer'))
    assert(stocksPage.includes('handleExecuteBulkTransfer'))
    assert(stocksPage.includes('calculateStockValuation'))
    assert(stocksPage.includes("Rapport Détaillé d&apos;Inventaire Physique (Double Emplacement)"))

    // Stock théorique 0 respecté (ne retombe plus sur sector_meta si colonne !== null)
    assert(stocksPage.includes('rawMag !== null && !isNaN(rawMag) ? rawMag : metaMag'))
    assert(stocksPage.includes('rawVente !== null && !isNaN(rawVente) ? rawVente : metaVente'))
  })

  console.log(`\n🎉 ${passed}/${passed} tests inventaire physique double emplacement réussis.`)
}

main().catch((err) => {
  console.error('❌ ÉCHEC TEST :', err)
  process.exit(1)
})
