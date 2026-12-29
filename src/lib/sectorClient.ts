// =============================================================================
// GESTIO 229 SaaS — Sector Client Service (Isolation Totale des Données)
// =============================================================================
// RÈGLE ABSOLUE D'ISOLATION : ENTREPRISE + SOUS-LOGICIEL
// Une donnée métier appartient exclusivement à (company_id + sector_slug).
// Entreprise A + Quincaillerie ≠ Entreprise A + Poissonnerie ≠ Entreprise B + Quincaillerie
// =============================================================================

import { supabase } from './supabase'
import type { Company } from '../types/tenant'
import { ALL_SECTORS_CATALOG } from '../core/modules/moduleRegistry'

const ACTIVE_SECTOR_KEY = 'gestio229_active_sector'
const ACTIVE_ACTIVITY_ID_KEY = 'gestio229_active_activity_id'
const ACTIVE_ACTIVITY_NAME_KEY = 'gestio229_active_activity_name'
const ACTIVE_ACTIVITY_SECTOR_KEY = 'gestio229_active_activity_sector'

/**
 * Récupère le slug officiel du sous-logiciel actuellement ouvert (toujours normalisé sans préfixe sec-)
 */
export function getActiveSectorSlug(): string {
  const raw = localStorage.getItem(ACTIVE_SECTOR_KEY) || 'boutique'
  return canonicalSectorSlug(raw) || String(raw).toLowerCase().trim().replace(/^sec-/, '') || 'boutique'
}

/**
 * Définit le sous-logiciel actif lors de l'accès depuis le HUB ou la navigation
 */
export function setActiveSector(sectorSlug: string, activityId?: string, activityName?: string): void {
  const clean = canonicalSectorSlug(sectorSlug) || String(sectorSlug).toLowerCase().trim().replace(/^sec-/, '')
  localStorage.setItem(ACTIVE_SECTOR_KEY, clean)
  if (activityId) {
    localStorage.setItem(ACTIVE_ACTIVITY_ID_KEY, activityId)
    localStorage.setItem(ACTIVE_ACTIVITY_SECTOR_KEY, clean)
  } else {
    const prevActSector = canonicalSectorSlug(localStorage.getItem(ACTIVE_ACTIVITY_SECTOR_KEY) || '')
    if (prevActSector && prevActSector !== clean) {
      localStorage.removeItem(ACTIVE_ACTIVITY_ID_KEY)
      localStorage.removeItem(ACTIVE_ACTIVITY_NAME_KEY)
      localStorage.removeItem(ACTIVE_ACTIVITY_SECTOR_KEY)
    }
  }
  if (activityName) localStorage.setItem(ACTIVE_ACTIVITY_NAME_KEY, activityName)
  window.dispatchEvent(new Event('sector_changed'))
}

/**
 * Retourne le site_id / activity_id uniquement s'il appartient bien au secteur courant.
 */
export function getScopedSiteId(sectorSlug?: string): string | undefined {
  if (typeof window === 'undefined' || !window.localStorage) return undefined
  const explicitSite = localStorage.getItem('gestio229_active_site_id')
  if (explicitSite) return explicitSite
  const actId = localStorage.getItem(ACTIVE_ACTIVITY_ID_KEY)
  if (!actId) return undefined
  const targetClean = canonicalSectorSlug(sectorSlug || getActiveSectorSlug())
  const actSector = canonicalSectorSlug(localStorage.getItem(ACTIVE_ACTIVITY_SECTOR_KEY) || '')
  if (actSector && targetClean && actSector !== targetClean) {
    return undefined
  }
  return actId
}

/**
 * Récupère les métadonnées officielles du sous-logiciel actif ou spécifié
 */
export function getActiveSectorMeta(targetSlug?: string) {
  const raw = targetSlug || getActiveSectorSlug()
  const clean = canonicalSectorSlug(raw) || String(raw).toLowerCase().trim().replace(/^sec-/, '')
  const found = ALL_SECTORS_CATALOG.find((s) => s.slug === clean) ||
                ALL_SECTORS_CATALOG.find((s) => canonicalSectorSlug(s.slug) === clean) ||
                ALL_SECTORS_CATALOG.find((s) => s.slug === raw)
  if (found) return found

  const formattedName = clean.charAt(0).toUpperCase() + clean.slice(1).replace(/-/g, ' ')
  return {
    code: clean.toUpperCase().replace(/-/g, '_'),
    slug: clean,
    name: formattedName,
    label: formattedName,
    emoji: '🏢',
    icon: 'Store',
    color: '#059669',
    badge: 'Sous-Logiciel',
    description: `Espace métier GESTIO 229 (${formattedName})`,
    category: 'Général'
  }
}

/**
 * Normalise canoniquement les slugs de secteurs pour réconcilier les alias et équivalences
 * (ex: imprimerie <-> impression, immobilier <-> location, agrobusiness <-> agro, etc.)
 */
export function canonicalSectorSlug(slug?: string | null): string {
  if (!slug) return ''
  const clean = String(slug).toLowerCase().trim().replace(/^sec-/, '')
  if (clean === 'impression' || clean === 'imprimerie') return 'imprimerie'
  if (clean === 'station' || clean === 'stationservice' || clean === 'station-service') return 'station-service'
  if (clean === 'microfinance-tontine' || clean === 'tontine' || clean === 'microfinance') return 'microfinance'
  if (clean === 'location' || clean === 'gestion-locative' || clean === 'gestion_locative' || clean === 'locatif' || clean === 'locative' || clean === 'immobilier') return 'immobilier'
  if (clean === 'agro-business' || clean === 'agro' || clean === 'agrobusiness') return 'agrobusiness'
  if (clean === 'bar-restaurant-maquis' || clean === 'bar-restaurant' || clean === 'bar_restaurant' || clean === 'bar' || clean === 'maquis' || clean === 'fast-food' || clean === 'fastfood' || clean === 'restaurant') return 'restaurant'
  if (clean === 'brasserie' || clean === 'brasserie-depot-boissons' || clean === 'depot-boissons' || clean === 'depot_boissons' || clean === 'depot-sobebra' || clean === 'depot_sobebra' || clean === 'sobebra' || clean === 'depot' || clean === 'boissons') return 'brasserie'
  if (clean === 'poissonnerie' || clean === 'poissons' || clean === 'chambre-froide') return 'poissonnerie'
  if (clean === 'pharmacie' || clean === 'depot-medical' || clean === 'pharmacie-depot') return 'pharmacie'
  if (clean === 'cosmetique' || clean === 'cosmetiques') return 'cosmetiques'
  if (clean === 'supermarche' || clean === 'superette' || clean === 'supermarche-alimentation' || clean === 'supermarché' || clean === 'supérette') return 'supermarche'
  if (clean === 'boutique' || clean === 'commerce-general' || clean === 'general') return 'boutique'
  if (clean === 'flotte-geolocalisation' || clean === 'flotte' || clean === 'geolocalisation' || clean === 'gps' || clean === 'geolocalisation-flotte' || clean === 'geoloc') return 'flotte-geolocalisation'
  return clean
}

export const normalizeSectorSlug = canonicalSectorSlug
export const canonicalSectorsSlug = canonicalSectorSlug

/**
 * Vérifie strictement si le secteur correspond au secteur Bar / Restaurant / Maquis.
 */
export function isRestaurantSector(slug?: string | null): boolean {
  return canonicalSectorSlug(slug) === 'restaurant'
}

// Sécurité d'exécution globale pour éviter tout ReferenceError
if (typeof window !== 'undefined') {
  (window as any).canonicalSectorSlug = canonicalSectorSlug;
  (window as any).canonicalSectorsSlug = canonicalSectorSlug;
}

/**
 * Vérifie si l'entreprise a souscrit au secteur demandé
 */
export function isSectorSubscribed(sectorSlug: string, company?: Company | null): boolean {
  if (!company) return false
  
  const targetCanon = canonicalSectorSlug(sectorSlug)
  const normSlug = String(sectorSlug).replace(/^sec-/, '').toLowerCase().trim()

  const rawList: any[] = []
  if ((company as any).primary_sector) {
    rawList.push((company as any).primary_sector)
  }
  if (Array.isArray((company as any).authorized_sectors)) {
    rawList.push(...(company as any).authorized_sectors)
  }
  if (Array.isArray((company as any).selected_sectors)) {
    rawList.push(...(company as any).selected_sectors)
  }
  if (Array.isArray((company as any).sectors)) {
    rawList.push(...(company as any).sectors)
  }
  if ((company as any).active_sector) {
    rawList.push((company as any).active_sector)
  }
  if (Array.isArray((company as any).company_sectors)) {
    rawList.push(...(company as any).company_sectors)
  }
  if (Array.isArray((company as any).abonnements_secteurs)) {
    for (const sub of (company as any).abonnements_secteurs) {
      if (sub?.secteur_code) rawList.push(sub.secteur_code)
    }
  }

  if (rawList.length === 0) return false

  for (const s of rawList) {
    let slugStr = ''
    if (typeof s === 'string') {
      slugStr = s.replace(/^sec-/, '').toLowerCase().trim()
    } else if (s && typeof s === 'object') {
      slugStr = String(s.slug || s.sector_slug || s.sector?.slug || s.code || '').replace(/^sec-/, '').toLowerCase().trim()
    }
    if (slugStr === normSlug || canonicalSectorSlug(slugStr) === targetCanon) {
      return true
    }
  }

  return false
}

/**
 * RÈGLE D'OR : Filtrage strict des données pour isoler chaque sous-logiciel.
 * Vérifie si une entité appartient au secteur spécifié.
 */
export function isItemInSector(item: any, targetSectorSlug?: string): boolean {
  if (!item) return false
  // Exclusion stricte des articles ou entités supprimés logiquement (soft-delete)
  if (item.deleted_at || item.sector_meta?.deleted_at || item.sector_meta?.is_archived === true) {
    return false
  }
  const rawActive = targetSectorSlug || getActiveSectorSlug() || 'boutique'
  const active = rawActive.toLowerCase().trim().replace(/^sec-/, '')
  const activeCanon = canonicalSectorSlug(active) || 'boutique'

  // 1. Tag explicite par colonne sector_slug, sector_id, secteur_id, secteur_slug
  const directSlug = item.sector_slug || item.sector_id || item.secteur_id || item.secteur_slug
  if (directSlug && typeof directSlug === 'string') {
    const directCanon = canonicalSectorSlug(directSlug)
    if (directCanon && directCanon === activeCanon) return true
    if (directSlug.toLowerCase().trim() === active) return true
    return false // Isolation stricte : appartient explicitement à un autre secteur
  }

  // 1b. Si objet secteur relié (jointure SQL)
  if (item.secteur && typeof item.secteur === 'object') {
    const sSlug = item.secteur.slug || item.secteur.code
    if (sSlug && (canonicalSectorSlug(sSlug) === activeCanon || String(sSlug).toLowerCase().trim() === active)) return true
  }

  // 1c. Permissions (pour user_profiles)
  if (item.permissions && typeof item.permissions === 'object') {
    const permSlug = item.permissions.sector_slug || item.permissions.sector_id
    if (permSlug && typeof permSlug === 'string') {
      const permCanon = canonicalSectorSlug(permSlug)
      if (permCanon === activeCanon) return true
      return false
    }
  }

  // 2. Tag explicite dans sector_meta JSONB
  if (item.sector_meta && typeof item.sector_meta === 'object') {
    const metaSlug = item.sector_meta.sector_slug || item.sector_meta.sector || item.sector_meta.secteur
    if (metaSlug && typeof metaSlug === 'string') {
      const metaCanon = canonicalSectorSlug(metaSlug)
      if (metaCanon && metaCanon === activeCanon) return true
      if (String(metaSlug).toLowerCase().trim() === active) return true
      return false
    }
  }

  // 2b. Tag dans notes JSON (commandes, ventes, factures, clients, fournisseurs)
  if (item.notes) {
    try {
      const parsed = typeof item.notes === 'string' ? JSON.parse(item.notes) : item.notes
      if (parsed?.sector_slug) {
        return canonicalSectorSlug(parsed.sector_slug) === activeCanon
      }
      if (parsed?.sector) {
        return canonicalSectorSlug(parsed.sector) === activeCanon
      }
    } catch (e) {}
  }

  // 2c. Tag dans e_mecef_uid ou métadonnées encodées
  if (typeof item.e_mecef_uid === 'string' && item.e_mecef_uid.includes('SEC:')) {
    const match = item.e_mecef_uid.match(/SEC:([^|]+)/)
    if (match && match[1]) {
      return canonicalSectorSlug(match[1]) === activeCanon
    }
  }

  // 2d. Détection des entités et rôles non tagués dédiés bar / restaurant / maquis / personnel de salle
  const rLower = String(item.role || item.job_title || '').toLowerCase()
  const isRestaurantStaffOrEntity = (
    rLower.includes('serveu') ||
    rLower.includes('barman') ||
    rLower.includes('cuisin') ||
    rLower.includes('salle') ||
    rLower.includes('resto') ||
    rLower.includes('plonge') ||
    rLower.includes('sommelier') ||
    Boolean(item.serveur_nom) ||
    Boolean(item.numero_table) ||
    Boolean(item.table_numero) ||
    Boolean(item.plat_nom) ||
    (typeof item.matricule === 'string' && item.matricule.toUpperCase().startsWith('SRV')) ||
    item.fonds_initial !== undefined ||
    item.total_boissons_confiees_ttc !== undefined
  )
  if (isRestaurantStaffOrEntity) {
    return activeCanon === 'restaurant'
  }

  // 3. Cas sémantique d'isolation pour articles et fournisseurs historiques orphelins (sans marqueur explicite)
  const itemName = String(item.name || item.product_name || item.designation || item.company_name || item.nom || '').toLowerCase()

  const isDrinkOrBeer = /beaufort|béninoise|beninoise|castel|guinness|sobebra|youki|casier|casiers|capsule|c12t|c20t|c24t|bière|biere|xxl|flag|doppel|chill|panach/i.test(itemName)
  if (isDrinkOrBeer) {
    return activeCanon === 'brasserie'
  }

  const isBTP = /ciment|nocibe|nocibé|cimbenin|cimbénin|fer à béton|fer a beton|béton|beton|tôle|tole|quincaillerie|pointes|brouette|gravier|sable|brique|btp/i.test(itemName)
  if (isBTP) {
    return activeCanon === 'quincaillerie' || activeCanon === 'btp'
  }

  const isFish = /tilapia|hake|hm 16|cuisse|poisson|chinchard|machoiron|bar |crevette|crabe|capitaine/i.test(itemName)
  if (isFish) {
    return activeCanon === 'poissonnerie'
  }

  return activeCanon === 'boutique'
}

/**
 * Filtre un tableau d'éléments pour ne conserver que ceux du sous-logiciel actif
 */
export function filterItemsForSector<T>(items: T[], targetSectorSlug?: string): T[] {
  if (!Array.isArray(items)) return []
  const active = targetSectorSlug || getActiveSectorSlug()
  return items.filter((item) => isItemInSector(item, active))
}

/**
 * Injecte automatiquement les marqueurs d'isolation sectorielle dans tout objet inséré ou mis à jour.
 */
export function withSectorMeta<T extends Record<string, any>>(data: T, targetSectorSlug?: string): T {
  const active = targetSectorSlug || getActiveSectorSlug()
  return {
    ...data,
    sector_slug: active,
    secteur_slug: active,
    sector_meta: {
      ...(data.sector_meta || {}),
      sector_slug: active,
      sector: active
    }
  }
}

/**
 * Retourne le client Supabase isolé pour le schéma PostgreSQL dédié du secteur
 */
export function getSectorDB(sectorSlug?: string) {
  const targetSector = sectorSlug || getActiveSectorSlug()
  try {
    return (supabase as any).schema(targetSector)
  } catch {
    return supabase
  }
}
