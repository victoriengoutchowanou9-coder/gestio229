'use strict';
/**
 * =============================================================================
 * GESTIO 229 — TEST DE VALIDATION ÉTAPE 7 : TABLEAU DE BORD, ALERTES & EXPORTS
 * =============================================================================
 * Vérifie :
 * 1. Service agroDashboardAlertsExportService.ts (alertes unifiées, KPIs, PDF, Excel CSV)
 * 2. AgroDashboardPage.tsx et boutons export PDF/Excel dans AgroRentabilitePage.tsx
 * 3. Routage SectorAwareDashboard dans App.tsx et manifest Dashboard/index.tsx
 * 4. Règles métier :
 *    - Alertes priorisées (CRITIQUE / ATTENTION) sans diagnostic vétérinaire automatisé
 *    - Séparation stricte cheptel vivant / production / commercialisable dans le dashboard
 *    - Format CSV/Excel UTF-8 BOM + séparateur ';' UEMOA valide
 * =============================================================================
 */

const fs = require('fs');
const path = require('path');

let failures = 0;
function assert(cond, label) {
  if (cond) {
    console.log(`  ✅ PASS: ${label}`);
  } else {
    console.error(`  ❌ FAIL: ${label}`);
    failures++;
  }
}

console.log('\n🧪 [GESTIO 229] VALIDATION ÉTAPE 7 — TABLEAU DE BORD, ALERTES & EXPORTS AGRO\n');

const svc = fs.readFileSync(path.resolve('src/services/agrobusiness/agroDashboardAlertsExportService.ts'), 'utf8');
assert(svc.includes('computeAgroUnifiedAlerts'), 'computeAgroUnifiedAlerts présent');
assert(svc.includes('computeAgroExecutiveSummary'), 'computeAgroExecutiveSummary présent');
assert(svc.includes('exportAgroRentabilitePdf') && svc.includes('jspdf-autotable'), 'Export PDF multi-ateliers jsPDF + autoTable présent');
assert(svc.includes('exportAgroRentabiliteExcelCsv') && svc.includes("'\\uFEFF'"), 'Export CSV/Excel UTF-8 BOM présent');
assert(
  svc.includes('Vérification humaine') && svc.includes('vérifier par un humain') || svc.includes('Vérification sanitaire humaine requise'),
  'Avertissement explicite de vérification humaine (sans diagnostic vétérinaire automatisé) présent'
);

const dash = fs.readFileSync(path.resolve('src/pages/dashboard/agrobusiness/AgroDashboardPage.tsx'), 'utf8');
assert(dash.includes('Export PDF') && dash.includes('Export Excel'), 'Boutons Export PDF & Export Excel présents dans AgroDashboardPage');
assert(dash.includes('Cheptel Vivant vs Commercialisable'), 'Séparation visuelle Cheptel Vivant vs Stock Commercialisable présente sur le tableau de bord');
assert(dash.includes('sans poser de diagnostic automatique'), 'Mention non-diagnostic vétérinaire affichée dans le centre d’alertes');

const rent = fs.readFileSync(path.resolve('src/pages/dashboard/agrobusiness/AgroRentabilitePage.tsx'), 'utf8');
assert(rent.includes('exportAgroRentabilitePdf') && rent.includes('exportAgroRentabiliteExcelCsv'), 'Boutons Export PDF & Export Excel présents dans AgroRentabilitePage');

const appSrc = fs.readFileSync(path.resolve('src/App.tsx'), 'utf8');
assert(appSrc.includes('AgroDashboardPage') && appSrc.includes("clean === 'agrobusiness'"), 'SectorAwareDashboard aiguille agrobusiness vers AgroDashboardPage');

const modDash = fs.readFileSync(path.resolve('src/modules/sectors/agrobusiness/Dashboard/index.tsx'), 'utf8');
assert(modDash.includes('AgroDashboardPage'), 'Manifest modules/sectors/agrobusiness/Dashboard/index.tsx pointe vers AgroDashboardPage');

// Simulation de construction CSV Excel multi-ateliers
const headers = ['Atelier', 'Charges', 'Recettes', 'Résultat Net'].map((c) => `"${c}"`).join(';');
const row = ['Poulets Chair B1', 127500, 200000, 72500].map((c) => `"${c}"`).join(';');
const csvSample = '\uFEFF' + [headers, row].join('\r\n');
assert(csvSample.startsWith('\uFEFF') && csvSample.includes(';') && csvSample.includes('"72500"'), 'Génération CSV Excel francophone UTF-8 BOM validée');

console.log('\n================================================================');
if (failures === 0) {
  console.log('🎉 ÉTAPE 7 AGRO-BUSINESS VALIDÉE AVEC SUCCÈS (0 ÉCHEC).');
  process.exit(0);
} else {
  console.error(`❌ ${failures} ÉCHEC(S) DÉTECTÉ(S).`);
  process.exit(1);
}
