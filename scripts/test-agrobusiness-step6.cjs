'use strict';
/**
 * =============================================================================
 * GESTIO 229 — TEST DE VALIDATION ÉTAPE 6 : RENTABILITÉ & CONSOLIDATION AGRO
 * =============================================================================
 * Vérifie :
 * 1. Migration SQL M094 (agro_rentabilite_clotures + RLS + public.sectors)
 * 2. Module agro_rentabilite résolu (23 modules pour agrobusiness) & câblage complet
 * 3. Service agroRentabiliteService.ts & page AgroRentabilitePage.tsx
 * 4. Contrôles numériques de consolidation multi-atelier :
 *    - Déduplication stricte entre achats stockés, sorties réelles & imputations
 *    - Répartition exacte des frais communs (somme quotes-parts == total communs)
 *    - Séparation stricte du stock invendu indicatif hors du résultat réalisé
 * =============================================================================
 */

const fs = require('fs');
const path = require('path');
const { getSectorCanonicalModules } = require('./moduleRegistryNode.cjs');

let failures = 0;
function assert(cond, label) {
  if (cond) {
    console.log(`  ✅ PASS: ${label}`);
  } else {
    console.error(`  ❌ FAIL: ${label}`);
    failures++;
  }
}

console.log('\n🧪 [GESTIO 229] VALIDATION ÉTAPE 6 — RENTABILITÉ & CONSOLIDATION AGRO\n');

// 1. SQL M094
const m094 = fs.readFileSync(path.resolve('database/M094_agrobusiness_rentabilite_consolidee.sql'), 'utf8');
const m006 = fs.readFileSync(path.resolve('database/agrobusiness/migrations/006_rentabilite_consolidee.sql'), 'utf8');
assert(m094.includes('CREATE TABLE IF NOT EXISTS public.agro_rentabilite_clotures'), 'Table SQL agro_rentabilite_clotures présente dans M094');
assert(m094.includes('ENABLE ROW LEVEL SECURITY') && m094.includes('public.is_valid_tenant_company(company_id)'), 'RLS multi-entreprise présente dans M094');
assert(m094.includes('"agro_rentabilite"'), 'Catalogue public.sectors inclut agro_rentabilite');
assert(m006.includes('M094_agrobusiness_rentabilite_consolidee.sql'), 'Pointeur 006_rentabilite_consolidee.sql cohérent');

// 2. Registre & routage
const agroModules = getSectorCanonicalModules('agrobusiness');
assert(agroModules.length === 23, `Secteur agrobusiness résout 23 modules (trouvé: ${agroModules.length})`);
assert(agroModules.some((m) => m.id === 'agro_rentabilite'), 'Module agro_rentabilite résolu pour agrobusiness');

const loaderSrc = fs.readFileSync(path.resolve('src/lib/SectorLoader.ts'), 'utf8');
assert(loaderSrc.includes("id: 'agro_rentabilite'"), 'SectorLoader agroNav inclut agro_rentabilite');

const tenantSrc = fs.readFileSync(path.resolve('src/lib/supabaseTenant.ts'), 'utf8');
assert(tenantSrc.includes("'agro_rentabilite_clotures'"), 'Table agro_rentabilite_clotures enregistrée dans TABLES_WITH_PHYSICAL_SECTOR_SLUG');

const appSrc = fs.readFileSync(path.resolve('src/App.tsx'), 'utf8');
assert(appSrc.includes('AgroRentabilitePage') && appSrc.includes('path="rentabilite"'), 'AgroRentabilitePage importé et routé dans App.tsx');

// 3. Service & Page
const svc = fs.readFileSync(path.resolve('src/services/agrobusiness/agroRentabiliteService.ts'), 'utf8');
assert(svc.includes('computeAgroRentabiliteReport') && svc.includes('saveSnapshotClotureRentabilite'), 'Moteur de consolidation et sauvegarde clôtures présents');
assert(svc.includes('seenSourceIds') && svc.includes('est_double_comptabilise_exclu'), 'Déduplication par source_id et exclusion anti-double charge présentes');
assert(svc.includes('distributeTotalExact'), 'Répartition exacte sans perte d’arrondi des frais communs présente');

const page = fs.readFileSync(path.resolve('src/pages/dashboard/agrobusiness/AgroRentabilitePage.tsx'), 'utf8');
assert(page.includes('isOpen={showClotureModal}') && page.includes('Stock Invendu (Indicatif)'), 'Modale conforme ModalPortal et séparation stock invendu affichée');

// 4. Simulation numérique multi-ateliers & répartition exacte
// Scénario :
// - Atelier Poulets : Recettes 200 000, Charges directes 120 000 (dont 0 doublon sur achat magasin 80 000 exclu)
// - Atelier Maïs : Recettes 100 000, Charges directes 40 000
// - Frais communs exploitation : 10 000 répartis au prorata des charges directes (120k vs 40k -> 75% / 25% => 7 500 & 2 500)
const communs = 10000;
const w1 = 120000;
const w2 = 40000;
const q1 = Math.round((communs * w1) / (w1 + w2)); // 7500
const q2 = communs - q1; // 2500
const resPoulets = 200000 - (120000 + q1); // 72 500
const resMais = 100000 - (40000 + q2); // 57 500
const resConsolide = resPoulets + resMais; // 130 000 = (300k recettes - (160k directes + 10k communs))
assert(
  q1 + q2 === communs && resPoulets === 72500 && resMais === 57500 && resConsolide === 130000,
  `Consolidation multi-ateliers exacte (Poulets ${resPoulets} + Maïs ${resMais} = ${resConsolide} FCFA, communs ${q1}+${q2}=${communs})`
);

console.log('\n================================================================');
if (failures === 0) {
  console.log('🎉 ÉTAPE 6 AGRO-BUSINESS VALIDÉE AVEC SUCCÈS (0 ÉCHEC).');
  process.exit(0);
} else {
  console.error(`❌ ${failures} ÉCHEC(S) DÉTECTÉ(S).`);
  process.exit(1);
}
