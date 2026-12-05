// =============================================================================
// GESTIO 229 SaaS — SERVICE ÉLEVAGE : AVICULTURE, PORCS, SANITAIRE & EXTENSIBLE (ÉTAPE 4)
// =============================================================================
// 1. Aviculture Poulets de Chair : bandes, suivi quotidien + alertes humaines,
//    pesées, coûts, comparatif bandes, liaison cheptel vivant / commercialisable
// 2. Aviculture Poules Pondeuses : lots, collectes œufs -> agro_stock_production,
//    taux de ponte paramétré, taux de casse, coût par œuf et plateau
// 3. Élevage Porcin : identification individuelle/lot, généalogie mère/père,
//    reproduction, gestation, mise bas, portée et sevrage
// 4. Registre sanitaire configurable & délais d'attente
// 5. Autres espèces extensibles (Bovins, Ovins/Caprins, Lapins, Canards/Dindons...)
// =============================================================================

import { supabase } from '../../lib/supabase'
import { logAuditEvent } from '../auditService'
import {
  AGRO_SECTOR_SLUG,
  AgroCoreActor,
  AgroLot,
  createAgroLot,
  generateAgroRef,
} from './agroCoreService'
import {
  AgroStockVivantMouvement,
  AgroStockCommercialisable,
  AgroIntrantMouvement,
  AgroInventaire,
  computeLotVivantSummary,
  enregistrerMouvementVivant,
  enregistrerStockProduction,
} from './agroStocksService'

// ─── TYPES AVICULTURE ─────────────────────────────────────────────────────────

export interface AgroAvicultureBande {
  id: string
  company_id: string
  sector_slug: string
  exploitation_id: string
  atelier_id: string
  installation_id?: string | null
  lot_id?: string | null
  type_aviculture: 'CHAIR' | 'PONDEUSES'
  code_bande: string
  nom_bande: string
  souche: string
  fournisseur_couvoir?: string
  document_provenance_ref?: string
  date_arrivee: string
  age_initial_jours: number
  effectif_initial: number
  prix_unitaire_sujet: number
  cout_transport: number
  autres_charges_mise_en_place: number
  objectif_duree_jours: number
  objectif_poids_final_g: number
  objectif_taux_ponte_pct: number
  seuil_alerte_mortalite_jour_pct: number
  phase_actuelle: string
  responsable_nom: string
  statut: 'ACTIVE' | 'EN_PONTE' | 'PRETE_VENTE' | 'CLOTUREE' | 'ARCHIVE'
  notes?: string
  created_at?: string
}

export interface AgroAvicultureSuiviQuotidien {
  id: string
  company_id: string
  sector_slug: string
  bande_id: string
  date_suivi: string
  effectif_observe: number
  mortalites: number
  reformes: number
  disparitions: number
  phase_aliment: 'DEMARRAGE' | 'CROISSANCE' | 'FINITION' | 'PONTE' | 'PREPARATION'
  aliment_reference?: string
  aliment_lot?: string
  aliment_distribue_kg: number
  eau_consommee_litres: number
  temperature_saisie_c?: number | null
  alerte_variation: boolean
  observations?: string
  agent_nom: string
  created_at?: string
}

export interface AgroAviculturePesee {
  id: string
  company_id: string
  sector_slug: string
  bande_id: string
  date_pesee: string
  age_jours: number
  taille_echantillon: number
  poids_moyen_g: number
  poids_min_g?: number | null
  poids_max_g?: number | null
  homogeneite_pct?: number | null
  objectif_eleveur_g?: number | null
  responsable_nom: string
  notes?: string
  created_at?: string
}

export interface AgroPondeusesCollecte {
  id: string
  company_id: string
  sector_slug: string
  exploitation_id: string
  atelier_id: string
  bande_id: string
  production_stock_id?: string | null
  date_collecte: string
  tournee: string
  effectif_poules_presentes: number
  oeufs_total_collectes: number
  oeufs_commercialisables: number
  oeufs_casses: number
  oeufs_feles: number
  oeufs_sales: number
  oeufs_declasses: number
  oeufs_autoconsommes: number
  oeufs_transformes: number
  oeufs_perdus: number
  calibre: string
  nb_plateaux_30: number
  taux_ponte_pct: number
  agent_nom: string
  notes?: string
  created_at?: string
}

// ─── TYPES PORCINS ────────────────────────────────────────────────────────────

export type CategoriePorcin = 'PORCELET' | 'CROISSANCE' | 'ENGRAISSEMENT' | 'TRUIE' | 'VERRAT' | 'REPRODUCTEUR'

export interface AgroPorcinAnimal {
  id: string
  company_id: string
  sector_slug: string
  exploitation_id: string
  atelier_id: string
  installation_id?: string | null
  lot_id?: string | null
  identifiant_unique: string
  nom_ou_boucle?: string
  sexe: 'MALE' | 'FEMELLE' | 'INDETERMINE'
  race?: string
  categorie: CategoriePorcin
  date_naissance_ou_entree: string
  origine?: string
  mere_id?: string | null
  mere_code?: string
  pere_id?: string | null
  pere_code?: string
  poids_actuel_kg: number
  statut: 'ACTIF' | 'GESTATION' | 'ALLAITEMENT' | 'PRET_VENTE' | 'VENDU' | 'REFORME' | 'DECEDE'
  notes?: string
  created_at?: string
}

export interface AgroPorcinReproduction {
  id: string
  company_id: string
  sector_slug: string
  exploitation_id: string
  atelier_id: string
  truie_id: string
  truie_code: string
  verrat_id?: string | null
  verrat_code?: string
  type_saillie: 'SAILLIE_NATURELLE' | 'INSEMINATION'
  date_chaleur?: string | null
  date_saillie: string
  date_mise_bas_prevue?: string | null
  resultat_gestation: 'EN_ATTENTE' | 'CONFIRMEE' | 'ECHOUEE' | 'MISE_BAS_EFFECTUEE'
  date_mise_bas_reelle?: string | null
  nes_vivants: number
  mort_nes: number
  pertes_maternite: number
  date_sevrage?: string | null
  nb_sevres: number
  poids_moyen_sevrage_kg?: number | null
  lot_destination_id?: string | null
  intervenant_nom: string
  notes?: string
  created_at?: string
}

// ─── TYPES SANITAIRE & ESPÈCES EXTENSIBLES ────────────────────────────────────

export interface AgroSanitaireEvenement {
  id: string
  company_id: string
  sector_slug: string
  exploitation_id: string
  atelier_id?: string | null
  installation_id?: string | null
  lot_id?: string | null
  cible_label: string
  type_evenement: 'VACCINATION' | 'PROPHYLAXIE' | 'TRAITEMENT_PRESCRIT' | 'CONSULTATION_VET' | 'OBSERVATION_SYMPTOME' | 'BIOSECURITE'
  date_evenement: string
  symptomes_rapportes?: string
  produit_utilise?: string
  lot_produit?: string
  dose_prescrite?: string
  delai_attente_jours: number
  fin_delai_attente?: string | null
  prescripteur_vet?: string
  intervenant_nom: string
  resultat_observe?: string
  document_ref?: string
  statut: 'PLANIFIE' | 'REALISE' | 'ANNULE'
  created_at?: string
}

export type GroupeEspeceExtensible = 'BOVINS' | 'OVINS_CAPRINS' | 'LAPINS' | 'CANARDS_DINDONS' | 'AUTRE'

export interface AgroEspeceConfig {
  id: string
  company_id: string
  sector_slug: string
  code_espece: string
  nom_espece: string
  groupe_type: GroupeEspeceExtensible
  unite_principale: string
  etapes_production: string[]
  champs_actifs: string[] // ex: ['poids', 'paturage', 'lait', 'velage']
  indicateurs_actifs: string[]
  is_active: boolean
  created_at?: string
}

export interface AgroAutreElevageSuivi {
  id: string
  company_id: string
  sector_slug: string
  exploitation_id: string
  atelier_id: string
  espece_config_id?: string | null
  lot_id?: string | null
  espece_nom: string
  date_evenement: string
  type_evenement: string
  effectif_concerne: number
  poids_moyen_kg?: number | null
  production_lait_litres?: number | null
  production_oeufs_unites?: number | null
  donnees_specifiques: Record<string, any>
  observations?: string
  responsable_nom: string
  created_at?: string
}

export const DEFAULT_ESPECES_CONFIGS: Array<Omit<AgroEspeceConfig, 'id' | 'company_id' | 'sector_slug' | 'created_at'>> = [
  {
    code_espece: 'BOVINS',
    nom_espece: 'Bovins (Lait / Viande)',
    groupe_type: 'BOVINS',
    unite_principale: 'tête',
    etapes_production: ['Veau', 'Génisse / Taurillon', 'Vache laitière / Taureau', 'Engraissement', 'Réforme'],
    champs_actifs: ['effectif', 'poids', 'lait', 'paturage', 'reproduction'],
    indicateurs_actifs: ['effectif_troupeau', 'production_lait_litres', 'velages', 'poids_moyen'],
    is_active: true,
  },
  {
    code_espece: 'OVINS_CAPRINS',
    nom_espece: 'Ovins & Caprins (Moutons / Chèvres)',
    groupe_type: 'OVINS_CAPRINS',
    unite_principale: 'tête',
    etapes_production: ['Agneau / Chevreau', 'Croissance / Pâturage', 'Reproducteur', 'Engraissement'],
    champs_actifs: ['effectif', 'poids', 'paturage', 'reproduction'],
    indicateurs_actifs: ['effectif_troupeau', 'mises_bas', 'mortalite', 'poids_moyen'],
    is_active: true,
  },
  {
    code_espece: 'LAPINS',
    nom_espece: 'Lapins (Cuniculture)',
    groupe_type: 'LAPINS',
    unite_principale: 'tête',
    etapes_production: ['Lapereau', 'Sevrage', 'Engraissement', 'Reproducteur (Clapier)'],
    champs_actifs: ['effectif', 'poids', 'cage_clapier', 'reproduction'],
    indicateurs_actifs: ['portees', 'sevres', 'mortalite', 'poids_moyen'],
    is_active: true,
  },
  {
    code_espece: 'CANARDS_DINDONS',
    nom_espece: 'Canards & Dindons',
    groupe_type: 'CANARDS_DINDONS',
    unite_principale: 'tête',
    etapes_production: ['Démarrage', 'Croissance', 'Finition / Ponte'],
    champs_actifs: ['effectif', 'poids', 'oeufs'],
    indicateurs_actifs: ['effectif_present', 'mortalite', 'poids_moyen', 'oeufs_collectes'],
    is_active: true,
  },
]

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

// ─── 1. AVICULTURE : CALCULS & OPÉRATIONS ────────────────────────────────────

export function computeTauxPontePct(oeufsCollectes: number, effectifMoyenPoules: number): number {
  if (num(effectifMoyenPoules) <= 0) return 0
  return Number(((num(oeufsCollectes) / num(effectifMoyenPoules)) * 100).toFixed(2))
}

export function computeBandeAvicoleIndicators(
  bande: AgroAvicultureBande,
  lots: AgroLot[],
  vivantMvts: AgroStockVivantMouvement[],
  commercialisables: AgroStockCommercialisable[],
  inventaires: AgroInventaire[],
  suivis: AgroAvicultureSuiviQuotidien[],
  pesees: AgroAviculturePesee[],
  collectes: AgroPondeusesCollecte[],
  intrantMvts: AgroIntrantMouvement[]
) {
  const lot = lots.find((l) => l.id === bande.lot_id) || ({
    id: bande.lot_id || bande.id,
    quantite_initiale: bande.effectif_initial,
  } as AgroLot)

  const stockSummary = computeLotVivantSummary(lot, vivantMvts, commercialisables, inventaires)
  const bSuivis = suivis.filter((s) => s.bande_id === bande.id)
  const bPesees = [...pesees.filter((p) => p.bande_id === bande.id)].sort((a, b) =>
    String(b.date_pesee).localeCompare(String(a.date_pesee))
  )
  const bCollectes = collectes.filter((c) => c.bande_id === bande.id)

  const alimentDistribueKg = bSuivis.reduce((s, x) => s + num(x.aliment_distribue_kg), 0)
  const dernierPoidsG = bPesees[0] ? num(bPesees[0].poids_moyen_g) : 0

  // Coût d'aliment réellement consommé via sorties magasin vers ce lot/atelier (sans double charge)
  const coutAlimentSorties = intrantMvts
    .filter((m) => m.sens === 'SORTIE' && m.statut_validation === 'VALIDE' && (m.lot_destination_id === bande.lot_id || m.atelier_destination_id === bande.atelier_id))
    .reduce((s, m) => s + num(m.valeur_totale), 0)

  const coutPoussins = num(bande.effectif_initial) * num(bande.prix_unitaire_sujet)
  const coutTotalBande = coutPoussins + num(bande.cout_transport) + num(bande.autres_charges_mise_en_place) + coutAlimentSorties
  const effectifPresent = stockSummary.effectifTheorique || bande.effectif_initial
  const coutParSujet = effectifPresent > 0 ? Math.round(coutTotalBande / effectifPresent) : 0

  const totalOeufs = bCollectes.reduce((s, c) => s + num(c.oeufs_total_collectes), 0)
  const totalOeufsVendables = bCollectes.reduce((s, c) => s + num(c.oeufs_commercialisables), 0)
  const totalOeufsCasses = bCollectes.reduce((s, c) => s + num(c.oeufs_casses) + num(c.oeufs_feles), 0)
  const tauxCassePct = totalOeufs > 0 ? Number(((totalOeufsCasses / totalOeufs) * 100).toFixed(2)) : 0
  const totalPlateaux = Number((totalOeufsVendables / 30).toFixed(2))
  const tauxPonteMoyenPct =
    bCollectes.length > 0
      ? Number((bCollectes.reduce((s, c) => s + num(c.taux_ponte_pct), 0) / bCollectes.length).toFixed(2))
      : 0

  const coutParOeuf = totalOeufsVendables > 0 ? Number((coutTotalBande / totalOeufsVendables).toFixed(2)) : 0
  const coutParPlateau = totalPlateaux > 0 ? Math.round(coutTotalBande / totalPlateaux) : 0

  return {
    stockSummary,
    alimentDistribueKg,
    dernierPoidsG,
    coutPoussins,
    coutAlimentSorties,
    coutTotalBande,
    coutParSujet,
    totalOeufs,
    totalOeufsVendables,
    totalOeufsCasses,
    tauxCassePct,
    totalPlateaux,
    tauxPonteMoyenPct,
    coutParOeuf,
    coutParPlateau,
    alertesSuivi: bSuivis.filter((s) => s.alerte_variation).length,
  }
}

export const fetchBandesAviculture = (companyId: string) => fetchTbl<AgroAvicultureBande>(companyId, 'agro_aviculture_bandes', 'date_arrivee')
export const fetchSuivisAvicoles = (companyId: string) => fetchTbl<AgroAvicultureSuiviQuotidien>(companyId, 'agro_aviculture_suivi_quotidien', 'date_suivi')
export const fetchPeseesAvicoles = (companyId: string) => fetchTbl<AgroAviculturePesee>(companyId, 'agro_aviculture_pesees', 'date_pesee')
export const fetchCollectesOeufs = (companyId: string) => fetchTbl<AgroPondeusesCollecte>(companyId, 'agro_pondeuses_collectes', 'date_collecte')

export async function creerBandeAviculture(
  companyId: string,
  input: Omit<AgroAvicultureBande, 'id' | 'company_id' | 'sector_slug' | 'code_bande' | 'lot_id' | 'created_at'>,
  actor: AgroCoreActor
): Promise<AgroAvicultureBande> {
  const code = generateAgroRef(input.type_aviculture === 'CHAIR' ? 'BDC' : 'PND')
  const lot = await createAgroLot(
    companyId,
    {
      exploitation_id: input.exploitation_id,
      atelier_id: input.atelier_id,
      installation_id: input.installation_id || null,
      code_lot: code,
      libelle: input.nom_bande,
      type_cycle: input.type_aviculture === 'CHAIR' ? 'BANDE_CHAIR' : 'LOT_PONDEUSES',
      espece_ou_culture: input.type_aviculture === 'CHAIR' ? 'Poulets de chair' : 'Poules pondeuses',
      variete_ou_souche: input.souche,
      date_debut: input.date_arrivee,
      quantite_initiale: input.effectif_initial,
      quantite_actuelle: input.effectif_initial,
      unite: 'tête',
      responsable_nom: input.responsable_nom,
      statut: 'ACTIF',
    },
    actor
  )

  await enregistrerMouvementVivant(
    companyId,
    {
      exploitation_id: input.exploitation_id,
      atelier_id: input.atelier_id,
      installation_id: input.installation_id || null,
      lot_id: lot.id,
      type_mouvement: 'ENTREE_INITIALE',
      sens: 'PLUS',
      quantite: input.effectif_initial,
      unite: 'tête',
      poids_total_kg: 0,
      cout_unitaire: input.prix_unitaire_sujet,
      date_mouvement: new Date().toISOString(),
      motif: `Mise en place bande ${code} (${input.fournisseur_couvoir || 'Couvoir'})`,
      piece_justificative: input.document_provenance_ref,
      responsable_nom: input.responsable_nom,
      statut_validation: 'VALIDE',
    },
    actor
  )

  return insertTbl<AgroAvicultureBande>(companyId, 'agro_aviculture_bandes', {
    ...input,
    code_bande: code,
    lot_id: lot.id,
  })
}

export async function enregistrerSuiviQuotidienAvicole(
  companyId: string,
  bande: AgroAvicultureBande,
  input: Omit<AgroAvicultureSuiviQuotidien, 'id' | 'company_id' | 'sector_slug' | 'alerte_variation' | 'created_at'>,
  actor: AgroCoreActor
): Promise<AgroAvicultureSuiviQuotidien> {
  const baseEff = Math.max(1, num(input.effectif_observe) || num(bande.effectif_initial))
  const tauxMortJourPct = (num(input.mortalites) / baseEff) * 100
  const alerte = tauxMortJourPct >= num(bande.seuil_alerte_mortalite_jour_pct || 1.5)

  const suivi = await insertTbl<AgroAvicultureSuiviQuotidien>(companyId, 'agro_aviculture_suivi_quotidien', {
    ...input,
    alerte_variation: alerte,
  })

  if (bande.lot_id) {
    if (num(input.mortalites) > 0) {
      await enregistrerMouvementVivant(
        companyId,
        {
          exploitation_id: bande.exploitation_id,
          atelier_id: bande.atelier_id,
          installation_id: bande.installation_id || null,
          lot_id: bande.lot_id,
          type_mouvement: 'MORTALITE',
          sens: 'MOINS',
          quantite: num(input.mortalites),
          unite: 'tête',
          poids_total_kg: 0,
          cout_unitaire: 0,
          date_mouvement: new Date().toISOString(),
          motif: `Suivi quotidien ${input.date_suivi}${input.observations ? ` : ${input.observations}` : ''}`,
          responsable_nom: input.agent_nom,
          statut_validation: 'VALIDE',
        },
        actor
      )
    }
    if (num(input.reformes) > 0) {
      await enregistrerMouvementVivant(
        companyId,
        {
          exploitation_id: bande.exploitation_id,
          atelier_id: bande.atelier_id,
          installation_id: bande.installation_id || null,
          lot_id: bande.lot_id,
          type_mouvement: 'REFORME',
          sens: 'MOINS',
          quantite: num(input.reformes),
          unite: 'tête',
          poids_total_kg: 0,
          cout_unitaire: 0,
          date_mouvement: new Date().toISOString(),
          motif: `Réforme suivi ${input.date_suivi}`,
          responsable_nom: input.agent_nom,
          statut_validation: 'VALIDE',
        },
        actor
      )
    }
    if (num(input.disparitions) > 0) {
      await enregistrerMouvementVivant(
        companyId,
        {
          exploitation_id: bande.exploitation_id,
          atelier_id: bande.atelier_id,
          installation_id: bande.installation_id || null,
          lot_id: bande.lot_id,
          type_mouvement: 'DISPARITION',
          sens: 'MOINS',
          quantite: num(input.disparitions),
          unite: 'tête',
          poids_total_kg: 0,
          cout_unitaire: 0,
          date_mouvement: new Date().toISOString(),
          motif: `Disparition constatée ${input.date_suivi}`,
          responsable_nom: input.agent_nom,
          statut_validation: 'VALIDE',
        },
        actor
      )
    }
  }

  return suivi
}

export async function enregistrerPeseeAvicole(
  companyId: string,
  input: Omit<AgroAviculturePesee, 'id' | 'company_id' | 'sector_slug' | 'created_at'>
): Promise<AgroAviculturePesee> {
  return insertTbl<AgroAviculturePesee>(companyId, 'agro_aviculture_pesees', input)
}

export async function enregistrerCollecteOeufs(
  companyId: string,
  bande: AgroAvicultureBande,
  input: Omit<
    AgroPondeusesCollecte,
    'id' | 'company_id' | 'sector_slug' | 'production_stock_id' | 'nb_plateaux_30' | 'taux_ponte_pct' | 'created_at'
  >,
  actor: AgroCoreActor
): Promise<AgroPondeusesCollecte> {
  const nbPlateaux = Number((num(input.oeufs_commercialisables) / 30).toFixed(2))
  const tauxPonte = computeTauxPontePct(input.oeufs_total_collectes, input.effectif_poules_presentes)
  const plateauxBrut = Number((num(input.oeufs_total_collectes) / 30).toFixed(2))
  const plateauxPerdus = Number(
    ((num(input.oeufs_casses) + num(input.oeufs_feles) + num(input.oeufs_perdus)) / 30).toFixed(2)
  )

  const stockProd = await enregistrerStockProduction(
    companyId,
    {
      exploitation_id: input.exploitation_id,
      atelier_id: input.atelier_id,
      installation_id: bande.installation_id || null,
      lot_id: bande.lot_id || null,
      categorie_production: 'OEUFS',
      designation: `Œufs ${bande.nom_bande} (${input.calibre})`,
      etat_produit: 'TRIE',
      calibre_ou_qualite: input.calibre,
      date_collecte: input.date_collecte,
      unite: 'plateau',
      quantite_brute: plateauxBrut,
      quantite_commercialisable_triee: nbPlateaux,
      quantite_cassee_ou_declassee: Number(((num(input.oeufs_casses) + num(input.oeufs_feles) + num(input.oeufs_declasses)) / 30).toFixed(2)),
      quantite_autoconsommee: Number((num(input.oeufs_autoconsommes) / 30).toFixed(2)),
      quantite_transformee: Number((num(input.oeufs_transformes) / 30).toFixed(2)),
      quantite_perdue: plateauxPerdus,
      cout_revient_unitaire: 0,
      responsable_nom: input.agent_nom,
      notes: `Tournée ${input.tournee} — ${input.oeufs_total_collectes} œufs (${tauxPonte}%)`,
    },
    actor
  )

  return insertTbl<AgroPondeusesCollecte>(companyId, 'agro_pondeuses_collectes', {
    ...input,
    production_stock_id: stockProd.id,
    nb_plateaux_30: nbPlateaux,
    taux_ponte_pct: tauxPonte,
  })
}

// ─── 2. PORCINS : ANIMAUX, GÉNÉALOGIE & REPRODUCTION ──────────────────────────

export const fetchPorcinsAnimaux = (companyId: string) => fetchTbl<AgroPorcinAnimal>(companyId, 'agro_porcins_animaux', 'created_at')
export const fetchPorcinsReproductions = (companyId: string) => fetchTbl<AgroPorcinReproduction>(companyId, 'agro_porcins_reproductions', 'date_saillie')

export async function creerPorcinAnimal(
  companyId: string,
  input: Omit<AgroPorcinAnimal, 'id' | 'company_id' | 'sector_slug' | 'identifiant_unique' | 'created_at'> & { identifiant_unique?: string }
): Promise<AgroPorcinAnimal> {
  return insertTbl<AgroPorcinAnimal>(companyId, 'agro_porcins_animaux', {
    ...input,
    identifiant_unique: input.identifiant_unique?.trim() || generateAgroRef('PORC'),
  })
}

export async function enregistrerSailliePorcine(
  companyId: string,
  input: Omit<AgroPorcinReproduction, 'id' | 'company_id' | 'sector_slug' | 'date_mise_bas_prevue' | 'created_at'> & { duree_gestation_jours?: number }
): Promise<AgroPorcinReproduction> {
  const dSaillie = new Date(input.date_saillie)
  dSaillie.setDate(dSaillie.getDate() + num(input.duree_gestation_jours || 114))
  const datePrevue = dSaillie.toISOString().slice(0, 10)

  await updateTbl<AgroPorcinAnimal>(companyId, 'agro_porcins_animaux', input.truie_id, { statut: 'GESTATION' })
  return insertTbl<AgroPorcinReproduction>(companyId, 'agro_porcins_reproductions', {
    ...input,
    date_mise_bas_prevue: datePrevue,
  })
}

export async function enregistrerMiseBasEtSevrage(
  companyId: string,
  repro: AgroPorcinReproduction,
  params: {
    date_mise_bas_reelle: string
    nes_vivants: number
    mort_nes: number
    pertes_maternite: number
    date_sevrage?: string
    nb_sevres?: number
    poids_moyen_sevrage_kg?: number
  },
  actor: AgroCoreActor
): Promise<AgroPorcinReproduction> {
  let lotDestId = repro.lot_destination_id || null
  const nbSevres = num(params.nb_sevres)

  // Si sevrage renseigné, créer automatiquement un lot de porcelets sevrés lié à la généalogie (truie + verrat)
  if (params.date_sevrage && nbSevres > 0 && !lotDestId) {
    const lot = await createAgroLot(
      companyId,
      {
        exploitation_id: repro.exploitation_id,
        atelier_id: repro.atelier_id,
        code_lot: generateAgroRef('POR-SEV'),
        libelle: `Portée sevrée ${repro.truie_code} (${params.date_sevrage})`,
        type_cycle: 'LOT_PORCIN',
        espece_ou_culture: 'Porcs (Post-sevrage)',
        variete_ou_souche: `Mère: ${repro.truie_code}${repro.verrat_code ? ` / Père: ${repro.verrat_code}` : ''}`,
        date_debut: params.date_sevrage,
        quantite_initiale: nbSevres,
        quantite_actuelle: nbSevres,
        unite: 'tête',
        responsable_nom: actor.userName,
        statut: 'ACTIF',
      },
      actor
    )
    lotDestId = lot.id

    // Enregistrer les porcelets sevrés avec lien généalogique mère/père dans le troupeau
    await creerPorcinAnimal(companyId, {
      exploitation_id: repro.exploitation_id,
      atelier_id: repro.atelier_id,
      lot_id: lot.id,
      identifiant_unique: lot.code_lot,
      nom_ou_boucle: `Lot ${nbSevres} porcelets (${repro.truie_code})`,
      sexe: 'INDETERMINE',
      race: 'Sevrés',
      categorie: 'PORCELET',
      date_naissance_ou_entree: params.date_mise_bas_reelle,
      origine: `Maternité ${repro.truie_code}`,
      mere_id: repro.truie_id,
      mere_code: repro.truie_code,
      pere_id: repro.verrat_id || null,
      pere_code: repro.verrat_code,
      poids_actuel_kg: num(params.poids_moyen_sevrage_kg),
      statut: 'ACTIF',
    })
  }

  await updateTbl<AgroPorcinAnimal>(companyId, 'agro_porcins_animaux', repro.truie_id, {
    statut: params.date_sevrage ? 'ACTIF' : 'ALLAITEMENT',
  })

  return updateTbl<AgroPorcinReproduction>(companyId, 'agro_porcins_reproductions', repro.id, {
    resultat_gestation: 'MISE_BAS_EFFECTUEE',
    date_mise_bas_reelle: params.date_mise_bas_reelle,
    nes_vivants: num(params.nes_vivants),
    mort_nes: num(params.mort_nes),
    pertes_maternite: num(params.pertes_maternite),
    date_sevrage: params.date_sevrage || null,
    nb_sevres: nbSevres,
    poids_moyen_sevrage_kg: params.poids_moyen_sevrage_kg ?? null,
    lot_destination_id: lotDestId,
  })
}

// ─── 3. REGISTRE SANITAIRE & AUTRES ESPÈCES EXTENSIBLES ───────────────────────

export const fetchSanitaireEvenements = (companyId: string) => fetchTbl<AgroSanitaireEvenement>(companyId, 'agro_sanitaire_evenements', 'date_evenement')

export async function enregistrerEvenementSanitaire(
  companyId: string,
  input: Omit<AgroSanitaireEvenement, 'id' | 'company_id' | 'sector_slug' | 'fin_delai_attente' | 'created_at'>,
  actor: AgroCoreActor
): Promise<AgroSanitaireEvenement> {
  let finDelai: string | null = null
  if (num(input.delai_attente_jours) > 0) {
    const d = new Date(input.date_evenement)
    d.setDate(d.getDate() + num(input.delai_attente_jours))
    finDelai = d.toISOString().slice(0, 10)
  }

  const created = await insertTbl<AgroSanitaireEvenement>(companyId, 'agro_sanitaire_evenements', {
    ...input,
    fin_delai_attente: finDelai,
  })

  await logAuditEvent({
    companyId,
    userId: actor.userId || undefined,
    userName: actor.userName,
    sector: AGRO_SECTOR_SLUG,
    module: 'agro_elevages',
    action: `SANITAIRE_${input.type_evenement}`,
    description: `${input.type_evenement} sur ${input.cible_label}${finDelai ? ` (délai d'attente jusqu'au ${finDelai})` : ''}`,
    entityName: 'agro_sanitaire_evenements',
    entityId: created.id,
  })

  return created
}

export async function fetchAndEnsureEspecesConfigs(companyId: string): Promise<AgroEspeceConfig[]> {
  if (!companyId) return []
  const existing = await fetchTbl<AgroEspeceConfig>(companyId, 'agro_especes_configs', 'nom_espece')
  if (existing.length > 0) return existing

  const seeded: AgroEspeceConfig[] = []
  for (const cfg of DEFAULT_ESPECES_CONFIGS) {
    try {
      seeded.push(await insertTbl<AgroEspeceConfig>(companyId, 'agro_especes_configs', cfg))
    } catch {}
  }
  return seeded.length > 0 ? seeded : fetchTbl<AgroEspeceConfig>(companyId, 'agro_especes_configs', 'nom_espece')
}

export async function creerEspeceConfig(
  companyId: string,
  input: Omit<AgroEspeceConfig, 'id' | 'company_id' | 'sector_slug' | 'created_at'>
): Promise<AgroEspeceConfig> {
  return insertTbl<AgroEspeceConfig>(companyId, 'agro_especes_configs', input)
}

export const fetchAutresElevagesSuivis = (companyId: string) => fetchTbl<AgroAutreElevageSuivi>(companyId, 'agro_autres_elevages_suivis', 'date_evenement')

export async function enregistrerAutreElevageSuivi(
  companyId: string,
  input: Omit<AgroAutreElevageSuivi, 'id' | 'company_id' | 'sector_slug' | 'created_at'>
): Promise<AgroAutreElevageSuivi> {
  return insertTbl<AgroAutreElevageSuivi>(companyId, 'agro_autres_elevages_suivis', input)
}
