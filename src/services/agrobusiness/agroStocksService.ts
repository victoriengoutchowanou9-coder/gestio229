// =============================================================================
// GESTIO 229 SaaS — SERVICE STOCKS AGRO-BUSINESS À 3 REGISTRES + INTRANTS (ÉTAPE 3)
// =============================================================================
// Séparation stricte obligatoire :
//   1. Stock vivant / cheptel (mouvements typés, jamais vendable automatiquement)
//   2. Stock de production (récoltes, œufs, pêches, tri & conditionnement)
//   3. Stock commercialisable (libérations explicites, réservations, ventes, pertes)
//   4. Aliments, intrants & médicaments (lots, péremptions, sorties atelier sans double charge)
//   5. Inventaires périodiques (théorique vs physique, écarts justifiés)
// Isolation stricte : company_id + sector_slug = 'agrobusiness'
// =============================================================================

import { supabase } from '../../lib/supabase'
import { logAuditEvent } from '../auditService'
import {
  AGRO_SECTOR_SLUG,
  AgroCoreActor,
  AgroLot,
  generateAgroRef,
  canPerformAgroAction,
} from './agroCoreService'

// ─── TYPES & INTERFACES ───────────────────────────────────────────────────────

export type TypeMouvementVivant =
  | 'ENTREE_INITIALE'
  | 'ENTREE_COMPLEMENTAIRE'
  | 'NAISSANCE'
  | 'MORTALITE'
  | 'REFORME'
  | 'DISPARITION'
  | 'TRANSFERT_ENTRANT'
  | 'TRANSFERT_SORTANT'
  | 'VENTE_VIVANT'
  | 'ABATTAGE'
  | 'AJUSTEMENT_INVENTAIRE'
  | 'CONTRE_OPERATION'

export interface AgroStockVivantMouvement {
  id: string
  company_id: string
  sector_slug: string
  exploitation_id: string
  atelier_id: string
  installation_id?: string | null
  lot_id: string
  reference: string
  type_mouvement: TypeMouvementVivant
  sens: 'PLUS' | 'MOINS'
  quantite: number
  unite: string
  poids_total_kg: number
  cout_unitaire: number
  date_mouvement: string
  motif?: string
  piece_justificative?: string
  responsable_nom: string
  created_by?: string | null
  created_by_nom: string
  statut_validation: 'EN_ATTENTE' | 'VALIDE' | 'REJETE' | 'ANNULE'
  valide_par_nom?: string | null
  valide_at?: string | null
  annule_mouvement_id?: string | null
  created_at?: string
}

export type CategorieProduction =
  | 'OEUFS'
  | 'POISSON_PECHE'
  | 'RECOLTE_AGRICOLE'
  | 'LAIT'
  | 'CARCASSE_ABATTUE'
  | 'PRODUIT_TRANSFORME'
  | 'AUTRE'

export type EtatProduitProduction =
  | 'BRUT'
  | 'FRAIS'
  | 'SECHE'
  | 'TRIE'
  | 'CALIBRE'
  | 'TRANSFORME'
  | 'CONDITIONNE'
  | 'PRET_VENTE'

export interface AgroStockProduction {
  id: string
  company_id: string
  sector_slug: string
  exploitation_id: string
  atelier_id: string
  installation_id?: string | null
  lot_id?: string | null
  reference: string
  categorie_production: CategorieProduction
  designation: string
  etat_produit: EtatProduitProduction
  calibre_ou_qualite?: string
  taux_humidite_pct?: number | null
  date_collecte: string
  unite: string
  quantite_brute: number
  quantite_commercialisable_triee: number
  quantite_cassee_ou_declassee: number
  quantite_autoconsommee: number
  quantite_transformee: number
  quantite_perdue: number
  quantite_deja_liberee: number
  cout_revient_unitaire: number
  responsable_nom: string
  notes?: string
  statut: 'EN_STOCK' | 'PARTIELLEMENT_LIBERE' | 'TOTALEMENT_LIBERE' | 'EPUISE' | 'ARCHIVE'
  created_by?: string | null
  created_by_nom?: string
  created_at?: string
}

export interface AgroStockCommercialisable {
  id: string
  company_id: string
  sector_slug: string
  exploitation_id: string
  atelier_id: string
  installation_id?: string | null
  lot_id?: string | null
  production_id?: string | null
  product_id?: string | null
  reference: string
  source_type: 'CHEPTEL_VIVANT' | 'PRODUCTION' | 'TRANSFORMATION'
  designation: string
  categorie?: string
  unite: string
  poids_moyen_kg?: number | null
  quantite_liberee: number
  quantite_reservee: number
  quantite_vendue: number
  quantite_perdue_retour: number
  prix_unitaire_conseille: number
  cout_revient_unitaire: number
  delai_attente_jusqu_au?: string | null
  date_liberation: string
  libere_par_id?: string | null
  libere_par_nom: string
  notes?: string
  statut: 'DISPONIBLE' | 'EPUISE' | 'BLOQUE_SANITAIRE' | 'ARCHIVE'
  created_at?: string
}

export interface AgroReservation {
  id: string
  company_id: string
  sector_slug: string
  commercialisable_id: string
  reference: string
  client_id?: string | null
  client_nom: string
  client_tel?: string
  quantite: number
  unite: string
  prix_unitaire: number
  date_reservation: string
  date_livraison_prevue?: string | null
  statut: 'ACTIVE' | 'CONVERTIE_VENTE' | 'ANNULEE' | 'EXPIREE'
  notes?: string
  cree_par_id?: string | null
  cree_par_nom: string
  created_at?: string
}

export type CategorieIntrant =
  | 'ALIMENT_PROVENDE'
  | 'MATIERE_PREMIERE'
  | 'SEMENCE_PLANT'
  | 'ENGRAIS_AMENDEMENT'
  | 'PHYTOSANITAIRE'
  | 'VETERINAIRE'
  | 'EMBALLAGE'
  | 'CONSOMMABLE'

export interface AgroIntrantLot {
  id: string
  company_id: string
  sector_slug: string
  exploitation_id: string
  installation_id?: string | null
  product_id?: string | null
  code_article: string
  designation: string
  categorie: CategorieIntrant
  numero_lot: string
  fournisseur_id?: string | null
  fournisseur_nom?: string
  unite: string
  quantite_initiale: number
  quantite_disponible: number
  seuil_alerte: number
  cout_unitaire: number
  date_achat: string
  date_peremption?: string | null
  delai_securite_jours: number
  statut: 'DISPONIBLE' | 'STOCK_BAS' | 'EPUISE' | 'EXPIRE' | 'BLOQUE'
  notes?: string
  created_by?: string | null
  created_by_nom?: string
  created_at?: string
}

export interface AgroIntrantMouvement {
  id: string
  company_id: string
  sector_slug: string
  exploitation_id: string
  intrant_lot_id: string
  atelier_destination_id?: string | null
  lot_destination_id?: string | null
  installation_destination_id?: string | null
  reference: string
  type_mouvement:
    | 'ENTREE_ACHAT'
    | 'SORTIE_ATELIER'
    | 'RETOUR_MAGASIN'
    | 'PERTE_PEREMPTION'
    | 'TRANSFERT'
    | 'AJUSTEMENT_INVENTAIRE'
    | 'CONTRE_OPERATION'
  sens: 'ENTREE' | 'SORTIE'
  quantite: number
  unite: string
  cout_unitaire: number
  valeur_totale: number
  est_valorise_achat: boolean
  autorisation_exceptionnelle: boolean
  autorise_par_nom?: string | null
  motif?: string
  date_mouvement: string
  responsable_nom: string
  created_by?: string | null
  created_by_nom: string
  statut_validation: 'VALIDE' | 'ANNULE'
  annule_mouvement_id?: string | null
  created_at?: string
}

export interface AgroInventaire {
  id: string
  company_id: string
  sector_slug: string
  exploitation_id: string
  atelier_id?: string | null
  installation_id?: string | null
  lot_id?: string | null
  intrant_lot_id?: string | null
  reference: string
  registre: 'VIVANT' | 'PRODUCTION' | 'COMMERCIALISABLE' | 'INTRANT_ALIMENT'
  designation: string
  unite: string
  stock_theorique: number
  stock_physique: number
  ecart: number
  valeur_unitaire: number
  valeur_ecart: number
  motif_ecart?: string
  piece_justificative?: string
  date_inventaire: string
  responsable_nom: string
  statut: 'EN_COURS' | 'VALIDE' | 'REJETE'
  valide_par_nom?: string | null
  created_by?: string | null
  created_at?: string
}

export interface LotVivantSummary {
  lotId: string
  effectifInitial: number
  entreesComplementaires: number
  naissances: number
  mortalites: number
  reformes: number
  disparitions: number
  ventesVivant: number
  abattages: number
  transfertsNet: number
  effectifTheorique: number
  effectifPhysique: number | null
  dateDernierInventaire: string | null
  ecartInventaire: number | null
  quantiteLiberee: number
  quantiteReservee: number
  quantiteVendue: number
  quantitePertesRetours: number
  quantiteDisponibleVente: number
  tauxMortalitePct: number
}

// ─── HELPERS PERSISTANCE RÉSILIENTE ──────────────────────────────────────────

function genUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0
    const v = c === 'x' ? r : (r & 0x3) | 0x8
    return v.toString(16)
  })
}

const num = (v: any) => (Number.isFinite(Number(v)) ? Number(v) : 0)

function isMissingErr(err: any): boolean {
  if (!err) return false
  const msg = String(err.message || '')
  return (
    err.code === '42P01' ||
    err.code === 'PGRST205' ||
    err.code === 'PGRST204' ||
    msg.includes('does not exist') ||
    msg.includes('schema cache')
  )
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

async function fetchTable<T>(companyId: string, table: string, orderCol = 'created_at'): Promise<T[]> {
  if (!companyId) return []
  try {
    const { data, error } = await supabase
      .from(table)
      .select('*')
      .eq('company_id', companyId)
      .eq('sector_slug', AGRO_SECTOR_SLUG)
      .order(orderCol, { ascending: false })

    if (error) {
      return getLocal<T>(companyId, table)
    }
    const rows = (data || []) as T[]
    setLocal(companyId, table, rows)
    return rows
  } catch {
    return getLocal<T>(companyId, table)
  }
}

async function insertRow<T extends { id?: string }>(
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

async function updateRow<T extends { id: string }>(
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
        const next = local.map((r) => {
          if (r.id === id) {
            resRow = { ...r, ...patch }
            return resRow
          }
          return r
        })
        setLocal(companyId, table, next)
        if (!resRow) throw new Error('Enregistrement introuvable')
        return resRow
      }
      throw new Error(error.message)
    }
    const updated = data as T
    const local = getLocal<T>(companyId, table)
    setLocal(
      companyId,
      table,
      local.map((r) => (r.id === id ? updated : r))
    )
    return updated
  } catch (err: any) {
    if (isMissingErr(err)) {
      const local = getLocal<T>(companyId, table)
      let resRow: T | null = null
      const next = local.map((r) => {
        if (r.id === id) {
          resRow = { ...r, ...patch }
          return resRow
        }
        return r
      })
      setLocal(companyId, table, next)
      if (resRow) return resRow
    }
    throw err
  }
}

// ─── 1. CALCULS PURS : 3 REGISTRES STRICTEMENT SÉPARÉS ───────────────────────

/**
 * Calcule la quantité réellement disponible à la vente sur un lot libéré.
 * Formule obligatoire : libérée - réservations actives - ventes confirmées - pertes/retours.
 */
export function computeCommercialisableAvailable(item: AgroStockCommercialisable): number {
  return Math.max(
    0,
    num(item.quantite_liberee) -
      num(item.quantite_reservee) -
      num(item.quantite_vendue) -
      num(item.quantite_perdue_retour)
  )
}

export function isBlockedByWithdrawalPeriod(item: AgroStockCommercialisable, refDate = new Date().toISOString().slice(0, 10)): boolean {
  if (item.statut === 'BLOQUE_SANITAIRE') return true
  if (item.delai_attente_jusqu_au && item.delai_attente_jusqu_au > refDate) return true
  return false
}

/**
 * Calcule l'état complet du stock vivant d'un lot/bande et sa séparation stricte
 * avec le stock commercialisable libéré.
 * Garantit qu'un lot de 500 sujets au départ affiche 0 disponible à la vente
 * tant qu'aucune libération explicite n'a été validée.
 */
export function computeLotVivantSummary(
  lot: AgroLot,
  mouvements: AgroStockVivantMouvement[],
  commercialisables: AgroStockCommercialisable[],
  inventaires: AgroInventaire[]
): LotVivantSummary {
  const validMvts = mouvements.filter((m) => m.lot_id === lot.id && m.statut_validation === 'VALIDE')

  const initialMvts = validMvts.filter((m) => m.type_mouvement === 'ENTREE_INITIALE')
  const effectifInitial =
    initialMvts.length > 0
      ? initialMvts.reduce((s, m) => s + num(m.quantite), 0)
      : num(lot.quantite_initiale)

  let entreesComplementaires = 0
  let naissances = 0
  let mortalites = 0
  let reformes = 0
  let disparitions = 0
  let ventesVivant = 0
  let abattages = 0
  let transfertsEntrants = 0
  let transfertsSortants = 0
  let ajustementsNet = 0

  for (const m of validMvts) {
    const q = num(m.quantite)
    switch (m.type_mouvement) {
      case 'ENTREE_COMPLEMENTAIRE':
        entreesComplementaires += q
        break
      case 'NAISSANCE':
        naissances += q
        break
      case 'MORTALITE':
        mortalites += q
        break
      case 'REFORME':
        reformes += q
        break
      case 'DISPARITION':
        disparitions += q
        break
      case 'VENTE_VIVANT':
        ventesVivant += q
        break
      case 'ABATTAGE':
        abattages += q
        break
      case 'TRANSFERT_ENTRANT':
        transfertsEntrants += q
        break
      case 'TRANSFERT_SORTANT':
        transfertsSortants += q
        break
      case 'AJUSTEMENT_INVENTAIRE':
      case 'CONTRE_OPERATION':
        ajustementsNet += m.sens === 'PLUS' ? q : -q
        break
      default:
        break
    }
  }

  const transfertsNet = transfertsEntrants - transfertsSortants
  const effectifTheorique = Math.max(
    0,
    effectifInitial +
      entreesComplementaires +
      naissances +
      transfertsEntrants -
      mortalites -
      reformes -
      disparitions -
      ventesVivant -
      abattages -
      transfertsSortants +
      ajustementsNet
  )

  const lotInvs = inventaires
    .filter((i) => i.lot_id === lot.id && i.registre === 'VIVANT' && i.statut === 'VALIDE')
    .sort((a, b) => String(b.date_inventaire).localeCompare(String(a.date_inventaire)))

  const dernierInv = lotInvs[0] || null
  const effectifPhysique = dernierInv ? num(dernierInv.stock_physique) : null
  const ecartInventaire = dernierInv ? num(dernierInv.stock_physique) - effectifTheorique : null

  const lotComms = commercialisables.filter(
    (c) => c.lot_id === lot.id && c.source_type === 'CHEPTEL_VIVANT' && c.statut !== 'ARCHIVE'
  )

  const quantiteLiberee = lotComms.reduce((s, c) => s + num(c.quantite_liberee), 0)
  const quantiteReservee = lotComms.reduce((s, c) => s + num(c.quantite_reservee), 0)
  const quantiteVendue = lotComms.reduce((s, c) => s + num(c.quantite_vendue), 0)
  const quantitePertesRetours = lotComms.reduce((s, c) => s + num(c.quantite_perdue_retour), 0)
  const quantiteDisponibleVente = Math.max(
    0,
    quantiteLiberee - quantiteReservee - quantiteVendue - quantitePertesRetours
  )

  const baseEntree = effectifInitial + entreesComplementaires + naissances
  const tauxMortalitePct = baseEntree > 0 ? Number(((mortalites / baseEntree) * 100).toFixed(2)) : 0

  return {
    lotId: lot.id,
    effectifInitial,
    entreesComplementaires,
    naissances,
    mortalites,
    reformes,
    disparitions,
    ventesVivant,
    abattages,
    transfertsNet,
    effectifTheorique,
    effectifPhysique,
    dateDernierInventaire: dernierInv ? dernierInv.date_inventaire : null,
    ecartInventaire,
    quantiteLiberee,
    quantiteReservee,
    quantiteVendue,
    quantitePertesRetours,
    quantiteDisponibleVente,
    tauxMortalitePct,
  }
}

// ─── 2. LECTURES GLOBALES ─────────────────────────────────────────────────────

export async function fetchVivantMouvements(companyId: string): Promise<AgroStockVivantMouvement[]> {
  return fetchTable<AgroStockVivantMouvement>(companyId, 'agro_stock_vivant_mouvements', 'date_mouvement')
}

export async function fetchStockProduction(companyId: string): Promise<AgroStockProduction[]> {
  return fetchTable<AgroStockProduction>(companyId, 'agro_stock_production', 'date_collecte')
}

export async function fetchStockCommercialisable(companyId: string): Promise<AgroStockCommercialisable[]> {
  return fetchTable<AgroStockCommercialisable>(companyId, 'agro_stock_commercialisable', 'date_liberation')
}

export async function fetchAgroReservations(companyId: string): Promise<AgroReservation[]> {
  return fetchTable<AgroReservation>(companyId, 'agro_reservations', 'date_reservation')
}

export async function fetchIntrantsLots(companyId: string): Promise<AgroIntrantLot[]> {
  return fetchTable<AgroIntrantLot>(companyId, 'agro_intrants_lots', 'created_at')
}

export async function fetchIntrantsMouvements(companyId: string): Promise<AgroIntrantMouvement[]> {
  return fetchTable<AgroIntrantMouvement>(companyId, 'agro_intrants_mouvements', 'date_mouvement')
}

export async function fetchAgroInventaires(companyId: string): Promise<AgroInventaire[]> {
  return fetchTable<AgroInventaire>(companyId, 'agro_inventaires', 'date_inventaire')
}

// ─── 3. OPÉRATIONS STOCK VIVANT & LIBÉRATION À LA VENTE ───────────────────────

export async function enregistrerMouvementVivant(
  companyId: string,
  input: Omit<
    AgroStockVivantMouvement,
    'id' | 'company_id' | 'sector_slug' | 'reference' | 'created_at' | 'created_by' | 'created_by_nom'
  >,
  actor: AgroCoreActor
): Promise<AgroStockVivantMouvement> {
  const created = await insertRow<AgroStockVivantMouvement>(companyId, 'agro_stock_vivant_mouvements', {
    ...input,
    reference: generateAgroRef('VIV'),
    created_by: actor.userId || null,
    created_by_nom: actor.userName,
  })

  await logAuditEvent({
    companyId,
    userId: actor.userId || undefined,
    userName: actor.userName,
    userRole: actor.userRole,
    sector: AGRO_SECTOR_SLUG,
    module: 'stock',
    action: `VIVANT_${input.type_mouvement}`,
    description: `${input.type_mouvement} (${input.sens} ${input.quantite} ${input.unite}) — ${input.motif || 'Suivi cheptel'}`,
    entityName: 'agro_stock_vivant_mouvements',
    entityId: created.id,
  })

  return created
}

export async function libererCheptelPourVente(
  companyId: string,
  params: {
    lot: AgroLot
    summary: LotVivantSummary
    quantite: number
    poidsMoyenKg?: number
    prixUnitaireConseille: number
    coutRevientUnitaire: number
    delaiAttenteJusquAu?: string | null
    designation?: string
    notes?: string
  },
  actor: AgroCoreActor,
  userObj?: any
): Promise<AgroStockCommercialisable> {
  if (userObj && !canPerformAgroAction(userObj, 'validate_transfert')) {
    throw new Error('Autorisation insuffisante pour libérer un lot à la commercialisation.')
  }

  const q = num(params.quantite)
  if (q <= 0) throw new Error('La quantité libérée doit être strictement positive.')

  // Le maximum libérable = effectif présent - déjà libéré non encore sorti du cheptel (hors ventes déjà déduites du vivant)
  const dejaLibereEnAttente = Math.max(
    0,
    params.summary.quantiteLiberee - params.summary.quantiteVendue - params.summary.quantitePertesRetours
  )
  const maxLiberable = Math.max(0, params.summary.effectifTheorique - dejaLibereEnAttente)

  if (q > maxLiberable) {
    throw new Error(
      `Quantité à libérer (${q}) supérieure à l'effectif présent disponible (${maxLiberable} ${params.lot.unite}).`
    )
  }

  const todayStr = new Date().toISOString().slice(0, 10)
  const isBlocked = Boolean(params.delaiAttenteJusquAu && params.delaiAttenteJusquAu > todayStr)

  const created = await insertRow<AgroStockCommercialisable>(companyId, 'agro_stock_commercialisable', {
    exploitation_id: params.lot.exploitation_id,
    atelier_id: params.lot.atelier_id,
    installation_id: params.lot.installation_id || null,
    lot_id: params.lot.id,
    production_id: null,
    product_id: null,
    reference: generateAgroRef('LIB'),
    source_type: 'CHEPTEL_VIVANT',
    designation: params.designation || `${params.lot.espece_ou_culture} — ${params.lot.libelle}`,
    categorie: params.lot.type_cycle,
    unite: params.lot.unite,
    poids_moyen_kg: params.poidsMoyenKg ?? null,
    quantite_liberee: q,
    quantite_reservee: 0,
    quantite_vendue: 0,
    quantite_perdue_retour: 0,
    prix_unitaire_conseille: num(params.prixUnitaireConseille),
    cout_revient_unitaire: num(params.coutRevientUnitaire),
    delai_attente_jusqu_au: params.delaiAttenteJusquAu || null,
    date_liberation: new Date().toISOString(),
    libere_par_id: actor.userId || null,
    libere_par_nom: actor.userName,
    notes: params.notes,
    statut: isBlocked ? 'BLOQUE_SANITAIRE' : 'DISPONIBLE',
  })

  await logAuditEvent({
    companyId,
    userId: actor.userId || undefined,
    userName: actor.userName,
    userRole: actor.userRole,
    sector: AGRO_SECTOR_SLUG,
    module: 'stock',
    action: 'LIBERATION_VENTE_CHEPTEL',
    description: `Libération explicite de ${q} ${params.lot.unite} sur le lot ${params.lot.code_lot} (Réf: ${created.reference})`,
    entityName: 'agro_stock_commercialisable',
    entityId: created.id,
  })

  return created
}

// ─── 4. STOCK DE PRODUCTION & TRANSFERT VERS COMMERCIALISABLE ─────────────────

export async function enregistrerStockProduction(
  companyId: string,
  input: Omit<
    AgroStockProduction,
    'id' | 'company_id' | 'sector_slug' | 'reference' | 'quantite_deja_liberee' | 'statut' | 'created_at' | 'created_by' | 'created_by_nom'
  >,
  actor: AgroCoreActor
): Promise<AgroStockProduction> {
  const created = await insertRow<AgroStockProduction>(companyId, 'agro_stock_production', {
    ...input,
    reference: generateAgroRef('PRD'),
    quantite_deja_liberee: 0,
    statut: 'EN_STOCK',
    created_by: actor.userId || null,
    created_by_nom: actor.userName,
  })

  await logAuditEvent({
    companyId,
    userId: actor.userId || undefined,
    userName: actor.userName,
    userRole: actor.userRole,
    sector: AGRO_SECTOR_SLUG,
    module: 'stock',
    action: 'ENTREE_STOCK_PRODUCTION',
    description: `Production « ${created.designation} » : brut ${created.quantite_brute} / trié vendable ${created.quantite_commercialisable_triee} ${created.unite}`,
    entityName: 'agro_stock_production',
    entityId: created.id,
  })

  return created
}

export async function transfererProductionVersCommercialisable(
  companyId: string,
  prod: AgroStockProduction,
  quantiteALiberer: number,
  prixUnitaireConseille: number,
  actor: AgroCoreActor
): Promise<AgroStockCommercialisable> {
  const q = num(quantiteALiberer)
  const restantTriee = Math.max(0, num(prod.quantite_commercialisable_triee) - num(prod.quantite_deja_liberee))
  if (q <= 0 || q > restantTriee) {
    throw new Error(`Quantité demandée (${q}) supérieure au stock de production trié disponible (${restantTriee} ${prod.unite}).`)
  }

  const nextLiberee = num(prod.quantite_deja_liberee) + q
  const nextStatut = nextLiberee >= num(prod.quantite_commercialisable_triee) ? 'TOTALEMENT_LIBERE' : 'PARTIELLEMENT_LIBERE'

  await updateRow<AgroStockProduction>(companyId, 'agro_stock_production', prod.id, {
    quantite_deja_liberee: nextLiberee,
    statut: nextStatut,
  })

  const comm = await insertRow<AgroStockCommercialisable>(companyId, 'agro_stock_commercialisable', {
    exploitation_id: prod.exploitation_id,
    atelier_id: prod.atelier_id,
    installation_id: prod.installation_id || null,
    lot_id: prod.lot_id || null,
    production_id: prod.id,
    product_id: null,
    reference: generateAgroRef('COM'),
    source_type: prod.categorie_production === 'PRODUIT_TRANSFORME' ? 'TRANSFORMATION' : 'PRODUCTION',
    designation: prod.calibre_ou_qualite ? `${prod.designation} (${prod.calibre_ou_qualite})` : prod.designation,
    categorie: prod.categorie_production,
    unite: prod.unite,
    poids_moyen_kg: null,
    quantite_liberee: q,
    quantite_reservee: 0,
    quantite_vendue: 0,
    quantite_perdue_retour: 0,
    prix_unitaire_conseille: num(prixUnitaireConseille),
    cout_revient_unitaire: num(prod.cout_revient_unitaire),
    delai_attente_jusqu_au: null,
    date_liberation: new Date().toISOString(),
    libere_par_id: actor.userId || null,
    libere_par_nom: actor.userName,
    notes: `Issu de la production ${prod.reference}`,
    statut: 'DISPONIBLE',
  })

  await logAuditEvent({
    companyId,
    userId: actor.userId || undefined,
    userName: actor.userName,
    userRole: actor.userRole,
    sector: AGRO_SECTOR_SLUG,
    module: 'stock',
    action: 'TRANSFERT_PRODUCTION_COMMERCIALISABLE',
    description: `${q} ${prod.unite} de ${prod.designation} transféré vers le stock commercialisable (${comm.reference})`,
    entityName: 'agro_stock_commercialisable',
    entityId: comm.id,
  })

  return comm
}

// ─── 5. RÉSERVATIONS & DÉDUCTIONS SUR STOCK COMMERCIALISABLE ───────────────────

export async function creerReservationCommercialisable(
  companyId: string,
  item: AgroStockCommercialisable,
  params: {
    clientNom: string
    clientTel?: string
    quantite: number
    prixUnitaire: number
    dateLivraisonPrevue?: string
    notes?: string
  },
  actor: AgroCoreActor
): Promise<AgroReservation> {
  const q = num(params.quantite)
  const dispo = computeCommercialisableAvailable(item)
  if (q <= 0 || q > dispo) {
    throw new Error(`Réservation refusée : disponible net = ${dispo} ${item.unite}, demandé = ${q} ${item.unite}.`)
  }
  if (isBlockedByWithdrawalPeriod(item)) {
    throw new Error(`Lot bloqué par délai d'attente sanitaire jusqu'au ${item.delai_attente_jusqu_au}.`)
  }

  await updateRow<AgroStockCommercialisable>(companyId, 'agro_stock_commercialisable', item.id, {
    quantite_reservee: num(item.quantite_reservee) + q,
  })

  const res = await insertRow<AgroReservation>(companyId, 'agro_reservations', {
    commercialisable_id: item.id,
    reference: generateAgroRef('RES'),
    client_nom: params.clientNom.trim(),
    client_tel: params.clientTel,
    quantite: q,
    unite: item.unite,
    prix_unitaire: num(params.prixUnitaire),
    date_reservation: new Date().toISOString(),
    date_livraison_prevue: params.dateLivraisonPrevue || null,
    statut: 'ACTIVE',
    notes: params.notes,
    cree_par_id: actor.userId || null,
    cree_par_nom: actor.userName,
  })

  await logAuditEvent({
    companyId,
    userId: actor.userId || undefined,
    userName: actor.userName,
    userRole: actor.userRole,
    sector: AGRO_SECTOR_SLUG,
    module: 'stock',
    action: 'RESERVATION_STOCK_AGRO',
    description: `Réservation ${res.reference} : ${q} ${item.unite} de ${item.designation} pour ${res.client_nom}`,
    entityName: 'agro_reservations',
    entityId: res.id,
  })

  return res
}

export async function annulerReservationCommercialisable(
  companyId: string,
  reservation: AgroReservation,
  item: AgroStockCommercialisable,
  actor: AgroCoreActor
): Promise<void> {
  if (reservation.statut !== 'ACTIVE') return

  await updateRow<AgroReservation>(companyId, 'agro_reservations', reservation.id, {
    statut: 'ANNULEE',
  })
  await updateRow<AgroStockCommercialisable>(companyId, 'agro_stock_commercialisable', item.id, {
    quantite_reservee: Math.max(0, num(item.quantite_reservee) - num(reservation.quantite)),
  })

  await logAuditEvent({
    companyId,
    userId: actor.userId || undefined,
    userName: actor.userName,
    userRole: actor.userRole,
    sector: AGRO_SECTOR_SLUG,
    module: 'stock',
    action: 'ANNULATION_RESERVATION_AGRO',
    description: `Annulation réservation ${reservation.reference} (${reservation.quantite} ${reservation.unite})`,
    entityName: 'agro_reservations',
    entityId: reservation.id,
  })
}

export async function deduireVenteStockCommercialisable(
  companyId: string,
  item: AgroStockCommercialisable,
  quantiteVendue: number,
  reservationLiee?: AgroReservation | null
): Promise<AgroStockCommercialisable> {
  const q = num(quantiteVendue)
  if (q <= 0) throw new Error('Quantité vendue invalide.')
  if (isBlockedByWithdrawalPeriod(item)) {
    throw new Error(`Lot bloqué par délai d'attente sanitaire (${item.delai_attente_jusqu_au}).`)
  }

  let nextReservee = num(item.quantite_reservee)
  let dispoEffectif = computeCommercialisableAvailable(item)
  if (reservationLiee && reservationLiee.statut === 'ACTIVE') {
    dispoEffectif += num(reservationLiee.quantite)
    nextReservee = Math.max(0, nextReservee - num(reservationLiee.quantite))
    await updateRow<AgroReservation>(companyId, 'agro_reservations', reservationLiee.id, {
      statut: 'CONVERTIE_VENTE',
    })
  }

  if (q > dispoEffectif) {
    throw new Error(`Stock commercialisable insuffisant : disponible = ${dispoEffectif} ${item.unite}, demandé = ${q}.`)
  }

  const nextVendue = num(item.quantite_vendue) + q
  const nextDispo = Math.max(0, num(item.quantite_liberee) - nextReservee - nextVendue - num(item.quantite_perdue_retour))

  const updated = await updateRow<AgroStockCommercialisable>(companyId, 'agro_stock_commercialisable', item.id, {
    quantite_reservee: nextReservee,
    quantite_vendue: nextVendue,
    statut: nextDispo <= 0 ? 'EPUISE' : 'DISPONIBLE',
  })

  // Si source = CHEPTEL_VIVANT et vente confirmée, tracer la sortie correspondante du vivant
  if (item.source_type === 'CHEPTEL_VIVANT' && item.lot_id) {
    await insertRow<AgroStockVivantMouvement>(companyId, 'agro_stock_vivant_mouvements', {
      exploitation_id: item.exploitation_id,
      atelier_id: item.atelier_id,
      installation_id: item.installation_id || null,
      lot_id: item.lot_id,
      reference: generateAgroRef('VNT-VIV'),
      type_mouvement: 'VENTE_VIVANT',
      sens: 'MOINS',
      quantite: q,
      unite: item.unite,
      poids_total_kg: item.poids_moyen_kg ? Number((q * num(item.poids_moyen_kg)).toFixed(2)) : 0,
      cout_unitaire: item.cout_revient_unitaire,
      date_mouvement: new Date().toISOString(),
      motif: `Vente sur lot libéré ${item.reference}`,
      piece_justificative: item.reference,
      responsable_nom: item.libere_par_nom,
      created_by_nom: item.libere_par_nom,
      statut_validation: 'VALIDE',
    })
  }

  return updated
}

// ─── 6. ALIMENTS & INTRANTS (MAGASIN -> ATELIER SANS DOUBLE CHARGE) ──────────

function computeIntrantStatut(qDispo: number, seuil: number, datePeremption?: string | null): AgroIntrantLot['statut'] {
  const todayStr = new Date().toISOString().slice(0, 10)
  if (datePeremption && datePeremption < todayStr) return 'EXPIRE'
  if (qDispo <= 0) return 'EPUISE'
  if (qDispo <= seuil) return 'STOCK_BAS'
  return 'DISPONIBLE'
}

export async function creerLotIntrant(
  companyId: string,
  input: Omit<AgroIntrantLot, 'id' | 'company_id' | 'sector_slug' | 'statut' | 'created_at' | 'created_by' | 'created_by_nom'>,
  actor: AgroCoreActor
): Promise<AgroIntrantLot> {
  const qInit = num(input.quantite_initiale)
  const statut = computeIntrantStatut(qInit, num(input.seuil_alerte), input.date_peremption)

  const created = await insertRow<AgroIntrantLot>(companyId, 'agro_intrants_lots', {
    ...input,
    code_article: input.code_article.trim() || generateAgroRef('INT'),
    numero_lot: input.numero_lot.trim() || generateAgroRef('LOT-INT'),
    quantite_initiale: qInit,
    quantite_disponible: qInit,
    statut,
    created_by: actor.userId || null,
    created_by_nom: actor.userName,
  })

  await insertRow<AgroIntrantMouvement>(companyId, 'agro_intrants_mouvements', {
    exploitation_id: created.exploitation_id,
    intrant_lot_id: created.id,
    installation_destination_id: created.installation_id || null,
    reference: generateAgroRef('ENT-INT'),
    type_mouvement: 'ENTREE_ACHAT',
    sens: 'ENTREE',
    quantite: qInit,
    unite: created.unite,
    cout_unitaire: created.cout_unitaire,
    valeur_totale: Math.round(qInit * created.cout_unitaire),
    est_valorise_achat: true,
    autorisation_exceptionnelle: false,
    motif: `Entrée initiale lot ${created.numero_lot}`,
    date_mouvement: new Date().toISOString(),
    responsable_nom: actor.userName,
    created_by: actor.userId || null,
    created_by_nom: actor.userName,
    statut_validation: 'VALIDE',
  })

  await logAuditEvent({
    companyId,
    userId: actor.userId || undefined,
    userName: actor.userName,
    userRole: actor.userRole,
    sector: AGRO_SECTOR_SLUG,
    module: 'stock',
    action: 'ENTREE_LOT_INTRANT',
    description: `Entrée magasin intrant « ${created.designation} » lot ${created.numero_lot} (${qInit} ${created.unite})`,
    entityName: 'agro_intrants_lots',
    entityId: created.id,
  })

  return created
}

export async function enregistrerMouvementIntrant(
  companyId: string,
  intrantLot: AgroIntrantLot,
  params: {
    type_mouvement: AgroIntrantMouvement['type_mouvement']
    sens: 'ENTREE' | 'SORTIE'
    quantite: number
    atelier_destination_id?: string | null
    lot_destination_id?: string | null
    installation_destination_id?: string | null
    motif: string
    autorisation_exceptionnelle?: boolean
  },
  actor: AgroCoreActor,
  userObj?: any
): Promise<{ lot: AgroIntrantLot; mouvement: AgroIntrantMouvement }> {
  const q = num(params.quantite)
  if (q <= 0) throw new Error('La quantité doit être strictement positive.')

  const dispo = num(intrantLot.quantite_disponible)
  let autorise = false

  if (params.sens === 'SORTIE' && q > dispo) {
    const hasAuthRight = !userObj || canPerformAgroAction(userObj, 'validate_transfert')
    if (!params.autorisation_exceptionnelle || !hasAuthRight) {
      throw new Error(
        `Sortie bloquée : stock disponible = ${dispo} ${intrantLot.unite}, demandé = ${q} ${intrantLot.unite}.`
      )
    }
    if (!params.motif.trim()) {
      throw new Error('Un motif détaillé est obligatoire pour toute autorisation exceptionnelle de sortie.')
    }
    autorise = true
  }

  const nextDispo = params.sens === 'ENTREE' ? dispo + q : Math.max(0, dispo - q)
  const nextStatut = computeIntrantStatut(nextDispo, num(intrantLot.seuil_alerte), intrantLot.date_peremption)

  const updatedLot = await updateRow<AgroIntrantLot>(companyId, 'agro_intrants_lots', intrantLot.id, {
    quantite_disponible: nextDispo,
    statut: nextStatut,
  })

  const mouvement = await insertRow<AgroIntrantMouvement>(companyId, 'agro_intrants_mouvements', {
    exploitation_id: intrantLot.exploitation_id,
    intrant_lot_id: intrantLot.id,
    atelier_destination_id: params.atelier_destination_id || null,
    lot_destination_id: params.lot_destination_id || null,
    installation_destination_id: params.installation_destination_id || null,
    reference: generateAgroRef(params.sens === 'SORTIE' ? 'SRT-INT' : 'RET-INT'),
    type_mouvement: params.type_mouvement,
    sens: params.sens,
    quantite: q,
    unite: intrantLot.unite,
    cout_unitaire: num(intrantLot.cout_unitaire),
    valeur_totale: Math.round(q * num(intrantLot.cout_unitaire)),
    est_valorise_achat: true, // Anti-double comptabilisation : coût déjà compté à l'achat, consommé en atelier
    autorisation_exceptionnelle: autorise,
    autorise_par_nom: autorise ? actor.userName : null,
    motif: params.motif,
    date_mouvement: new Date().toISOString(),
    responsable_nom: actor.userName,
    created_by: actor.userId || null,
    created_by_nom: actor.userName,
    statut_validation: 'VALIDE',
  })

  await logAuditEvent({
    companyId,
    userId: actor.userId || undefined,
    userName: actor.userName,
    userRole: actor.userRole,
    sector: AGRO_SECTOR_SLUG,
    module: 'stock',
    action: autorise ? 'SORTIE_INTRANT_EXCEPTIONNELLE' : `INTRANT_${params.type_mouvement}`,
    description: `${params.type_mouvement} : ${q} ${intrantLot.unite} de ${intrantLot.designation} (${params.motif})`,
    entityName: 'agro_intrants_mouvements',
    entityId: mouvement.id,
  })

  return { lot: updatedLot, mouvement }
}

// ─── 7. INVENTAIRES PÉRIODIQUES & ÉCARTS JUSTIFIÉS ───────────────────────────

export async function validerInventairePhysique(
  companyId: string,
  params: {
    exploitation_id: string
    atelier_id?: string | null
    installation_id?: string | null
    lot_id?: string | null
    intrant_lot?: AgroIntrantLot | null
    registre: AgroInventaire['registre']
    designation: string
    unite: string
    stock_theorique: number
    stock_physique: number
    valeur_unitaire: number
    motif_ecart: string
    piece_justificative?: string
    date_inventaire: string
  },
  actor: AgroCoreActor
): Promise<AgroInventaire> {
  const theo = num(params.stock_theorique)
  const phys = num(params.stock_physique)
  const ecart = Number((phys - theo).toFixed(3))
  const valEcart = Math.round(ecart * num(params.valeur_unitaire))

  if (ecart !== 0 && !params.motif_ecart.trim()) {
    throw new Error('Un motif justificatif est obligatoire lorsqu’un écart d’inventaire est constaté.')
  }

  const inv = await insertRow<AgroInventaire>(companyId, 'agro_inventaires', {
    exploitation_id: params.exploitation_id,
    atelier_id: params.atelier_id || null,
    installation_id: params.installation_id || null,
    lot_id: params.lot_id || null,
    intrant_lot_id: params.intrant_lot?.id || null,
    reference: generateAgroRef('INV-AGRO'),
    registre: params.registre,
    designation: params.designation,
    unite: params.unite,
    stock_theorique: theo,
    stock_physique: phys,
    ecart,
    valeur_unitaire: num(params.valeur_unitaire),
    valeur_ecart: valEcart,
    motif_ecart: params.motif_ecart || 'Conforme',
    piece_justificative: params.piece_justificative || '',
    date_inventaire: params.date_inventaire,
    responsable_nom: actor.userName,
    statut: 'VALIDE',
    valide_par_nom: actor.userName,
    created_by: actor.userId || null,
  })

  // Création d'un mouvement d'ajustement traçable sans jamais effacer l'historique
  if (ecart !== 0) {
    if (params.registre === 'VIVANT' && params.lot_id && params.atelier_id) {
      await enregistrerMouvementVivant(
        companyId,
        {
          exploitation_id: params.exploitation_id,
          atelier_id: params.atelier_id,
          installation_id: params.installation_id || null,
          lot_id: params.lot_id,
          type_mouvement: 'AJUSTEMENT_INVENTAIRE',
          sens: ecart > 0 ? 'PLUS' : 'MOINS',
          quantite: Math.abs(ecart),
          unite: params.unite,
          poids_total_kg: 0,
          cout_unitaire: num(params.valeur_unitaire),
          date_mouvement: new Date().toISOString(),
          motif: `Écart inventaire ${inv.reference} : ${params.motif_ecart}`,
          piece_justificative: inv.reference,
          responsable_nom: actor.userName,
          statut_validation: 'VALIDE',
          valide_par_nom: actor.userName,
          valide_at: new Date().toISOString(),
        },
        actor
      )
    } else if (params.registre === 'INTRANT_ALIMENT' && params.intrant_lot) {
      await enregistrerMouvementIntrant(
        companyId,
        params.intrant_lot,
        {
          type_mouvement: 'AJUSTEMENT_INVENTAIRE',
          sens: ecart > 0 ? 'ENTREE' : 'SORTIE',
          quantite: Math.abs(ecart),
          motif: `Écart inventaire ${inv.reference} : ${params.motif_ecart}`,
          autorisation_exceptionnelle: true,
        },
        actor
      )
    }
  }

  await logAuditEvent({
    companyId,
    userId: actor.userId || undefined,
    userName: actor.userName,
    userRole: actor.userRole,
    sector: AGRO_SECTOR_SLUG,
    module: 'stock',
    action: 'INVENTAIRE_AGRO_VALIDE',
    description: `Inventaire ${inv.reference} (${params.registre}) : théorique ${theo}, physique ${phys}, écart ${ecart} ${params.unite}`,
    entityName: 'agro_inventaires',
    entityId: inv.id,
  })

  return inv
}

// ─── 8. ALERTES STOCKS AGRO ───────────────────────────────────────────────────

export interface AgroStocksAlerts {
  intrantsCritiques: AgroIntrantLot[]
  intrantsPeremptionProche: AgroIntrantLot[]
  lotsBloquesSanitaire: AgroStockCommercialisable[]
}

export function computeAgroStocksAlerts(
  intrants: AgroIntrantLot[],
  commercialisables: AgroStockCommercialisable[]
): AgroStocksAlerts {
  const todayStr = new Date().toISOString().slice(0, 10)
  const in30d = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10)

  return {
    intrantsCritiques: intrants.filter((i) => i.statut === 'STOCK_BAS' || i.statut === 'EPUISE'),
    intrantsPeremptionProche: intrants.filter(
      (i) => i.date_peremption && i.date_peremption <= in30d && i.quantite_disponible > 0
    ),
    lotsBloquesSanitaire: commercialisables.filter(
      (c) => isBlockedByWithdrawalPeriod(c, todayStr) && computeCommercialisableAvailable(c) > 0
    ),
  }
}
