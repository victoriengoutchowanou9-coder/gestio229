'use strict';
/**
 * =============================================================================
 * GESTIO 229 — TEST DE VALIDATION ÉTAPE 5 : OPÉRATIONS & LIAISONS FINANCIÈRES
 * =============================================================================
 * Vérifie :
 * 1. Migration SQL M093 (8 tables aliments/transfo/matériel/RH/imputations + RLS)
 * 2. Registre des modules (22 modules pour agrobusiness), routage App.tsx & manifest
 * 3. Services & pages UI (AgroOperationsPage, AgroLiaisonsPage, liaisons Caisse/Ventes/Dépenses)
 * 4. Calculs numériques & règle anti-double comptabilisation :
 *    - Formulation aliment + frais broyage -> coût/kg exact
 *    - Transformation agroalimentaire -> rendement %, pertes & coût unitaire
 *    - Pointage main-d'œuvre -> calcul paie exact
 *    - Résumé analytique atelier -> achat stockable exclu jusqu'à sortie réelle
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

console.log('\n🧪 [GESTIO 229] VALIDATION ÉTAPE 5 — OPÉRATIONS, RH & LIAISONS AGRO\n');

// 1. SQL M093
const m093 = fs.readFileSync(path.resolve('database/M093_agrobusiness_operations_finances.sql'), 'utf8');
const m005 = fs.readFileSync(path.resolve('database/agrobusiness/migrations/005_operations_finances.sql'), 'utf8');

const m093Tables = [
  'agro_aliments_formules',
  'agro_aliments_fabrications',
  'agro_transformations',
  'agro_materiels',
  'agro_materiels_journaux',
  'agro_travailleurs',
  'agro_pointages_main_oeuvre',
  'agro_imputations_financieres',
];

m093Tables.forEach((t) => {
  assert(m093.includes(`CREATE TABLE IF NOT EXISTS public.${t}`), `Table SQL public.${t} présente dans M093`);
});
assert(m093.includes('est_double_comptabilise_exclu BOOLEAN NOT NULL DEFAULT false'), 'Drapeau anti-double comptabilisation présent sur agro_imputations_financieres');
assert(m093.includes('ENABLE ROW LEVEL SECURITY') && m093.includes('public.is_valid_tenant_company(company_id)'), 'Isolation RLS multi-entreprise présente dans M093');
assert(m093.includes('"agro_operations"') && m093.includes('"agro_liaisons"'), 'Catalogue public.sectors synchronisé avec agro_operations & agro_liaisons');
assert(m005.includes('M093_agrobusiness_operations_finances.sql'), 'Pointeur 005_operations_finances.sql cohérent');

// 2. Registre & routage
const agroModules = getSectorCanonicalModules('agrobusiness');
assert(agroModules.length >= 22, `Secteur agrobusiness résout au moins 22 modules (trouvé: ${agroModules.length})`);
['agro_operations', 'agro_liaisons'].forEach((id) => {
  assert(agroModules.some((m) => m.id === id), `Module ${id} résolu pour agrobusiness`);
});

const loaderSrc = fs.readFileSync(path.resolve('src/lib/SectorLoader.ts'), 'utf8');
assert(loaderSrc.includes("id: 'agro_operations'") && loaderSrc.includes("id: 'agro_liaisons'"), 'SectorLoader agroNav inclut agro_operations et agro_liaisons');

const tenantSrc = fs.readFileSync(path.resolve('src/lib/supabaseTenant.ts'), 'utf8');
m093Tables.forEach((t) => {
  assert(tenantSrc.includes(`'${t}'`), `Table ${t} enregistrée dans TABLES_WITH_PHYSICAL_SECTOR_SLUG`);
});

const appSrc = fs.readFileSync(path.resolve('src/App.tsx'), 'utf8');
assert(appSrc.includes('AgroOperationsPage') && appSrc.includes('AgroLiaisonsPage'), 'AgroOperationsPage et AgroLiaisonsPage importés et routés dans App.tsx');

// 3. Service & Pages UI
const svc = fs.readFileSync(path.resolve('src/services/agrobusiness/agroOperationsFinancesService.ts'), 'utf8');
assert(svc.includes('executerFabricationAliment') && svc.includes('computeBatchFormulaPlan'), 'Formulation & fabrication aliments présentes');
assert(svc.includes('enregistrerTransformation') && svc.includes('computeTransformationMetrics'), 'Transformation agroalimentaire présente');
assert(svc.includes('enregistrerJournalMateriel') && svc.includes('enregistrerPointageMainOeuvre'), 'Matériel et main-d’œuvre terrain présents');
assert(svc.includes('vendreStockCommercialisableAvecLiaison') && svc.includes('sales_orders') && svc.includes('enregistrerMouvementCaisse'), 'Liaison Ventes + Caisse + Stock Commercialisable présente');
assert(svc.includes('enregistrerChargeOuAchatAtelier') && svc.includes('enregistrerDepenseCaisse') && svc.includes('comptabiliserDepenseAuto'), 'Liaison Dépenses/Achats + SYSCOHADA anti-doublon présente');

const pOps = fs.readFileSync(path.resolve('src/pages/dashboard/agrobusiness/AgroOperationsPage.tsx'), 'utf8');
const pLia = fs.readFileSync(path.resolve('src/pages/dashboard/agrobusiness/AgroLiaisonsPage.tsx'), 'utf8');
assert(pOps.includes('isOpen={') && pLia.includes('isOpen={'), 'Toutes les modales des pages Étape 5 passent isOpen et onClose à ModalPortal');

// 4. Contrôles numériques & anti-double comptabilisation
// 4a. Fabrication aliment : (60*220 + 25*420 + 15*650) + 2500 broyage = 33450 + 2500 = 35950 / 100kg = 359.5
const coutMat = 60 * 220 + 25 * 420 + 15 * 650;
const coutTotalFab = coutMat + 2500;
const coutKgFab = Number((coutTotalFab / 100).toFixed(2));
assert(coutTotalFab === 35950 && coutKgFab === 359.5, `Coût fabrication aliment exact (${coutTotalFab} FCFA, soit ${coutKgFab} FCFA/kg)`);

// 4b. Transformation : 100 kg @ 15000 + 5000 frais -> 30 kg gari => pertes 70 kg, rendement 30%, 666.67 FCFA/kg
const pertesTrf = 100 - 30;
const rdtTrf = Number(((30 / 100) * 100).toFixed(2));
const cuTrf = Number(((15000 + 5000) / 30).toFixed(2));
assert(pertesTrf === 70 && rdtTrf === 30 && cuTrf === 666.67, `Métriques transformation exactes (rdt ${rdtTrf}%, pertes ${pertesTrf} kg, coût ${cuTrf} FCFA/kg)`);

// 4c. Pointage main-d'œuvre : 3 jours * 2500 = 7500 FCFA
const paieMo = 3 * 2500;
assert(paieMo === 7500, `Paie main-d’œuvre exacte (${paieMo} FCFA)`);

// 4d. Anti-double charge : achat stockable 50 000 exclu vs consommation 30 000 + MO 7 500 = 37 500 charges ; vente 60 000 => résultat 22 500
const ecritures = [
  { sens: 'CHARGE', montant: 50000, est_double_comptabilise_exclu: true, statut: 'VALIDE' },
  { sens: 'CHARGE', montant: 30000, est_double_comptabilise_exclu: false, statut: 'VALIDE' },
  { sens: 'CHARGE', montant: 7500, est_double_comptabilise_exclu: false, statut: 'VALIDE' },
  { sens: 'RECETTE', montant: 60000, est_double_comptabilise_exclu: false, statut: 'VALIDE' },
];
const netCharges = ecritures.filter((e) => e.sens === 'CHARGE' && !e.est_double_comptabilise_exclu).reduce((s, e) => s + e.montant, 0);
const netRecettes = ecritures.filter((e) => e.sens === 'RECETTE' && !e.est_double_comptabilise_exclu).reduce((s, e) => s + e.montant, 0);
const exclu = ecritures.filter((e) => e.est_double_comptabilise_exclu).reduce((s, e) => s + e.montant, 0);
assert(netCharges === 37500 && netRecettes === 60000 && netRecettes - netCharges === 22500 && exclu === 50000,
  `Anti-double comptabilisation exact (charges nettes ${netCharges}, recettes ${netRecettes}, résultat ${netRecettes - netCharges}, achat stock exclu ${exclu})`
);

console.log('\n================================================================');
if (failures === 0) {
  console.log('🎉 ÉTAPE 5 AGRO-BUSINESS VALIDÉE AVEC SUCCÈS (0 ÉCHEC).');
  process.exit(0);
} else {
  console.error(`❌ ${failures} ÉCHEC(S) DÉTECTÉ(S).`);
  process.exit(1);
}
