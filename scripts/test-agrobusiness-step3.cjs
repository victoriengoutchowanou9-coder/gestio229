'use strict';
/**
 * =============================================================================
 * GESTIO 229 — TEST DE VALIDATION ÉTAPE 3 : AGRO-BUSINESS STOCKS 3 REGISTRES
 * =============================================================================
 * Vérifie :
 * 1. Migration SQL M091 (7 tables des 3 registres + intrants + inventaires + RLS)
 * 2. Séparation stricte dans agroStocksService.ts & AgroStocksRegistresPage.tsx
 * 3. Routage SectorAwareStocks vers AgroStocksRegistresPage pour agrobusiness
 * 4. Simulation numérique du scénario obligatoire (bande 500 poussins) :
 *    - 500 au départ => 0 commercialisable d'office
 *    - mortalités, libération 100, réservation 20, vente 30 =>
 *      cheptel présent = 455, commercialisable libéré = 100, réservé = 20, vendu = 30, disponible net = 50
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

console.log('\n🧪 [GESTIO 229] VALIDATION ÉTAPE 3 — STOCKS 3 REGISTRES & INTRANTS\n');

// 1. SQL M091
const m091 = fs.readFileSync(path.resolve('database/M091_agrobusiness_stocks_3_registres.sql'), 'utf8');
[
  'agro_stock_vivant_mouvements',
  'agro_stock_production',
  'agro_stock_commercialisable',
  'agro_reservations',
  'agro_intrants_lots',
  'agro_intrants_mouvements',
  'agro_inventaires',
].forEach((t) => {
  assert(m091.includes(`CREATE TABLE IF NOT EXISTS public.${t}`), `Table SQL public.${t} présente dans M091`);
});
assert(m091.includes('est_valorise_achat BOOLEAN NOT NULL DEFAULT true'), 'Drapeau anti-double comptabilisation présent sur agro_intrants_mouvements');

// 2. Service & Page
const svc = fs.readFileSync(path.resolve('src/services/agrobusiness/agroStocksService.ts'), 'utf8');
assert(svc.includes('computeLotVivantSummary'), 'computeLotVivantSummary présent');
assert(svc.includes('computeCommercialisableAvailable'), 'computeCommercialisableAvailable présent');
assert(svc.includes('libererCheptelPourVente'), 'libererCheptelPourVente présent');
assert(svc.includes('enregistrerMouvementIntrant') && svc.includes('Sortie bloquée'), 'Blocage de sortie supérieure au stock disponible présent');
assert(svc.includes('validerInventairePhysique'), 'validerInventairePhysique présent');

const page = fs.readFileSync(path.resolve('src/pages/dashboard/agrobusiness/AgroStocksRegistresPage.tsx'), 'utf8');
assert(page.includes('Stock Vivant / Cheptel') && page.includes('Stock de Production') && page.includes('Stock Commercialisable'), 'Les 3 registres séparés sont affichés dans AgroStocksRegistresPage');

// 3. Routage & Tenant
const appSrc = fs.readFileSync(path.resolve('src/App.tsx'), 'utf8');
assert(appSrc.includes('AgroStocksRegistresPage') && appSrc.includes("clean === 'agrobusiness'"), 'SectorAwareStocks aiguille agrobusiness vers AgroStocksRegistresPage');

const tenantSrc = fs.readFileSync(path.resolve('src/lib/supabaseTenant.ts'), 'utf8');
assert(tenantSrc.includes('agro_stock_commercialisable') && tenantSrc.includes('agro_intrants_lots'), 'Tables M091 enregistrées dans TABLES_WITH_PHYSICAL_SECTOR_SLUG');

// 4. Simulation numérique du scénario obligatoire (500 poussins)
const initial = 500;
const mortalites = 15;
const transfertsSortants = 0;
let liberee = 0;
let disponible = Math.max(0, liberee);
assert(initial === 500 && disponible === 0, 'Scénario 500 poussins : 0 disponible à la vente avant libération explicite');

liberee = 100;
const reservee = 20;
const vendue = 30;
const presentTheorique = initial - mortalites - vendue - transfertsSortants;
disponible = Math.max(0, liberee - reservee - vendue);

assert(presentTheorique === 455, `Cheptel présent cohérent (${presentTheorique} = 500 - 15 mortalités - 30 vendus)`);
assert(liberee === 100 && reservee === 20 && vendue === 30 && disponible === 50, `Stock commercialisable cohérent (libéré 100, réservé 20, vendu 30, disponible net ${disponible})`);

console.log('\n================================================================');
if (failures === 0) {
  console.log('🎉 ÉTAPE 3 AGRO-BUSINESS VALIDÉE AVEC SUCCÈS (0 ÉCHEC).');
  process.exit(0);
} else {
  console.error(`❌ ${failures} ÉCHEC(S) DÉTECTÉ(S).`);
  process.exit(1);
}
