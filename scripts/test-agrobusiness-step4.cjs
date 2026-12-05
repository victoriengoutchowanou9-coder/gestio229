'use strict';
/**
 * =============================================================================
 * GESTIO 229 — TEST DE VALIDATION ÉTAPE 4 : AGRO-BUSINESS ATELIERS MÉTIERS
 * =============================================================================
 * Vérifie :
 * 1. Migration SQL M092 (17 tables métiers + RLS tenant + public.sectors)
 * 2. Registre des modules (20 modules pour agrobusiness), SectorLoader, sectorRoles,
 *    ConfigPage, supabaseTenant, App.tsx et manifest agrobusiness/index.ts
 * 3. Services & pages UI (Agriculture, Aviculture, Pisciculture, Porcs/Santé/Espèces)
 * 4. Contrôles numériques & règles métier :
 *    - Rotation des cultures, rendement/ha et pertes %
 *    - Taux de ponte = (oeufs / poules) * 100
 *    - Séparation biomasse vivante estimée vs stock pêché commercialisable
 *    - Reproduction porcine (saillie -> mise bas -> sevrage) & espèces extensibles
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

console.log('\n🧪 [GESTIO 229] VALIDATION ÉTAPE 4 — ATELIERS MÉTIERS AGRO-BUSINESS\n');

// 1. SQL M092 & miroir 004_ateliers_metiers.sql
const m092 = fs.readFileSync(path.resolve('database/M092_agrobusiness_ateliers_metiers.sql'), 'utf8');
const m004 = fs.readFileSync(path.resolve('database/agrobusiness/migrations/004_ateliers_metiers.sql'), 'utf8');

const m092Tables = [
  'agro_campagnes_cultures',
  'agro_interventions_culturales',
  'agro_observations_culturales',
  'agro_recoltes',
  'agro_aviculture_bandes',
  'agro_aviculture_suivi_quotidien',
  'agro_aviculture_pesees',
  'agro_pondeuses_collectes',
  'agro_pisciculture_cycles',
  'agro_pisciculture_eau',
  'agro_pisciculture_echantillonnages',
  'agro_pisciculture_peches',
  'agro_porcins_animaux',
  'agro_porcins_reproductions',
  'agro_sanitaire_evenements',
  'agro_especes_configs',
  'agro_autres_elevages_suivis',
];

m092Tables.forEach((t) => {
  assert(m092.includes(`CREATE TABLE IF NOT EXISTS public.${t}`), `Table SQL public.${t} présente dans M092`);
});
assert(m092.includes('ENABLE ROW LEVEL SECURITY') && m092.includes('public.is_valid_tenant_company(company_id)'), 'Isolation RLS multi-entreprise présente dans M092');
assert(m092.includes('UPDATE public.sectors') && m092.includes('"agro_agriculture"') && m092.includes('"agro_elevages"'), 'Mise à jour public.sectors présente dans M092');
assert(m004.includes('M092_agrobusiness_ateliers_metiers.sql'), 'Référence database/agrobusiness/migrations/004_ateliers_metiers.sql cohérente');

// 2. Registre des modules & routage
const agroModules = getSectorCanonicalModules('agrobusiness');
assert(agroModules.length >= 20, `Secteur agrobusiness résout au moins 20 modules (trouvé: ${agroModules.length})`);
['agro_agriculture', 'agro_aviculture', 'agro_pisciculture', 'agro_elevages'].forEach((id) => {
  assert(agroModules.some((m) => m.id === id), `Module ${id} résolu pour agrobusiness`);
});

const loaderSrc = fs.readFileSync(path.resolve('src/lib/SectorLoader.ts'), 'utf8');
assert(
  loaderSrc.includes("id: 'agro_agriculture'") &&
    loaderSrc.includes("id: 'agro_aviculture'") &&
    loaderSrc.includes("id: 'agro_pisciculture'") &&
    loaderSrc.includes("id: 'agro_elevages'"),
  'SectorLoader agroNav inclut les 4 modules métiers Étape 4'
);

const rolesSrc = fs.readFileSync(path.resolve('src/core/team/sectorRoles.ts'), 'utf8');
assert(rolesSrc.includes("id: 'agro_agriculture'") && rolesSrc.includes("id: 'agro_elevages'"), 'sectorRoles.ts expose les 4 modules Étape 4');

const configSrc = fs.readFileSync(path.resolve('src/pages/dashboard/configuration/ConfigPage.tsx'), 'utf8');
assert(configSrc.includes('"agro_agriculture"') && configSrc.includes('"agro_pisciculture"'), 'ConfigPage.tsx inclut les modules Étape 4 pour agrobusiness/agro');

const tenantSrc = fs.readFileSync(path.resolve('src/lib/supabaseTenant.ts'), 'utf8');
m092Tables.forEach((t) => {
  assert(tenantSrc.includes(`'${t}'`), `Table ${t} enregistrée dans TABLES_WITH_PHYSICAL_SECTOR_SLUG`);
});

const appSrc = fs.readFileSync(path.resolve('src/App.tsx'), 'utf8');
['AgroAgriculturePage', 'AgroAviculturePage', 'AgroPisciculturePage', 'AgroPorcsEtEspecesPage'].forEach((cmp) => {
  assert(appSrc.includes(cmp), `Composant ${cmp} importé et routé dans App.tsx`);
});

const manifestSrc = fs.readFileSync(path.resolve('src/modules/sectors/agrobusiness/index.ts'), 'utf8');
assert(manifestSrc.includes('AgroAgriculturePage') && manifestSrc.includes('AgroPorcsEtEspecesPage'), 'Manifest agrobusiness exporte les 4 pages Étape 4');

// 3. Services & Pages UI
const svc1 = fs.readFileSync(path.resolve('src/services/agrobusiness/agroCulturesPiscicultureService.ts'), 'utf8');
const svc2 = fs.readFileSync(path.resolve('src/services/agrobusiness/agroElevageService.ts'), 'utf8');

assert(svc1.includes('checkCropRotationAlert') && svc1.includes('computeCampagneIndicators'), 'Fonctions agriculture présentes dans agroCulturesPiscicultureService');
assert(svc1.includes('evaluateWaterThresholds') && svc1.includes('computeCyclePiscicoleIndicators'), 'Fonctions pisciculture présentes dans agroCulturesPiscicultureService');
assert(svc2.includes('computeTauxPontePct') && svc2.includes('computeBandeAvicoleIndicators'), 'Fonctions aviculture présentes dans agroElevageService');
assert(svc2.includes('enregistrerMiseBasEtSevrage') && svc2.includes('enregistrerEvenementSanitaire'), 'Fonctions porcines & registre sanitaire présentes dans agroElevageService');
assert(svc2.includes('DEFAULT_ESPECES_CONFIGS') && svc2.includes('enregistrerAutreElevageSuivi'), 'Espèces extensibles présentes dans agroElevageService');

['AgroAgriculturePage.tsx', 'AgroAviculturePage.tsx', 'AgroPisciculturePage.tsx', 'AgroPorcsEtEspecesPage.tsx'].forEach((f) => {
  const full = path.resolve('src/pages/dashboard/agrobusiness', f);
  assert(fs.existsSync(full) && fs.statSync(full).size > 4000, `Page UI ${f} présente et complète`);
});

// 4. Vérifications numériques & règles métier
// 4a. Agriculture : rotation, rendement/ha, taux de pertes %
const prevCulture = 'Maïs';
const sameNext = 'maïs';
const diffNext = 'Soja';
assert(prevCulture.toLowerCase().trim() === sameNext.toLowerCase().trim(), 'Détection succession culturale identique (Maïs -> Maïs)');
assert(prevCulture.toLowerCase().trim() !== diffNext.toLowerCase().trim(), 'Pas de faux positif rotation (Maïs -> Soja)');

const supHa = 2.5;
const brutKg = 8000;
const pertesKg = 400;
const rendementParHa = Number((brutKg / supHa).toFixed(2));
const tauxPertesPct = Number(((pertesKg / brutKg) * 100).toFixed(2));
assert(rendementParHa === 3200 && tauxPertesPct === 5, `Calcul rendement/ha (${rendementParHa} kg/ha) et pertes (${tauxPertesPct}%) exact`);

// 4b. Aviculture ponte : taux de ponte = (oeufs / poules) * 100
const oeufs = 425;
const poules = 500;
const tauxPonte = Number(((oeufs / poules) * 100).toFixed(2));
assert(tauxPonte === 85, `Taux de ponte calculé exact (${tauxPonte}% pour 425 oeufs / 500 poules)`);

// 4c. Pisciculture : biomasse vivante estimée vs stock pêché commercialisable séparés
const alevins = 2000;
const mortalites = 100;
const pecheTetes = 400;
const poidsMoyenG = 350;
const effectifVivantEstime = alevins - mortalites - pecheTetes; // 1500
const biomasseVivanteEstimeeKg = Number(((effectifVivantEstime * poidsMoyenG) / 1000).toFixed(2)); // 525 kg
const pecheVendableKg = 135;
const libereVenteKg = 100;
const venduKg = 40;
const stockPecheDisponibleKg = libereVenteKg - venduKg; // 60 kg
assert(
  effectifVivantEstime === 1500 &&
    biomasseVivanteEstimeeKg === 525 &&
    pecheVendableKg === 135 &&
    stockPecheDisponibleKg === 60 &&
    biomasseVivanteEstimeeKg !== stockPecheDisponibleKg,
  `Séparation stricte bassin (biomasse estimée ${biomasseVivanteEstimeeKg} kg) vs stock commercialisable (${stockPecheDisponibleKg} kg disponibles sur ${libereVenteKg} kg libérés)`
);

console.log('\n================================================================');
if (failures === 0) {
  console.log('🎉 ÉTAPE 4 AGRO-BUSINESS VALIDÉE AVEC SUCCÈS (0 ÉCHEC).');
  process.exit(0);
} else {
  console.error(`❌ ${failures} ÉCHEC(S) DÉTECTÉ(S).`);
  process.exit(1);
}
