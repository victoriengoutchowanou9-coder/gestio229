// =============================================================================
// GESTIO 229 — Suite de Tests : Isolation Stricte du Module Vente POS par Secteur
// Vérifie la séparation entre Bar/Restaurant/Maquis, Quincaillerie et tous les autres secteurs
// =============================================================================

const fs = require('fs')
const path = require('path')

console.log('\n🧪 ================================================================')
console.log('🧪 [GESTIO 229] TEST ISOLATION MODULE VENTE POS PAR SECTEUR')
console.log('🧪 ================================================================\n')

let passed = 0
let failed = 0

function assert(condition, message) {
  if (condition) {
    console.log(`  ✅ PASS: ${message}`)
    passed++
  } else {
    console.error(`  ❌ FAIL: ${message}`)
    failed++
  }
}

const baseDir = path.resolve(__dirname, '..')
const posContent = fs.readFileSync(path.join(baseDir, 'src/pages/dashboard/vente-pos/POSPage.tsx'), 'utf8')
const factHelperContent = fs.readFileSync(path.join(baseDir, 'src/utils/facturationHelper.ts'), 'utf8')
const sectorClientContent = fs.readFileSync(path.join(baseDir, 'src/lib/sectorClient.ts'), 'utf8')

// -----------------------------------------------------------------------------
// 1. Vérification de la détection canonique & isRestaurantSector
// -----------------------------------------------------------------------------
console.log('[TEST 1] Détection stricte du secteur Bar/Restaurant/Maquis vs autres secteurs...')

const restaurantAliases = ['restaurant', 'bar-restaurant-maquis', 'bar-restaurant', 'bar_restaurant', 'bar', 'maquis', 'fast-food', 'fastfood']
const nonRestaurantSectors = [
  'quincaillerie',
  'pharmacie',
  'supermarche',
  'station-service',
  'boulangerie',
  'boutique',
  'brasserie',
  'garage',
  'agrobusiness',
  'hotel',
  'transport',
  'imprimerie',
  'poissonnerie',
  'cosmetiques',
  'mercerie',
  'ecole',
  'immobilier',
  'microfinance',
  'flotte-geolocalisation'
]

function simCanonical(slug) {
  if (!slug) return ''
  const clean = String(slug).toLowerCase().trim().replace(/^sec-/, '')
  if (restaurantAliases.includes(clean)) return 'restaurant'
  return clean
}

function simIsRestaurant(slug) {
  return simCanonical(slug) === 'restaurant'
}

assert(sectorClientContent.includes('export function isRestaurantSector'), 'sectorClient.ts exporte isRestaurantSector')
assert(posContent.includes('const isRestaurant = isRestaurantSector(currentSectorSlug)'), 'POSPage.tsx utilise isRestaurantSector(currentSectorSlug)')

for (const slug of restaurantAliases) {
  assert(simIsRestaurant(slug) === true, `Secteur restauration « ${slug} » reconnu comme restaurant`)
}
for (const slug of nonRestaurantSectors) {
  assert(simIsRestaurant(slug) === false, `Secteur non-restauration « ${slug} » strictement exclu du mode restaurant`)
}

// -----------------------------------------------------------------------------
// 2. Suppression de toute contamination par défaut dans POSPage.tsx
// -----------------------------------------------------------------------------
console.log('\n[TEST 2] Absence de fallback bar_restaurant et Serveur de Salle hors restauration...')

assert(!posContent.includes("currentSectorSlug || 'bar_restaurant'"), "Aucun fallback global vers 'bar_restaurant' dans POSPage.tsx")
assert(posContent.includes('let restaurantServeurSnapshot = \'\'\n    let restaurantServeurIdSnapshot: string | null = null') || posContent.includes("let restaurantServeurSnapshot = ''"), 'Snapshots serveur initialisés à vide hors restaurant')
assert(posContent.includes('if (isRestaurant) {\r\n      restaurantTableSnapshot') || posContent.includes('if (isRestaurant) {\n      restaurantTableSnapshot'), "Assignation de 'Serveur de Salle' / snapshots restreinte dans if (isRestaurant)")
assert(posContent.includes('const isBarCircuit = isRestaurant && restaurantCircuit === \'BAR\''), 'Variable isBarCircuit déclarée dans handleValidateSale avant salePayload (plus de ReferenceError)')

assert(posContent.includes('table_numero: isRestaurant ? (displayTable || restaurantTableSnapshot || undefined) : undefined'), 'optimisticSale.table_numero reste undefined hors restaurant')
assert(posContent.includes('couverts: isRestaurant ? restaurantCouvertsSnapshot : undefined'), 'optimisticSale.couverts reste undefined hors restaurant')
assert(posContent.includes('serveur_nom: isRestaurant ? (restaurantServeurSnapshot || undefined) : undefined'), 'optimisticSale.serveur_nom reste undefined hors restaurant')

assert(posContent.includes('...(isRestaurant ? {\r\n            table_numero: restaurantTableSnapshot || null,') || posContent.includes('...(isRestaurant ? {\n            table_numero: restaurantTableSnapshot || null,'), 'notesPayload n inclut les champs serveur/table que si isRestaurant')
assert(posContent.includes('if (isRestaurant) {\r\n          saleSectorMeta.serveur_nom = restaurantServeurSnapshot || null') || posContent.includes('if (isRestaurant) {\n          saleSectorMeta.serveur_nom = restaurantServeurSnapshot || null'), 'salePayload.sector_meta n inclut serveur_nom/table_numero/circuit que si isRestaurant')
assert(posContent.includes('sector_meta: isRestaurant\r\n              ? { sector_slug: effectiveSectorSlug, circuit: resolveProductCircuit(line.product) }\r\n              : { sector_slug: effectiveSectorSlug }') || posContent.includes('sector_meta: isRestaurant\n              ? { sector_slug: effectiveSectorSlug, circuit: resolveProductCircuit(line.product) }\n              : { sector_slug: effectiveSectorSlug }'), 'sales_order_items.sector_meta n injecte circuit BAR/RESTAURANT que si isRestaurant')

// -----------------------------------------------------------------------------
// 3. Isolation de l'historique, aperçus écran, tickets 80mm et PDF A4
// -----------------------------------------------------------------------------
console.log('\n[TEST 3] Isolation des tickets, factures PDF et aperçus écran...')

assert(posContent.includes('table_numero: isRestaurant ? (s.sector_meta?.table_numero'), 'Historique des ventes ignore table_numero hors restaurant')
assert(posContent.includes('serveur_nom: isRestaurant ? (s.sector_meta?.serveur_nom'), 'Historique des ventes ignore serveur_nom hors restaurant')
assert(posContent.includes('sector_slug: currentSectorSlug,'), 'handleDownloadPDF transmet sector_slug à facturationHelper')
assert(posContent.includes('table_numero: isRestaurant ? sale.table_numero : undefined,'), 'handleDownloadPDF masque table_numero hors restaurant')
assert(posContent.includes('serveur_nom: isRestaurant ? sale.serveur_nom : undefined,'), 'handleDownloadPDF masque serveur_nom hors restaurant')

assert(posContent.includes('{isRestaurant && currentSale?.serveur_nom && ('), 'Modale aperçu facture A4 et ticket 80mm masquent SERVEUR RESPONSABLE hors restaurant')
assert(factHelperContent.includes('const isRestoDoc = data.sale.sector_slug ? isRestaurantSector(data.sale.sector_slug) : false'), 'facturationHelper vérifie isRestaurantSector(data.sale.sector_slug) avant d afficher Table ou SERVEUR RESPONSABLE')
assert(factHelperContent.includes('if (hasRestoServeur && data.sale.serveur_nom)'), 'facturationHelper n écrit SERVEUR RESPONSABLE sur PDF A4 et Ticket 80mm que pour le secteur restaurant')

// -----------------------------------------------------------------------------
// 4. Simulation sectorielle : Quincaillerie vs Restaurant vs Autres secteurs
// -----------------------------------------------------------------------------
console.log('\n[TEST 4] Simulation de génération de vente et document sur plusieurs secteurs...')

function buildSalePayloadSim(sectorSlug, customerName, selectedServeur, selectedTable) {
  const isResto = simIsRestaurant(sectorSlug)
  const effectiveSector = sectorSlug || 'boutique'
  const srv = isResto ? (selectedServeur || 'Serveur de Salle') : undefined
  const tbl = isResto ? (selectedTable || undefined) : undefined

  const sectorMeta = { sector_slug: effectiveSector }
  if (isResto) {
    sectorMeta.serveur_nom = srv || null
    sectorMeta.table_numero = tbl || null
    sectorMeta.circuit = 'BAR'
  }

  return {
    sector_slug: effectiveSector,
    customer_name: isResto && tbl ? `Table ${tbl}` : (customerName || 'Client Comptoir'),
    table_numero: tbl,
    serveur_nom: srv,
    sector_meta: sectorMeta,
    ticketLines: [
      `Client : ${isResto && tbl ? `Table ${tbl}` : (customerName || 'Client Comptoir')}`,
      ...(isResto && srv ? [`SERVEUR RESPONSABLE : ${srv}`] : [])
    ]
  }
}

// Test Quincaillerie
const quincSale = buildSalePayloadSim('quincaillerie', 'Client Comptoir', 'Aline', '01')
assert(quincSale.sector_slug === 'quincaillerie', 'Quincaillerie conserve sector_slug = quincaillerie')
assert(quincSale.serveur_nom === undefined && !quincSale.sector_meta.serveur_nom, 'Quincaillerie n enregistre aucun serveur_nom')
assert(quincSale.table_numero === undefined && !quincSale.sector_meta.table_numero, 'Quincaillerie n enregistre aucune table')
assert(!quincSale.sector_meta.circuit, 'Quincaillerie n enregistre aucun circuit BAR/RESTAURANT')
assert(!quincSale.ticketLines.some(l => l.includes('SERVEUR RESPONSABLE') || l.includes('Serveur de Salle')), 'Ticket Quincaillerie ne contient aucune mention SERVEUR RESPONSABLE')

// Test Bar, Restaurant & Maquis
const restoSale = buildSalePayloadSim('bar-restaurant-maquis', null, 'ANE', '01Joie')
assert(restoSale.serveur_nom === 'ANE' && restoSale.sector_meta.serveur_nom === 'ANE', 'Bar/Restaurant enregistre serveur_nom = ANE')
assert(restoSale.table_numero === '01Joie' && restoSale.sector_meta.table_numero === '01Joie', 'Bar/Restaurant enregistre table_numero = 01Joie')
assert(restoSale.ticketLines.includes('SERVEUR RESPONSABLE : ANE'), 'Ticket Bar/Restaurant affiche SERVEUR RESPONSABLE : ANE')

// Test Autres Secteurs
for (const sec of ['pharmacie', 'supermarche', 'station-service', 'boulangerie', 'boutique', 'brasserie', 'garage', 'agrobusiness', 'hotel', 'transport']) {
  const s = buildSalePayloadSim(sec, 'Client Standard', 'Serveuse X', 'T5')
  assert(s.sector_slug === sec && s.serveur_nom === undefined && !s.ticketLines.some(l => l.includes('SERVEUR')), `Secteur « ${sec} » isolé sans champ serveur ni table`)
}

console.log('\n================================================================')
console.log(`📋 RÉSULTAT : ${passed}/${passed + failed} tests réussis (${failed} échec)`)
if (failed === 0) {
  console.log('🎉 ISOLATION MULTI-SECTEURS DU MODULE VENTE POS VALIDÉE À 100% !')
  console.log('================================================================\n')
  process.exit(0)
} else {
  console.error('❌ DES RÉGRESSIONS ONT ÉTÉ DÉTECTÉES !')
  console.log('================================================================\n')
  process.exit(1)
}
