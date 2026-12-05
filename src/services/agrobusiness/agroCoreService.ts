// =============================================================================
// GESTIO 229 SaaS — SERVICE MÉTIER SOCLE : AGRO-BUSINESS & ÉLEVAGE (ÉTAPE 2)
// =============================================================================
// Périmètre :
// 1. Exploitations agricoles & d'élevage (multi-entreprise, multi-site)
// 2. Ateliers simultanés (activation/désactivation sans suppression d'historique)
// 3. Installations (parcelles, bâtiments, poulaillers, porcheries, bassins, magasins...)
//    + Équipements + Historique d'entretien / vide sanitaire
// 4. Unités configurables (tête, kg, g, tonne, sac, litre, plateau, alvéole, carton, ha, m²...)
// 5. Lots / Bandes / Campagnes / Cycles (socle commun)
// 6. Mouvements traçables & contre-opérations (jamais d'effacement de mouvement validé)
// 7. Transferts autorisés inter-sites / ateliers avec bon de transfert & validation
// 8. Calendrier central & Tâches opérationnelles avec preuve et validation
// Isolation stricte : company_id + sector_slug = 'agrobusiness'
// =============================================================================

import { supabase } from '../../lib/supabase'
import { logAuditEvent } from '../auditService'
import { loadCompanySites, CompanySite } from '../multisiteService'

export const AGRO_SECTOR_SLUG = 'agrobusiness'

// ─── TYPES & CONSTANTES MÉTIER ────────────────────────────────────────────────

export type AgroExploitationStatut = 'ACTIVE' | 'EN_PREPARATION' | 'SUSPENDUE' | 'ARCHIVEE'

export type AgroTypeAtelier =
  | 'CULTURES'
  | 'POULETS_CHAIR'
  | 'PONDEUSES'
  | 'PISCICULTURE'
  | 'PORCINS'
  | 'BOVINS'
  | 'OVINS_CAPRINS'
  | 'LAPINS'
  | 'CANARDS_DINDONS'
  | 'TRANSFORMATION'
  | 'AUTRE_ESPECE'

export type AgroTypeInstallation =
  | 'PARCELLE'
  | 'SERRE'
  | 'POULAILLER'
  | 'PORCHERIE'
  | 'BATIMENT_ELEVAGE'
  | 'ETABLE'
  | 'CLAPIER'
  | 'BASSIN'
  | 'ETANG'
  | 'MAGASIN'
  | 'CHAMBRE_FROIDE'
  | 'ZONE_STOCKAGE'
  | 'UNITE_TRANSFORMATION'
  | 'AUTRE'

export type AgroEtatInstallation =
  | 'OPERATIONNEL'
  | 'EN_PREPARATION'
  | 'VIDE_SANITAIRE'
  | 'EN_MAINTENANCE'
  | 'HORS_SERVICE'
  | 'ARCHIVE'

export type AgroTypeIntervention =
  | 'NETTOYAGE'
  | 'DESINFECTION'
  | 'VIDE_SANITAIRE'
  | 'MAINTENANCE_PREVENTIVE'
  | 'REPARATION'
  | 'CONTROLE_EQUIPEMENT'
  | 'AMENDEMENT_SOL'
  | 'AUTRE'

export type AgroUniteCategorie =
  | 'POIDS'
  | 'VOLUME'
  | 'QUANTITE_ANIMALE'
  | 'CONDITIONNEMENT'
  | 'SURFACE'
  | 'TEMPS_TRAVAIL'
  | 'INFRASTRUCTURE'
  | 'AUTRE'

export type AgroTypeCycle =
  | 'CAMPAGNE_CULTURE'
  | 'BANDE_CHAIR'
  | 'LOT_PONDEUSES'
  | 'CYCLE_PISCICOLE'
  | 'LOT_PORCIN'
  | 'TROUPEAU_AUTRE'
  | 'LOT_TRANSFORMATION'

export type AgroTypeOperation =
  | 'SEMIS'
  | 'TRAITEMENT'
  | 'VACCINATION'
  | 'PESEE'
  | 'DISTRIBUTION_ALIMENT'
  | 'NETTOYAGE'
  | 'VIDE_SANITAIRE'
  | 'RECOLTE'
  | 'MISE_BAS'
  | 'CONTROLE_EAU'
  | 'MAINTENANCE'
  | 'LIVRAISON'
  | 'OBSERVATION'
  | 'AUTRE'

export type AgroPrioriteTache = 'BASSE' | 'NORMALE' | 'HAUTE' | 'URGENTE'
export type AgroStatutTache = 'A_FAIRE' | 'EN_COURS' | 'EN_ATTENTE_VALIDATION' | 'TERMINEE' | 'ANNULEE'
export type AgroStatutTransfert = 'BROUILLON' | 'EN_ATTENTE' | 'VALIDE' | 'REJETE' | 'ANNULE'

export const TYPE_ATELIER_LABELS: Record<AgroTypeAtelier, string> = {
  CULTURES: 'Cultures & Champs',
  POULETS_CHAIR: 'Aviculture — Poulets de chair',
  PONDEUSES: 'Aviculture — Poules pondeuses',
  PISCICULTURE: 'Pisciculture (Poissons)',
  PORCINS: 'Élevage porcin',
  BOVINS: 'Élevage bovin',
  OVINS_CAPRINS: 'Ovins & Caprins',
  LAPINS: 'Cuniculture (Lapins)',
  CANARDS_DINDONS: 'Canards & Dindons',
  TRANSFORMATION: 'Transformation & Conditionnement',
  AUTRE_ESPECE: 'Autre espèce configurable',
}

export const TYPE_INSTALLATION_LABELS: Record<AgroTypeInstallation, string> = {
  PARCELLE: 'Parcelle agricole',
  SERRE: 'Serre / Pépinière',
  POULAILLER: 'Poulailler',
  PORCHERIE: 'Porcherie',
  BATIMENT_ELEVAGE: 'Bâtiment d’élevage',
  ETABLE: 'Étable / Bergerie',
  CLAPIER: 'Clapier / Cages',
  BASSIN: 'Bassin piscicole',
  ETANG: 'Étang',
  MAGASIN: 'Magasin d’intrants / aliments',
  CHAMBRE_FROIDE: 'Chambre froide',
  ZONE_STOCKAGE: 'Zone de stockage récoltes',
  UNITE_TRANSFORMATION: 'Unité de transformation',
  AUTRE: 'Autre installation',
}

export const TYPE_OPERATION_LABELS: Record<AgroTypeOperation, string> = {
  SEMIS: 'Semis / Repiquage',
  TRAITEMENT: 'Traitement cultural',
  VACCINATION: 'Vaccination / Prophylaxie',
  PESEE: 'Pesée / Échantillonnage',
  DISTRIBUTION_ALIMENT: 'Distribution d’aliments',
  NETTOYAGE: 'Nettoyage & Désinfection',
  VIDE_SANITAIRE: 'Vide sanitaire',
  RECOLTE: 'Récolte / Pêche',
  MISE_BAS: 'Mise bas / Éclosion',
  CONTROLE_EAU: 'Contrôle qualité d’eau',
  MAINTENANCE: 'Maintenance équipement',
  LIVRAISON: 'Livraison / Expédition',
  OBSERVATION: 'Observation terrain',
  AUTRE: 'Autre opération',
}

export interface AgroExploitation {
  id: string
  company_id: string
  sector_slug: string
  site_id?: string | null
  site_nom?: string | null
  code: string
  nom: string
  localisation?: string
  ville?: string
  responsable_id?: string | null
  responsable_nom?: string
  telephone?: string
  email?: string
  superficie: number
  superficie_unite: string
  date_demarrage: string
  statut: AgroExploitationStatut
  description?: string
  created_by?: string | null
  created_by_nom?: string
  created_at?: string
  updated_at?: string
}

export interface AgroAtelier {
  id: string
  company_id: string
  sector_slug: string
  exploitation_id: string
  code: string
  nom: string
  type_atelier: AgroTypeAtelier
  espece_ou_filiere?: string
  responsable_id?: string | null
  responsable_nom?: string
  date_ouverture: string
  is_active: boolean
  statut: 'ACTIF' | 'INACTIF' | 'PAUSE' | 'ARCHIVE'
  config_metier?: Record<string, any>
  description?: string
  created_by?: string | null
  created_by_nom?: string
  created_at?: string
  updated_at?: string
}

export interface AgroInstallation {
  id: string
  company_id: string
  sector_slug: string
  exploitation_id: string
  atelier_id?: string | null
  code: string
  nom: string
  type_installation: AgroTypeInstallation
  responsable_id?: string | null
  responsable_nom?: string
  capacite: number
  capacite_unite: string
  superficie_ou_volume: number
  superficie_volume_unite: string
  etat: AgroEtatInstallation
  localisation_gps?: string
  equipements: Array<{ nom: string; quantite: number; etat: string }>
  metadata_specifique: Record<string, any>
  notes?: string
  created_by?: string | null
  created_by_nom?: string
  created_at?: string
  updated_at?: string
}

export interface AgroInstallationEntretien {
  id: string
  company_id: string
  sector_slug: string
  exploitation_id?: string | null
  installation_id: string
  type_intervention: AgroTypeIntervention
  date_intervention: string
  description: string
  cout: number
  intervenant_nom: string
  valide_par?: string
  statut: 'PLANIFIE' | 'EN_COURS' | 'TERMINE' | 'VALIDE'
  prochaine_echeance?: string | null
  created_by?: string | null
  created_at?: string
}

export interface AgroUnite {
  id: string
  company_id: string
  sector_slug: string
  code: string
  libelle: string
  symbole: string
  categorie: AgroUniteCategorie
  unite_base?: string
  facteur_vers_base: number
  is_system: boolean
  is_active: boolean
  created_at?: string
}

export interface AgroLot {
  id: string
  company_id: string
  sector_slug: string
  exploitation_id: string
  atelier_id: string
  installation_id?: string | null
  code_lot: string
  libelle: string
  type_cycle: AgroTypeCycle
  espece_ou_culture: string
  variete_ou_souche?: string
  date_debut: string
  date_fin_prevue?: string | null
  date_fin_reelle?: string | null
  quantite_initiale: number
  quantite_actuelle: number
  unite: string
  responsable_id?: string | null
  responsable_nom?: string
  statut: 'PLANIFIE' | 'ACTIF' | 'EN_PRODUCTION' | 'CLOTURE' | 'ARCHIVE'
  metadata?: Record<string, any>
  created_by?: string | null
  created_by_nom?: string
  created_at?: string
  updated_at?: string
}

export interface AgroMouvement {
  id: string
  company_id: string
  sector_slug: string
  exploitation_id: string
  atelier_id?: string | null
  installation_id?: string | null
  lot_id?: string | null
  reference: string
  registre: 'VIVANT' | 'PRODUCTION' | 'COMMERCIALISABLE' | 'INTRANT_ALIMENT' | 'TRANSFERT' | 'AUTRE'
  type_mouvement: string
  sens: 'ENTREE' | 'SORTIE' | 'TRANSFERT' | 'AJUSTEMENT' | 'CONTRE_OPERATION'
  designation: string
  quantite: number
  unite: string
  cout_unitaire: number
  valeur_totale: number
  date_operation: string
  motif?: string
  piece_justificative?: string
  responsable_nom: string
  created_by?: string | null
  created_by_nom: string
  statut_validation: 'BROUILLON' | 'EN_ATTENTE' | 'VALIDE' | 'REJETE' | 'ANNULE'
  valide_par?: string | null
  valide_par_nom?: string | null
  valide_at?: string | null
  annule_mouvement_id?: string | null
  metadata?: Record<string, any>
  created_at?: string
}

export interface AgroTransfert {
  id: string
  company_id: string
  sector_slug: string
  numero_document: string
  date_transfert: string
  categorie_transfert: 'ANIMAUX' | 'INTRANTS_ALIMENTS' | 'PRODUCTION_RECOLTE' | 'MATERIEL' | 'AUTRE'
  origine_exploitation_id?: string | null
  origine_atelier_id?: string | null
  origine_installation_id?: string | null
  origine_label: string
  destination_exploitation_id?: string | null
  destination_atelier_id?: string | null
  destination_installation_id?: string | null
  destination_label: string
  lot_id?: string | null
  designation: string
  quantite: number
  unite: string
  valeur_estimee: number
  motif: string
  statut: AgroStatutTransfert
  responsable_expedition: string
  responsable_reception?: string
  created_by?: string | null
  created_by_nom: string
  valide_par?: string | null
  valide_par_nom?: string | null
  valide_at?: string | null
  notes?: string
  created_at?: string
  updated_at?: string
}

export interface AgroTache {
  id: string
  company_id: string
  sector_slug: string
  exploitation_id: string
  atelier_id?: string | null
  installation_id?: string | null
  lot_id?: string | null
  reference: string
  titre: string
  type_operation: AgroTypeOperation
  date_echeance: string
  heure_echeance?: string
  priorite: AgroPrioriteTache
  consignes?: string
  assigne_a_id?: string | null
  assigne_a_nom: string
  responsable_validation_nom?: string
  statut: AgroStatutTache
  preuve_commentaire?: string
  preuve_photo_url?: string
  date_execution?: string | null
  valide_par_id?: string | null
  valide_par_nom?: string | null
  valide_at?: string | null
  recurrence: 'AUCUNE' | 'QUOTIDIENNE' | 'HEBDOMADAIRE' | 'MENSUELLE'
  created_by?: string | null
  created_by_nom?: string
  created_at?: string
  updated_at?: string
}

export interface AgroCoreActor {
  userId?: string | null
  userName: string
  userRole?: string
}

export const DEFAULT_AGRO_UNITS: Array<Omit<AgroUnite, 'id' | 'company_id' | 'sector_slug' | 'created_at'>> = [
  { code: 'TETE', libelle: 'Tête', symbole: 'tête', categorie: 'QUANTITE_ANIMALE', unite_base: 'tête', facteur_vers_base: 1, is_system: true, is_active: true },
  { code: 'KG', libelle: 'Kilogramme', symbole: 'kg', categorie: 'POIDS', unite_base: 'kg', facteur_vers_base: 1, is_system: true, is_active: true },
  { code: 'G', libelle: 'Gramme', symbole: 'g', categorie: 'POIDS', unite_base: 'kg', facteur_vers_base: 0.001, is_system: true, is_active: true },
  { code: 'TONNE', libelle: 'Tonne', symbole: 't', categorie: 'POIDS', unite_base: 'kg', facteur_vers_base: 1000, is_system: true, is_active: true },
  { code: 'SAC', libelle: 'Sac', symbole: 'sac', categorie: 'CONDITIONNEMENT', unite_base: 'sac', facteur_vers_base: 1, is_system: true, is_active: true },
  { code: 'LITRE', libelle: 'Litre', symbole: 'L', categorie: 'VOLUME', unite_base: 'L', facteur_vers_base: 1, is_system: true, is_active: true },
  { code: 'PLATEAU', libelle: 'Plateau (30 œufs)', symbole: 'plateau', categorie: 'CONDITIONNEMENT', unite_base: 'alvéole', facteur_vers_base: 30, is_system: true, is_active: true },
  { code: 'ALVEOLE', libelle: 'Alvéole / Œuf unité', symbole: 'alvéole', categorie: 'CONDITIONNEMENT', unite_base: 'alvéole', facteur_vers_base: 1, is_system: true, is_active: true },
  { code: 'CARTON', libelle: 'Carton', symbole: 'carton', categorie: 'CONDITIONNEMENT', unite_base: 'carton', facteur_vers_base: 1, is_system: true, is_active: true },
  { code: 'HECTARE', libelle: 'Hectare', symbole: 'ha', categorie: 'SURFACE', unite_base: 'm²', facteur_vers_base: 10000, is_system: true, is_active: true },
  { code: 'M2', libelle: 'Mètre carré', symbole: 'm²', categorie: 'SURFACE', unite_base: 'm²', facteur_vers_base: 1, is_system: true, is_active: true },
  { code: 'BASSIN', libelle: 'Bassin', symbole: 'bassin', categorie: 'INFRASTRUCTURE', unite_base: 'bassin', facteur_vers_base: 1, is_system: true, is_active: true },
  { code: 'PARCELLE', libelle: 'Parcelle', symbole: 'parcelle', categorie: 'INFRASTRUCTURE', unite_base: 'parcelle', facteur_vers_base: 1, is_system: true, is_active: true },
  { code: 'JOUR_TRAVAIL', libelle: 'Jour de travail', symbole: 'j/h', categorie: 'TEMPS_TRAVAIL', unite_base: 'j/h', facteur_vers_base: 1, is_system: true, is_active: true },
]

// ─── HELPERS D'IDENTIFICATION & STOCKAGE LOCAL RÉSILIENT ─────────────────────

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

export function generateAgroRef(prefix: string): string {
  const now = new Date()
  const ymd = now.toISOString().slice(2, 10).replace(/-/g, '')
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase()
  return `${prefix}-${ymd}-${rand}`
}

function getLocalTable<T>(companyId: string, table: string): T[] {
  if (typeof window === 'undefined' || !companyId) return []
  try {
    const raw = localStorage.getItem(`gestio229_${table}_${companyId}`)
    return raw ? JSON.parse(raw) : []
  } catch {
    return []
  }
}

function setLocalTable<T>(companyId: string, table: string, rows: T[]): void {
  if (typeof window === 'undefined' || !companyId) return
  try {
    localStorage.setItem(`gestio229_${table}_${companyId}`, JSON.stringify(rows))
  } catch {}
}

function isMissingTableOrSchemaErr(err: any): boolean {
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

async function queryAgroTable<T>(companyId: string, table: string, orderBy = 'created_at', ascending = false): Promise<T[]> {
  if (!companyId) return []
  try {
    const { data, error } = await supabase
      .from(table)
      .select('*')
      .eq('company_id', companyId)
      .eq('sector_slug', AGRO_SECTOR_SLUG)
      .order(orderBy, { ascending })

    if (error) {
      if (isMissingTableOrSchemaErr(error)) {
        return getLocalTable<T>(companyId, table)
      }
      console.warn(`[agroCoreService] Erreur lecture ${table}:`, error.message)
      return getLocalTable<T>(companyId, table)
    }

    const rows = (data || []) as T[]
    setLocalTable(companyId, table, rows)
    return rows
  } catch {
    return getLocalTable<T>(companyId, table)
  }
}

async function insertAgroRow<T extends { id?: string }>(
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
      if (isMissingTableOrSchemaErr(error)) {
        const local = getLocalTable<T>(companyId, table)
        const updated = [row as unknown as T, ...local]
        setLocalTable(companyId, table, updated)
        return row as unknown as T
      }
      throw new Error(error.message)
    }
    const created = data as T
    const local = getLocalTable<T>(companyId, table)
    setLocalTable(companyId, table, [created, ...local.filter((r) => (r as any).id !== (created as any).id)])
    return created
  } catch (err: any) {
    if (isMissingTableOrSchemaErr(err)) {
      const local = getLocalTable<T>(companyId, table)
      setLocalTable(companyId, table, [row as unknown as T, ...local])
      return row as unknown as T
    }
    throw err
  }
}

async function updateAgroRow<T extends { id: string }>(
  companyId: string,
  table: string,
  id: string,
  patch: Partial<T>
): Promise<T> {
  const fullPatch = { ...patch, updated_at: new Date().toISOString() }
  try {
    const { data, error } = await supabase
      .from(table)
      .update(fullPatch as any)
      .eq('id', id)
      .eq('company_id', companyId)
      .select()
      .single()

    if (error) {
      if (isMissingTableOrSchemaErr(error)) {
        const local = getLocalTable<T>(companyId, table)
        let updatedRow: T | null = null
        const next = local.map((item) => {
          if (item.id === id) {
            updatedRow = { ...item, ...fullPatch }
            return updatedRow
          }
          return item
        })
        setLocalTable(companyId, table, next)
        if (!updatedRow) throw new Error('Élément introuvable')
        return updatedRow
      }
      throw new Error(error.message)
    }

    const updated = data as T
    const local = getLocalTable<T>(companyId, table)
    setLocalTable(
      companyId,
      table,
      local.map((item) => (item.id === id ? updated : item))
    )
    return updated
  } catch (err: any) {
    if (isMissingTableOrSchemaErr(err)) {
      const local = getLocalTable<T>(companyId, table)
      let updatedRow: T | null = null
      const next = local.map((item) => {
        if (item.id === id) {
          updatedRow = { ...item, ...fullPatch }
          return updatedRow
        }
        return item
      })
      setLocalTable(companyId, table, next)
      if (updatedRow) return updatedRow
    }
    throw err
  }
}

// ─── CONTRÔLE DES DROITS AGRO SENSIBLES ──────────────────────────────────────

export type AgroSensitiveAction =
  | 'manage_exploitation'
  | 'toggle_atelier'
  | 'manage_installation'
  | 'validate_transfert'
  | 'create_tache'
  | 'validate_tache'
  | 'execute_tache'
  | 'contre_operation'

export function canPerformAgroAction(user: any, action: AgroSensitiveAction): boolean {
  if (!user) return false
  const role = String(user.role || '').toLowerCase().trim()
  if (role === 'super_admin' || role === 'administrateur' || role === 'admin' || role === 'gerant') {
    return true
  }

  const perms = typeof user.permissions === 'object' && user.permissions ? user.permissions : {}
  if (perms.admin === true) return true

  switch (action) {
    case 'manage_exploitation':
    case 'toggle_atelier':
      return ['proprietaire_exploitation', 'responsable_exploitation', 'responsable_agricole'].includes(role) || Boolean(perms.agro_exploitations?.edit)
    case 'manage_installation':
      return ['proprietaire_exploitation', 'responsable_exploitation', 'responsable_agricole', 'chef_atelier', 'magasinier_agro'].includes(role) || Boolean(perms.agro_exploitations?.create)
    case 'validate_transfert':
    case 'validate_tache':
    case 'contre_operation':
      return ['proprietaire_exploitation', 'responsable_exploitation', 'responsable_agricole', 'chef_atelier', 'veterinaire_technicien'].includes(role) || Boolean(perms.agro_exploitations?.validate || perms.agro_calendrier?.validate)
    case 'create_tache':
      return ['proprietaire_exploitation', 'responsable_exploitation', 'responsable_agricole', 'chef_atelier', 'veterinaire_technicien', 'magasinier_agro'].includes(role) || Boolean(perms.agro_calendrier?.create)
    case 'execute_tache':
      return true
    default:
      return false
  }
}

// ─── 1. SITES & EXPLOITATIONS ────────────────────────────────────────────────

export async function fetchCompanyAgroSites(companyId: string, companyCity?: string): Promise<CompanySite[]> {
  return loadCompanySites(companyId, companyCity)
}

export async function fetchExploitations(companyId: string): Promise<AgroExploitation[]> {
  return queryAgroTable<AgroExploitation>(companyId, 'agro_exploitations', 'nom', true)
}

export async function createExploitation(
  companyId: string,
  input: Omit<AgroExploitation, 'id' | 'company_id' | 'sector_slug' | 'created_at' | 'updated_at'>,
  actor: AgroCoreActor
): Promise<AgroExploitation> {
  const payload = {
    ...input,
    code: input.code.trim() || generateAgroRef('EXP'),
    nom: input.nom.trim(),
    created_by: actor.userId || null,
    created_by_nom: actor.userName,
  }
  const created = await insertAgroRow<AgroExploitation>(companyId, 'agro_exploitations', payload)
  await logAuditEvent({
    companyId,
    userId: actor.userId || undefined,
    userName: actor.userName,
    userRole: actor.userRole,
    sector: AGRO_SECTOR_SLUG,
    module: 'agro_exploitations',
    action: 'CREATION_EXPLOITATION',
    description: `Création de l'exploitation « ${created.nom} » (${created.code})`,
    entityName: 'agro_exploitations',
    entityId: created.id,
    details: { site_id: created.site_id, superficie: created.superficie },
  })
  return created
}

export async function updateExploitation(
  companyId: string,
  id: string,
  patch: Partial<AgroExploitation>,
  actor: AgroCoreActor
): Promise<AgroExploitation> {
  const updated = await updateAgroRow<AgroExploitation>(companyId, 'agro_exploitations', id, patch)
  await logAuditEvent({
    companyId,
    userId: actor.userId || undefined,
    userName: actor.userName,
    userRole: actor.userRole,
    sector: AGRO_SECTOR_SLUG,
    module: 'agro_exploitations',
    action: 'MODIFICATION_EXPLOITATION',
    description: `Mise à jour de l'exploitation « ${updated.nom} » (${updated.statut})`,
    entityName: 'agro_exploitations',
    entityId: id,
  })
  return updated
}

// ─── 2. ATELIERS (ACTIVATION / DÉSACTIVATION SANS PERTE D'HISTORIQUE) ─────────

export async function fetchAteliers(companyId: string, exploitationId?: string): Promise<AgroAtelier[]> {
  const all = await queryAgroTable<AgroAtelier>(companyId, 'agro_ateliers', 'nom', true)
  return exploitationId ? all.filter((a) => a.exploitation_id === exploitationId) : all
}

export async function createAtelier(
  companyId: string,
  input: Omit<AgroAtelier, 'id' | 'company_id' | 'sector_slug' | 'created_at' | 'updated_at'>,
  actor: AgroCoreActor
): Promise<AgroAtelier> {
  const created = await insertAgroRow<AgroAtelier>(companyId, 'agro_ateliers', {
    ...input,
    code: input.code.trim() || generateAgroRef('ATL'),
    nom: input.nom.trim(),
    created_by: actor.userId || null,
    created_by_nom: actor.userName,
  })
  await logAuditEvent({
    companyId,
    userId: actor.userId || undefined,
    userName: actor.userName,
    userRole: actor.userRole,
    sector: AGRO_SECTOR_SLUG,
    module: 'agro_exploitations',
    action: 'CREATION_ATELIER',
    description: `Ajout de l'atelier « ${created.nom} » (${TYPE_ATELIER_LABELS[created.type_atelier] || created.type_atelier})`,
    entityName: 'agro_ateliers',
    entityId: created.id,
    details: { exploitation_id: created.exploitation_id, type_atelier: created.type_atelier },
  })
  return created
}

export async function toggleAtelierActive(
  companyId: string,
  atelier: AgroAtelier,
  nextActive: boolean,
  actor: AgroCoreActor
): Promise<AgroAtelier> {
  const updated = await updateAgroRow<AgroAtelier>(companyId, 'agro_ateliers', atelier.id, {
    is_active: nextActive,
    statut: nextActive ? 'ACTIF' : 'INACTIF',
  })
  await logAuditEvent({
    companyId,
    userId: actor.userId || undefined,
    userName: actor.userName,
    userRole: actor.userRole,
    sector: AGRO_SECTOR_SLUG,
    module: 'agro_exploitations',
    action: nextActive ? 'ACTIVATION_ATELIER' : 'DESACTIVATION_ATELIER',
    description: `${nextActive ? 'Activation' : 'Désactivation (historique conservé)'} de l'atelier « ${atelier.nom} »`,
    entityName: 'agro_ateliers',
    entityId: atelier.id,
  })
  return updated
}

// ─── 3. INSTALLATIONS & HISTORIQUE D'ENTRETIEN ───────────────────────────────

export async function fetchInstallations(companyId: string, exploitationId?: string): Promise<AgroInstallation[]> {
  const all = await queryAgroTable<AgroInstallation>(companyId, 'agro_installations', 'nom', true)
  return exploitationId ? all.filter((i) => i.exploitation_id === exploitationId) : all
}

export async function createInstallation(
  companyId: string,
  input: Omit<AgroInstallation, 'id' | 'company_id' | 'sector_slug' | 'created_at' | 'updated_at'>,
  actor: AgroCoreActor
): Promise<AgroInstallation> {
  const created = await insertAgroRow<AgroInstallation>(companyId, 'agro_installations', {
    ...input,
    code: input.code.trim() || generateAgroRef('INS'),
    nom: input.nom.trim(),
    created_by: actor.userId || null,
    created_by_nom: actor.userName,
  })
  await logAuditEvent({
    companyId,
    userId: actor.userId || undefined,
    userName: actor.userName,
    userRole: actor.userRole,
    sector: AGRO_SECTOR_SLUG,
    module: 'agro_exploitations',
    action: 'CREATION_INSTALLATION',
    description: `Création installation « ${created.nom} » (${TYPE_INSTALLATION_LABELS[created.type_installation]})`,
    entityName: 'agro_installations',
    entityId: created.id,
  })
  return created
}

export async function updateInstallation(
  companyId: string,
  id: string,
  patch: Partial<AgroInstallation>,
  actor: AgroCoreActor
): Promise<AgroInstallation> {
  const updated = await updateAgroRow<AgroInstallation>(companyId, 'agro_installations', id, patch)
  await logAuditEvent({
    companyId,
    userId: actor.userId || undefined,
    userName: actor.userName,
    userRole: actor.userRole,
    sector: AGRO_SECTOR_SLUG,
    module: 'agro_exploitations',
    action: 'MODIFICATION_INSTALLATION',
    description: `Mise à jour installation « ${updated.nom} » (état : ${updated.etat})`,
    entityName: 'agro_installations',
    entityId: id,
  })
  return updated
}

export async function fetchInstallationsEntretiens(
  companyId: string,
  installationId?: string
): Promise<AgroInstallationEntretien[]> {
  const all = await queryAgroTable<AgroInstallationEntretien>(
    companyId,
    'agro_installations_entretiens',
    'date_intervention',
    false
  )
  return installationId ? all.filter((e) => e.installation_id === installationId) : all
}

export async function createInstallationEntretien(
  companyId: string,
  input: Omit<AgroInstallationEntretien, 'id' | 'company_id' | 'sector_slug' | 'created_at'>,
  actor: AgroCoreActor
): Promise<AgroInstallationEntretien> {
  const created = await insertAgroRow<AgroInstallationEntretien>(
    companyId,
    'agro_installations_entretiens',
    {
      ...input,
      created_by: actor.userId || null,
    }
  )
  await logAuditEvent({
    companyId,
    userId: actor.userId || undefined,
    userName: actor.userName,
    userRole: actor.userRole,
    sector: AGRO_SECTOR_SLUG,
    module: 'agro_exploitations',
    action: 'ENTRETIEN_INSTALLATION',
    description: `Entretien ${input.type_intervention} enregistré sur installation (${input.date_intervention})`,
    entityName: 'agro_installations_entretiens',
    entityId: created.id,
  })
  return created
}

// ─── 4. UNITÉS CONFIGURABLES ─────────────────────────────────────────────────

export async function fetchAndEnsureAgroUnites(companyId: string): Promise<AgroUnite[]> {
  if (!companyId) return []
  const existing = await queryAgroTable<AgroUnite>(companyId, 'agro_unites', 'libelle', true)
  if (existing.length > 0) return existing

  const seeded: AgroUnite[] = []
  for (const unit of DEFAULT_AGRO_UNITS) {
    try {
      const created = await insertAgroRow<AgroUnite>(companyId, 'agro_unites', unit)
      seeded.push(created)
    } catch {
      // ignore duplicate or offline conflict
    }
  }
  return seeded.length > 0 ? seeded : queryAgroTable<AgroUnite>(companyId, 'agro_unites', 'libelle', true)
}

export async function createAgroUnite(
  companyId: string,
  input: Omit<AgroUnite, 'id' | 'company_id' | 'sector_slug' | 'created_at'>,
  actor: AgroCoreActor
): Promise<AgroUnite> {
  const created = await insertAgroRow<AgroUnite>(companyId, 'agro_unites', {
    ...input,
    code: input.code.toUpperCase().trim(),
    symbole: input.symbole.trim(),
  })
  await logAuditEvent({
    companyId,
    userId: actor.userId || undefined,
    userName: actor.userName,
    userRole: actor.userRole,
    sector: AGRO_SECTOR_SLUG,
    module: 'agro_exploitations',
    action: 'CREATION_UNITE_AGRO',
    description: `Ajout unité configurable « ${created.libelle} » (${created.symbole})`,
    entityName: 'agro_unites',
    entityId: created.id,
  })
  return created
}

export async function toggleAgroUnite(companyId: string, id: string, isActive: boolean): Promise<AgroUnite> {
  return updateAgroRow<AgroUnite>(companyId, 'agro_unites', id, { is_active: isActive })
}

// ─── 5. LOTS / BANDES / CAMPAGNES (SOCLE COMMUN) & MOUVEMENTS ─────────────────

export async function fetchAgroLots(companyId: string, exploitationId?: string): Promise<AgroLot[]> {
  const all = await queryAgroTable<AgroLot>(companyId, 'agro_lots', 'date_debut', false)
  return exploitationId ? all.filter((l) => l.exploitation_id === exploitationId) : all
}

export async function createAgroLot(
  companyId: string,
  input: Omit<AgroLot, 'id' | 'company_id' | 'sector_slug' | 'created_at' | 'updated_at'>,
  actor: AgroCoreActor
): Promise<AgroLot> {
  const created = await insertAgroRow<AgroLot>(companyId, 'agro_lots', {
    ...input,
    code_lot: input.code_lot.trim() || generateAgroRef('LOT'),
    created_by: actor.userId || null,
    created_by_nom: actor.userName,
  })
  await logAuditEvent({
    companyId,
    userId: actor.userId || undefined,
    userName: actor.userName,
    userRole: actor.userRole,
    sector: AGRO_SECTOR_SLUG,
    module: 'agro_exploitations',
    action: 'CREATION_LOT_AGRO',
    description: `Création du lot/cycle « ${created.libelle} » (${created.code_lot})`,
    entityName: 'agro_lots',
    entityId: created.id,
  })
  return created
}

export async function fetchAgroMouvements(companyId: string, exploitationId?: string): Promise<AgroMouvement[]> {
  const all = await queryAgroTable<AgroMouvement>(companyId, 'agro_mouvements', 'date_operation', false)
  return exploitationId ? all.filter((m) => m.exploitation_id === exploitationId) : all
}

export async function recordAgroMouvement(
  companyId: string,
  input: Omit<AgroMouvement, 'id' | 'company_id' | 'sector_slug' | 'created_at' | 'reference' | 'created_by' | 'created_by_nom'>,
  actor: AgroCoreActor
): Promise<AgroMouvement> {
  return insertAgroRow<AgroMouvement>(companyId, 'agro_mouvements', {
    ...input,
    reference: generateAgroRef('MVT'),
    created_by: actor.userId || null,
    created_by_nom: actor.userName,
  })
}

export async function contreOperationAgroMouvement(
  companyId: string,
  mouvementOriginal: AgroMouvement,
  motif: string,
  actor: AgroCoreActor
): Promise<AgroMouvement> {
  // Règle d'audit : ne jamais effacer un mouvement validé ; créer une contre-opération traçable
  await updateAgroRow<AgroMouvement>(companyId, 'agro_mouvements', mouvementOriginal.id, {
    statut_validation: 'ANNULE',
  })

  const contre = await insertAgroRow<AgroMouvement>(companyId, 'agro_mouvements', {
    exploitation_id: mouvementOriginal.exploitation_id,
    atelier_id: mouvementOriginal.atelier_id || null,
    installation_id: mouvementOriginal.installation_id || null,
    lot_id: mouvementOriginal.lot_id || null,
    reference: generateAgroRef('ANNUL'),
    registre: mouvementOriginal.registre,
    type_mouvement: `CONTRE_${mouvementOriginal.type_mouvement}`,
    sens: 'CONTRE_OPERATION',
    designation: `Annulation : ${mouvementOriginal.designation}`,
    quantite: -Math.abs(Number(mouvementOriginal.quantite) || 0),
    unite: mouvementOriginal.unite,
    cout_unitaire: mouvementOriginal.cout_unitaire,
    valeur_totale: -Math.abs(Number(mouvementOriginal.valeur_totale) || 0),
    date_operation: new Date().toISOString(),
    motif: motif || `Contre-opération de ${mouvementOriginal.reference}`,
    piece_justificative: mouvementOriginal.reference,
    responsable_nom: actor.userName,
    created_by: actor.userId || null,
    created_by_nom: actor.userName,
    statut_validation: 'VALIDE',
    valide_par: actor.userId || null,
    valide_par_nom: actor.userName,
    valide_at: new Date().toISOString(),
    annule_mouvement_id: mouvementOriginal.id,
  })

  await logAuditEvent({
    companyId,
    userId: actor.userId || undefined,
    userName: actor.userName,
    userRole: actor.userRole,
    sector: AGRO_SECTOR_SLUG,
    module: 'agro_exploitations',
    action: 'CONTRE_OPERATION_AGRO',
    description: `Contre-opération sur ${mouvementOriginal.reference} : ${motif}`,
    entityName: 'agro_mouvements',
    entityId: contre.id,
  })

  return contre
}

// ─── 6. TRANSFERTS INTER-SITES / EXPLOITATIONS / ATELIERS ────────────────────

export async function fetchAgroTransferts(companyId: string): Promise<AgroTransfert[]> {
  return queryAgroTable<AgroTransfert>(companyId, 'agro_transferts', 'date_transfert', false)
}

export async function createAgroTransfert(
  companyId: string,
  input: Omit<
    AgroTransfert,
    'id' | 'company_id' | 'sector_slug' | 'numero_document' | 'created_at' | 'updated_at' | 'created_by' | 'created_by_nom'
  >,
  actor: AgroCoreActor
): Promise<AgroTransfert> {
  const created = await insertAgroRow<AgroTransfert>(companyId, 'agro_transferts', {
    ...input,
    numero_document: generateAgroRef('TRF-AGRO'),
    created_by: actor.userId || null,
    created_by_nom: actor.userName,
  })
  await logAuditEvent({
    companyId,
    userId: actor.userId || undefined,
    userName: actor.userName,
    userRole: actor.userRole,
    sector: AGRO_SECTOR_SLUG,
    module: 'agro_exploitations',
    action: 'DEMANDE_TRANSFERT_AGRO',
    description: `Bon de transfert ${created.numero_document} : ${created.quantite} ${created.unite} de « ${created.designation} » (${created.origine_label} → ${created.destination_label})`,
    entityName: 'agro_transferts',
    entityId: created.id,
  })
  return created
}

export async function validateAgroTransfert(
  companyId: string,
  transfert: AgroTransfert,
  decision: 'VALIDE' | 'REJETE',
  responsableReception: string | undefined,
  actor: AgroCoreActor
): Promise<AgroTransfert> {
  const nowIso = new Date().toISOString()
  const updated = await updateAgroRow<AgroTransfert>(companyId, 'agro_transferts', transfert.id, {
    statut: decision,
    responsable_reception: responsableReception || transfert.responsable_reception || actor.userName,
    valide_par: actor.userId || null,
    valide_par_nom: actor.userName,
    valide_at: nowIso,
  })

  // Un transfert validé génère un mouvement traçable interne (jamais une vente ni une dépense globale)
  if (decision === 'VALIDE' && (transfert.origine_exploitation_id || transfert.destination_exploitation_id)) {
    const expId = transfert.destination_exploitation_id || transfert.origine_exploitation_id!
    await recordAgroMouvement(
      companyId,
      {
        exploitation_id: expId,
        atelier_id: transfert.destination_atelier_id || transfert.origine_atelier_id || null,
        installation_id: transfert.destination_installation_id || transfert.origine_installation_id || null,
        lot_id: transfert.lot_id || null,
        registre: 'TRANSFERT',
        type_mouvement: `TRANSFERT_${transfert.categorie_transfert}`,
        sens: 'TRANSFERT',
        designation: `${transfert.designation} (${transfert.origine_label} → ${transfert.destination_label})`,
        quantite: transfert.quantite,
        unite: transfert.unite,
        cout_unitaire: transfert.quantite > 0 ? Math.round((transfert.valeur_estimee || 0) / transfert.quantite) : 0,
        valeur_totale: transfert.valeur_estimee || 0,
        date_operation: nowIso,
        motif: transfert.motif,
        piece_justificative: transfert.numero_document,
        responsable_nom: actor.userName,
        statut_validation: 'VALIDE',
        valide_par: actor.userId || null,
        valide_par_nom: actor.userName,
        valide_at: nowIso,
        metadata: { internal_transfer: true, exclude_from_consolidated_revenue: true },
      },
      actor
    )
  }

  await logAuditEvent({
    companyId,
    userId: actor.userId || undefined,
    userName: actor.userName,
    userRole: actor.userRole,
    sector: AGRO_SECTOR_SLUG,
    module: 'agro_exploitations',
    action: decision === 'VALIDE' ? 'VALIDATION_TRANSFERT_AGRO' : 'REJET_TRANSFERT_AGRO',
    description: `Transfert ${transfert.numero_document} ${decision === 'VALIDE' ? 'validé' : 'rejeté'} par ${actor.userName}`,
    entityName: 'agro_transferts',
    entityId: transfert.id,
  })

  return updated
}

// ─── 7. CALENDRIER CENTRAL & TÂCHES OPÉRATIONNELLES ──────────────────────────

export async function fetchAgroTaches(companyId: string, exploitationId?: string): Promise<AgroTache[]> {
  const all = await queryAgroTable<AgroTache>(companyId, 'agro_taches', 'date_echeance', true)
  return exploitationId ? all.filter((t) => t.exploitation_id === exploitationId) : all
}

export async function createAgroTache(
  companyId: string,
  input: Omit<AgroTache, 'id' | 'company_id' | 'sector_slug' | 'reference' | 'created_at' | 'updated_at'>,
  actor: AgroCoreActor
): Promise<AgroTache> {
  const created = await insertAgroRow<AgroTache>(companyId, 'agro_taches', {
    ...input,
    reference: generateAgroRef('TCH'),
    created_by: actor.userId || null,
    created_by_nom: actor.userName,
  })
  await logAuditEvent({
    companyId,
    userId: actor.userId || undefined,
    userName: actor.userName,
    userRole: actor.userRole,
    sector: AGRO_SECTOR_SLUG,
    module: 'agro_calendrier',
    action: 'CREATION_TACHE_AGRO',
    description: `Tâche ${created.reference} « ${created.titre} » assignée à ${created.assigne_a_nom} (échéance : ${created.date_echeance})`,
    entityName: 'agro_taches',
    entityId: created.id,
  })
  return created
}

export async function updateAgroTacheStatus(
  companyId: string,
  tache: AgroTache,
  patch: Partial<AgroTache>,
  actor: AgroCoreActor
): Promise<AgroTache> {
  const nowIso = new Date().toISOString()
  const finalPatch: Partial<AgroTache> = { ...patch }

  if (patch.statut === 'EN_ATTENTE_VALIDATION' && !finalPatch.date_execution) {
    finalPatch.date_execution = nowIso
  }
  if (patch.statut === 'TERMINEE') {
    finalPatch.date_execution = finalPatch.date_execution || nowIso
    finalPatch.valide_par_id = actor.userId || null
    finalPatch.valide_par_nom = actor.userName
    finalPatch.valide_at = nowIso
  }

  const updated = await updateAgroRow<AgroTache>(companyId, 'agro_taches', tache.id, finalPatch)
  await logAuditEvent({
    companyId,
    userId: actor.userId || undefined,
    userName: actor.userName,
    userRole: actor.userRole,
    sector: AGRO_SECTOR_SLUG,
    module: 'agro_calendrier',
    action: 'MAJ_TACHE_AGRO',
    description: `Tâche ${tache.reference} passée au statut ${updated.statut}${updated.valide_par_nom ? ` (validée par ${updated.valide_par_nom})` : ''}`,
    entityName: 'agro_taches',
    entityId: tache.id,
  })
  return updated
}

// ─── 8. ALERTES OPÉRATIONNELLES ÉTAPE 2 ──────────────────────────────────────

export interface AgroOperationalAlerts {
  tachesEnRetard: AgroTache[]
  tachesAVenir48h: AgroTache[]
  tachesAValider: AgroTache[]
  transfertsEnAttente: AgroTransfert[]
  entretiensEchus: AgroInstallationEntretien[]
}

export function computeAgroStep2Alerts(
  taches: AgroTache[],
  transferts: AgroTransfert[],
  entretiens: AgroInstallationEntretien[]
): AgroOperationalAlerts {
  const todayStr = new Date().toISOString().slice(0, 10)
  const in48h = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10)

  const openTaches = taches.filter((t) => t.statut !== 'TERMINEE' && t.statut !== 'ANNULEE')

  return {
    tachesEnRetard: openTaches.filter((t) => t.date_echeance < todayStr),
    tachesAVenir48h: openTaches.filter((t) => t.date_echeance >= todayStr && t.date_echeance <= in48h),
    tachesAValider: taches.filter((t) => t.statut === 'EN_ATTENTE_VALIDATION'),
    transfertsEnAttente: transferts.filter((tr) => tr.statut === 'EN_ATTENTE'),
    entretiensEchus: entretiens.filter((e) => e.prochaine_echeance && e.prochaine_echeance <= in48h && e.statut !== 'VALIDE'),
  }
}
