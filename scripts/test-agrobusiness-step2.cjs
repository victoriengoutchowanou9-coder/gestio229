'use strict';
/**
 * =============================================================================
 * GESTIO 229 — TEST DE VALIDATION ÉTAPE 2 : AGRO-BUSINESS & ÉLEVAGE
 * =============================================================================
 * Vérifie :
 * 1. Migration SQL M090 (9 tables agro_*, isolation company_id + sector_slug, RLS)
 * 2. Registre modules (moduleRegistry.ts + moduleRegistryNode.cjs)
 * 3. Rôles métier agrobusiness (sectorRoles.ts + ConfigPage.tsx)
 * 4. Unités & catégories agro (NewProductModal.tsx + agroCoreService.ts)
 * 5. Routage sécurisé & composants (App.tsx, SectorLoader.ts, AgroExploitationsPage, AgroCalendrierTachesPage)
 * =============================================================================
 */

const fs = require('fs');
const path = require('path');
const { getSectorCanonicalModuleIds } = require('./moduleRegistryNode.cjs');

let failures = 0;
function assert(cond, label) {
  if (cond) {
    console.log(`  ✅ PASS: ${label}`);
  } else {
    console.error(`  ❌ FAIL: ${label}`);
    failures++;
  }
}

console.log('\n🧪 [GESTIO 229] VALIDATION ÉTAPE 2 — AGRO-BUSINESS & ÉLEVAGE\n');

// 1. SQL M090
const m090 = fs.readFileSync(path.resolve('database/M090_agrobusiness_core_foundation.sql'), 'utf8');
const expectedTables = [
  'agro_exploitations',
  'agro_ateliers',
  'agro_installations',
  'agro_installations_entretiens',
  'agro_unites',
  'agro_lots',
  'agro_mouvements',
  'agro_transferts',
  'agro_taches',
];
expectedTables.forEach((t) => {
  assert(m090.includes(`CREATE TABLE IF NOT EXISTS public.${t}`), `Table SQL public.${t} présente dans M090`);
});
assert(m090.includes('is_valid_tenant_company(company_id)'), 'RLS multi-tenant compatible Auth + PIN activée');

// 2. Module Registry
const agroModuleIds = getSectorCanonicalModuleIds('agrobusiness');
assert(agroModuleIds.includes('agro_exploitations'), 'Module agro_exploitations résolu pour agrobusiness');
assert(agroModuleIds.includes('agro_calendrier'), 'Module agro_calendrier résolu pour agrobusiness');

// 3. Rôles & Permissions
const rolesSrc = fs.readFileSync(path.resolve('src/core/team/sectorRoles.ts'), 'utf8');
['proprietaire_exploitation', 'responsable_exploitation', 'chef_atelier', 'veterinaire_technicien', 'magasinier_agro', 'agent_ferme', 'commercial_agro', 'comptable_agro'].forEach((r) => {
  assert(rolesSrc.includes(`id: '${r}'`), `Rôle agro « ${r} » présent dans sectorRoles.ts`);
});

const configSrc = fs.readFileSync(path.resolve('src/pages/dashboard/configuration/ConfigPage.tsx'), 'utf8');
assert(configSrc.includes('"agrobusiness": [') && configSrc.includes('agro_exploitations'), 'ConfigPage.tsx expose les permissions agrobusiness');

// 4. Unités & Service & Pages
const newProdSrc = fs.readFileSync(path.resolve('src/components/modals/NewProductModal.tsx'), 'utf8');
assert(newProdSrc.includes('agrobusiness:') && newProdSrc.includes('Plateau') && newProdSrc.includes('Tête'), 'NewProductModal.tsx supporte les unités et catégories agrobusiness');

const coreSvc = fs.readFileSync(path.resolve('src/services/agrobusiness/agroCoreService.ts'), 'utf8');
assert(coreSvc.includes('contreOperationAgroMouvement') && coreSvc.includes('validateAgroTransfert') && coreSvc.includes('computeAgroStep2Alerts'), 'agroCoreService expose contre-opérations, transferts validés et alertes');

assert(fs.existsSync(path.resolve('src/pages/dashboard/agrobusiness/AgroExploitationsPage.tsx')), 'AgroExploitationsPage.tsx existe');
assert(fs.existsSync(path.resolve('src/pages/dashboard/agrobusiness/AgroCalendrierTachesPage.tsx')), 'AgroCalendrierTachesPage.tsx existe');

// 5. Routage App.tsx & SectorLoader.ts
const appSrc = fs.readFileSync(path.resolve('src/App.tsx'), 'utf8');
assert(appSrc.includes('AgroExploitationsPage') && appSrc.includes('path="exploitations"'), 'Route exploitations déclarée dans App.tsx');
assert(appSrc.includes('AgroCalendrierTachesPage') && appSrc.includes('path="calendrier-taches"'), 'Route calendrier-taches déclarée dans App.tsx');

const loaderSrc = fs.readFileSync(path.resolve('src/lib/SectorLoader.ts'), 'utf8');
assert(loaderSrc.includes("cleanSlug === 'agrobusiness'") && loaderSrc.includes('agro_exploitations'), 'SectorLoader.ts construit la navigation dédiée agrobusiness');

console.log('\n================================================================');
if (failures === 0) {
  console.log('🎉 ÉTAPE 2 AGRO-BUSINESS VALIDÉE AVEC SUCCÈS (0 ÉCHEC).');
  process.exit(0);
} else {
  console.error(`❌ ${failures} ÉCHEC(S) DÉTECTÉ(S).`);
  process.exit(1);
}
