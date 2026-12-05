// =============================================================================
// GESTIO 229 SaaS — Agro-Business & Élevage : Jeu de Données Démo Multi-Ateliers
// (Étape 8) — Chargement manuel et idempotent, isolé (company_id + agrobusiness)
// =============================================================================

import {
  AgroCoreActor,
  createAgroLot,
  createAgroTache,
  createAtelier,
  createExploitation,
  createInstallation,
  fetchAndEnsureAgroUnites,
  fetchAgroLots,
  fetchExploitations,
} from './agroCoreService'
import {
  computeLotVivantSummary,
  creerLotIntrant,
  creerReservationCommercialisable,
  enregistrerMouvementIntrant,
  enregistrerStockProduction,
  fetchAgroInventaires,
  fetchStockCommercialisable,
  fetchVivantMouvements,
  libererCheptelPourVente,
  transfererProductionVersCommercialisable,
} from './agroStocksService'
import {
  creerCampagneCulture,
  creerCyclePiscicole,
  enregistrerInterventionCulturale,
  enregistrerMesureEau,
  enregistrerPechePiscicole,
  enregistrerRecolteAvecStock,
} from './agroCulturesPiscicultureService'
import {
  creerBandeAviculture,
  enregistrerCollecteOeufs,
  enregistrerEvenementSanitaire,
  enregistrerPeseeAvicole,
  enregistrerSuiviQuotidienAvicole,
} from './agroElevageService'
import {
  creerFormuleAliment,
  creerMateriel,
  creerTravailleur,
  enregistrerChargeOuAchatAtelier,
  enregistrerJournalMateriel,
  enregistrerPointageMainOeuvre,
  executerFabricationAliment,
  vendreStockCommercialisableAvecLiaison,
} from './agroOperationsFinancesService'

export async function seedAgroDemoDataset(
  companyId: string,
  actor: AgroCoreActor,
  userObj?: any
): Promise<{ created: boolean; message: string }> {
  const existing = await fetchExploitations(companyId)
  if (existing.some((e) => e.code === 'EXP-AGRO-DEMO')) {
    return {
      created: false,
      message: 'Le jeu de données démo (EXP-AGRO-DEMO) est déjà présent sur cette entreprise.',
    }
  }

  const today = new Date().toISOString().slice(0, 10)
  const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10)
  const in3Days = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10)

  await fetchAndEnsureAgroUnites(companyId)

  // 1. Exploitation multi-ateliers
  const exp = await createExploitation(
    companyId,
    {
      code: 'EXP-AGRO-DEMO',
      nom: 'Ferme Intégrée de la Vallée',
      localisation: 'Calavi — Togba',
      ville: 'Abomey-Calavi',
      responsable_nom: actor.userName,
      superficie: 12.5,
      superficie_unite: 'ha',
      date_demarrage: today,
      statut: 'ACTIVE',
      description: 'Exploitation de démonstration multi-ateliers (Cultures, Aviculture, Pisciculture, Porcs).',
    },
    actor
  )

  const atlCult = await createAtelier(companyId, { exploitation_id: exp.id, code: 'ATL-CULT', nom: 'Cultures Vivrières (Maïs/Manioc)', type_atelier: 'CULTURES', date_ouverture: today, responsable_nom: actor.userName, is_active: true, statut: 'ACTIF' }, actor)
  const atlChair = await createAtelier(companyId, { exploitation_id: exp.id, code: 'ATL-CHAIR', nom: 'Poulets de Chair', type_atelier: 'POULETS_CHAIR', date_ouverture: today, responsable_nom: actor.userName, is_active: true, statut: 'ACTIF' }, actor)
  const atlPonte = await createAtelier(companyId, { exploitation_id: exp.id, code: 'ATL-PONTE', nom: 'Poules Pondeuses', type_atelier: 'PONDEUSES', date_ouverture: today, responsable_nom: actor.userName, is_active: true, statut: 'ACTIF' }, actor)
  const atlPisc = await createAtelier(companyId, { exploitation_id: exp.id, code: 'ATL-PISC', nom: 'Pisciculture Bassins Clarias', type_atelier: 'PISCICULTURE', date_ouverture: today, responsable_nom: actor.userName, is_active: true, statut: 'ACTIF' }, actor)

  const instParcelle = await createInstallation(companyId, { exploitation_id: exp.id, atelier_id: atlCult.id, code: 'PAR-01', nom: 'Parcelle Nord Maïs', type_installation: 'PARCELLE', capacite: 2.5, capacite_unite: 'ha', superficie_ou_volume: 2.5, superficie_volume_unite: 'ha', etat: 'OPERATIONNEL', equipements: [], metadata_specifique: { sol: 'Sablonneux-argileux', irrigation: true }, responsable_nom: actor.userName }, actor)
  const instPoulailler = await createInstallation(companyId, { exploitation_id: exp.id, atelier_id: atlChair.id, code: 'POU-01', nom: 'Bâtiment Poulailler A', type_installation: 'POULAILLER', capacite: 1000, capacite_unite: 'tête', superficie_ou_volume: 120, superficie_volume_unite: 'm²', etat: 'OPERATIONNEL', equipements: [], metadata_specifique: {}, responsable_nom: actor.userName }, actor)
  const instPondeuses = await createInstallation(companyId, { exploitation_id: exp.id, atelier_id: atlPonte.id, code: 'POU-02', nom: 'Bâtiment Ponte B', type_installation: 'POULAILLER', capacite: 800, capacite_unite: 'tête', superficie_ou_volume: 110, superficie_volume_unite: 'm²', etat: 'OPERATIONNEL', equipements: [], metadata_specifique: {}, responsable_nom: actor.userName }, actor)
  const instBassin = await createInstallation(companyId, { exploitation_id: exp.id, atelier_id: atlPisc.id, code: 'BAS-01', nom: 'Bassin Béton Clarias 1', type_installation: 'BASSIN', capacite: 3000, capacite_unite: 'tête', superficie_ou_volume: 45, superficie_volume_unite: 'm³', etat: 'OPERATIONNEL', equipements: [], metadata_specifique: {}, responsable_nom: actor.userName }, actor)
  const instMag = await createInstallation(companyId, { exploitation_id: exp.id, code: 'MAG-01', nom: 'Magasin Central Aliments', type_installation: 'MAGASIN', capacite: 20, capacite_unite: 'tonne', superficie_ou_volume: 80, superficie_volume_unite: 'm²', etat: 'OPERATIONNEL', equipements: [], metadata_specifique: {}, responsable_nom: actor.userName }, actor)

  // 2. Magasin intrants + Formulation & Fabrication
  const lotMais = await creerLotIntrant(companyId, { exploitation_id: exp.id, installation_id: instMag.id, code_article: 'MP-MAIS', designation: 'Maïs grain sec', categorie: 'MATIERE_PREMIERE', numero_lot: 'MP-2026-01', unite: 'kg', quantite_initiale: 500, quantite_disponible: 500, seuil_alerte: 80, cout_unitaire: 220, date_achat: today, delai_securite_jours: 0 }, actor)
  const lotSoja = await creerLotIntrant(companyId, { exploitation_id: exp.id, installation_id: instMag.id, code_article: 'MP-SOJA', designation: 'Tourteau de soja', categorie: 'MATIERE_PREMIERE', numero_lot: 'MP-2026-02', unite: 'kg', quantite_initiale: 250, quantite_disponible: 250, seuil_alerte: 50, cout_unitaire: 420, date_achat: today, delai_securite_jours: 0 }, actor)

  const frm = await creerFormuleAliment(companyId, { code: 'FRM-CH1', nom: 'Provende Chair Démarrage', espece_cible: 'Poulet de chair', phase_cible: 'DEMARRAGE', unite_sortie: 'kg', rendement_kg_batch: 100, ingredients_json: [{ intrant_lot_id: lotMais.id, ingredient_nom: 'Maïs grain sec', proportion_pct: 70, quantite_pour_batch: 70, unite: 'kg', cout_unitaire: 220 }, { intrant_lot_id: lotSoja.id, ingredient_nom: 'Tourteau de soja', proportion_pct: 30, quantite_pour_batch: 30, unite: 'kg', cout_unitaire: 420 }], is_active: true }, actor)

  const { lotProduit: alimentFab } = await executerFabricationAliment(companyId, { exploitation_id: exp.id, atelier_id: atlChair.id, installation_destination_id: instMag.id, formule: frm, nom_aliment_fabrique: 'Provende Chair Maison', date_fabrication: today, quantite_fabriquee_kg: 100, frais_broyage_melange_energie: 2500, composants: [{ intrantLot: lotMais, quantite: 70 }, { intrantLot: lotSoja, quantite: 30 }] }, actor, userObj)
  await enregistrerMouvementIntrant(companyId, alimentFab, { type_mouvement: 'SORTIE_ATELIER', sens: 'SORTIE', quantite: 60, atelier_destination_id: atlChair.id, motif: 'Distribution ration Poulets Chair' }, actor, userObj)

  // 3. Scénario 500 poussins chair -> 15 mortalités -> libération 100 -> réservation 20 -> vente 30
  const bandeChair = await creerBandeAviculture(companyId, { exploitation_id: exp.id, atelier_id: atlChair.id, installation_id: instPoulailler.id, type_aviculture: 'CHAIR', nom_bande: 'Bande Chair 500', souche: 'Cobb 500', fournisseur_couvoir: 'Couvoir Bénin', date_arrivee: yesterday, age_initial_jours: 1, effectif_initial: 500, prix_unitaire_sujet: 450, cout_transport: 15000, autres_charges_mise_en_place: 5000, objectif_duree_jours: 45, objectif_poids_final_g: 2100, objectif_taux_ponte_pct: 0, seuil_alerte_mortalite_jour_pct: 2, phase_actuelle: 'DEMARRAGE', responsable_nom: actor.userName, statut: 'ACTIVE' }, actor)
  await enregistrerSuiviQuotidienAvicole(companyId, bandeChair, { bande_id: bandeChair.id, date_suivi: today, effectif_observe: 485, mortalites: 15, reformes: 0, disparitions: 0, phase_aliment: 'DEMARRAGE', aliment_distribue_kg: 30, eau_consommee_litres: 65, temperature_saisie_c: 31.5, observations: 'Mortalité démarrage à vérifier', agent_nom: actor.userName }, actor)
  await enregistrerPeseeAvicole(companyId, { bande_id: bandeChair.id, date_pesee: today, age_jours: 22, taille_echantillon: 30, poids_moyen_g: 1250, poids_min_g: 1100, poids_max_g: 1400, homogeneite_pct: 88, responsable_nom: actor.userName })

  const allLots = await fetchAgroLots(companyId)
  const lotChair = allLots.find((l) => l.id === bandeChair.lot_id) || allLots[0]
  if (lotChair) {
    const [vivMvts, commList, invList] = await Promise.all([
      fetchVivantMouvements(companyId),
      fetchStockCommercialisable(companyId),
      fetchAgroInventaires(companyId),
    ])
    const summaryChair = computeLotVivantSummary(lotChair, vivMvts, commList, invList)
    const commChair = await libererCheptelPourVente(companyId, { lot: lotChair, summary: summaryChair, quantite: 100, designation: 'Poulets de chair prêts (Cobb 500)', prixUnitaireConseille: 3200, coutRevientUnitaire: 1450 }, actor, userObj)
    await creerReservationCommercialisable(companyId, commChair, { clientNom: 'Maquis Dantokpa', quantite: 20, dateLivraisonPrevue: in3Days, prixUnitaire: 3200 }, actor)
    await vendreStockCommercialisableAvecLiaison(companyId, { item: commChair, quantite: 30, prix_unitaire: 3200, client_nom: 'Restaurant Le Lagune', mode_paiement: 'especes' }, actor)
  }

  // 4. Pondeuses (taux de ponte 85%)
  const bandePonte = await creerBandeAviculture(companyId, { exploitation_id: exp.id, atelier_id: atlPonte.id, installation_id: instPondeuses.id, type_aviculture: 'PONDEUSES', nom_bande: 'Pondeuses Isa Brown', souche: 'Isa Brown', date_arrivee: yesterday, age_initial_jours: 160, effectif_initial: 500, prix_unitaire_sujet: 2500, cout_transport: 10000, autres_charges_mise_en_place: 0, objectif_duree_jours: 365, objectif_poids_final_g: 1850, objectif_taux_ponte_pct: 85, seuil_alerte_mortalite_jour_pct: 1, phase_actuelle: 'PONTE', responsable_nom: actor.userName, statut: 'EN_PONTE' }, actor)
  await enregistrerCollecteOeufs(companyId, bandePonte, { exploitation_id: exp.id, atelier_id: atlPonte.id, bande_id: bandePonte.id, date_collecte: today, tournee: 'Matin', effectif_poules_presentes: 500, oeufs_total_collectes: 425, oeufs_commercialisables: 405, oeufs_casses: 10, oeufs_feles: 5, oeufs_sales: 5, oeufs_declasses: 0, oeufs_autoconsommes: 0, oeufs_transformes: 0, oeufs_perdus: 0, calibre: 'MOYEN', agent_nom: actor.userName }, actor)

  // 5. Agriculture + Pisciculture + Matériel + Main-d'œuvre + Tâche retard
  const camp = await creerCampagneCulture(companyId, { exploitation_id: exp.id, atelier_id: atlCult.id, installation_id: instParcelle.id, culture: 'Maïs', famille_botanique: 'Poacées', variete: 'EVDT 97', superficie_ha: 2.5, date_preparation: yesterday, date_semis: yesterday, cycle_prevu_jours: 90, objectif_rendement_kg_ha: 3500, responsable_nom: actor.userName, statut: 'EN_COURS' }, actor)
  await enregistrerInterventionCulturale(companyId, { exploitation_id: exp.id, campagne_id: camp.id, installation_id: instParcelle.id, type_intervention: 'FERTILISATION', date_intervention: today, intrant_nom: 'Engrais NPK', dose_prevue: 200, quantite_reelle: 200, unite: 'kg', delai_securite_jours: 10, main_oeuvre_jours: 4, cout_main_oeuvre: 10000, cout_intrant_estime: 65000, intervenant_nom: actor.userName }, actor)
  await enregistrerRecolteAvecStock(companyId, { exploitation_id: exp.id, atelier_id: atlCult.id, campagne_id: camp.id, installation_id: instParcelle.id, date_recolte: today, equipe_nom: 'Équipe Nord', unite: 'kg', quantite_brute: 8000, quantite_commercialisable: 7600, quantite_pertes: 400, qualite: 'Grade A', etat_post_recolte: 'SECHE', cout_recolte: 35000 }, 'Maïs EVDT', camp.lot_id, 120, actor)

  const cyclePisc = await creerCyclePiscicole(companyId, { exploitation_id: exp.id, atelier_id: atlPisc.id, installation_id: instBassin.id, espece: 'Clarias', date_empoissonnement: yesterday, quantite_alevins: 2000, poids_initial_moyen_g: 5, cout_alevins: 80000, seuil_temp_min: 24, seuil_temp_max: 32, seuil_ph_min: 6.5, seuil_ph_max: 8.5, seuil_oxygene_min: 4, responsable_nom: actor.userName, statut: 'ACTIF' }, actor)
  await enregistrerMesureEau(companyId, cyclePisc, { cycle_id: cyclePisc.id, installation_id: instBassin.id, date_mesure: today, temperature_c: 29, ph: 7.2, oxygene_mg_l: 3.1, transparence_cm: 28, action_corrective: 'Oxygène bas — aérer le bassin', agent_nom: actor.userName })
  await enregistrerPechePiscicole(companyId, cyclePisc, { exploitation_id: exp.id, atelier_id: atlPisc.id, cycle_id: cyclePisc.id, type_peche: 'PARTIELLE', date_peche: today, quantite_tetes: 400, poids_total_peche_kg: 140, poids_vendable_kg: 135, pertes_kg: 5, poids_moyen_g: 350, qualite: 'Calibre Marchand', frais_peche_glace_transport: 8000, responsable_nom: actor.userName }, actor)

  const mat = await creerMateriel(companyId, { code: 'MAT-PMP1', nom: 'Motopompe Bassins', categorie: 'MOTOPOMPE', exploitation_id: exp.id, atelier_id: atlPisc.id, valeur_acquisition: 280000, compteur_unite: 'heures', compteur_actuel: 120, etat: 'FONCTIONNEL', prochaine_maintenance_date: yesterday, responsable_nom: actor.userName }, actor)
  await enregistrerJournalMateriel(companyId, mat, { type_evenement: 'CARBURANT_ENERGIE', date_evenement: today, atelier_id: atlPisc.id, compteur_releve: 128, quantite_carburant_l: 12, cout_carburant: 8400, description: 'Plein essence pompage bassins', imputerCaisseDepense: true, mode_paiement: 'espece' }, actor)

  const trav = await creerTravailleur(companyId, { code: 'MO-01', nom_complet: 'Koffi Mensah (Journalier)', type_contrat: 'JOURNALIER', exploitation_id: exp.id, atelier_defaut_id: atlCult.id, taux_journalier: 2500, taux_horaire: 400, mode_remuneration: 'JOUR', is_active: true })
  await enregistrerPointageMainOeuvre(companyId, trav, { exploitation_id: exp.id, atelier_id: atlCult.id, date_pointage: today, tache_realisee: 'Sarclage & récolte maïs', jours_travailles: 3, heures_travaillees: 0, payer_immediatement: true, mode_paiement: 'espece' }, actor)

  await createAgroLot(companyId, { exploitation_id: exp.id, atelier_id: atlChair.id, installation_id: instPoulailler.id, code_lot: 'LOT-DEMO-COMP', libelle: 'Suivi complémentaire lot', type_cycle: 'BANDE_CHAIR', espece_ou_culture: 'Poulet', date_debut: today, quantite_initiale: 100, quantite_actuelle: 100, unite: 'tête', statut: 'ACTIF' }, actor)
  await enregistrerStockProduction(companyId, { exploitation_id: exp.id, atelier_id: atlCult.id, installation_id: instParcelle.id, categorie_production: 'RECOLTE_AGRICOLE', designation: 'Maïs trié en sac 50kg', etat_produit: 'CONDITIONNE', date_collecte: today, unite: 'kg', quantite_brute: 500, quantite_commercialisable_triee: 500, quantite_cassee_ou_declassee: 0, quantite_autoconsommee: 0, quantite_transformee: 0, quantite_perdue: 0, cout_revient_unitaire: 130, responsable_nom: actor.userName }, actor)
  await transfererProductionVersCommercialisable(companyId, await enregistrerStockProduction(companyId, { exploitation_id: exp.id, atelier_id: atlPonte.id, installation_id: instPondeuses.id, categorie_production: 'OEUFS', designation: 'Plateaux œufs frais calibrés', etat_produit: 'CALIBRE', date_collecte: today, unite: 'plateau', quantite_brute: 13, quantite_commercialisable_triee: 13, quantite_cassee_ou_declassee: 0, quantite_autoconsommee: 0, quantite_transformee: 0, quantite_perdue: 0, cout_revient_unitaire: 1200, responsable_nom: actor.userName }, actor), 10, 2100, actor)

  await enregistrerEvenementSanitaire(companyId, { exploitation_id: exp.id, atelier_id: atlChair.id, lot_id: lotChair?.id || null, cible_label: 'Bande Chair 500', type_evenement: 'VACCINATION', date_evenement: today, produit_utilise: 'Vaccin Gumboro', dose_prescrite: '1 dose / sujet', delai_attente_jours: 7, intervenant_nom: actor.userName, statut: 'REALISE' }, actor)
  await enregistrerChargeOuAchatAtelier(companyId, { exploitation_id: exp.id, atelier_id: null, date_operation: today, categorie: 'DEPENSE_DIRECTE', libelle: 'Gardiennage & Électricité Générale Ferme', montant: 20000, mode_paiement: 'espece' }, actor)
  await createAgroTache(companyId, { exploitation_id: exp.id, atelier_id: atlChair.id, titre: 'Contrôle litière & ventilation Bâtiment A', type_operation: 'NETTOYAGE', date_echeance: yesterday, priorite: 'HAUTE', assigne_a_nom: actor.userName, statut: 'A_FAIRE', recurrence: 'AUCUNE' }, actor)

  return { created: true, message: 'Jeu de données multi-ateliers complet (Ferme Intégrée de la Vallée) chargé avec succès.' }
}
