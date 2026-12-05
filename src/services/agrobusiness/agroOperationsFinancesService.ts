// =============================================================================
// GESTIO 229 SaaS — Agro-Business & Élevage : Étape 5
// Alimentation/Formulation, Transformation, Matériel, Main-d'œuvre terrain
// et Liaisons Ventes / Achats / Dépenses / Caisse sans double enregistrement
// =============================================================================

import { supabase } from '../../lib/supabase'
import { logAuditEvent } from '../auditService'
import { enregistrerDepenseCaisse } from '../caisseDepensesService'
import { enregistrerMouvementCaisse } from '../caisseSectorService'
import { comptabiliserDepenseAuto, comptabiliserVenteAuto } from '../compta_auto'
import { AGRO_SECTOR_SLUG, AgroCoreActor, generateAgroRef } from './agroCoreService'
import {
  AgroIntrantLot,
  AgroReservation,
  AgroStockCommercialisable,
  AgroStockProduction,
  AgroStockVivantMouvement,
  computeCommercialisableAvailable,
  creerLotIntrant,
  deduireVenteStockCommercialisable,
  enregistrerMouvementIntrant,
  enregistrerMouvementVivant,
  enregistrerStockProduction,
  transfererProductionVersCommercialisable,
} from './agroStocksService'

// ─── TYPES ALIMENTATION / FORMULATION ────────────────────────────────────────

export interface AgroFormuleIngredient {
  intrant_lot_id?: string | null
  ingredient_nom: string
  proportion_pct: number
  quantite_pour_batch: number
  unite: string
  cout_unitaire: number
}

export interface AgroAlimentFormule {
  id: string
  company_id: string
  sector_slug: string
  code: string
  nom: string
  espece_cible: string
  phase_cible: string
  unite_sortie: string
  rendement_kg_batch: number
  ingredients_json: AgroFormuleIngredient[]
  notes_nutritionniste?: string
  is_active: boolean
  created_by?: string | null
  created_at?: string
}

export interface AgroAlimentFabrication {
  id: string
  company_id: string
  sector_slug: string
  reference: string
  exploitation_id: string
  atelier_id?: string | null
  formule_id?: string | null
  date_fabrication: string
  quantite_prevue_kg: number
  quantite_fabriquee_kg: number
  cout_matieres_premieres: number
  frais_broyage_melange_energie: number
  cout_total_revient: number
  cout_unitaire_kg: number
  intrant_lot_produit_id?: string | null
  composants_consommes_json: Array<{
    intrant_lot_id: string
    designation: string
    quantite: number
    unite: string
    cout_unitaire: number
    valeur: number
  }>
  statut: 'BROUILLON' | 'FABRIQUE' | 'VALIDE' | 'ANNULE'
  responsable_nom?: string
  observations?: string
  created_by?: string | null
  created_at?: string
}

// ─── TYPES TRANSFORMATION AGROALIMENTAIRE ────────────────────────────────────

export interface AgroTransformation {
  id: string
  company_id: string
  sector_slug: string
  reference: string
  exploitation_id: string
  atelier_id?: string | null
  date_transformation: string
  produit_source_type: 'STOCK_PRODUCTION' | 'CHEPTEL_VIVANT'
  stock_production_source_id?: string | null
  lot_source_id?: string | null
  produit_source_nom: string
  quantite_entree: number
  unite_entree: string
  produit_fini_nom: string
  categorie_fini: string
  quantite_sortie: number
  unite_sortie: string
  quantite_pertes: number
  taux_rendement_pct: number
  frais_transformation: number
  cout_matiere_source: number
  cout_total_revient: number
  cout_unitaire_fini: number
  stock_production_fini_id?: string | null
  libere_vente_directe: boolean
  responsable_nom?: string
  statut: 'BROUILLON' | 'TERMINE' | 'VALIDE' | 'ANNULE'
  notes?: string
  created_by?: string | null
  created_at?: string
}

// ─── TYPES MATÉRIEL & MAINTENANCE ────────────────────────────────────────────

export type AgroMaterielCategorie =
  | 'TRACTEUR'
  | 'MOTOPOMPE'
  | 'BROYEUR'
  | 'COUVEUSE'
  | 'GROUPE_ELECTROGENE'
  | 'BALANCE'
  | 'FILET_BASSIN'
  | 'VEHICULE'
  | 'OUTILLAGE'
  | 'AUTRE'

export interface AgroMateriel {
  id: string
  company_id: string
  sector_slug: string
  code: string
  nom: string
  categorie: AgroMaterielCategorie
  exploitation_id: string
  atelier_id?: string | null
  installation_id?: string | null
  date_acquisition?: string | null
  valeur_acquisition: number
  numero_serie?: string
  compteur_unite: 'heures' | 'km' | 'cycles'
  compteur_actuel: number
  etat: 'FONCTIONNEL' | 'A_REPARER' | 'EN_PANNE' | 'HORS_SERVICE'
  prochaine_maintenance_date?: string | null
  responsable_nom?: string
  notes?: string
  created_by?: string | null
  created_at?: string
}

export interface AgroMaterielJournal {
  id: string
  company_id: string
  sector_slug: string
  materiel_id: string
  exploitation_id: string
  atelier_id?: string | null
  type_evenement: 'UTILISATION' | 'CARBURANT_ENERGIE' | 'PANNE' | 'MAINTENANCE' | 'CONTROLE'
  date_evenement: string
  compteur_releve: number
  quantite_carburant_l: number
  cout_carburant: number
  cout_maintenance: number
  description?: string
  intervenant_nom?: string
  depense_id?: string | null
  est_imputee_atelier: boolean
  statut: string
  created_by?: string | null
  created_at?: string
}

// ─── TYPES MAIN-D'ŒUVRE TERRAIN ───────────────────────────────────────────────

export interface AgroTravailleur {
  id: string
  company_id: string
  sector_slug: string
  code: string
  nom_complet: string
  telephone?: string
  type_contrat: 'PERMANENT' | 'JOURNALIER' | 'TACHERON' | 'SAISONNIER'
  specialite?: string
  exploitation_id?: string | null
  atelier_defaut_id?: string | null
  taux_journalier: number
  taux_horaire: number
  mode_remuneration: 'JOUR' | 'HEURE' | 'TACHE' | 'MOIS'
  is_active: boolean
  created_at?: string
}

export interface AgroPointageMainOeuvre {
  id: string
  company_id: string
  sector_slug: string
  travailleur_id: string
  travailleur_nom: string
  exploitation_id: string
  atelier_id?: string | null
  installation_id?: string | null
  lot_id?: string | null
  date_pointage: string
  tache_realisee: string
  jours_travailles: number
  heures_travaillees: number
  quantite_tache: number
  unite_tache?: string
  montant_calcule: number
  mode_paiement: 'espece' | 'mtn_momo' | 'moov' | 'banque' | 'orange_money'
  statut_paiement: 'A_PAYER' | 'PAYE' | 'VALIDE'
  caisse_mouvement_id?: string | null
  depense_id?: string | null
  valide_par?: string | null
  observations?: string
  created_by?: string | null
  created_at?: string
}

// ─── TYPES REGISTRE ANALYTIQUE ANTI-DOUBLE COMPTABILISATION ──────────────────

export type AgroCategorieAnalytique =
  | 'ACHAT_INTRANT_STOCK'
  | 'SORTIE_INTRANT_CONSO'
  | 'ACHAT_CHEPTEL'
  | 'FABRICATION_ALIMENT'
  | 'TRANSFORMATION'
  | 'MAIN_OEUVRE'
  | 'MATERIEL_ENERGIE'
  | 'DEPENSE_DIRECTE'
  | 'SANTE'
  | 'VENTE_COMMERCIALISABLE'
  | 'AUTRE_RECETTE'

export interface AgroImputationFinanciere {
  id: string
  company_id: string
  sector_slug: string
  reference: string
  exploitation_id: string
  atelier_id?: string | null
  installation_id?: string | null
  lot_id?: string | null
  date_operation: string
  sens: 'CHARGE' | 'RECETTE'
  categorie_analytique: AgroCategorieAnalytique
  source_module: string
  source_id: string
  common_record_id?: string | null
  libelle: string
  montant: number
  quantite: number
  unite?: string
  est_double_comptabilise_exclu: boolean
  motif_exclusion?: string | null
  cree_par_nom?: string
  statut: 'VALIDE' | 'ANNULE'
  created_at?: string
}

// ─── HELPERS PERSISTANCE & CALCULS ───────────────────────────────────────────

function genUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16)
  })
}

const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0)

function isMissingErr(err: any): boolean {
  const m = String(err?.message || '').toLowerCase()
  const c = String(err?.code || '')
  return c === '42P01' || c === 'PGRST205' || m.includes('does not exist') || m.includes('schema cache') || m.includes('could not find')
}

function getLocal<T>(companyId: string, table: string): T[] {
  try {
    const raw = localStorage.getItem(`gestio229_${table}_${companyId}`)
    return raw ? JSON.parse(raw) : []
  } catch {
    return []
  }
}

function setLocal<T>(companyId: string, table: string, rows: T[]): void {
  try {
    localStorage.setItem(`gestio229_${table}_${companyId}`, JSON.stringify(rows))
  } catch {}
}

async function fetchTbl<T>(companyId: string, table: string, orderCol = 'created_at'): Promise<T[]> {
  if (!companyId) return []
  try {
    const { data, error } = await supabase
      .from(table)
      .select('*')
      .eq('company_id', companyId)
      .eq('sector_slug', AGRO_SECTOR_SLUG)
      .order(orderCol, { ascending: false })
    if (error) return getLocal<T>(companyId, table)
    const rows = (data || []) as T[]
    setLocal(companyId, table, rows)
    return rows
  } catch {
    return getLocal<T>(companyId, table)
  }
}

async function insertTbl<T extends { id?: string }>(
  companyId: string,
  table: string,
  payload: Omit<T, 'id' | 'company_id' | 'sector_slug' | 'created_at' | 'updated_at'> & {
    id?: string
    company_id?: string
    sector_slug?: string
    created_at?: string
  }
): Promise<T> {
  const row = {
    id: payload.id || genUuid(),
    ...payload,
    company_id: companyId,
    sector_slug: AGRO_SECTOR_SLUG,
    created_at: new Date().toISOString(),
  }
  try {
    const { data, error } = await supabase.from(table).insert(row).select().single()
    if (error) {
      if (isMissingErr(error)) {
        const local = getLocal<T>(companyId, table)
        setLocal(companyId, table, [row as unknown as T, ...local])
        return row as unknown as T
      }
      throw new Error(error.message)
    }
    const created = data as T
    const local = getLocal<T>(companyId, table)
    setLocal(companyId, table, [created, ...local.filter((r: any) => r.id !== (created as any).id)])
    return created
  } catch (err: any) {
    if (isMissingErr(err)) {
      const local = getLocal<T>(companyId, table)
      setLocal(companyId, table, [row as unknown as T, ...local])
      return row as unknown as T
    }
    throw err
  }
}

async function updateTbl<T extends { id: string }>(
  companyId: string,
  table: string,
  id: string,
  patch: Partial<T>
): Promise<T> {
  try {
    const { data, error } = await supabase
      .from(table)
      .update(patch as any)
      .eq('id', id)
      .eq('company_id', companyId)
      .select()
      .single()
    if (error) {
      if (isMissingErr(error)) {
        const local = getLocal<T>(companyId, table)
        let resRow: T | null = null
        setLocal(companyId, table, local.map((r) => (r.id === id ? (resRow = { ...r, ...patch }) : r)))
        if (!resRow) throw new Error('Élément introuvable')
        return resRow
      }
      throw new Error(error.message)
    }
    const updated = data as T
    const local = getLocal<T>(companyId, table)
    setLocal(companyId, table, local.map((r) => (r.id === id ? updated : r)))
    return updated
  } catch (err: any) {
    if (isMissingErr(err)) {
      const local = getLocal<T>(companyId, table)
      let resRow: T | null = null
      setLocal(companyId, table, local.map((r) => (r.id === id ? (resRow = { ...r, ...patch }) : r)))
      if (resRow) return resRow
    }
    throw err
  }
}

// ─── FONCTIONS PURES DE CALCUL MÉTIER ─────────────────────────────────────────

export function computeBatchFormulaPlan(
  formule: AgroAlimentFormule,
  quantiteCibleKg: number,
  fraisBroyageEnergie = 0
) {
  const baseBatch = Math.max(0.001, num(formule.rendement_kg_batch) || 100)
  const ratio = Math.max(0, num(quantiteCibleKg)) / baseBatch
  const lignes = (formule.ingredients_json || []).map((ing) => {
    const qte = Number(
      (
        ing.quantite_pour_batch > 0
          ? ing.quantite_pour_batch * ratio
          : (num(quantiteCibleKg) * num(ing.proportion_pct)) / 100
      ).toFixed(3)
    )
    const valeur = Math.round(qte * num(ing.cout_unitaire))
    return { ...ing, quantite_requise: qte, valeur_estimee: valeur }
  })
  const coutMatieres = lignes.reduce((s, l) => s + l.valeur_estimee, 0)
  const coutTotal = coutMatieres + Math.max(0, num(fraisBroyageEnergie))
  const coutUnitaireKg = num(quantiteCibleKg) > 0 ? Number((coutTotal / num(quantiteCibleKg)).toFixed(2)) : 0
  return { lignes, coutMatieres, coutTotal, coutUnitaireKg }
}

export function computeTransformationMetrics(params: {
  quantite_entree: number
  quantite_sortie: number
  cout_matiere_source: number
  frais_transformation: number
}) {
  const entree = Math.max(0, num(params.quantite_entree))
  const sortie = Math.max(0, num(params.quantite_sortie))
  const pertes = Math.max(0, Number((entree - sortie).toFixed(3)))
  const tauxRendementPct = entree > 0 ? Number(((sortie / entree) * 100).toFixed(2)) : 0
  const coutTotal = Math.max(0, num(params.cout_matiere_source)) + Math.max(0, num(params.frais_transformation))
  const coutUnitaireFini = sortie > 0 ? Number((coutTotal / sortie).toFixed(2)) : 0
  return { pertes, tauxRendementPct, coutTotal, coutUnitaireFini }
}

export function computePointageMontant(
  travailleur: Pick<AgroTravailleur, 'mode_remuneration' | 'taux_journalier' | 'taux_horaire'>,
  jours: number,
  heures: number,
  quantiteTache = 0,
  tarifTache = 0
): number {
  if (travailleur.mode_remuneration === 'HEURE') {
    return Math.round(Math.max(0, num(heures)) * num(travailleur.taux_horaire))
  }
  if (travailleur.mode_remuneration === 'TACHE') {
    return Math.round(Math.max(0, num(quantiteTache)) * Math.max(0, num(tarifTache) || num(travailleur.taux_journalier)))
  }
  return Math.round(Math.max(0, num(jours)) * num(travailleur.taux_journalier))
}

export function computeAtelierFinancialSummary(
  imputations: AgroImputationFinanciere[],
  atelierId?: string | null
) {
  const actives = imputations.filter(
    (i) => i.statut === 'VALIDE' && !i.est_double_comptabilise_exclu && (!atelierId || i.atelier_id === atelierId)
  )
  const charges = actives.filter((i) => i.sens === 'CHARGE').reduce((s, i) => s + num(i.montant), 0)
  const recettes = actives.filter((i) => i.sens === 'RECETTE').reduce((s, i) => s + num(i.montant), 0)
  const excluesAntiDoublon = imputations.filter(
    (i) => i.statut === 'VALIDE' && i.est_double_comptabilise_exclu && (!atelierId || i.atelier_id === atelierId)
  )
  return {
    totalCharges: charges,
    totalRecettes: recettes,
    resultatNet: recettes - charges,
    margePct: recettes > 0 ? Number((((recettes - charges) / recettes) * 100).toFixed(2)) : 0,
    nbEcrituresValides: actives.length,
    nbEcrituresExcluesAntiDoublon: excluesAntiDoublon.length,
    montantExcluAntiDoublon: excluesAntiDoublon.reduce((s, i) => s + num(i.montant), 0),
  }
}

// ─── 1. FORMULATION & FABRICATION D'ALIMENTS ─────────────────────────────────

export const fetchFormulesAliments = (companyId: string) =>
  fetchTbl<AgroAlimentFormule>(companyId, 'agro_aliments_formules', 'created_at')

export const fetchFabricationsAliments = (companyId: string) =>
  fetchTbl<AgroAlimentFabrication>(companyId, 'agro_aliments_fabrications', 'date_fabrication')

export async function creerFormuleAliment(
  companyId: string,
  input: Omit<AgroAlimentFormule, 'id' | 'company_id' | 'sector_slug' | 'created_at'>,
  actor: AgroCoreActor
): Promise<AgroAlimentFormule> {
  return insertTbl<AgroAlimentFormule>(companyId, 'agro_aliments_formules', {
    ...input,
    code: input.code.trim() || generateAgroRef('FRM'),
    created_by: actor.userId || null,
  })
}

export async function executerFabricationAliment(
  companyId: string,
  params: {
    exploitation_id: string
    atelier_id?: string | null
    installation_destination_id?: string | null
    formule?: AgroAlimentFormule | null
    nom_aliment_fabrique: string
    date_fabrication: string
    quantite_fabriquee_kg: number
    frais_broyage_melange_energie: number
    composants: Array<{ intrantLot: AgroIntrantLot; quantite: number }>
    observations?: string
  },
  actor: AgroCoreActor,
  userObj?: any
): Promise<{ fabrication: AgroAlimentFabrication; lotProduit: AgroIntrantLot }> {
  const qFab = num(params.quantite_fabriquee_kg)
  if (qFab <= 0) throw new Error('La quantité fabriquée doit être supérieure à 0 kg.')
  if (params.composants.length === 0) {
    throw new Error('Sélectionnez au moins une matière première du magasin à consommer.')
  }

  for (const c of params.composants) {
    if (num(c.quantite) <= 0) throw new Error(`Quantité invalide pour ${c.intrantLot.designation}.`)
    if (num(c.quantite) > num(c.intrantLot.quantite_disponible)) {
      throw new Error(
        `Stock insuffisant pour ${c.intrantLot.designation} : disponible ${c.intrantLot.quantite_disponible} ${c.intrantLot.unite}, requis ${c.quantite}.`
      )
    }
  }

  const refFab = generateAgroRef('FAB')
  const composantsConsommes: AgroAlimentFabrication['composants_consommes_json'] = []
  let coutMatieres = 0

  for (const c of params.composants) {
    const q = num(c.quantite)
    await enregistrerMouvementIntrant(
      companyId,
      c.intrantLot,
      {
        type_mouvement: 'SORTIE_ATELIER',
        sens: 'SORTIE',
        quantite: q,
        atelier_destination_id: params.atelier_id || null,
        installation_destination_id: params.installation_destination_id || null,
        motif: `Fabrication aliment ${refFab} (${params.nom_aliment_fabrique})`,
      },
      actor,
      userObj
    )
    const val = Math.round(q * num(c.intrantLot.cout_unitaire))
    coutMatieres += val
    composantsConsommes.push({
      intrant_lot_id: c.intrantLot.id,
      designation: c.intrantLot.designation,
      quantite: q,
      unite: c.intrantLot.unite,
      cout_unitaire: num(c.intrantLot.cout_unitaire),
      valeur: val,
    })
  }

  const frais = Math.max(0, num(params.frais_broyage_melange_energie))
  const coutTotal = coutMatieres + frais
  const coutUnitaireKg = Number((coutTotal / qFab).toFixed(2))

  // Création automatique du lot d'aliment fabriqué dans le magasin d'intrants (prêt pour distribution aux bandes/bassins)
  const lotProduit = await creerLotIntrant(
    companyId,
    {
      exploitation_id: params.exploitation_id,
      installation_id: params.installation_destination_id || null,
      code_article: generateAgroRef('ALM-FAB'),
      designation: params.nom_aliment_fabrique,
      categorie: 'ALIMENT_PROVENDE',
      fournisseur_nom: `Fabrication ferme (${refFab})`,
      numero_lot: refFab,
      date_achat: params.date_fabrication,
      date_peremption: null,
      unite: 'kg',
      quantite_initiale: qFab,
      quantite_disponible: qFab,
      seuil_alerte: Math.round(qFab * 0.15),
      cout_unitaire: coutUnitaireKg,
      delai_securite_jours: 0,
      notes: params.observations || `Magasin Aliments Fabriqués — Fabriqué à partir de ${composantsConsommes.length} composants`,
    },
    actor
  )

  const fabrication = await insertTbl<AgroAlimentFabrication>(companyId, 'agro_aliments_fabrications', {
    reference: refFab,
    exploitation_id: params.exploitation_id,
    atelier_id: params.atelier_id || null,
    formule_id: params.formule?.id || null,
    date_fabrication: params.date_fabrication,
    quantite_prevue_kg: qFab,
    quantite_fabriquee_kg: qFab,
    cout_matieres_premieres: coutMatieres,
    frais_broyage_melange_energie: frais,
    cout_total_revient: coutTotal,
    cout_unitaire_kg: coutUnitaireKg,
    intrant_lot_produit_id: lotProduit.id,
    composants_consommes_json: composantsConsommes,
    statut: 'VALIDE',
    responsable_nom: actor.userName,
    observations: params.observations || '',
    created_by: actor.userId || null,
  })

  // Anti-double comptabilisation : les matières premières sont transférées dans le stock d'aliment fabriqué
  // et ne doivent être comptées en charge atelier qu'au moment de leur distribution aux animaux.
  await insertTbl<AgroImputationFinanciere>(companyId, 'agro_imputations_financieres', {
    reference: refFab,
    exploitation_id: params.exploitation_id,
    atelier_id: params.atelier_id || null,
    date_operation: params.date_fabrication,
    sens: 'CHARGE',
    categorie_analytique: 'FABRICATION_ALIMENT',
    source_module: 'AGRO_FABRICATION',
    source_id: fabrication.id,
    libelle: `Fabrication interne ${params.nom_aliment_fabrique} (${qFab} kg)`,
    montant: coutTotal,
    quantite: qFab,
    unite: 'kg',
    est_double_comptabilise_exclu: true,
    motif_exclusion: 'Stocké en aliment fabriqué — imputé lors de la distribution aux lots/bandes',
    cree_par_nom: actor.userName,
    statut: 'VALIDE',
  })

  if (frais > 0) {
    await insertTbl<AgroImputationFinanciere>(companyId, 'agro_imputations_financieres', {
      reference: generateAgroRef('IMP-BRO'),
      exploitation_id: params.exploitation_id,
      atelier_id: params.atelier_id || null,
      date_operation: params.date_fabrication,
      sens: 'CHARGE',
      categorie_analytique: 'MATERIEL_ENERGIE',
      source_module: 'AGRO_FABRICATION_FRAIS',
      source_id: fabrication.id,
      libelle: `Frais broyage/mélange ${refFab}`,
      montant: frais,
      quantite: 1,
      unite: 'batch',
      est_double_comptabilise_exclu: false,
      cree_par_nom: actor.userName,
      statut: 'VALIDE',
    })
  }

  return { fabrication, lotProduit }
}

// ─── 2. TRANSFORMATION AGROALIMENTAIRE ───────────────────────────────────────

export const fetchTransformations = (companyId: string) =>
  fetchTbl<AgroTransformation>(companyId, 'agro_transformations', 'date_transformation')

export async function enregistrerTransformation(
  companyId: string,
  params: {
    exploitation_id: string
    atelier_id: string
    date_transformation: string
    sourceProduction?: AgroStockProduction | null
    lotVivantSourceId?: string | null
    produit_source_nom: string
    quantite_entree: number
    unite_entree: string
    cout_matiere_source: number
    produit_fini_nom: string
    quantite_sortie: number
    unite_sortie: string
    frais_transformation: number
    libere_vente_directe?: boolean
    prix_unitaire_vente_conseille?: number
    notes?: string
  },
  actor: AgroCoreActor
): Promise<AgroTransformation> {
  const qEntree = num(params.quantite_entree)
  const qSortie = num(params.quantite_sortie)
  if (qEntree <= 0 || qSortie <= 0) {
    throw new Error('Les quantités entrée et sortie doivent être positives.')
  }

  const metrics = computeTransformationMetrics({
    quantite_entree: qEntree,
    quantite_sortie: qSortie,
    cout_matiere_source: num(params.cout_matiere_source),
    frais_transformation: num(params.frais_transformation),
  })

  const refTransfo = generateAgroRef('TRF-AG')

  if (params.sourceProduction) {
    const restantProd = Math.max(
      0,
      num(params.sourceProduction.quantite_commercialisable_triee) -
        num(params.sourceProduction.quantite_deja_liberee) -
        num(params.sourceProduction.quantite_transformee)
    )
    if (qEntree > restantProd) {
      throw new Error(
        `Stock de production insuffisant (${restantProd} ${params.sourceProduction.unite} disponibles avant libération).`
      )
    }
    await updateTbl<AgroStockProduction>(companyId, 'agro_stock_production', params.sourceProduction.id, {
      quantite_transformee: num(params.sourceProduction.quantite_transformee) + qEntree,
    })
  } else if (params.lotVivantSourceId) {
    await enregistrerMouvementVivant(
      companyId,
      {
        exploitation_id: params.exploitation_id,
        atelier_id: params.atelier_id,
        lot_id: params.lotVivantSourceId,
        type_mouvement: 'ABATTAGE',
        sens: 'MOINS',
        quantite: qEntree,
        unite: params.unite_entree,
        poids_total_kg: qEntree,
        cout_unitaire: qEntree > 0 ? Math.round(num(params.cout_matiere_source) / qEntree) : 0,
        date_mouvement: params.date_transformation,
        motif: `Abattage / Transformation ${refTransfo} -> ${params.produit_fini_nom}`,
        piece_justificative: refTransfo,
        responsable_nom: actor.userName,
        statut_validation: 'VALIDE',
      },
      actor
    )
  }

  const stockFini = await enregistrerStockProduction(
    companyId,
    {
      exploitation_id: params.exploitation_id,
      atelier_id: params.atelier_id,
      installation_id: params.sourceProduction?.installation_id || null,
      lot_id: params.sourceProduction?.lot_id || params.lotVivantSourceId || null,
      categorie_production: 'PRODUIT_TRANSFORME',
      designation: params.produit_fini_nom,
      etat_produit: 'TRANSFORME',
      calibre_ou_qualite: `Transfo ${refTransfo}`,
      date_collecte: params.date_transformation,
      unite: params.unite_sortie,
      quantite_brute: qSortie,
      quantite_commercialisable_triee: qSortie,
      quantite_cassee_ou_declassee: 0,
      quantite_autoconsommee: 0,
      quantite_transformee: 0,
      quantite_perdue: metrics.pertes,
      cout_revient_unitaire: metrics.coutUnitaireFini,
      responsable_nom: actor.userName,
      notes: `Rendement ${metrics.tauxRendementPct}% depuis ${params.produit_source_nom}`,
    },
    actor
  )

  if (params.libere_vente_directe && num(params.prix_unitaire_vente_conseille) > 0) {
    await transfererProductionVersCommercialisable(
      companyId,
      stockFini,
      qSortie,
      num(params.prix_unitaire_vente_conseille),
      actor
    )
  }

  const transfo = await insertTbl<AgroTransformation>(companyId, 'agro_transformations', {
    reference: refTransfo,
    exploitation_id: params.exploitation_id,
    atelier_id: params.atelier_id,
    date_transformation: params.date_transformation,
    produit_source_type: params.sourceProduction ? 'STOCK_PRODUCTION' : 'CHEPTEL_VIVANT',
    stock_production_source_id: params.sourceProduction?.id || null,
    lot_source_id: params.lotVivantSourceId || params.sourceProduction?.lot_id || null,
    produit_source_nom: params.produit_source_nom,
    quantite_entree: qEntree,
    unite_entree: params.unite_entree,
    produit_fini_nom: params.produit_fini_nom,
    categorie_fini: 'PRODUIT_TRANSFORME',
    quantite_sortie: qSortie,
    unite_sortie: params.unite_sortie,
    quantite_pertes: metrics.pertes,
    taux_rendement_pct: metrics.tauxRendementPct,
    frais_transformation: num(params.frais_transformation),
    cout_matiere_source: num(params.cout_matiere_source),
    cout_total_revient: metrics.coutTotal,
    cout_unitaire_fini: metrics.coutUnitaireFini,
    stock_production_fini_id: stockFini.id,
    libere_vente_directe: Boolean(params.libere_vente_directe),
    responsable_nom: actor.userName,
    statut: 'VALIDE',
    notes: params.notes || '',
    created_by: actor.userId || null,
  })

  if (num(params.frais_transformation) > 0) {
    await insertTbl<AgroImputationFinanciere>(companyId, 'agro_imputations_financieres', {
      reference: refTransfo,
      exploitation_id: params.exploitation_id,
      atelier_id: params.atelier_id,
      lot_id: params.lotVivantSourceId || params.sourceProduction?.lot_id || null,
      date_operation: params.date_transformation,
      sens: 'CHARGE',
      categorie_analytique: 'TRANSFORMATION',
      source_module: 'AGRO_TRANSFORMATION',
      source_id: transfo.id,
      libelle: `Frais transformation ${params.produit_source_nom} -> ${params.produit_fini_nom}`,
      montant: num(params.frais_transformation),
      quantite: qSortie,
      unite: params.unite_sortie,
      est_double_comptabilise_exclu: false,
      cree_par_nom: actor.userName,
      statut: 'VALIDE',
    })
  }

  return transfo
}

// ─── 3. MATÉRIEL, ENGINS & MAINTENANCE ───────────────────────────────────────

export const fetchMateriels = (companyId: string) =>
  fetchTbl<AgroMateriel>(companyId, 'agro_materiels', 'created_at')

export const fetchMaterielsJournaux = (companyId: string) =>
  fetchTbl<AgroMaterielJournal>(companyId, 'agro_materiels_journaux', 'date_evenement')

export async function creerMateriel(
  companyId: string,
  input: Omit<AgroMateriel, 'id' | 'company_id' | 'sector_slug' | 'created_at'>,
  actor: AgroCoreActor
): Promise<AgroMateriel> {
  return insertTbl<AgroMateriel>(companyId, 'agro_materiels', {
    ...input,
    code: input.code.trim() || generateAgroRef('MAT'),
    created_by: actor.userId || null,
  })
}

export async function enregistrerJournalMateriel(
  companyId: string,
  materiel: AgroMateriel,
  params: {
    type_evenement: AgroMaterielJournal['type_evenement']
    date_evenement: string
    atelier_id?: string | null
    compteur_releve?: number
    quantite_carburant_l?: number
    cout_carburant?: number
    cout_maintenance?: number
    description: string
    intervenant_nom?: string
    imputerCaisseDepense?: boolean
    mode_paiement?: 'espece' | 'mtn_momo' | 'moov' | 'banque'
  },
  actor: AgroCoreActor
): Promise<AgroMaterielJournal> {
  const totalCout = num(params.cout_carburant) + num(params.cout_maintenance)
  let depenseId: string | null = null

  if (params.imputerCaisseDepense && totalCout > 0) {
    const depRes = await enregistrerDepenseCaisse({
      company_id: companyId,
      secteur_id: AGRO_SECTOR_SLUG,
      categorie: params.type_evenement === 'CARBURANT_ENERGIE' ? 'Carburant & Énergie Agro' : 'Maintenance Matériel Agro',
      description: `${materiel.nom} — ${params.description}`,
      montant: totalCout,
      mode_paiement: params.mode_paiement || 'espece',
      user_id: actor.userId || null,
    })
    depenseId = depRes.depense_id || null

    try {
      await comptabiliserDepenseAuto({
        companyId,
        sectorSlug: AGRO_SECTOR_SLUG,
        expenseId: depenseId || generateAgroRef('MAT-DEP'),
        expenseNumber: generateAgroRef('DEP-MAT'),
        expenseDate: params.date_evenement,
        amount: totalCout,
        category: 'Entretien matériel agricole',
        description: `${materiel.nom} : ${params.description}`,
        beneficiary: params.intervenant_nom || materiel.nom,
        paymentMethod: params.mode_paiement === 'espece' ? 'especes' : params.mode_paiement || 'especes',
        createdById: actor.userId || null,
      })
    } catch {}
  }

  const nextEtat: AgroMateriel['etat'] =
    params.type_evenement === 'PANNE'
      ? 'EN_PANNE'
      : params.type_evenement === 'MAINTENANCE'
        ? 'FONCTIONNEL'
        : materiel.etat

  await updateTbl<AgroMateriel>(companyId, 'agro_materiels', materiel.id, {
    compteur_actuel: Math.max(num(materiel.compteur_actuel), num(params.compteur_releve)),
    etat: nextEtat,
  })

  const journal = await insertTbl<AgroMaterielJournal>(companyId, 'agro_materiels_journaux', {
    materiel_id: materiel.id,
    exploitation_id: materiel.exploitation_id,
    atelier_id: params.atelier_id || materiel.atelier_id || null,
    type_evenement: params.type_evenement,
    date_evenement: params.date_evenement,
    compteur_releve: num(params.compteur_releve),
    quantite_carburant_l: num(params.quantite_carburant_l),
    cout_carburant: num(params.cout_carburant),
    cout_maintenance: num(params.cout_maintenance),
    description: params.description,
    intervenant_nom: params.intervenant_nom || actor.userName,
    depense_id: depenseId,
    est_imputee_atelier: true,
    statut: 'VALIDE',
    created_by: actor.userId || null,
  })

  if (totalCout > 0) {
    await insertTbl<AgroImputationFinanciere>(companyId, 'agro_imputations_financieres', {
      reference: generateAgroRef('MAT-CH'),
      exploitation_id: materiel.exploitation_id,
      atelier_id: params.atelier_id || materiel.atelier_id || null,
      installation_id: materiel.installation_id || null,
      date_operation: params.date_evenement,
      sens: 'CHARGE',
      categorie_analytique: 'MATERIEL_ENERGIE',
      source_module: 'AGRO_MATERIEL',
      source_id: journal.id,
      common_record_id: depenseId,
      libelle: `${materiel.nom} — ${params.description}`,
      montant: totalCout,
      quantite: num(params.quantite_carburant_l) || 1,
      unite: num(params.quantite_carburant_l) > 0 ? 'L' : 'op',
      est_double_comptabilise_exclu: false,
      cree_par_nom: actor.userName,
      statut: 'VALIDE',
    })
  }

  return journal
}

// ─── 4. MAIN-D'ŒUVRE TERRAIN & POINTAGES ──────────────────────────────────────

export const fetchTravailleurs = (companyId: string) =>
  fetchTbl<AgroTravailleur>(companyId, 'agro_travailleurs', 'created_at')

export const fetchPointagesMainOeuvre = (companyId: string) =>
  fetchTbl<AgroPointageMainOeuvre>(companyId, 'agro_pointages_main_oeuvre', 'date_pointage')

export async function creerTravailleur(
  companyId: string,
  input: Omit<AgroTravailleur, 'id' | 'company_id' | 'sector_slug' | 'created_at'>
): Promise<AgroTravailleur> {
  return insertTbl<AgroTravailleur>(companyId, 'agro_travailleurs', {
    ...input,
    code: input.code.trim() || generateAgroRef('MO'),
  })
}

export async function enregistrerPointageMainOeuvre(
  companyId: string,
  travailleur: AgroTravailleur,
  params: {
    exploitation_id: string
    atelier_id?: string | null
    installation_id?: string | null
    lot_id?: string | null
    date_pointage: string
    tache_realisee: string
    jours_travailles: number
    heures_travaillees: number
    montant_force?: number
    payer_immediatement?: boolean
    mode_paiement?: 'espece' | 'mtn_momo' | 'moov' | 'banque' | 'orange_money'
    observations?: string
  },
  actor: AgroCoreActor
): Promise<AgroPointageMainOeuvre> {
  const montant =
    params.montant_force != null && num(params.montant_force) > 0
      ? Math.round(num(params.montant_force))
      : computePointageMontant(travailleur, params.jours_travailles, params.heures_travaillees)

  let caisseId: string | null = null
  const statutPaiement: AgroPointageMainOeuvre['statut_paiement'] = params.payer_immediatement ? 'PAYE' : 'A_PAYER'

  if (params.payer_immediatement && montant > 0) {
    const dep = await enregistrerDepenseCaisse({
      company_id: companyId,
      secteur_id: AGRO_SECTOR_SLUG,
      categorie: 'Main-d’œuvre agricole',
      description: `${travailleur.nom_complet} — ${params.tache_realisee}`,
      montant,
      mode_paiement: params.mode_paiement || 'espece',
      user_id: actor.userId || null,
    })
    caisseId = dep.depense_id || null
  }

  const pointage = await insertTbl<AgroPointageMainOeuvre>(companyId, 'agro_pointages_main_oeuvre', {
    travailleur_id: travailleur.id,
    travailleur_nom: travailleur.nom_complet,
    exploitation_id: params.exploitation_id,
    atelier_id: params.atelier_id || null,
    installation_id: params.installation_id || null,
    lot_id: params.lot_id || null,
    date_pointage: params.date_pointage,
    tache_realisee: params.tache_realisee,
    jours_travailles: num(params.jours_travailles),
    heures_travaillees: num(params.heures_travaillees),
    quantite_tache: 0,
    montant_calcule: montant,
    mode_paiement: params.mode_paiement || 'espece',
    statut_paiement: statutPaiement,
    caisse_mouvement_id: caisseId,
    depense_id: caisseId,
    valide_par: params.payer_immediatement ? actor.userName : null,
    observations: params.observations || '',
    created_by: actor.userId || null,
  })

  if (montant > 0) {
    await insertTbl<AgroImputationFinanciere>(companyId, 'agro_imputations_financieres', {
      reference: generateAgroRef('IMP-MO'),
      exploitation_id: params.exploitation_id,
      atelier_id: params.atelier_id || null,
      installation_id: params.installation_id || null,
      lot_id: params.lot_id || null,
      date_operation: params.date_pointage,
      sens: 'CHARGE',
      categorie_analytique: 'MAIN_OEUVRE',
      source_module: 'AGRO_MAIN_OEUVRE',
      source_id: pointage.id,
      common_record_id: caisseId,
      libelle: `MO ${travailleur.nom_complet} — ${params.tache_realisee}`,
      montant,
      quantite: num(params.jours_travailles) || num(params.heures_travaillees),
      unite: num(params.jours_travailles) > 0 ? 'jours' : 'h',
      est_double_comptabilise_exclu: false,
      cree_par_nom: actor.userName,
      statut: 'VALIDE',
    })
  }

  return pointage
}

export async function payerPointageMainOeuvre(
  companyId: string,
  pointage: AgroPointageMainOeuvre,
  modePaiement: 'espece' | 'mtn_momo' | 'moov' | 'banque' | 'orange_money',
  actor: AgroCoreActor
): Promise<AgroPointageMainOeuvre> {
  if (pointage.statut_paiement === 'PAYE') return pointage
  const dep = await enregistrerDepenseCaisse({
    company_id: companyId,
    secteur_id: AGRO_SECTOR_SLUG,
    categorie: 'Main-d’œuvre agricole',
    description: `Règlement pointage ${pointage.travailleur_nom} — ${pointage.tache_realisee}`,
    montant: num(pointage.montant_calcule),
    mode_paiement: modePaiement,
    user_id: actor.userId || null,
  })

  return updateTbl<AgroPointageMainOeuvre>(companyId, 'agro_pointages_main_oeuvre', pointage.id, {
    statut_paiement: 'PAYE',
    mode_paiement: modePaiement,
    caisse_mouvement_id: dep.depense_id || null,
    depense_id: dep.depense_id || null,
    valide_par: actor.userName,
  })
}

// ─── 5. LIAISONS VENTES / ACHATS / DÉPENSES / CAISSE ANTI-DOUBLON ─────────────

export const fetchImputationsFinancieres = (companyId: string) =>
  fetchTbl<AgroImputationFinanciere>(companyId, 'agro_imputations_financieres', 'date_operation')

export async function fetchAgroCustomers(companyId: string): Promise<Array<{ id: string; name: string; phone?: string }>> {
  if (!companyId) return []
  try {
    const { data } = await supabase
      .from('customers')
      .select('id, name, phone')
      .eq('company_id', companyId)
      .order('name', { ascending: true })
    return (data || []) as any[]
  } catch {
    return []
  }
}

export async function fetchAgroSuppliers(companyId: string): Promise<Array<{ id: string; name: string; phone?: string }>> {
  if (!companyId) return []
  try {
    const { data } = await supabase
      .from('suppliers')
      .select('id, name, phone')
      .eq('company_id', companyId)
      .order('name', { ascending: true })
    return (data || []) as any[]
  } catch {
    return []
  }
}

export async function vendreStockCommercialisableAvecLiaison(
  companyId: string,
  params: {
    item: AgroStockCommercialisable
    quantite: number
    prix_unitaire: number
    client_nom: string
    client_id?: string | null
    mode_paiement: 'especes' | 'momo' | 'banque' | 'credit'
    reservation_liee?: AgroReservation | null
    notes?: string
  },
  actor: AgroCoreActor
): Promise<{
  orderNumber: string
  salesOrderId: string
  montantTotal: number
  updatedStock: AgroStockCommercialisable
}> {
  const q = num(params.quantite)
  const pu = num(params.prix_unitaire)
  if (q <= 0 || pu <= 0) throw new Error('Quantité et prix unitaire doivent être positifs.')

  const dispoAvant =
    computeCommercialisableAvailable(params.item) +
    (params.reservation_liee && params.reservation_liee.statut === 'ACTIVE' ? num(params.reservation_liee.quantite) : 0)
  if (q > dispoAvant) {
    throw new Error(`Vente bloquée : stock commercialisable disponible = ${dispoAvant} ${params.item.unite}.`)
  }

  // 1. Déduction réelle du stock commercialisable (+ sortie vivant si cheptel)
  const updatedStock = await deduireVenteStockCommercialisable(companyId, params.item, q, params.reservation_liee)

  const totalMontant = Math.round(q * pu)
  const totalCout = Math.round(q * num(params.item.cout_revient_unitaire))
  const isCredit = params.mode_paiement === 'credit'
  const paidAmount = isCredit ? 0 : totalMontant
  const creditAmount = isCredit ? totalMontant : 0
  const today = new Date().toISOString().slice(0, 10)
  const orderNumber = generateAgroRef('AG-VNT')

  // 2. Enregistrement unique dans le module Ventes commun (sales_orders)
  let salesOrderId = genUuid()
  try {
    const { data: orderData } = await supabase
      .from('sales_orders')
      .insert({
        id: salesOrderId,
        company_id: companyId,
        sector_slug: AGRO_SECTOR_SLUG,
        order_number: orderNumber,
        order_type: 'agro_direct',
        order_date: today,
        subtotal_ht: totalMontant,
        tva_amount: 0,
        aib_amount: 0,
        total_amount: totalMontant,
        total_cost: totalCout,
        paid_amount: paidAmount,
        credit_amount: creditAmount,
        payment_status: isCredit ? 'credit' : params.mode_paiement,
        payment_method: params.mode_paiement,
        customer_id: params.client_id || null,
        customer_name: params.client_nom || 'Client Ferme',
        status: isCredit ? 'EN_ATTENTE_PAIEMENT' : 'COMPLET',
        created_by: actor.userId || null,
        notes: JSON.stringify({
          agro_commercialisable_id: params.item.id,
          atelier_id: params.item.atelier_id,
          lot_id: params.item.lot_id,
          designation: params.item.designation,
          quantite: q,
          unite: params.item.unite,
          note: params.notes || '',
        }),
      })
      .select('id')
      .maybeSingle()
    if (orderData?.id) salesOrderId = orderData.id
  } catch {}

  // 3. Encaissement unique en Caisse / Trésorerie si non crédit
  if (paidAmount > 0) {
    try {
      await enregistrerMouvementCaisse({
        company_id: companyId,
        sector_slug: AGRO_SECTOR_SLUG,
        type: 'vente',
        sens: 'entree',
        montant_especes: params.mode_paiement === 'especes' ? paidAmount : 0,
        montant_momo: params.mode_paiement !== 'especes' ? paidAmount : 0,
        source_module: 'agro_commercialisation',
        source_id: salesOrderId,
        motif: `Vente Agro ${orderNumber} — ${params.item.designation} (${q} ${params.item.unite})`,
        user_name: actor.userName,
        user_id: actor.userId || undefined,
      })
    } catch {}
  }

  // 4. Comptabilisation auto SYSCOHADA
  try {
    await comptabiliserVenteAuto({
      companyId,
      sectorSlug: AGRO_SECTOR_SLUG,
      saleId: salesOrderId,
      orderNumber,
      orderDate: today,
      totalTtc: totalMontant,
      tvaAmount: 0,
      aibAmount: 0,
      paymentMethod: params.mode_paiement,
      paymentStatus: isCredit ? 'credit' : 'paid',
      paidAmount,
      creditAmount,
      customerId: params.client_id || null,
      customerName: params.client_nom || 'Client Ferme',
      createdById: actor.userId || null,
    })
  } catch {}

  // 5. Imputation analytique unique sur l'atelier/lot d'origine
  await insertTbl<AgroImputationFinanciere>(companyId, 'agro_imputations_financieres', {
    reference: orderNumber,
    exploitation_id: params.item.exploitation_id,
    atelier_id: params.item.atelier_id,
    installation_id: params.item.installation_id || null,
    lot_id: params.item.lot_id || null,
    date_operation: today,
    sens: 'RECETTE',
    categorie_analytique: 'VENTE_COMMERCIALISABLE',
    source_module: 'VENTES_POS',
    source_id: params.item.id,
    common_record_id: salesOrderId,
    libelle: `Vente ${params.item.designation} (${q} ${params.item.unite}) — ${params.client_nom || 'Client Ferme'}`,
    montant: totalMontant,
    quantite: q,
    unite: params.item.unite,
    est_double_comptabilise_exclu: false,
    cree_par_nom: actor.userName,
    statut: 'VALIDE',
  })

  await logAuditEvent({
    companyId,
    userId: actor.userId || undefined,
    userName: actor.userName,
    userRole: actor.userRole,
    sector: AGRO_SECTOR_SLUG,
    module: 'ventes',
    action: 'VENTE_AGRO_COMMERCIALISABLE',
    description: `Vente ${orderNumber} : ${q} ${params.item.unite} de ${params.item.designation} = ${totalMontant} FCFA`,
    entityName: 'agro_stock_commercialisable',
    entityId: params.item.id,
  })

  return { orderNumber, salesOrderId, montantTotal: totalMontant, updatedStock }
}

export async function enregistrerChargeOuAchatAtelier(
  companyId: string,
  params: {
    exploitation_id: string
    atelier_id?: string | null
    installation_id?: string | null
    lot_id?: string | null
    date_operation: string
    categorie: 'DEPENSE_DIRECTE' | 'ACHAT_CHEPTEL' | 'SANTE' | 'ACHAT_INTRANT_STOCK'
    libelle: string
    montant: number
    fournisseur_nom?: string
    mode_paiement: 'espece' | 'mtn_momo' | 'moov' | 'banque' | 'orange_money'
    // Options si ACHAT_INTRANT_STOCK :
    quantite_intrant?: number
    unite_intrant?: string
    seuil_alerte?: number
    intrant_categorie?: AgroIntrantLot['categorie']
  },
  actor: AgroCoreActor
): Promise<{ imputation: AgroImputationFinanciere; expenseId: string }> {
  const mnt = Math.round(num(params.montant))
  if (mnt <= 0) throw new Error('Le montant doit être supérieur à 0.')
  const refExp = generateAgroRef('EXP-AG')

  // 1. Décaissement Caisse + table commune expenses (1 seule fois)
  const caisseRes = await enregistrerDepenseCaisse({
    company_id: companyId,
    secteur_id: AGRO_SECTOR_SLUG,
    categorie: params.categorie,
    description: `${params.libelle}${params.fournisseur_nom ? ` (${params.fournisseur_nom})` : ''}`,
    montant: mnt,
    mode_paiement: params.mode_paiement,
    user_id: actor.userId || null,
  })

  let expenseId = caisseRes.depense_id || refExp
  try {
    const { data: expData } = await supabase
      .from('expenses')
      .insert({
        company_id: companyId,
        sector_slug: AGRO_SECTOR_SLUG,
        expense_number: refExp,
        title: params.libelle,
        expense_date: params.date_operation,
        category: params.categorie,
        beneficiary: params.fournisseur_nom || params.libelle,
        amount: mnt,
        payment_method: params.mode_paiement === 'espece' ? 'especes' : params.mode_paiement,
        notes: JSON.stringify({
          exploitation_id: params.exploitation_id,
          atelier_id: params.atelier_id || null,
          lot_id: params.lot_id || null,
        }),
        created_by: actor.userId || null,
      })
      .select('id')
      .maybeSingle()
    if (expData?.id) expenseId = expData.id
  } catch {}

  try {
    await comptabiliserDepenseAuto({
      companyId,
      sectorSlug: AGRO_SECTOR_SLUG,
      expenseId,
      expenseNumber: refExp,
      expenseDate: params.date_operation,
      amount: mnt,
      category: params.categorie,
      description: params.libelle,
      beneficiary: params.fournisseur_nom || params.libelle,
      paymentMethod: params.mode_paiement === 'espece' ? 'especes' : params.mode_paiement,
      createdById: actor.userId || null,
    })
  } catch {}

  // 2. Si achat stockable en magasin intrants -> créer le lot + marquer imputation analytique EXCLUE pour éviter double charge
  let sourceId = expenseId
  const isStockableIntrant = params.categorie === 'ACHAT_INTRANT_STOCK'
  if (isStockableIntrant && num(params.quantite_intrant) > 0) {
    const qInt = num(params.quantite_intrant)
    const lotCree = await creerLotIntrant(
      companyId,
      {
        exploitation_id: params.exploitation_id,
        installation_id: params.installation_id || null,
        code_article: generateAgroRef('INT-ACH'),
        designation: params.libelle,
        categorie: params.intrant_categorie || 'ALIMENT_PROVENDE',
        fournisseur_nom: params.fournisseur_nom || '',
        numero_lot: refExp,
        date_achat: params.date_operation,
        unite: params.unite_intrant || 'sac',
        quantite_initiale: qInt,
        quantite_disponible: qInt,
        seuil_alerte: num(params.seuil_alerte) || 2,
        cout_unitaire: Math.round(mnt / qInt),
        delai_securite_jours: 0,
        notes: 'Achat magasin central',
      },
      actor
    )
    sourceId = lotCree.id
  }

  const imputation = await insertTbl<AgroImputationFinanciere>(companyId, 'agro_imputations_financieres', {
    reference: refExp,
    exploitation_id: params.exploitation_id,
    atelier_id: params.atelier_id || null,
    installation_id: params.installation_id || null,
    lot_id: params.lot_id || null,
    date_operation: params.date_operation,
    sens: 'CHARGE',
    categorie_analytique: params.categorie,
    source_module: isStockableIntrant ? 'FOURNISSEURS_STOCK' : 'DEPENSES',
    source_id: sourceId,
    common_record_id: expenseId,
    libelle: params.libelle,
    montant: mnt,
    quantite: num(params.quantite_intrant) || 1,
    unite: params.unite_intrant || 'op',
    est_double_comptabilise_exclu: isStockableIntrant,
    motif_exclusion: isStockableIntrant
      ? 'Achat mis en stock magasin — sera imputé à l’atelier à chaque sortie de consommation'
      : null,
    cree_par_nom: actor.userName,
    statut: 'VALIDE',
  })

  return { imputation, expenseId }
}

// ─── HELPER EXPORTANT MOUVEMENTS VIVANTS POUR TRANSFORMATION ─────────────────
export type { AgroStockVivantMouvement }
