/**
 * Suite de Tests Automatisés — Modernisation des Tableaux de Bord Sectoriels (GESTIO229)
 *
 * Vérifie :
 * 1. INTERDICTION ABSOLUE DES MARGES : aucune marge brute/nette/taux de marge/rentabilité affichée
 *    sur les 13 tableaux de bord sectoriels.
 * 2. PRÉSENCE PERMANENTE DES GRAPHIQUES ET FILTRES DE PÉRIODE sur chaque tableau de bord sectoriel.
 * 3. VALIDATION MATHÉMATIQUE du moteur BI (`sectorDashboardMetrics.ts`) :
 *    - 7 filtres de période (Aujourd'hui, 7j, 30j, Ce mois, Mois précédent, Cette année, Personnalisée)
 *    - Calcul d'évolution (%) vs période précédente
 *    - Courbe quotidienne avec jours sans vente = 0 sans fausser le total
 *    - Répartition anneau (Donut) en % et montants exacts
 *    - Histogramme Recettes vs Dépenses
 *    - Analyse produits (Top 10, Ruptures, Faible rotation, sans double comptabilisation)
 */

const fs = require('fs');
const path = require('path');
const assert = require('assert');
const esbuild = require('esbuild');

console.log('=== TEST MODERNISATION TABLEAUX DE BORD SECTORIELS ===');

const rootDir = path.join(__dirname, '..');

const sectorDashboardFiles = [
  'src/pages/dashboard/DashboardPage.tsx',
  'src/pages/dashboard/restaurant/RestaurantDashboardPage.tsx',
  'src/pages/dashboard/station/StationDashboardPage.tsx',
  'src/pages/dashboard/imprimerie/ImprimerieDashboardPage.tsx',
  'src/pages/dashboard/agrobusiness/AgroDashboardPage.tsx',
  'src/pages/dashboard/pharmacie/PharmacieDashboardPage.tsx',
  'src/pages/dashboard/garage/GarageDashboardPage.tsx',
  'src/pages/dashboard/garage/btp/BtpDashboardPage.tsx',
  'src/pages/dashboard/hotel/HotelDashboardPage.tsx',
  'src/pages/dashboard/immobilier/ImmobilierDashboardPage.tsx',
  'src/pages/dashboard/microfinance/MicrofinanceDashboardPage.tsx',
  'src/pages/dashboard/ecole/EcoleDashboardPage.tsx',
  'src/pages/dashboard/flotte/FlotteDashboardPage.tsx',
  'src/pages/dashboard/transport/TransportDashboardPage.tsx',
];

// 1. Vérification Zéro Marge & Présence Graphiques / Filtres sur les 14 fichiers Dashboard
const forbiddenRegexes = [
  /Marge Brute/i,
  /Marge Nette/i,
  /Taux de marge/i,
  /Taux marque/i,
  /taux_marge/i,
  /margeBrute/i,
  /margeGlobale/i,
  /marge_brute/i,
  /Graphique de marge/i,
  /% rentabilit[eé]/i,
  /rentabilit[eé] r[eé]elle/i,
];

for (const relPath of sectorDashboardFiles) {
  const fullPath = path.join(rootDir, relPath);
  assert.ok(fs.existsSync(fullPath), `Fichier introuvable : ${relPath}`);
  const raw = fs.readFileSync(fullPath, 'utf-8');

  // Ignorer les commentaires pures (lignes commençant par //) pour les vérifications de rendu
  const codeWithoutHeaderComments = raw
    .split('\n')
    .filter((line) => !line.trim().startsWith('//'))
    .join('\n');

  for (const rx of forbiddenRegexes) {
    assert.ok(
      !rx.test(codeWithoutHeaderComments),
      `VIOLATION MARGE dans ${relPath} : motif interdit trouvé (${rx})`
    );
  }

  assert.ok(
    raw.includes('SectorPeriodFilterBar'),
    `Filtre de période manquant dans ${relPath}`
  );
  assert.ok(
    raw.includes('RevenueEvolutionChart'),
    `Graphique courbe d'évolution manquant dans ${relPath}`
  );
  assert.ok(
    raw.includes('CategoryDonutChart'),
    `Graphique en anneau (Donut) manquant dans ${relPath}`
  );
}
console.log(`✓ ${sectorDashboardFiles.length} tableaux de bord vérifiés : 0 marge affichée, filtres & graphiques permanents présents.`);

// 2. Charger & exécuter sectorDashboardMetrics.ts via le compilateur TS pour tester la logique réelle
function loadTsModule(relPath, customRequireMap = {}) {
  const fullPath = path.join(rootDir, relPath);
  const src = fs.readFileSync(fullPath, 'utf-8');
  const compiled = esbuild.transformSync(src, {
    loader: 'ts',
    format: 'cjs',
    target: 'es2020',
  });
  const mod = { exports: {} };
  const fn = new Function('exports', 'require', 'module', compiled.code);
  fn(mod.exports, (id) => {
    if (customRequireMap[id]) return customRequireMap[id];
    throw new Error(`Unexpected import in test: ${id}`);
  }, mod);
  return mod.exports;
}

const mockStats = {
  extractCotonouDate: (rawDate, rawTs) => {
    if (rawDate && /^\d{4}-\d{2}-\d{2}/.test(rawDate)) return rawDate.slice(0, 10);
    if (rawTs && /^\d{4}-\d{2}-\d{2}/.test(rawTs)) return rawTs.slice(0, 10);
    return '';
  },
};

const mockStockCalcul = loadTsModule('src/lib/stockCalcul.ts');
const metrics = loadTsModule('src/lib/sectorDashboardMetrics.ts', {
  './stats': mockStats,
  './stockCalcul': mockStockCalcul,
});

// Test 2a : 7 filtres de période (baseDate = 2026-05-15T12:00:00Z)
const base = new Date('2026-05-15T12:00:00Z');
const bToday = metrics.computePeriodBounds('today', undefined, undefined, base);
assert.strictEqual(bToday.startStr, '2026-05-15');
assert.strictEqual(bToday.endStr, '2026-05-15');
assert.strictEqual(bToday.prevStartStr, '2026-05-14');

const b7d = metrics.computePeriodBounds('7d', undefined, undefined, base);
assert.strictEqual(b7d.startStr, '2026-05-09');
assert.strictEqual(b7d.endStr, '2026-05-15');
assert.strictEqual(b7d.dayCount, 7);
assert.strictEqual(b7d.prevStartStr, '2026-05-02');
assert.strictEqual(b7d.prevEndStr, '2026-05-08');

const b30d = metrics.computePeriodBounds('30d', undefined, undefined, base);
assert.strictEqual(b30d.dayCount, 30);

const bMonth = metrics.computePeriodBounds('month', undefined, undefined, base);
assert.strictEqual(bMonth.startStr, '2026-05-01');
assert.strictEqual(bMonth.endStr, '2026-05-15');
assert.strictEqual(bMonth.prevStartStr, '2026-04-01');
assert.strictEqual(bMonth.prevEndStr, '2026-04-15');

const bPrevMonth = metrics.computePeriodBounds('prev_month', undefined, undefined, base);
assert.strictEqual(bPrevMonth.startStr, '2026-04-01');
assert.strictEqual(bPrevMonth.endStr, '2026-04-30');

const bYear = metrics.computePeriodBounds('year', undefined, undefined, base);
assert.strictEqual(bYear.startStr, '2026-01-01');
assert.strictEqual(bYear.endStr, '2026-05-15');

const bCustom = metrics.computePeriodBounds('custom', '2026-05-10', '2026-05-12', base);
assert.strictEqual(bCustom.dayCount, 3);
assert.strictEqual(bCustom.prevStartStr, '2026-05-07');
assert.strictEqual(bCustom.prevEndStr, '2026-05-09');
console.log('✓ Les 7 filtres de période et périodes comparatives fonctionnent exactement.');

// Test 2b : Courbe quotidienne avec jours sans vente = 0
const sampleSales = [
  { id: '1', order_date: '2026-05-09', created_at: '2026-05-09T10:00:00Z', total_amount: 15000, items: [{ product_id: 'p1', product_name: 'Ciment 42.5', quantity: 2, unit_price: 7500, total_ttc: 15000 }] },
  { id: '2', order_date: '2026-05-15', created_at: '2026-05-15T16:00:00Z', total_amount: 25000, items: [{ product_id: 'p2', product_name: 'Fer 12mm', quantity: 5, unit_price: 5000, total_ttc: 25000 }] },
];
const series = metrics.buildDailyRevenueSeries(
  sampleSales,
  b7d,
  (s) => s.order_date,
  (s) => s.total_amount
);
assert.strictEqual(series.length, 7, 'La courbe 7j doit contenir exactement 7 points');
assert.strictEqual(series[0].amount, 15000);
assert.strictEqual(series[1].amount, 0, 'Un jour sans vente doit valoir strictement 0');
assert.strictEqual(series[6].amount, 25000);
const sumCurve = series.reduce((a, p) => a + p.amount, 0);
assert.strictEqual(sumCurve, 40000, 'La somme de la courbe doit égaler le total exact de la période');
console.log('✓ Courbe quotidienne : gestion exacte des jours sans vente sans distorsion.');

// Test 2c : Évolution (%)
const evoUp = metrics.calcPercentEvolution(150000, 100000);
assert.strictEqual(evoUp.direction, 'up');
assert.strictEqual(evoUp.pct, 50);
const evoDown = metrics.calcPercentEvolution(75000, 100000);
assert.strictEqual(evoDown.direction, 'down');
assert.strictEqual(evoDown.pct, -25);
console.log('✓ Calcul évolution en pourcentage validé.');

// Test 2d : Analyse Produits (Top 10, Catégories, Ruptures, Faible rotation, double stock magasin + vente)
const sampleProducts = [
  { id: 'p1', name: 'Ciment 42.5', is_active: true, category: 'Matériaux', cost_price: 4500, stock_magasin: 20, stock_vente: 5, stock_quantity: 25 },
  { id: 'p2', name: 'Fer 12mm', is_active: true, category: 'Acier', cost_price: 3000, stock_magasin: 0, stock_vente: 0, stock_quantity: 0 },
  { id: 'p3', name: 'Brouette Pro', is_active: true, category: 'Outillage', cost_price: 25000, stock_magasin: 4, stock_vente: 2, stock_quantity: 6 },
];
const prodAnalysis = metrics.buildProductAnalysis(sampleProducts, sampleSales);
assert.strictEqual(prodAnalysis.top10.length, 2);
assert.strictEqual(prodAnalysis.top10[0].name, 'Fer 12mm');
assert.strictEqual(prodAnalysis.top10[0].revenue, 25000);
assert.strictEqual(prodAnalysis.outOfStock.length, 1);
assert.strictEqual(prodAnalysis.outOfStock[0].id, 'p2');
assert.strictEqual(prodAnalysis.lowRotation.length, 1);
assert.strictEqual(prodAnalysis.lowRotation[0].id, 'p3');
assert.strictEqual(prodAnalysis.stockLocationSummary.magasinQty, 24);
assert.strictEqual(prodAnalysis.stockLocationSummary.venteQty, 7);
const donutSumPct = prodAnalysis.categorySlices.reduce((s, c) => s + c.percent, 0);
assert.ok(Math.abs(donutSumPct - 100) <= 0.2, `Total Donut % attendu ~100%, obtenu ${donutSumPct}`);
console.log('✓ Analyse produits, ruptures, faible rotation, double stock & Donut validés.');

// Test 2e : Histogramme Recettes vs Dépenses
const histo = metrics.buildReceiptsVsExpensesSeries(
  sampleSales,
  [{ date: '2026-05-10', amount: 8000 }],
  b7d,
  (s) => s.order_date,
  (s) => s.total_amount,
  (e) => e.date,
  (e) => e.amount
);
assert.strictEqual(histo.length, 7);
assert.strictEqual(histo.reduce((s, b) => s + b.recettes, 0), 40000);
assert.strictEqual(histo.reduce((s, b) => s + b.depenses, 0), 8000);
console.log('✓ Histogramme Recettes vs Dépenses exact.');

console.log('=== TOUS LES TESTS DE MODERNISATION ONT RÉUSSI ===');
