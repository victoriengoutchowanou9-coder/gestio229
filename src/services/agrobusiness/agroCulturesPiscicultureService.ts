// =============================================================================
// GESTIO 229 SaaS — SERVICE AGRICULTURE & PISCICULTURE (ÉTAPE 4)
// =============================================================================
// 1. Agriculture : parcelles, rotation des cultures, campagnes, interventions
//    (dose prévue vs réelle), observations, délais de sécurité, récoltes -> stock production
// 2. Pisciculture : bassins/étangs, cycles par espèce (Tilapia, Silure...), mesures d'eau
//    avec seuils configurés, échantillonnages (biomasse estimée ≠ stock pêché vendable),
//    pêches partielles/finales -> stock production
// =============================================================================

import { supabase } from '../../lib/supabase'
import { logAuditEvent } from '../auditService'
import {
  AGRO_SECTOR_SLUG,
  AgroCoreActor,
  createAgroLot,
  generateAgroRef,
} from './agroCoreService'
import {
  enregistrerStockProduction,
  AgroStockProduction,
  AgroStockCommercialisable,
  computeCommercialisableAvailable,
} from './agroStocksService'

// ─── TYPES AGRICULTURE ────────────────────────────────────────────────────────

export interface AgroCampagneCulture {
  id: string
  company_id: string
  sector_slug: string
  exploitation_id: string
  atelier_id: string
  installation_id: string
  lot_id?: string | null
  code_campagne: string
  culture: string
  famille_botanique?: string
  variete?: string
  superficie_ha: number
  date_preparation?: string | null
  date_semis: string
  cycle_prevu_jours: number
  date_recolte_prevue?: string | null
  objectif_rendement_kg_ha: number
  responsable_nom: string
  statut: 'PLANIFIEE' | 'PREPARATION' | 'EN_COURS' | 'EN_RECOLTE' | 'CLOTUREE' | 'ANNULEE'
  notes?: string
  created_by?: string | null
  created_at?: string
}

export type TypeInterventionCulturale =
  | 'DEFRICHAGE'
  | 'LABOUR'
  | 'BILLONNAGE'
  | 'SEMIS_REPIQUAGE'
  | 'IRRIGATION'
  | 'DESHERBAGE'
  | 'FERTILISATION'
  | 'TRAITEMENT_PHYTO'
  | 'MAIN_OEUVRE'
  | 'AUTRE'

export interface AgroInterventionCulturale {
  id: string
  company_id: string
  sector_slug: string
  exploitation_id: string
  campagne_id: string
  installation_id: string
  type_intervention: TypeInterventionCulturale
  date_intervention: string
  intrant_lot_id?: string | null
  intrant_nom?: string
  dose_prevue: number
  quantite_reelle: number
  unite: string
  delai_securite_jours: number
  main_oeuvre_jours: number
  cout_main_oeuvre: number
  cout_intrant_estime: number
  intervenant_nom: string
  valide_par_pro?: string
  notes?: string
  created_at?: string
}

export interface AgroObservationCulturale {
  id: string
  company_id: string
  sector_slug: string
  campagne_id: string
  date_observation: string
  stade_ou_theme: 'LEVEE' | 'CROISSANCE' | 'MALADIE' | 'RAVAGEUR' | 'STRESS_HYDRIQUE' | 'DEGAT_CLIMATIQUE' | 'AUTRE'
  severite: 'INFO' | 'ATTENTION' | 'CRITIQUE'
  description: string
  recommandation_pro?: string
  photo_url?: string
  observateur_nom: string
  created_at?: string
}

export interface AgroRecolte {
  id: string
  company_id: string
  sector_slug: string
  exploitation_id: string
  atelier_id: string
  campagne_id: string
  installation_id: string
  production_stock_id?: string | null
  date_recolte: string
  equipe_nom: string
  unite: string
  quantite_brute: number
  quantite_commercialisable: number
  quantite_pertes: number
  qualite: string
  taux_humidite_pct?: number | null
  etat_post_recolte: 'FRAIS' | 'SECHE' | 'TRIE' | 'TRANSFORME' | 'PRET_VENTE'
  lieu_stockage?: string
  cout_recolte: number
  notes?: string
  created_at?: string
}

export const CONFIGURABLE_CULTURES_PRESETS = [
  { culture: 'Maïs', famille: 'Poacées (Céréales)', cycle: 105 },
  { culture: 'Riz', famille: 'Poacées (Céréales)', cycle: 120 },
  { culture: 'Soja', famille: 'Fabacées (Légumineuses)', cycle: 100 },
  { culture: 'Manioc', famille: 'Euphorbiacées (Tubercules)', cycle: 270 },
  { culture: 'Tomate', famille: 'Solanacées', cycle: 85 },
  { culture: 'Piment', famille: 'Solanacées', cycle: 110 },
  { culture: 'Oignon', famille: 'Amaryllidacées', cycle: 105 },
  { culture: 'Légumes feuilles', famille: 'Maraîchage', cycle: 45 },
  { culture: 'Ananas', famille: 'Broméliacées', cycle: 420 },
  { culture: 'Palmier à huile', famille: 'Arécacées', cycle: 365 },
]

// ─── TYPES PISCICULTURE ───────────────────────────────────────────────────────

export interface AgroPiscicultureCycle {
  id: string
  company_id: string
  sector_slug: string
  exploitation_id: string
  atelier_id: string
  installation_id: string
  lot_id?: string | null
  code_cycle: string
  espece: string
  origine_alevins?: string
  date_empoissonnement: string
  quantite_alevins: number
  poids_initial_moyen_g: number
  cout_alevins: number
  mortalites_cumulees: number
  retraits_echappees: number
  poids_moyen_actuel_g: number
  biomasse_estimee_kg: number
  aliment_cumule_kg: number
  cout_aliment_cumule: number
  seuil_temp_min: number
  seuil_temp_max: number
  seuil_ph_min: number
  seuil_ph_max: number
  seuil_oxygene_min: number
  responsable_nom: string
  statut: 'ACTIF' | 'EN_PECHE' | 'CLOTURE' | 'ARCHIVE'
  notes?: string
  created_at?: string
}

export interface AgroPiscicultureEau {
  id: string
  company_id: string
  sector_slug: string
  cycle_id: string
  installation_id: string
  date_mesure: string
  temperature_c?: number | null
  ph?: number | null
  oxygene_mg_l?: number | null
  transparence_cm?: number | null
  alerte_hors_seuil: boolean
  action_corrective?: string
  agent_nom: string
  created_at?: string
}

export interface AgroPiscicultureEchantillonnage {
  id: string
  company_id: string
  sector_slug: string
  cycle_id: string
  date_echantillonnage: string
  nb_poissons_peses: number
  poids_moyen_g: number
  biomasse_estimee_kg: number
  mortalites_periode: number
  echappees_periode: number
  aliment_periode_kg: number
  granulometrie?: string
  responsable_nom: string
  notes?: string
  created_at?: string
}

export interface AgroPisciculturePeche {
  id: string
  company_id: string
  sector_slug: string
  exploitation_id: string
  atelier_id: string
  cycle_id: string
  production_stock_id?: string | null
  type_peche: 'PARTIELLE' | 'FINALE'
  date_peche: string
  quantite_tetes?: number | null
  poids_total_peche_kg: number
  poids_vendable_kg: number
  pertes_kg: number
  poids_moyen_g?: number | null
  qualite: string
  frais_peche_glace_transport: number
  responsable_nom: string
  notes?: string
  created_at?: string
}

// ─── HELPERS PERSISTANCE ──────────────────────────────────────────────────────

const num = (v: any) => (Number.isFinite(Number(v)) ? Number(v) : 0)

function genUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0
    const v = c === 'x' ? r : (r & 0x3) | 0x8
    return v.toString(16)
  })
}

function isMissingErr(err: any): boolean {
  const msg = String(err?.message || '')
  return err?.code === '42P01' || err?.code === 'PGRST205' || err?.code === 'PGRST204' || msg.includes('does not exist') || msg.includes('schema cache')
}

function getLocal<T>(companyId: string, table: string): T[] {
  if (typeof window === 'undefined' || !companyId) return []
  try {
    const raw = localStorage.getItem(`gestio229_${table}_${companyId}`)
    return raw ? JSON.parse(raw) : []
  } catch {
    return []
  }
}

function setLocal<T>(companyId: string, table: string, rows: T[]): void {
  if (typeof window === 'undefined' || !companyId) return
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
  const row = { id: payload.id || genUuid(), ...payload, company_id: companyId, sector_slug: AGRO_SECTOR_SLUG, created_at: new Date().toISOString() }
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

async function updateTbl<T extends { id: string }>(companyId: string, table: string, id: string, patch: Partial<T>): Promise<T> {
  try {
    const { data, error } = await supabase.from(table).update(patch as any).eq('id', id).eq('company_id', companyId).select().single()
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

// ─── 1. AGRICULTURE : FONCTIONS MÉTIER & CALCULS PURS ────────────────────────

export function checkCropRotationAlert(
  historiqueParcelle: AgroCampagneCulture[],
  nouvelleCulture: string,
  nouvelleFamille?: string
): { warning: boolean; message: string | null } {
  if (!historiqueParcelle || historiqueParcelle.length === 0) return { warning: false, message: null }
  const sorted = [...historiqueParcelle].sort((a, b) => String(b.date_semis).localeCompare(String(a.date_semis)))
  const derniere = sorted[0]
  if (!derniere) return { warning: false, message: null }

  const c1 = derniere.culture.toLowerCase().trim()
  const c2 = nouvelleCulture.toLowerCase().trim()
  if (c1 === c2) {
    return {
      warning: true,
      message: `Succession identique détectée : la campagne précédente sur cette parcelle portait déjà sur « ${derniere.culture} » (${derniere.date_semis}). Vérifiez le plan de rotation.`,
    }
  }
  if (nouvelleFamille && derniere.famille_botanique && derniere.famille_botanique.toLowerCase() === nouvelleFamille.toLowerCase()) {
    return {
      warning: true,
      message: `Même famille botanique (${nouvelleFamille}) que la culture précédente (${derniere.culture}). Rotation recommandée avec un agronome.`,
    }
  }
  return { warning: false, message: null }
}

export function computeCampagneIndicators(
  campagne: AgroCampagneCulture,
  interventions: AgroInterventionCulturale[],
  recoltes: AgroRecolte[]
) {
  const cInterv = interventions.filter((i) => i.campagne_id === campagne.id)
  const cRec = recoltes.filter((r) => r.campagne_id === campagne.id)

  const totalBrut = cRec.reduce((s, r) => s + num(r.quantite_brute), 0)
  const totalCommercialisable = cRec.reduce((s, r) => s + num(r.quantite_commercialisable), 0)
  const totalPertes = cRec.reduce((s, r) => s + num(r.quantite_pertes), 0)
  const coutIntrants = cInterv.reduce((s, i) => s + num(i.cout_intrant_estime), 0)
  const coutMainOeuvre = cInterv.reduce((s, i) => s + num(i.cout_main_oeuvre), 0)
  const coutRecolte = cRec.reduce((s, r) => s + num(r.cout_recolte), 0)
  const coutTotal = coutIntrants + coutMainOeuvre + coutRecolte

  const supHa = num(campagne.superficie_ha)
  const rendementParHa = supHa > 0 ? Number((totalBrut / supHa).toFixed(2)) : 0
  const tauxPertesPct = totalBrut > 0 ? Number(((totalPertes / totalBrut) * 100).toFixed(2)) : 0
  const coutRevientUnitaire = totalCommercialisable > 0 ? Number((coutTotal / totalCommercialisable).toFixed(2)) : 0

  return {
    totalBrut,
    totalCommercialisable,
    totalPertes,
    tauxPertesPct,
    rendementParHa,
    coutIntrants,
    coutMainOeuvre,
    coutRecolte,
    coutTotal,
    coutRevientUnitaire,
  }
}

export function computePhytoSafetyAlerts(interventions: AgroInterventionCulturale[], refDate = new Date().toISOString().slice(0, 10)) {
  return interventions.filter((i) => {
    if (num(i.delai_securite_jours) <= 0) return false
    const d = new Date(i.date_intervention)
    d.setDate(d.getDate() + num(i.delai_securite_jours))
    const endIso = d.toISOString().slice(0, 10)
    return endIso > refDate
  })
}

export const fetchCampagnesCultures = (companyId: string) => fetchTbl<AgroCampagneCulture>(companyId, 'agro_campagnes_cultures', 'date_semis')
export const fetchInterventionsCulturales = (companyId: string) => fetchTbl<AgroInterventionCulturale>(companyId, 'agro_interventions_culturales', 'date_intervention')
export const fetchObservationsCulturales = (companyId: string) => fetchTbl<AgroObservationCulturale>(companyId, 'agro_observations_culturales', 'date_observation')
export const fetchRecoltes = (companyId: string) => fetchTbl<AgroRecolte>(companyId, 'agro_recoltes', 'date_recolte')

export async function creerCampagneCulture(
  companyId: string,
  input: Omit<AgroCampagneCulture, 'id' | 'company_id' | 'sector_slug' | 'code_campagne' | 'lot_id' | 'created_at'>,
  actor: AgroCoreActor
): Promise<AgroCampagneCulture> {
  const code = generateAgroRef('CAMP')
  const dSemis = new Date(input.date_semis)
  dSemis.setDate(dSemis.getDate() + num(input.cycle_prevu_jours || 90))
  const dateRecoltePrevue = input.date_recolte_prevue || dSemis.toISOString().slice(0, 10)

  const lot = await createAgroLot(
    companyId,
    {
      exploitation_id: input.exploitation_id,
      atelier_id: input.atelier_id,
      installation_id: input.installation_id,
      code_lot: code,
      libelle: `${input.culture} (${input.variete || 'Standard'})`,
      type_cycle: 'CAMPAGNE_CULTURE',
      espece_ou_culture: input.culture,
      variete_ou_souche: input.variete,
      date_debut: input.date_semis,
      date_fin_prevue: dateRecoltePrevue,
      quantite_initiale: num(input.superficie_ha),
      quantite_actuelle: num(input.superficie_ha),
      unite: 'hectare',
      responsable_nom: input.responsable_nom,
      statut: 'ACTIF',
    },
    actor
  )

  const created = await insertTbl<AgroCampagneCulture>(companyId, 'agro_campagnes_cultures', {
    ...input,
    code_campagne: code,
    lot_id: lot.id,
    date_recolte_prevue: dateRecoltePrevue,
    created_by: actor.userId || null,
  })

  await logAuditEvent({
    companyId,
    userId: actor.userId || undefined,
    userName: actor.userName,
    sector: AGRO_SECTOR_SLUG,
    module: 'agro_agriculture',
    action: 'CREATION_CAMPAGNE_CULTURE',
    description: `Campagne ${created.code_campagne} : ${created.culture} (${created.superficie_ha} ha)`,
    entityName: 'agro_campagnes_cultures',
    entityId: created.id,
  })
  return created
}

export async function enregistrerInterventionCulturale(
  companyId: string,
  input: Omit<AgroInterventionCulturale, 'id' | 'company_id' | 'sector_slug' | 'created_at'>,
  actor: AgroCoreActor
): Promise<AgroInterventionCulturale> {
  const created = await insertTbl<AgroInterventionCulturale>(companyId, 'agro_interventions_culturales', input)
  await logAuditEvent({
    companyId,
    userId: actor.userId || undefined,
    userName: actor.userName,
    sector: AGRO_SECTOR_SLUG,
    module: 'agro_agriculture',
    action: `INTERVENTION_${input.type_intervention}`,
    description: `${input.type_intervention} (${input.date_intervention}) — Réel: ${input.quantite_reelle} ${input.unite}`,
    entityName: 'agro_interventions_culturales',
    entityId: created.id,
  })
  return created
}

export async function enregistrerObservationCulturale(
  companyId: string,
  input: Omit<AgroObservationCulturale, 'id' | 'company_id' | 'sector_slug' | 'created_at'>
): Promise<AgroObservationCulturale> {
  return insertTbl<AgroObservationCulturale>(companyId, 'agro_observations_culturales', input)
}

export async function enregistrerRecolteAvecStock(
  companyId: string,
  input: Omit<AgroRecolte, 'id' | 'company_id' | 'sector_slug' | 'production_stock_id' | 'created_at'>,
  cultureLabel: string,
  lotId: string | null | undefined,
  coutRevientUnitaireEstime: number,
  actor: AgroCoreActor
): Promise<{ recolte: AgroRecolte; stockProduction: AgroStockProduction }> {
  const etatMap: Record<AgroRecolte['etat_post_recolte'], AgroStockProduction['etat_produit']> = {
    FRAIS: 'FRAIS',
    SECHE: 'SECHE',
    TRIE: 'TRIE',
    TRANSFORME: 'TRANSFORME',
    PRET_VENTE: 'PRET_VENTE',
  }

  const stockProd = await enregistrerStockProduction(
    companyId,
    {
      exploitation_id: input.exploitation_id,
      atelier_id: input.atelier_id,
      installation_id: input.installation_id,
      lot_id: lotId || null,
      categorie_production: 'RECOLTE_AGRICOLE',
      designation: `Récolte ${cultureLabel}`,
      etat_produit: etatMap[input.etat_post_recolte] || 'FRAIS',
      calibre_ou_qualite: input.qualite,
      taux_humidite_pct: input.taux_humidite_pct ?? null,
      date_collecte: input.date_recolte,
      unite: input.unite,
      quantite_brute: num(input.quantite_brute),
      quantite_commercialisable_triee: num(input.quantite_commercialisable),
      quantite_cassee_ou_declassee: 0,
      quantite_autoconsommee: 0,
      quantite_transformee: 0,
      quantite_perdue: num(input.quantite_pertes),
      cout_revient_unitaire: coutRevientUnitaireEstime,
      responsable_nom: input.equipe_nom || actor.userName,
      notes: input.lieu_stockage ? `Stocké à : ${input.lieu_stockage}` : undefined,
    },
    actor
  )

  const recolte = await insertTbl<AgroRecolte>(companyId, 'agro_recoltes', {
    ...input,
    production_stock_id: stockProd.id,
  })

  return { recolte, stockProduction: stockProd }
}

// ─── 2. PISCICULTURE : EAU, ÉCHANTILLONNAGES & PÊCHES ────────────────────────

export function evaluateWaterThresholds(
  cycle: AgroPiscicultureCycle,
  mesure: { temperature_c?: number | null; ph?: number | null; oxygene_mg_l?: number | null }
): { horsSeuil: boolean; raisons: string[] } {
  const raisons: string[] = []
  if (mesure.temperature_c != null) {
    if (mesure.temperature_c < cycle.seuil_temp_min || mesure.temperature_c > cycle.seuil_temp_max) {
      raisons.push(`Température ${mesure.temperature_c}°C hors seuil (${cycle.seuil_temp_min}-${cycle.seuil_temp_max}°C)`)
    }
  }
  if (mesure.ph != null) {
    if (mesure.ph < cycle.seuil_ph_min || mesure.ph > cycle.seuil_ph_max) {
      raisons.push(`pH ${mesure.ph} hors seuil (${cycle.seuil_ph_min}-${cycle.seuil_ph_max})`)
    }
  }
  if (mesure.oxygene_mg_l != null && mesure.oxygene_mg_l < cycle.seuil_oxygene_min) {
    raisons.push(`Oxygène ${mesure.oxygene_mg_l} mg/L < ${cycle.seuil_oxygene_min} mg/L`)
  }
  return { horsSeuil: raisons.length > 0, raisons }
}

/**
 * Calcule les indicateurs d'un cycle piscicole en séparant STRICTEMENT :
 * - biomasse vivante estimée dans le bassin
 * - stock pêché (agro_stock_production)
 * - stock commercialisable disponible à la vente (agro_stock_commercialisable)
 */
export function computeCyclePiscicoleIndicators(
  cycle: AgroPiscicultureCycle,
  peches: AgroPisciculturePeche[],
  commercialisables: AgroStockCommercialisable[]
) {
  const cyclePeches = peches.filter((p) => p.cycle_id === cycle.id)
  const pecheTetes = cyclePeches.reduce((s, p) => s + num(p.quantite_tetes), 0)
  const totalPecheKg = cyclePeches.reduce((s, p) => s + num(p.poids_total_peche_kg), 0)
  const totalVendablePecheKg = cyclePeches.reduce((s, p) => s + num(p.poids_vendable_kg), 0)
  const fraisPeche = cyclePeches.reduce((s, p) => s + num(p.frais_peche_glace_transport), 0)

  const effectifVivantEstime = Math.max(
    0,
    num(cycle.quantite_alevins) - num(cycle.mortalites_cumulees) - num(cycle.retraits_echappees) - pecheTetes
  )
  const biomasseVivanteEstimeeKg = Number(((effectifVivantEstime * num(cycle.poids_moyen_actuel_g)) / 1000).toFixed(2))

  const cycleComms = commercialisables.filter((c) => cycle.lot_id && c.lot_id === cycle.lot_id)
  const totalLibereVenteKg = cycleComms.reduce((s, c) => s + num(c.quantite_liberee), 0)
  const totalVenduKg = cycleComms.reduce((s, c) => s + num(c.quantite_vendue), 0)
  const stockPecheDisponibleKg = cycleComms.reduce((s, c) => s + computeCommercialisableAvailable(c), 0)

  const coutTotalCycle = num(cycle.cout_alevins) + num(cycle.cout_aliment_cumule) + fraisPeche
  const denomKg = totalVendablePecheKg > 0 ? totalVendablePecheKg : biomasseVivanteEstimeeKg
  const coutRevientParKg = denomKg > 0 ? Number((coutTotalCycle / denomKg).toFixed(2)) : 0
  const tauxMortalitePct = cycle.quantite_alevins > 0 ? Number(((num(cycle.mortalites_cumulees) / cycle.quantite_alevins) * 100).toFixed(2)) : 0

  return {
    effectifVivantEstime,
    biomasseVivanteEstimeeKg,
    totalPecheKg,
    totalVendablePecheKg,
    totalLibereVenteKg,
    totalVenduKg,
    stockPecheDisponibleKg,
    coutTotalCycle,
    coutRevientParKg,
    tauxMortalitePct,
  }
}

export const fetchCyclesPiscicoles = (companyId: string) => fetchTbl<AgroPiscicultureCycle>(companyId, 'agro_pisciculture_cycles', 'date_empoissonnement')
export const fetchMesuresEau = (companyId: string) => fetchTbl<AgroPiscicultureEau>(companyId, 'agro_pisciculture_eau', 'date_mesure')
export const fetchEchantillonnagesPiscicoles = (companyId: string) => fetchTbl<AgroPiscicultureEchantillonnage>(companyId, 'agro_pisciculture_echantillonnages', 'date_echantillonnage')
export const fetchPechesPiscicoles = (companyId: string) => fetchTbl<AgroPisciculturePeche>(companyId, 'agro_pisciculture_peches', 'date_peche')

export async function creerCyclePiscicole(
  companyId: string,
  input: Omit<
    AgroPiscicultureCycle,
    'id' | 'company_id' | 'sector_slug' | 'code_cycle' | 'lot_id' | 'mortalites_cumulees' | 'retraits_echappees' | 'poids_moyen_actuel_g' | 'biomasse_estimee_kg' | 'aliment_cumule_kg' | 'cout_aliment_cumule' | 'created_at'
  >,
  actor: AgroCoreActor
): Promise<AgroPiscicultureCycle> {
  const code = generateAgroRef('PISC')
  const lot = await createAgroLot(
    companyId,
    {
      exploitation_id: input.exploitation_id,
      atelier_id: input.atelier_id,
      installation_id: input.installation_id,
      code_lot: code,
      libelle: `${input.espece} — Empoissonnement ${input.date_empoissonnement}`,
      type_cycle: 'CYCLE_PISCICOLE',
      espece_ou_culture: input.espece,
      variete_ou_souche: input.origine_alevins,
      date_debut: input.date_empoissonnement,
      quantite_initiale: input.quantite_alevins,
      quantite_actuelle: input.quantite_alevins,
      unite: 'tête',
      responsable_nom: input.responsable_nom,
      statut: 'ACTIF',
    },
    actor
  )

  const biomasseInitKg = Number(((input.quantite_alevins * num(input.poids_initial_moyen_g)) / 1000).toFixed(2))
  return insertTbl<AgroPiscicultureCycle>(companyId, 'agro_pisciculture_cycles', {
    ...input,
    code_cycle: code,
    lot_id: lot.id,
    mortalites_cumulees: 0,
    retraits_echappees: 0,
    poids_moyen_actuel_g: num(input.poids_initial_moyen_g),
    biomasse_estimee_kg: biomasseInitKg,
    aliment_cumule_kg: 0,
    cout_aliment_cumule: 0,
  })
}

export async function enregistrerMesureEau(
  companyId: string,
  cycle: AgroPiscicultureCycle,
  input: Omit<AgroPiscicultureEau, 'id' | 'company_id' | 'sector_slug' | 'alerte_hors_seuil' | 'created_at'>
): Promise<AgroPiscicultureEau> {
  const check = evaluateWaterThresholds(cycle, input)
  return insertTbl<AgroPiscicultureEau>(companyId, 'agro_pisciculture_eau', {
    ...input,
    alerte_hors_seuil: check.horsSeuil,
  })
}

export async function enregistrerEchantillonnagePiscicole(
  companyId: string,
  cycle: AgroPiscicultureCycle,
  input: Omit<AgroPiscicultureEchantillonnage, 'id' | 'company_id' | 'sector_slug' | 'biomasse_estimee_kg' | 'created_at'>
): Promise<{ echantillonnage: AgroPiscicultureEchantillonnage; cycle: AgroPiscicultureCycle }> {
  const nextMort = num(cycle.mortalites_cumulees) + num(input.mortalites_periode)
  const nextRetraits = num(cycle.retraits_echappees) + num(input.echappees_periode)
  const vivantEstime = Math.max(0, num(cycle.quantite_alevins) - nextMort - nextRetraits)
  const biomasseKg = Number(((vivantEstime * num(input.poids_moyen_g)) / 1000).toFixed(2))

  const ech = await insertTbl<AgroPiscicultureEchantillonnage>(companyId, 'agro_pisciculture_echantillonnages', {
    ...input,
    biomasse_estimee_kg: biomasseKg,
  })

  const updatedCycle = await updateTbl<AgroPiscicultureCycle>(companyId, 'agro_pisciculture_cycles', cycle.id, {
    mortalites_cumulees: nextMort,
    retraits_echappees: nextRetraits,
    poids_moyen_actuel_g: num(input.poids_moyen_g),
    biomasse_estimee_kg: biomasseKg,
    aliment_cumule_kg: num(cycle.aliment_cumule_kg) + num(input.aliment_periode_kg),
  })

  return { echantillonnage: ech, cycle: updatedCycle }
}

export async function enregistrerPechePiscicole(
  companyId: string,
  cycle: AgroPiscicultureCycle,
  input: Omit<AgroPisciculturePeche, 'id' | 'company_id' | 'sector_slug' | 'production_stock_id' | 'created_at'>,
  actor: AgroCoreActor
): Promise<{ peche: AgroPisciculturePeche; stockProduction: AgroStockProduction }> {
  const stockProd = await enregistrerStockProduction(
    companyId,
    {
      exploitation_id: input.exploitation_id,
      atelier_id: input.atelier_id,
      installation_id: cycle.installation_id,
      lot_id: cycle.lot_id || null,
      categorie_production: 'POISSON_PECHE',
      designation: `Pêche ${cycle.espece} (${cycle.code_cycle})`,
      etat_produit: 'FRAIS',
      calibre_ou_qualite: input.qualite,
      date_collecte: input.date_peche,
      unite: 'kg',
      quantite_brute: num(input.poids_total_peche_kg),
      quantite_commercialisable_triee: num(input.poids_vendable_kg),
      quantite_cassee_ou_declassee: 0,
      quantite_autoconsommee: 0,
      quantite_transformee: 0,
      quantite_perdue: num(input.pertes_kg),
      cout_revient_unitaire: 0,
      responsable_nom: input.responsable_nom || actor.userName,
      notes: `Pêche ${input.type_peche}`,
    },
    actor
  )

  const peche = await insertTbl<AgroPisciculturePeche>(companyId, 'agro_pisciculture_peches', {
    ...input,
    production_stock_id: stockProd.id,
  })

  if (input.type_peche === 'FINALE') {
    await updateTbl<AgroPiscicultureCycle>(companyId, 'agro_pisciculture_cycles', cycle.id, { statut: 'CLOTURE' })
  } else {
    await updateTbl<AgroPiscicultureCycle>(companyId, 'agro_pisciculture_cycles', cycle.id, { statut: 'EN_PECHE' })
  }

  return { peche, stockProduction: stockProd }
}
