// =============================================================================
// GESTIO 229 SaaS — SectorLoader : Factory Pattern de chargement dynamique
// =============================================================================
// Responsabilité unique : résoudre les modules actifs pour une entreprise,
// lier l'utilisateur à son profil et son entreprise, et décider la route post-connexion.
// =============================================================================

import { supabase } from './supabase'
import {
  MODULE_REGISTRY,
  resolveModulesForSector,
  modulesToNavItems,
  groupNavItems,
  NavItem,
  GROUP_ORDER,
  GROUP_LABELS,
  ALL_SECTORS_CATALOG,
} from '../core/modules/moduleRegistry'
import type { Company, Sector, UserProfile, RoutingDecision, RoutingType } from '../types/tenant'
import { checkModuleAccess } from '../core/subscription/subscriptionEngine'
import { isSectorSubscribed } from './sectorClient'
import { normalizeSectorSlug, getRolesForSector } from '../core/team/sectorRoles'
import { isSectorCircuitSeparated } from '../services/salesCircuitService'

// =============================================================================
// TYPES INTERNES
// =============================================================================

export interface ResolvedSector {
  sector: Sector
  navItems: NavItem[]
  groupedNav: Record<string, NavItem[]>
  groupOrder: string[]
  groupLabels: Record<string, string>
}

export interface TenantContext {
  company: Company
  user: UserProfile
  sectors: ResolvedSector[]
  activeSectorSlug: string | null
  routingDecision: RoutingDecision
}

// =============================================================================
// FACTORY : SectorLoader
// =============================================================================

export const SectorLoader = {

  // ─── Chargement principal ─────────────────────────────────────────────────

  async loadTenantContext(
    authUserId?: string,
    emailHint?: string,
    directProfile?: UserProfile
  ): Promise<TenantContext | null> {
    try {
      let profile: any = directProfile ?? null
      let company: Company | null = (directProfile as any)?.company ?? null

      // 1. Récupération ou liaison du profil utilisateur
      if (!profile && authUserId) {
        // Tentative 1 : par auth_user_id
        const { data: p1 } = await supabase
          .from('user_profiles')
          .select(`*, company:companies(*)`)
          .eq('auth_user_id', authUserId)
          .maybeSingle()

        if (p1) {
          profile = p1
          company = p1.company as Company
        }
      }

      // Tentative 2 : si non trouvé et email fourni
      if (!profile && emailHint) {
        const normalizedEmail = emailHint.trim().toLowerCase()
        const { data: p2 } = await supabase
          .from('user_profiles')
          .select(`*, company:companies(*)`)
          .ilike('email', normalizedEmail)
          .maybeSingle()

        if (p2) {
          profile = p2
          company = p2.company as Company
          // Si authUserId est disponible, on lie le compte
          if (authUserId && (!p2.auth_user_id || p2.auth_user_id !== authUserId)) {
            await supabase
              .from('user_profiles')
              .update({ auth_user_id: authUserId, updated_at: new Date().toISOString() })
              .eq('id', p2.id)
            profile.auth_user_id = authUserId
          }
        } else {
          // Tentative 3 : Trouver l'entreprise par email et auto-créer le profil administrateur
          const { data: comp } = await supabase
            .from('companies')
            .select('*')
            .ilike('email', normalizedEmail)
            .maybeSingle()

          if (comp) {
            company = comp as Company
            const defaultAdminPermissions = {
              admin: true,
              commercial: true,
              stock: true,
              treasury: true,
              purchases: true,
              reporting: true,
              accounting: true,
              hr: true,
              ventes: { view: true, create: true, edit: true, delete: true },
              finances: { view: true, caisse: true, tresorerie: true }
            }

            const { data: newProfile, error: createErr } = await supabase
              .from('user_profiles')
              .insert({
                company_id: comp.id,
                auth_user_id: authUserId || null,
                full_name: comp.name || 'Administrateur',
                username: normalizedEmail,
                email: normalizedEmail,
                phone: comp.phone || null,
                role: 'administrateur',
                is_active: true,
                permissions: defaultAdminPermissions
              })
              .select(`*, company:companies(*)`)
              .single()

            if (!createErr && newProfile) {
              profile = newProfile
              company = (newProfile.company as Company) || comp
            }
          }
        }
      }

      // Toujours synchroniser l'entreprise en direct depuis la base de données
      // pour garantir que toute validation Super Admin ou mise à jour d'abonnement/secteur
      // soit immédiatement prise en compte après actualisation F5 (sans dépendre d'un cache local obsolète).
      const compId = profile?.company_id || company?.id
      if (compId) {
        const { data: freshComp } = await supabase
          .from('companies')
          .select('*')
          .eq('id', compId)
          .maybeSingle()
        if (freshComp) {
          company = freshComp as Company
          if (profile) profile.company = freshComp
        }
      }

      // ── Auto-provisioning & Auto-healing résilient si profile ou company est manquant ──
      if (!profile || !company) {
        try {
          const { data: authUserData } = await supabase.auth.getUser()
          const authUser = authUserData?.user

          if (authUser || authUserId) {
            const currentAuthId = authUserId || authUser?.id
            const currentEmail = (authUser?.email || emailHint || '').trim().toLowerCase()
            const meta = authUser?.user_metadata || {}

            // A. Résoudre ou auto-créer l'entreprise
            if (!company && currentEmail) {
              const { data: compByEmail } = await supabase
                .from('companies')
                .select('*')
                .ilike('email', currentEmail)
                .maybeSingle()

              if (compByEmail) {
                company = compByEmail as Company
              } else {
                const compName = meta.company_name?.trim() || meta.full_name?.trim() || (currentEmail ? `Entreprise ${currentEmail.split('@')[0]}` : 'Mon Entreprise')
                const sectors = Array.isArray(meta.selected_sectors) && meta.selected_sectors.length > 0
                  ? meta.selected_sectors
                  : ['boutique']
                const defaultSector = sectors[0] || 'boutique'
                const now = new Date()
                const trialEnds = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000)

                const { data: newComp } = await supabase
                  .from('companies')
                  .insert({
                    name: compName,
                    email: currentEmail,
                    phone: meta.phone || null,
                    ifu_number: meta.ifu_number || '0000000000000',
                    city: meta.city || 'Cotonou',
                    country: meta.country || 'Bénin',
                    active_sector: defaultSector,
                    selected_sectors: sectors,
                    sectors: sectors,
                    subscription_status: 'trial',
                    subscription_plan: 'multiservices',
                    plan: 'multiservices',
                    onboarding_completed: true,
                    currency: 'FCFA'
                  })
                  .select()
                  .maybeSingle()

                if (newComp) company = newComp as Company
              }
            }

            // B. Résoudre ou auto-créer le profil administrateur
            if (company) {
              const defaultAdminPermissions = {
                admin: true,
                commercial: true,
                stock: true,
                treasury: true,
                purchases: true,
                reporting: true,
                accounting: true,
                hr: true,
                ventes: { view: true, create: true, edit: true, delete: true },
                finances: { view: true, caisse: true, tresorerie: true }
              }

              if (profile && profile.id && company?.id) {
                const { data: updatedProf } = await supabase
                  .from('user_profiles')
                  .update({
                    company_id: company.id,
                    auth_user_id: currentAuthId,
                    role: profile.role || 'administrateur',
                    is_active: true,
                    permissions: profile.permissions || defaultAdminPermissions,
                    updated_at: new Date().toISOString()
                  })
                  .eq('id', profile.id)
                  .select(`*, company:companies(*)`)
                  .maybeSingle()

                if (updatedProf) {
                  profile = updatedProf
                  company = (updatedProf.company as Company) || company
                }
              } else if (currentEmail && company?.id) {
                const fullName = meta.responsible_name?.trim() || meta.full_name?.trim() || company.name || 'Administrateur'
                const { data: newProf } = await supabase
                  .from('user_profiles')
                  .insert({
                    company_id: company.id,
                    auth_user_id: currentAuthId || null,
                    full_name: fullName,
                    username: currentEmail,
                    email: currentEmail,
                    phone: meta.phone || company.phone || null,
                    role: 'administrateur',
                    is_active: true,
                    permissions: defaultAdminPermissions
                  })
                  .select(`*, company:companies(*)`)
                  .maybeSingle()

                if (newProf) {
                  profile = newProf
                  company = (newProf.company as Company) || company
                }
              }
            }
          }
        } catch (healErr) {
          console.error('[SectorLoader] Erreur lors de l\'auto-provisioning de secours :', healErr)
        }
      }

      // 1.5. Contrôle et expiration automatique de la période d'essai gratuit de 1 mois (30 jours)
      if (company && (company.subscription_status === 'trial' || !company.subscription_status)) {
        const createdAt = company.created_at ? new Date(company.created_at).getTime() : Date.now()
        const trialDurationMs = 30 * 24 * 60 * 60 * 1000
        const isExpired = Date.now() > (createdAt + trialDurationMs)

        if (isExpired) {
          company.subscription_status = 'expired'
          // Persistance asynchrone non-bloquante
          supabase
            .from('companies')
            .update({ subscription_status: 'expired', updated_at: new Date().toISOString() })
            .eq('id', company.id)
            .then(() => {})
            .catch(() => {})
        }
      }

      const user = profile as UserProfile

      // 2. Charger les secteurs actifs de l'entreprise (Résolution ultra-rapide en mémoire < 1ms)
      let rawSectors: Sector[] = []
      const rawTargetSlugs: string[] = []
      if (Array.isArray(company.selected_sectors) && company.selected_sectors.length > 0) {
        rawTargetSlugs.push(...company.selected_sectors)
      } else if (Array.isArray(company.sectors) && company.sectors.length > 0) {
        rawTargetSlugs.push(...company.sectors)
      } else if (company.active_sector) {
        rawTargetSlugs.push(company.active_sector)
      }

      const normalizedSlugs = Array.from(
        new Set(
          rawTargetSlugs
            .map((s) => String(s).replace(/^sec-/, '').toLowerCase().trim())
            .filter(Boolean)
        )
      )

      if (normalizedSlugs.length > 0) {
        for (const sSlug of normalizedSlugs) {
          const catMeta = ALL_SECTORS_CATALOG.find((c) => c.slug === sSlug)
          const canonicalModules = resolveModulesForSector(sSlug)
          const canonicalModuleIds = canonicalModules.map((m) => m.id)
          rawSectors.push({
            id: `sec-${sSlug}`,
            name: catMeta?.name || sSlug.charAt(0).toUpperCase() + sSlug.slice(1),
            slug: sSlug,
            description: catMeta?.description || '',
            is_active: true,
            modules: canonicalModuleIds,
          } as any)
        }
      }

      // Fallback uniquement si la liste était totalement vide
      if (rawSectors.length === 0) {
        try {
          const { data: defaultSectors } = await supabase
            .from('sectors')
            .select('*')
            .eq('is_active', true)
            .limit(3)
          if (defaultSectors && defaultSectors.length > 0) {
            rawSectors = defaultSectors as Sector[]
          }
        } catch (_) {}
      }

      // 3. Résoudre les modules pour chaque secteur
      const resolvedSectors: ResolvedSector[] = rawSectors.map((sector) => {
        const modules = resolveModulesForSector(
          sector.slug,
          (sector.modules as string[]) || [],
          (sector.specific_modules as string[]) || []
        )
        const navItems = modulesToNavItems(sector.slug, modules)
        const groupedNav = groupNavItems(navItems)

        return {
          sector,
          navItems,
          groupedNav,
          groupOrder: GROUP_ORDER,
          groupLabels: GROUP_LABELS,
        }
      })

      // 4. Décider la route post-connexion
      const routingDecision = SectorLoader.resolveRoute(company, rawSectors, user)

      return {
        company,
        user,
        sectors: resolvedSectors,
        activeSectorSlug: resolvedSectors[0]?.sector.slug ?? null,
        routingDecision,
      }
    } catch (error) {
      console.error('[SectorLoader] Erreur globale loadTenantContext :', error)
      return null
    }
  },

  // ─── Moteur de routage post-login ─────────────────────────────────────────

  /**
   * Résout la route de redirection après connexion selon l'état du tenant et le rôle.
   * Règle absolue GESTIO 229 :
   * - Compte suspendu → /suspended
   * - Administrateur / Gérant multi-secteurs → /hub
   * - Utilisateur interne non-admin → Redirection STRICTE vers son /app/[sector_slug]/[module]
   *   (Accès au HUB formellement interdit)
   */
  resolveRoute(company: Company | null | undefined, sectors: Sector[], user?: UserProfile): RoutingDecision {
    if (!company) {
      return {
        type: 'MULTISERVICES' as RoutingType,
        redirectTo: '/hub',
        activeSectors: sectors,
      }
    }

    // Cas : compte suspendu ou supprimé par le Super Admin
    if (
      company.subscription_status === 'suspended' ||
      company.subscription_status === 'deleted' ||
      company.is_active === false
    ) {
      return {
        type: 'SUSPENDED' as RoutingType,
        redirectTo: '/suspended',
        activeSectors: [],
      }
    }

    // Cas Administrateur : accès direct et prioritaire au HUB central
    if (!user || user.role === 'administrateur' || user.role === 'super_admin') {
      return {
        type: 'MULTISERVICES' as RoutingType,
        redirectTo: '/hub',
        activeSectors: sectors,
      }
    }

    // ── Cas Utilisateurs Internes (rôle != admin) : Redirection stricte par sous-logiciel ──
    const perm = (typeof user.permissions === 'object' && user.permissions) ? user.permissions : {}
    const userSector = (perm.sector_slug || perm.sector_id || user.sector_id || '').toLowerCase().replace(/^sec-/, '')

    // Vérifier si le secteur de l'utilisateur interne est bien souscrit par l'entreprise
    const isSubscribed = Boolean(userSector && isSectorSubscribed(userSector, company))
    if (!isSubscribed) {
      return {
        type: 'UNAUTHORIZED' as RoutingType,
        redirectTo: '/login?error=sector_unsubscribed',
        activeSectors: [],
      }
    }

    // Déterminer le module de destination selon le métier assigné
    const routePrefix = `/app/${userSector}`
    let destModule = 'tableau-bord'
    if (user.role === 'caissier' || user.role === 'vendeur') {
      destModule = 'vente-pos'
    } else if (user.role === 'magasinier') {
      destModule = 'stocks'
    } else if (user.role === 'comptable') {
      destModule = 'syscohada'
    }

    return {
      type: 'SOLO' as RoutingType,
      redirectTo: `${routePrefix}/${destModule}`,
      activeSectors: sectors.filter((s) => s.slug === userSector),
    }

    // Par défaut pour les autres profils internes autorisés (gérant, responsable, etc.)
    return {
      type: 'SOLO' as RoutingType,
      redirectTo: `${routePrefix}/tableau-bord`,
      activeSectors: sectors,
    }
  },

  // ─── Résolution Nav Globale (avec prise en compte des modules spécifiques par secteur) ─────────────

  getDefaultNav(sectorSlug?: string, company?: Company | null): { grouped: Record<string, NavItem[]>; flat: NavItem[] } {
    const raw = this._computeDefaultNav(sectorSlug, company)
    const cleanSlug = sectorSlug ? sectorSlug.toLowerCase().trim().replace(/^sec-/, '') : ''
    const prefix = sectorSlug ? `/app/${sectorSlug}` : '/dashboard'
    return this.finalizeNav(raw, cleanSlug, prefix, company)
  },

  finalizeNav(
    nav: { grouped: Record<string, NavItem[]>; flat: NavItem[] },
    cleanSlug: string,
    prefix: string,
    company?: Company | null
  ): { grouped: Record<string, NavItem[]>; flat: NavItem[] } {
    let flat = [...(nav.flat || [])]
    const isSeparated = isSectorCircuitSeparated(cleanSlug, company)

    if (isSeparated) {
      if (!flat.some(i => i.id === 'vendeur')) {
        const vendeurItem: NavItem = {
          id: 'vendeur',
          label: 'Prise de Commande (Vendeur)',
          icon: 'ClipboardList',
          href: `${prefix}/vendeur`,
          group: 'commercial'
        }
        const vIdx = flat.findIndex(i => i.id === 'ventes' || i.id === 'vente_distributeur')
        if (vIdx >= 0) {
          flat.splice(vIdx + 1, 0, vendeurItem)
        } else {
          flat.push(vendeurItem)
        }
      }
    } else {
      flat = flat.filter(i => i.id !== 'vendeur')
    }

    const grouped = groupNavItems(flat)
    return { grouped, flat }
  },

  _computeDefaultNav(sectorSlug?: string, company?: Company | null): { grouped: Record<string, NavItem[]>; flat: NavItem[] } {
    const cleanSlug = sectorSlug ? sectorSlug.toLowerCase().trim().replace(/^sec-/, '') : ''
    const isStation = cleanSlug === 'station-service' || cleanSlug === 'station' || cleanSlug === 'hydrocarbures'
    const isRestaurant = cleanSlug === 'restaurant' || cleanSlug === 'bar-restaurant-maquis' || cleanSlug === 'bar' || cleanSlug === 'maquis' || cleanSlug === 'fastfood'
    const isMicrofinance = cleanSlug === 'microfinance' || cleanSlug === 'microfinance-tontine' || cleanSlug === 'tontine'
    const prefix = sectorSlug ? `/app/${sectorSlug}` : '/dashboard'

    // ── Menu spécifique Microfinance, Épargne & Tontine (Sans POS ni Stocks) ───
    if (isMicrofinance) {
      const microfinanceNav: NavItem[] = [
        // Aperçu
        { id: 'dashboard', label: 'Tableau de bord', icon: 'LayoutDashboard', href: `${prefix}/tableau-bord`, group: 'apercu' },
        // Métier Microfinance & Épargne
        { id: 'membres', label: 'Membres & Épargne', icon: 'Users', href: `${prefix}/membres`, group: 'commercial' },
        { id: 'tontine', label: 'Tontines & Cycles', icon: 'PiggyBank', href: `${prefix}/tontine`, group: 'commercial' },
        { id: 'credits', label: 'Crédits & Échéanciers', icon: 'CreditCard', href: `${prefix}/credits`, group: 'commercial' },
        { id: 'agents', label: 'Agents Collecteurs', icon: 'Bike', href: `${prefix}/agents`, group: 'commercial' },
        // Finance & Trésorerie
        { id: 'caisse', label: 'Caisse & Clôtures', icon: 'Wallet', href: `${prefix}/caisse`, group: 'finance' },
        { id: 'finances', label: 'Trésorerie & Banque', icon: 'Landmark', href: `${prefix}/tresorerie`, group: 'finance' },
        { id: 'fournisseurs', label: "Achats & Exploitation", icon: 'Building2', href: `${prefix}/fournisseurs`, group: 'finance' },
        { id: 'syscohada', label: 'Comptabilité SYSCOHADA', icon: 'BookOpen', href: `${prefix}/syscohada`, group: 'finance' },
        // Risques, Réglementaire & Sécurité
        { id: 'conformite', label: 'Risques & Conformité', icon: 'ShieldAlert', href: `${prefix}/conformite`, group: 'gestion' },
        { id: 'rapports', label: 'Rapports & Réglementaire', icon: 'BarChart3', href: `${prefix}/reporting`, group: 'gestion' },
        // Administration
        { id: 'configuration', label: 'Configuration IMF', icon: 'Settings', href: `${prefix}/configuration`, group: 'admin' },
        { id: 'utilisateurs', label: 'Gestion Utilisateurs', icon: 'Users', href: `${prefix}/utilisateurs`, group: 'admin' },
        { id: 'audit', label: "Journal d'Audit", icon: 'Shield', href: `${prefix}/journal-audit`, group: 'admin' },
        { id: 'abonnement', label: 'Mon Abonnement', icon: 'CreditCard', href: `${prefix}/abonnement`, group: 'admin' },
      ]

      const grouped = groupNavItems(microfinanceNav)
      return { grouped, flat: microfinanceNav }
    }

    // ── Menu spécifique Bar, Restaurant, Maquis & Fast-Food ───────────────────
    if (isRestaurant) {
      const restaurantNav: NavItem[] = [
        // Aperçu
        { id: 'dashboard', label: 'Tableau de bord', icon: 'LayoutDashboard', href: `${prefix}/tableau-bord`, group: 'apercu' },
        // Exploitation
        { id: 'tables_plan', label: 'Service & Tables', icon: 'UtensilsCrossed', href: `${prefix}/tables`, group: 'commercial' },
        { id: 'ventes', label: 'Commandes & POS', icon: 'ShoppingCart', href: `${prefix}/vente-pos`, group: 'commercial' },
        { id: 'cuisine_bar', label: 'Cuisine & Bar (KDS)', icon: 'ChefHat', href: `${prefix}/cuisine-bar`, group: 'commercial' },
        { id: 'reservations', label: 'Réservations', icon: 'Calendar', href: `${prefix}/reservations`, group: 'commercial' },
        { id: 'recettes', label: 'Fiches & Recettes', icon: 'BookOpen', href: `${prefix}/recettes`, group: 'commercial' },
        { id: 'evenements', label: 'Événements & Soirées', icon: 'Sparkles', href: `${prefix}/evenements`, group: 'commercial' },
        // Stock & Approvisionnements
        { id: 'stock', label: 'Stock Boissons & Matières', icon: 'Package', href: `${prefix}/stocks`, group: 'gestion' },
        { id: 'pertes_gaspillage', label: 'Pertes, Casses & Offerts', icon: 'Trash2', href: `${prefix}/pertes`, group: 'gestion' },
        { id: 'fournisseurs', label: 'Fournisseurs & Achats', icon: 'Truck', href: `${prefix}/fournisseurs`, group: 'gestion' },
        { id: 'rapports', label: 'Rapports & Rentabilité', icon: 'BarChart3', href: `${prefix}/reporting`, group: 'gestion' },
        // Finance
        { id: 'caisse', label: 'Caisse & Clôtures Service', icon: 'Wallet', href: `${prefix}/caisse`, group: 'finance' },
        { id: 'finances', label: 'Trésorerie & Banque', icon: 'Landmark', href: `${prefix}/tresorerie`, group: 'finance' },
        { id: 'clients', label: 'Clients & Ardoises', icon: 'Users', href: `${prefix}/clients`, group: 'finance' },
        { id: 'depenses', label: 'Dépenses Établissement', icon: 'Receipt', href: `${prefix}/depenses`, group: 'finance' },
        { id: 'syscohada', label: 'Comptabilité SYSCOHADA', icon: 'BookOpen', href: `${prefix}/syscohada`, group: 'finance' },
        // Administration
        { id: 'serveurs', label: 'Serveurs & Personnel', icon: 'UserCheck', href: `${prefix}/serveurs`, group: 'admin' },
        { id: 'configuration', label: 'Configuration Restaurant', icon: 'Settings', href: `${prefix}/configuration`, group: 'admin' },
        { id: 'utilisateurs', label: 'Gestion Utilisateurs', icon: 'Users', href: `${prefix}/utilisateurs`, group: 'admin' },
        { id: 'audit', label: "Journal d'Audit", icon: 'Shield', href: `${prefix}/journal-audit`, group: 'admin' },
        { id: 'abonnement', label: 'Mon Abonnement', icon: 'CreditCard', href: `${prefix}/abonnement`, group: 'admin' },
      ]

      const grouped = groupNavItems(restaurantNav)
      return { grouped, flat: restaurantNav }
    }

    // ── Menu spécifique Station-Service & Hydrocarbures ──────────────────────
    if (isStation) {
      const stationNav: NavItem[] = [
        // Aperçu
        { id: 'dashboard', label: 'Tableau de bord', icon: 'LayoutDashboard', href: `${prefix}/tableau-bord`, group: 'apercu' },
        // Exploitation
        { id: 'vente_distributeur', label: 'Vente Distributeur (Carburants)', icon: 'Fuel', href: `${prefix}/vente-distributeur`, group: 'commercial' },
        { id: 'ventes', label: 'Vente en Panier (Lubrifiants & Boutique)', icon: 'ShoppingCart', href: `${prefix}/vente-pos`, group: 'commercial' },
        { id: 'pompes_cuves', label: 'Pompes & Cuves', icon: 'Fuel', href: `${prefix}/pompes`, group: 'commercial' },
        { id: 'postes_pompiste', label: 'Postes Pompistes', icon: 'UserCog', href: `${prefix}/postes`, group: 'commercial' },
        { id: 'lubrifiants', label: 'Lubrifiants & Produits', icon: 'Droplets', href: `${prefix}/lubrifiants`, group: 'commercial' },
        { id: 'flottes_vehicules', label: 'Clients & Flottes', icon: 'Car', href: `${prefix}/flottes`, group: 'commercial' },
        // Stock & Contrôles
        { id: 'stock', label: 'Stocks Carburants', icon: 'Package', href: `${prefix}/stocks`, group: 'gestion' },
        { id: 'fournisseurs', label: 'Fournisseurs & Citernes', icon: 'Truck', href: `${prefix}/fournisseurs`, group: 'gestion' },
        { id: 'anomalies_controles', label: 'Anomalies & Pertes', icon: 'ShieldAlert', href: `${prefix}/anomalies`, group: 'gestion' },
        { id: 'rapports', label: 'Rapports de Clôture', icon: 'BarChart3', href: `${prefix}/reporting`, group: 'gestion' },
        // Finance
        { id: 'caisse', label: 'Caisse & Clôtures', icon: 'Wallet', href: `${prefix}/caisse`, group: 'finance' },
        { id: 'finances', label: 'Trésorerie & Banque', icon: 'Landmark', href: `${prefix}/tresorerie`, group: 'finance' },
        { id: 'clients', label: 'Créances Clients', icon: 'Users', href: `${prefix}/clients`, group: 'finance' },
        { id: 'depenses', label: 'Dépenses Station', icon: 'Receipt', href: `${prefix}/depenses`, group: 'finance' },
        { id: 'syscohada', label: 'Comptabilité SYSCOHADA', icon: 'BookOpen', href: `${prefix}/syscohada`, group: 'finance' },
        // Administration
        { id: 'configuration', label: 'Configuration', icon: 'Settings', href: `${prefix}/configuration`, group: 'admin' },
        { id: 'utilisateurs', label: 'Gestion Utilisateurs', icon: 'Users', href: `${prefix}/utilisateurs`, group: 'admin' },
        { id: 'audit', label: "Journal d'Audit", icon: 'Shield', href: `${prefix}/journal-audit`, group: 'admin' },
        { id: 'abonnement', label: 'Mon Abonnement', icon: 'CreditCard', href: `${prefix}/abonnement`, group: 'admin' },
      ]

      const grouped = groupNavItems(stationNav)
      return { grouped, flat: stationNav }
    }

    // ── Menu spécifique Hôtel, Résidence & Auberge ─────────────────────────────
    const isHotel = cleanSlug === 'hotel' || cleanSlug === 'residence' || cleanSlug === 'auberge' || cleanSlug === 'hotellerie'
    if (isHotel) {
      const hotelServicesConfig = (company as any)?.hotel_services_config || {}
      const hasPos = hotelServicesConfig.has_pos !== false

      const hotelNav: NavItem[] = [
        // VUE D'ENSEMBLE
        { id: 'dashboard', label: 'Tableau de bord', icon: 'LayoutDashboard', href: `${prefix}/tableau-bord`, group: 'apercu' },

        // ACCUEIL & HÉBERGEMENT
        { id: 'reception_sejours', label: 'Réception & Séjours', icon: 'ConciergeBell', href: `${prefix}/reception`, group: 'commercial' },
        { id: 'chambres_reservations', label: 'Chambres & Réservations', icon: 'BedDouble', href: `${prefix}/chambres`, group: 'commercial' },
        { id: 'clients', label: 'Clients & Créances', icon: 'Users', href: `${prefix}/clients`, group: 'commercial' },

        // SERVICES & EXPLOITATION
        { id: 'services_consommations', label: 'Services & Consommations', icon: 'Coffee', href: `${prefix}/services-consommations`, group: 'gestion' },
        { id: 'housekeeping', label: 'Housekeeping & Étages', icon: 'Sparkles', href: `${prefix}/housekeeping`, group: 'gestion' },
        { id: 'maintenance_hotel', label: 'Maintenance & Équipements', icon: 'Wrench', href: `${prefix}/maintenance`, group: 'gestion' },

        // VENTES & FINANCES
        ...(hasPos ? [{ id: 'ventes', label: 'Vente & POS (Bar/Resto)', icon: 'ShoppingCart', href: `${prefix}/vente-pos`, group: 'finance' } as NavItem] : []),
        { id: 'caisse', label: 'Caisse & Encaissements', icon: 'Wallet', href: `${prefix}/caisse`, group: 'finance' },
        { id: 'finances', label: 'Trésorerie & Banque', icon: 'Landmark', href: `${prefix}/tresorerie`, group: 'finance' },
        { id: 'depenses', label: 'Dépenses Hôtelières', icon: 'Receipt', href: `${prefix}/depenses`, group: 'finance' },

        // APPROVISIONNEMENTS
        { id: 'fournisseurs', label: 'Fournisseurs & Achats', icon: 'Truck', href: `${prefix}/fournisseurs`, group: 'gestion' },
        { id: 'stock', label: 'Stocks & Lingerie', icon: 'Package', href: `${prefix}/stocks`, group: 'gestion' },

        // GESTION & CONTRÔLE
        { id: 'rapports', label: 'Rapports & Analyses', icon: 'BarChart3', href: `${prefix}/reporting`, group: 'admin' },
        { id: 'syscohada', label: 'Comptabilité SYSCOHADA', icon: 'BookOpen', href: `${prefix}/syscohada`, group: 'finance' },
        { id: 'configuration', label: 'Configuration Hôtel', icon: 'Settings', href: `${prefix}/configuration`, group: 'admin' },
        { id: 'utilisateurs', label: 'Gestion Utilisateurs', icon: 'Users', href: `${prefix}/utilisateurs`, group: 'admin' },
        { id: 'audit', label: "Journal d'Audit", icon: 'Shield', href: `${prefix}/journal-audit`, group: 'admin' },
        { id: 'abonnement', label: 'Mon Abonnement', icon: 'CreditCard', href: `${prefix}/abonnement`, group: 'admin' },
      ]

      const grouped = groupNavItems(hotelNav)
      return { grouped, flat: hotelNav }
    }

    // ── Menu spécifique Transport de Voyageurs & Logistique ────────────────────
    const isTransport = cleanSlug === 'transport' || cleanSlug === 'transport-logistique' || cleanSlug === 'logistique'
    if (isTransport) {
      const transportNav: NavItem[] = [
        // VUE D'ENSEMBLE
        { id: 'dashboard', label: 'Tableau de bord', icon: 'LayoutDashboard', href: `${prefix}/tableau-bord`, group: 'apercu' },

        // TRANSPORT DE VOYAGEURS
        { id: 'lignes_arrets', label: 'Lignes & Arrêts', icon: 'Compass', href: `${prefix}/lignes-arrets`, group: 'commercial' },
        { id: 'departs_rotations', label: 'Horaires & Départs', icon: 'Calendar', href: `${prefix}/departs-rotations`, group: 'commercial' },
        { id: 'billetterie_bus', label: 'Billetterie Bus (Guichet)', icon: 'Ticket', href: `${prefix}/billetterie-bus`, group: 'commercial' },
        { id: 'controle_tickets', label: 'Contrôle des Billets', icon: 'ShieldCheck', href: `${prefix}/controle-tickets`, group: 'commercial' },
        { id: 'flotte_bus', label: 'Parc de Bus & Flotte', icon: 'Bus', href: `${prefix}/flotte-bus`, group: 'commercial' },
        { id: 'chauffeurs_equipage', label: 'Chauffeurs & Équipages', icon: 'Users', href: `${prefix}/chauffeurs-equipage`, group: 'commercial' },

        // COLIS & LOGISTIQUE
        { id: 'colis_expeditions', label: 'Colis & Expéditions', icon: 'Package', href: `${prefix}/colis-expeditions`, group: 'gestion' },
        { id: 'chargement_colis', label: 'Chargement & Remise Colis', icon: 'PackageCheck', href: `${prefix}/chargement-colis`, group: 'gestion' },
        { id: 'missions_transport', label: 'Missions de Fret', icon: 'Truck', href: `${prefix}/missions-transport`, group: 'gestion' },
        { id: 'carburant_maintenance', label: 'Carburant & Maintenance', icon: 'Fuel', href: `${prefix}/carburant-maintenance`, group: 'gestion' },

        // COMMERCIAL & FINANCES
        { id: 'clients', label: 'Clients & Créances', icon: 'Users', href: `${prefix}/clients`, group: 'finance' },
        { id: 'caisse', label: 'Caisse & Encaissements', icon: 'Wallet', href: `${prefix}/caisse`, group: 'finance' },
        { id: 'finances', label: 'Trésorerie & Banque', icon: 'Landmark', href: `${prefix}/tresorerie`, group: 'finance' },
        { id: 'depenses', label: 'Dépenses Exploitation', icon: 'Receipt', href: `${prefix}/depenses`, group: 'finance' },
        { id: 'fournisseurs', label: 'Fournisseurs & Pièces', icon: 'Truck', href: `${prefix}/fournisseurs`, group: 'finance' },
        { id: 'syscohada', label: 'Comptabilité SYSCOHADA', icon: 'BookOpen', href: `${prefix}/syscohada`, group: 'finance' },

        // PILOTAGE & ADMINISTRATION
        { id: 'rapports', label: 'Rapports & Rentabilité', icon: 'BarChart3', href: `${prefix}/reporting`, group: 'admin' },
        { id: 'configuration', label: 'Configuration Transport', icon: 'Settings', href: `${prefix}/configuration`, group: 'admin' },
        { id: 'utilisateurs', label: 'Gestion Utilisateurs', icon: 'Users', href: `${prefix}/utilisateurs`, group: 'admin' },
        { id: 'audit', label: "Journal d'Audit", icon: 'Shield', href: `${prefix}/journal-audit`, group: 'admin' },
        { id: 'abonnement', label: 'Mon Abonnement', icon: 'CreditCard', href: `${prefix}/abonnement`, group: 'admin' },
      ]

      const grouped = groupNavItems(transportNav)
      return { grouped, flat: transportNav }
    }

    // ── Menu spécifique Pharmacie & Dépôt Médical ─────────────────────────────
    const isPharmacie = cleanSlug === 'pharmacie' || cleanSlug === 'depot-medical' || cleanSlug === 'pharmacie-depot'
    if (isPharmacie) {
      const pharmacieNav: NavItem[] = [
        // VUE D'ENSEMBLE
        { id: 'dashboard', label: 'Tableau de bord', icon: 'LayoutDashboard', href: `${prefix}/tableau-bord`, group: 'apercu' },

        // VENTES & DÉLIVRANCE
        { id: 'ventes', label: 'Vente & POS (Comptoir)', icon: 'ShoppingCart', href: `${prefix}/vente-pos`, group: 'commercial' },
        { id: 'ordonnances', label: 'Ordonnances & Prescriptions', icon: 'FileText', href: `${prefix}/ordonnances`, group: 'commercial' },
        { id: 'caisse', label: 'Caisse Officine', icon: 'Wallet', href: `${prefix}/caisse`, group: 'commercial' },

        // PRODUITS, STOCKS & TRAÇABILITÉ
        { id: 'catalogue_pharmacie', label: 'Catalogue & DCI', icon: 'Pill', href: `${prefix}/catalogue`, group: 'gestion' },
        { id: 'stocks', label: 'Stocks & Lots (FEFO)', icon: 'Layers', href: `${prefix}/lots`, group: 'gestion' },
        { id: 'inventaires_pharmacie', label: 'Multi-Dépôts & Inventaires', icon: 'ClipboardList', href: `${prefix}/inventaires`, group: 'gestion' },
        { id: 'vigilance_pharmacie', label: 'Rappels & Pharmacovigilance', icon: 'ShieldAlert', href: `${prefix}/vigilance`, group: 'gestion' },
        { id: 'fournisseurs', label: 'Fournisseurs & Commandes', icon: 'Truck', href: `${prefix}/commandes`, group: 'gestion' },

        // FINANCES & TIERS
        { id: 'finances', label: 'Trésorerie', icon: 'Landmark', href: `${prefix}/tresorerie`, group: 'finance' },
        { id: 'clients', label: 'Clients & Assurances', icon: 'Users', href: `${prefix}/clients`, group: 'finance' },
        { id: 'depenses', label: 'Dépenses', icon: 'Receipt', href: `${prefix}/depenses`, group: 'finance' },
        { id: 'syscohada', label: 'Comptabilité SYSCOHADA', icon: 'BookOpen', href: `${prefix}/syscohada`, group: 'finance' },

        // PILOTAGE & ADMINISTRATION
        { id: 'rapports', label: 'Rapports & Rentabilité', icon: 'BarChart3', href: `${prefix}/reporting`, group: 'admin' },
        { id: 'configuration', label: 'Configuration Officine', icon: 'Settings', href: `${prefix}/configuration`, group: 'admin' },
        { id: 'utilisateurs', label: 'Gestion Utilisateurs', icon: 'Users', href: `${prefix}/utilisateurs`, group: 'admin' },
        { id: 'audit', label: "Journal d'Audit", icon: 'Shield', href: `${prefix}/journal-audit`, group: 'admin' },
        { id: 'abonnement', label: 'Mon Abonnement', icon: 'CreditCard', href: `${prefix}/abonnement`, group: 'admin' },
      ]

      const grouped = groupNavItems(pharmacieNav)
      return { grouped, flat: pharmacieNav }
    }

    // ── Menu spécifique Imprimerie & Sérigraphie (Centre d'Impression) ─────────
    const isImprimerie = cleanSlug === 'imprimerie' || cleanSlug === 'impression'
    if (isImprimerie) {
      const imprimerieNav: NavItem[] = [
        // VUE D'ENSEMBLE
        { id: 'dashboard', label: 'Tableau de bord', icon: 'LayoutDashboard', href: `${prefix}/tableau-bord`, group: 'apercu' },
        // ACTIVITÉS & VENTES
        { id: 'ventes', label: 'Vente & POS', icon: 'ShoppingCart', href: `${prefix}/vente-pos`, group: 'commercial' },
        { id: 'caisse', label: 'Caisse', icon: 'Wallet', href: `${prefix}/caisse`, group: 'commercial' },
        { id: 'devis', label: 'Devis & Production', icon: 'Printer', href: `${prefix}/devis`, group: 'commercial' },
        { id: 'prestations', label: 'Prestations & BOM', icon: 'Layers', href: `${prefix}/prestations`, group: 'commercial' },
        // TRÉSORERIE & FINANCE
        { id: 'finances', label: 'Trésorerie', icon: 'Landmark', href: `${prefix}/tresorerie`, group: 'finance' },
        { id: 'clients', label: 'Clients & Créances', icon: 'Users', href: `${prefix}/clients`, group: 'finance' },
        { id: 'depenses', label: 'Dépenses', icon: 'Receipt', href: `${prefix}/depenses`, group: 'finance' },
        { id: 'syscohada', label: 'Comptabilité SYSCOHADA', icon: 'BookOpen', href: `${prefix}/syscohada`, group: 'finance' },
        // APPROVISIONNEMENTS & PRODUCTION
        { id: 'fournisseurs', label: 'Fournisseurs & Achats', icon: 'Truck', href: `${prefix}/fournisseurs`, group: 'gestion' },
        { id: 'matieres', label: 'Matières Premières et Consommables', icon: 'Package', href: `${prefix}/matieres`, group: 'gestion' },
        { id: 'sous_traitance', label: 'Sous-traitance', icon: 'GitFork', href: `${prefix}/sous-traitance`, group: 'gestion' },
        // ADMINISTRATION
        { id: 'rapports', label: 'Rapports & Analyses', icon: 'BarChart3', href: `${prefix}/reporting`, group: 'admin' },
        { id: 'configuration', label: 'Configuration', icon: 'Settings', href: `${prefix}/configuration`, group: 'admin' },
        { id: 'utilisateurs', label: 'Gestion Utilisateurs', icon: 'Users', href: `${prefix}/utilisateurs`, group: 'admin' },
        { id: 'audit', label: "Journal d'Audit", icon: 'Shield', href: `${prefix}/journal-audit`, group: 'admin' },
        { id: 'abonnement', label: 'Mon Abonnement', icon: 'CreditCard', href: `${prefix}/abonnement`, group: 'admin' },
      ]

      const grouped = groupNavItems(imprimerieNav)
      return { grouped, flat: imprimerieNav }
    }

    // ── Menu spécifique Gestion Locative & Immobilière Pro ────────────────────
    const isImmobilier = cleanSlug === 'immobilier' || cleanSlug === 'location' || cleanSlug === 'gestion-locative' || cleanSlug === 'gestion_locative'
    if (isImmobilier) {
      const immobilierNav: NavItem[] = [
        // VUE D'ENSEMBLE
        { id: 'dashboard', label: 'Tableau de bord', icon: 'LayoutDashboard', href: `${prefix}/tableau-bord`, group: 'apercu' },
        { id: 'alertes_immo', label: 'Alertes & Pilotage', icon: 'AlertTriangle', href: `${prefix}/alertes`, group: 'apercu' },

        // GESTION IMMOBILIÈRE
        { id: 'biens_locations', label: 'Biens & Logements', icon: 'Home', href: `${prefix}/biens`, group: 'commercial' },
        { id: 'proprietaires_mandats', label: 'Propriétaires & Mandats', icon: 'Users', href: `${prefix}/proprietaires`, group: 'commercial' },
        { id: 'clients', label: 'Locataires (Clients)', icon: 'Users', href: `${prefix}/clients`, group: 'commercial' },
        { id: 'contrats_loyers', label: 'Contrats & Baux', icon: 'FileSignature', href: `${prefix}/contrats`, group: 'commercial' },
        { id: 'etats_lieux', label: 'États des Lieux', icon: 'ClipboardList', href: `${prefix}/etats-lieux`, group: 'commercial' },
        { id: 'cautions_depots', label: 'Cautions & Dépôts', icon: 'Shield', href: `${prefix}/cautions`, group: 'commercial' },
        { id: 'quittances', label: 'Quittances & Règlements', icon: 'FileCheck', href: `${prefix}/quittances`, group: 'commercial' },

        // FINANCE & COMPTABILITÉ
        { id: 'caisse', label: 'Caisse & Encaissements', icon: 'Wallet', href: `${prefix}/caisse`, group: 'finance' },
        { id: 'finances', label: 'Trésorerie & Banque', icon: 'Landmark', href: `${prefix}/tresorerie`, group: 'finance' },
        { id: 'depenses', label: 'Dépenses & Travaux', icon: 'Receipt', href: `${prefix}/depenses`, group: 'finance' },
        { id: 'syscohada', label: 'Comptabilité SYSCOHADA', icon: 'BookOpen', href: `${prefix}/syscohada`, group: 'finance' },

        // OPÉRATIONS & EXPLOITATION
        { id: 'maintenances_travaux', label: 'Maintenance & Pannes', icon: 'Wrench', href: `${prefix}/maintenances`, group: 'gestion' },
        { id: 'fournisseurs', label: 'Fournisseurs & Artisans', icon: 'Truck', href: `${prefix}/fournisseurs`, group: 'gestion' },
        { id: 'stock', label: 'Stocks & Équipements', icon: 'Package', href: `${prefix}/stocks`, group: 'gestion' },
        { id: 'ventes', label: 'Vente & POS (Frais Annexes)', icon: 'ShoppingCart', href: `${prefix}/vente-pos`, group: 'gestion' },

        // ANALYSES & PILOTAGE
        { id: 'rapports', label: 'Rapports & Analyses', icon: 'BarChart3', href: `${prefix}/reporting`, group: 'admin' },

        // ADMINISTRATION
        { id: 'modeles_documents', label: 'Modèles de Documents', icon: 'FileText', href: `${prefix}/modeles-documents`, group: 'admin' },
        { id: 'configuration', label: 'Configuration Agence', icon: 'Settings', href: `${prefix}/configuration`, group: 'admin' },
        { id: 'utilisateurs', label: 'Gestion Utilisateurs', icon: 'Users', href: `${prefix}/utilisateurs`, group: 'admin' },
        { id: 'audit', label: "Journal d'Audit", icon: 'Shield', href: `${prefix}/journal-audit`, group: 'admin' },
        { id: 'abonnement', label: 'Mon Abonnement', icon: 'CreditCard', href: `${prefix}/abonnement`, group: 'admin' },
      ]

      const grouped = groupNavItems(immobilierNav)
      return { grouped, flat: immobilierNav }
    }

    // ── Menu spécifique Atelier, Garage & Mécanique (Double Version CLASSIC & BTP MULTISITE) ──
    const isGarage = cleanSlug === 'garage' || cleanSlug === 'atelier' || cleanSlug === 'mecanique'
    if (isGarage) {
      let garageMode = (company as any)?.garage_version_mode || 'CLASSIC'
      try {
        const key = company?.id ? `gestio229_garage_mode_${company.id}` : null
        const val = key ? localStorage.getItem(key) : null
        if (val === 'BTP_MULTISITE' || val === 'CLASSIC') {
          garageMode = val
        } else if (!garageMode || garageMode === 'CLASSIC') {
          const allKeys = Object.keys(localStorage)
          const modeKey = allKeys.find(k => k.startsWith('gestio229_garage_mode_'))
          if (modeKey) {
            const v = localStorage.getItem(modeKey)
            if (v === 'BTP_MULTISITE' || v === 'CLASSIC') garageMode = v
          }
        }
      } catch (e) {}

      if (garageMode === 'BTP_MULTISITE') {
        const btpNav: NavItem[] = [
          // APERÇU FLOTTE & LOGISTIQUE
          { id: 'dashboard', label: 'Tableau de bord', icon: 'LayoutDashboard', href: `${prefix}/tableau-bord`, group: 'apercu' },
          { id: 'btp_logistique', label: 'Gestion Logistique Parc', icon: 'Layers', href: `${prefix}/logistique-parc`, group: 'apercu' },

          // PARC, CHANTIERS & TRANSFERTS
          { id: 'btp_materiel', label: 'Parc Matériel & Engins', icon: 'Truck', href: `${prefix}/parc-materiel`, group: 'commercial' },
          { id: 'btp_chantiers', label: 'Chantiers & Affectations', icon: 'HardHat', href: `${prefix}/chantiers-affectations`, group: 'commercial' },
          { id: 'btp_transferts', label: 'Mouvements & Transferts', icon: 'Repeat', href: `${prefix}/transferts-intersites`, group: 'commercial' },
          { id: 'btp_sites', label: 'Organisation Multisite', icon: 'Building2', href: `${prefix}/organisation-multisite`, group: 'commercial' },
          { id: 'btp_chauffeurs', label: 'Chauffeurs & CACES', icon: 'UserCheck', href: `${prefix}/chauffeurs-operateurs`, group: 'commercial' },

          // MAINTENANCE, RÉPARATIONS & ASSURANCES
          { id: 'ordres_reparation', label: 'Ordres de Réparation (OR)', icon: 'Wrench', href: `${prefix}/reparations`, group: 'gestion' },
          { id: 'btp_mecaniciens', label: 'Affectation des Mécaniciens', icon: 'Users', href: `${prefix}/affectation-mecaniciens`, group: 'gestion' },
          { id: 'btp_maintenance', label: 'Maintenance Préventive', icon: 'Clock', href: `${prefix}/maintenance-preventive`, group: 'gestion' },
          { id: 'btp_carburant', label: 'Cuves & Carburant', icon: 'Fuel', href: `${prefix}/carburant-lubrifiants`, group: 'gestion' },
          { id: 'assurances_sinistres', label: 'Assurances & Sinistres', icon: 'Shield', href: `${prefix}/assurances-sinistres`, group: 'gestion' },
          { id: 'stock', label: 'Stocks Pièces & Dépôts', icon: 'Package', href: `${prefix}/stocks`, group: 'gestion' },
          { id: 'fournisseurs', label: 'Fournisseurs & Concessionnaires', icon: 'Truck', href: `${prefix}/fournisseurs`, group: 'gestion' },

          // FINANCE & TCO
          { id: 'btp_couts', label: 'Coûts de Revient & TCO', icon: 'DollarSign', href: `${prefix}/couts-revient`, group: 'finance' },
          { id: 'caisse', label: 'Caisse & Régies Chantier', icon: 'Wallet', href: `${prefix}/caisse`, group: 'finance' },
          { id: 'finances', label: 'Trésorerie & Banque', icon: 'Landmark', href: `${prefix}/tresorerie`, group: 'finance' },
          { id: 'depenses', label: 'Dépenses Flotte', icon: 'Receipt', href: `${prefix}/depenses`, group: 'finance' },
          { id: 'syscohada', label: 'Comptabilité SYSCOHADA', icon: 'BookOpen', href: `${prefix}/syscohada`, group: 'finance' },

          // ADMINISTRATION
          { id: 'rapports', label: 'Rapports & Audit Flotte', icon: 'BarChart3', href: `${prefix}/reporting`, group: 'admin' },
          { id: 'configuration', label: 'Configuration Parc & BTP', icon: 'Settings', href: `${prefix}/configuration`, group: 'admin' },
          { id: 'utilisateurs', label: 'Gestion Utilisateurs', icon: 'Users', href: `${prefix}/utilisateurs`, group: 'admin' },
          { id: 'audit', label: "Journal d'Audit", icon: 'Shield', href: `${prefix}/journal-audit`, group: 'admin' },
          { id: 'abonnement', label: 'Mon Abonnement', icon: 'CreditCard', href: `${prefix}/abonnement`, group: 'admin' },
        ]
        const grouped = groupNavItems(btpNav)
        return { grouped, flat: btpNav }
      }

      // Mode CLASSIC
      const classicNav: NavItem[] = [
        // APERÇU ATELIER
        { id: 'dashboard', label: 'Tableau de bord', icon: 'LayoutDashboard', href: `${prefix}/tableau-bord`, group: 'apercu' },
        // ATELIER & CLIENTS
        { id: 'reception_diagnostic', label: 'Réception & Diagnostic', icon: 'ClipboardCheck', href: `${prefix}/reception`, group: 'commercial' },
        { id: 'ordres_reparation', label: 'Ordres de Réparation (OR)', icon: 'Wrench', href: `${prefix}/reparations`, group: 'commercial' },
        { id: 'vehicules_reparations', label: 'Véhicules & Fiches', icon: 'Car', href: `${prefix}/vehicules`, group: 'commercial' },
        { id: 'clients', label: 'Clients & Flottes', icon: 'Users', href: `${prefix}/clients`, group: 'commercial' },
        { id: 'planning_atelier', label: 'Planning & Mécaniciens', icon: 'Calendar', href: `${prefix}/planning-atelier`, group: 'commercial' },
        { id: 'assurances_sinistres', label: 'Assurances & Sinistres', icon: 'ShieldAlert', href: `${prefix}/assurances-sinistres`, group: 'commercial' },
        // PIÈCES & FOURNISSEURS
        { id: 'stock', label: 'Pièces Détachées & Stock', icon: 'Package', href: `${prefix}/stocks`, group: 'gestion' },
        { id: 'fournisseurs', label: 'Fournisseurs & Commandes', icon: 'Truck', href: `${prefix}/fournisseurs`, group: 'gestion' },
        { id: 'ventes', label: 'Vente Pièces & Comptoir', icon: 'ShoppingCart', href: `${prefix}/vente-pos`, group: 'gestion' },
        // FINANCE & FACTURATION
        { id: 'caisse', label: 'Caisse & Règlements OR', icon: 'Wallet', href: `${prefix}/caisse`, group: 'finance' },
        { id: 'finances', label: 'Trésorerie & Banque', icon: 'Landmark', href: `${prefix}/tresorerie`, group: 'finance' },
        { id: 'depenses', label: 'Dépenses Atelier', icon: 'Receipt', href: `${prefix}/depenses`, group: 'finance' },
        { id: 'syscohada', label: 'Comptabilité SYSCOHADA', icon: 'BookOpen', href: `${prefix}/syscohada`, group: 'finance' },
        // ADMINISTRATION
        { id: 'rapports', label: 'Rapports & Rentabilité', icon: 'BarChart3', href: `${prefix}/reporting`, group: 'admin' },
        { id: 'configuration', label: 'Configuration Atelier', icon: 'Settings', href: `${prefix}/configuration`, group: 'admin' },
        { id: 'utilisateurs', label: 'Gestion Utilisateurs', icon: 'Users', href: `${prefix}/utilisateurs`, group: 'admin' },
        { id: 'audit', label: "Journal d'Audit", icon: 'Shield', href: `${prefix}/journal-audit`, group: 'admin' },
        { id: 'abonnement', label: 'Mon Abonnement', icon: 'CreditCard', href: `${prefix}/abonnement`, group: 'admin' },
      ]
      const grouped = groupNavItems(classicNav)
      return { grouped, flat: classicNav }
    }

    // ── Menu spécifique École & Centre de Formation (Scolaire, Formation Pro, Mixte) ──
    const isEcole = cleanSlug === 'ecole' || cleanSlug === 'formation' || cleanSlug === 'centre-de-formation' || cleanSlug === 'education'
    if (isEcole) {
      let ecoleType = (company as any)?.ecole_type_etablissement || null
      try {
        const key = company?.id ? `gestio229_ecole_type_${company.id}` : null
        const val = key ? localStorage.getItem(key) : null
        if (val === 'SCOLAIRE' || val === 'FORMATION_PRO' || val === 'MIXTE') {
          ecoleType = val
        } else if (!ecoleType) {
          const allKeys = Object.keys(localStorage)
          const modeKey = allKeys.find(k => k.startsWith('gestio229_ecole_type_'))
          if (modeKey) {
            const v = localStorage.getItem(modeKey)
            if (v === 'SCOLAIRE' || v === 'FORMATION_PRO' || v === 'MIXTE') ecoleType = v
          }
        }
      } catch (e) {}

      const ecoleNav: NavItem[] = [
        // APERÇU ÉCOLE / CENTRE
        { id: 'dashboard', label: 'Tableau de bord', icon: 'LayoutDashboard', href: `${prefix}/tableau-bord`, group: 'apercu' },

        // MODULES ADAPTATIFS SELON VERSION MÉTIER ÉCOLE
        ...(ecoleType === 'FORMATION_PRO'
          ? [
              { id: 'formations_pro', label: 'Formations Pro & Certificats', icon: 'Award', href: `${prefix}/formations-pro`, group: 'commercial' },
              { id: 'eleves', label: 'Apprenants & Inscriptions', icon: 'GraduationCap', href: `${prefix}/eleves`, group: 'commercial' },
              { id: 'pedagogie', label: 'Sessions & Planning', icon: 'Calendar', href: `${prefix}/pedagogie`, group: 'commercial' },
            ]
          : ecoleType === 'SCOLAIRE'
          ? [
              { id: 'eleves', label: 'Élèves & Inscriptions', icon: 'GraduationCap', href: `${prefix}/eleves`, group: 'commercial' },
              { id: 'pedagogie', label: 'Pédagogie & Planning', icon: 'Calendar', href: `${prefix}/pedagogie`, group: 'commercial' },
              { id: 'notes_resultats', label: 'Notes & Bulletins', icon: 'BookOpen', href: `${prefix}/notes`, group: 'commercial' },
              { id: 'absences', label: 'Absences & Discipline', icon: 'CalendarX', href: `${prefix}/absences`, group: 'commercial' },
            ]
          : [
              { id: 'eleves', label: 'Élèves & Inscriptions', icon: 'GraduationCap', href: `${prefix}/eleves`, group: 'commercial' },
              { id: 'formations_pro', label: 'Formations Pro & Certificats', icon: 'Award', href: `${prefix}/formations-pro`, group: 'commercial' },
              { id: 'pedagogie', label: 'Pédagogie & Planning', icon: 'Calendar', href: `${prefix}/pedagogie`, group: 'commercial' },
              { id: 'notes_resultats', label: 'Notes & Bulletins', icon: 'BookOpen', href: `${prefix}/notes`, group: 'commercial' },
              { id: 'absences', label: 'Absences & Discipline', icon: 'CalendarX', href: `${prefix}/absences`, group: 'commercial' },
            ]),

        { id: 'bibliotheque', label: 'Bibliothèque & Supports', icon: 'Library', href: `${prefix}/bibliotheque`, group: 'gestion' },
        { id: 'stock', label: 'Fournitures & Stocks', icon: 'Package', href: `${prefix}/stocks`, group: 'gestion' },
        { id: 'fournisseurs', label: 'Fournisseurs & Commandes', icon: 'Truck', href: `${prefix}/fournisseurs`, group: 'gestion' },

        // FINANCE & SCOLARITÉ
        { id: 'frais_scolaires', label: ecoleType === 'FORMATION_PRO' ? 'Frais & Facturation' : 'Frais de Scolarité', icon: 'DollarSign', href: `${prefix}/frais`, group: 'finance' },
        { id: 'caisse', label: 'Caisse & Encaissements', icon: 'Wallet', href: `${prefix}/caisse`, group: 'finance' },
        { id: 'finances', label: 'Trésorerie & Banque', icon: 'Landmark', href: `${prefix}/tresorerie`, group: 'finance' },
        { id: 'depenses', label: 'Dépenses Établissement', icon: 'Receipt', href: `${prefix}/depenses`, group: 'finance' },
        { id: 'syscohada', label: 'Comptabilité SYSCOHADA', icon: 'BookOpen', href: `${prefix}/syscohada`, group: 'finance' },

        // ADMINISTRATION
        { id: 'rapports', label: 'Rapports & Statistiques', icon: 'BarChart3', href: `${prefix}/reporting`, group: 'admin' },
        { id: 'configuration', label: 'Configuration Établissement', icon: 'Settings', href: `${prefix}/configuration`, group: 'admin' },
        { id: 'utilisateurs', label: 'Gestion Utilisateurs', icon: 'Users', href: `${prefix}/utilisateurs`, group: 'admin' },
        { id: 'audit', label: "Journal d'Audit", icon: 'Shield', href: `${prefix}/journal-audit`, group: 'admin' },
        { id: 'abonnement', label: 'Mon Abonnement', icon: 'CreditCard', href: `${prefix}/abonnement`, group: 'admin' },
      ]
      const grouped = groupNavItems(ecoleNav)
      return { grouped, flat: ecoleNav }
    }

    // ── Menu spécifique Flotte & Géolocalisation GPS ──────────────────────────
    const isFlotte = cleanSlug === 'flotte-geolocalisation' || cleanSlug === 'flotte' || cleanSlug === 'geolocalisation' || cleanSlug === 'gps' || cleanSlug === 'geoloc'
    if (isFlotte) {
      const flotteNav: NavItem[] = [
        { id: 'dashboard', label: 'Tableau de bord', icon: 'LayoutDashboard', href: `${prefix}/tableau-bord`, group: 'apercu' },
        { id: 'flotte_carte', label: 'Carte GPS en Direct', icon: 'Navigation', href: `${prefix}/live-map`, group: 'commercial' },
        { id: 'flotte_vehicules', label: 'Parc Véhicules', icon: 'Car', href: `${prefix}/vehicules`, group: 'commercial' },
        { id: 'flotte_conducteurs', label: 'Conducteurs & Chauffeurs', icon: 'Users', href: `${prefix}/conducteurs`, group: 'commercial' },
        { id: 'flotte_missions', label: 'Missions & Trajets', icon: 'Route', href: `${prefix}/missions`, group: 'commercial' },
        { id: 'flotte_carburant', label: 'Carburant & Consommation', icon: 'Fuel', href: `${prefix}/carburant`, group: 'gestion' },
        { id: 'flotte_maintenance', label: 'Entretien & Maintenance', icon: 'Wrench', href: `${prefix}/maintenance`, group: 'gestion' },
        { id: 'flotte_geofences', label: 'Zones Géographiques (Geofences)', icon: 'Shield', href: `${prefix}/geofences`, group: 'gestion' },
        { id: 'flotte_alertes', label: 'Alertes & Incidents GPS', icon: 'AlertTriangle', href: `${prefix}/alertes`, group: 'gestion' },
        { id: 'flotte_capteurs', label: 'Capteurs & Chaîne du Froid', icon: 'Thermometer', href: `${prefix}/capteurs`, group: 'gestion' },
        { id: 'flotte_documents', label: 'Assurances & Documents', icon: 'FileText', href: `${prefix}/documents`, group: 'gestion' },
        { id: 'flotte_reservations', label: 'Autopartage & Réservations', icon: 'Calendar', href: `${prefix}/reservations`, group: 'commercial' },
        { id: 'flotte_inspections', label: 'Inspections & Contrôles', icon: 'ClipboardCheck', href: `${prefix}/inspections`, group: 'commercial' },
        { id: 'flotte_rapports', label: 'Rapports & Télématique', icon: 'BarChart3', href: `${prefix}/rapports-flotte`, group: 'admin' },
        { id: 'flotte_integrations', label: 'Traceurs & Ingestion GPS', icon: 'Radio', href: `${prefix}/integrations-gps`, group: 'admin' },
        { id: 'flotte_parametres', label: 'Paramètres Géolocalisation', icon: 'Settings', href: `${prefix}/parametres-gps`, group: 'admin' },
        { id: 'caisse', label: 'Caisse Flotte', icon: 'Wallet', href: `${prefix}/caisse`, group: 'finance' },
        { id: 'finances', label: 'Trésorerie & Banque', icon: 'Landmark', href: `${prefix}/tresorerie`, group: 'finance' },
        { id: 'depenses', label: 'Dépenses Flotte', icon: 'Receipt', href: `${prefix}/depenses`, group: 'finance' },
        { id: 'syscohada', label: 'Comptabilité SYSCOHADA', icon: 'BookOpen', href: `${prefix}/syscohada`, group: 'finance' },
        { id: 'utilisateurs', label: 'Gestion Utilisateurs', icon: 'Users', href: `${prefix}/utilisateurs`, group: 'admin' },
        { id: 'audit', label: "Journal d'Audit", icon: 'Shield', href: `${prefix}/journal-audit`, group: 'admin' },
        { id: 'abonnement', label: 'Mon Abonnement', icon: 'CreditCard', href: `${prefix}/abonnement`, group: 'admin' },
      ]
      const grouped = groupNavItems(flotteNav)
      return { grouped, flat: flotteNav }
    }

    // ── Menu spécifique Agro-Business & Élevage ──────────────────────────────
    const isAgro = cleanSlug === 'agrobusiness' || cleanSlug === 'agro' || cleanSlug === 'agro-business'
    if (isAgro) {
      const agroNav: NavItem[] = [
        { id: 'dashboard', label: 'Tableau de bord', icon: 'LayoutDashboard', href: `${prefix}/tableau-bord`, group: 'apercu' },
        { id: 'agro_exploitations', label: 'Exploitations & Installations', icon: 'Sprout', href: `${prefix}/exploitations`, group: 'commercial' },
        { id: 'agro_calendrier', label: 'Calendrier & Tâches', icon: 'Calendar', href: `${prefix}/calendrier-taches`, group: 'commercial' },
        { id: 'agro_agriculture', label: 'Agriculture & Parcelles', icon: 'Sprout', href: `${prefix}/agriculture`, group: 'commercial' },
        { id: 'agro_aviculture', label: 'Aviculture (Chair & Ponte)', icon: 'Layers', href: `${prefix}/aviculture`, group: 'commercial' },
        { id: 'agro_pisciculture', label: 'Pisciculture & Bassins', icon: 'Fish', href: `${prefix}/pisciculture`, group: 'commercial' },
        { id: 'agro_elevages', label: 'Porcs, Santé & Espèces', icon: 'ClipboardList', href: `${prefix}/elevages`, group: 'commercial' },
        { id: 'agro_operations', label: 'Aliments, Transfo & RH', icon: 'Wrench', href: `${prefix}/operations`, group: 'gestion' },
        { id: 'agro_liaisons', label: 'Ventes & Charges Agro', icon: 'Wallet', href: `${prefix}/liaisons-financieres`, group: 'finance' },
        { id: 'agro_rentabilite', label: 'Rentabilité & Consolidation', icon: 'Scale', href: `${prefix}/rentabilite`, group: 'finance' },
        { id: 'ventes', label: 'Ventes & Commercialisation', icon: 'ShoppingCart', href: `${prefix}/vente-pos`, group: 'commercial' },
        { id: 'stock', label: 'Stocks & Intrants', icon: 'Package', href: `${prefix}/stocks`, group: 'gestion' },
        { id: 'fournisseurs', label: 'Fournisseurs & Achats', icon: 'Truck', href: `${prefix}/fournisseurs`, group: 'gestion' },
        { id: 'clients', label: 'Clients & Créances', icon: 'Users', href: `${prefix}/clients`, group: 'gestion' },
        { id: 'rapports', label: 'Rapports & Rentabilité', icon: 'BarChart3', href: `${prefix}/reporting`, group: 'gestion' },
        { id: 'caisse', label: 'Caisse', icon: 'Wallet', href: `${prefix}/caisse`, group: 'finance' },
        { id: 'finances', label: 'Trésorerie & Banques', icon: 'Landmark', href: `${prefix}/tresorerie`, group: 'finance' },
        { id: 'depenses', label: 'Dépenses & Charges', icon: 'Receipt', href: `${prefix}/depenses`, group: 'finance' },
        { id: 'syscohada', label: 'Comptabilité SYSCOHADA', icon: 'BookOpen', href: `${prefix}/syscohada`, group: 'finance' },
        { id: 'configuration', label: 'Configuration Agro', icon: 'Settings', href: `${prefix}/configuration`, group: 'admin' },
        { id: 'utilisateurs', label: 'Équipe & Rôles', icon: 'Users', href: `${prefix}/utilisateurs`, group: 'admin' },
        { id: 'audit', label: "Journal d'Audit", icon: 'Shield', href: `${prefix}/journal-audit`, group: 'admin' },
        { id: 'abonnement', label: 'Mon Abonnement', icon: 'CreditCard', href: `${prefix}/abonnement`, group: 'admin' },
      ]
      const grouped = groupNavItems(agroNav)
      return { grouped, flat: agroNav }
    }

    // ── Logique par défaut pour tous les autres secteurs (Strictement Inchangée) ──
    const commonModuleIds = [
      'dashboard', 'ventes', 'stock', 'caisse', 'finances', 'clients',
      'fournisseurs', 'depenses', 'rapports', 'syscohada',
      'configuration', 'utilisateurs', 'audit', 'abonnement',
    ]

    // Modules spécifiques par secteur si sectorSlug est renseigné
    const specificModuleIds: string[] = []
    if (sectorSlug) {
      Object.values(MODULE_REGISTRY).forEach((m) => {
        if (!m.isCommon && m.sectorSlugs?.includes(cleanSlug) && !specificModuleIds.includes(m.id)) {
          specificModuleIds.push(m.id)
        }
      })
    }

    const allModuleIds = [...commonModuleIds, ...specificModuleIds]

    const flat: NavItem[] = allModuleIds
      .map((id) => {
        const mod = MODULE_REGISTRY[id]
        if (!mod) return null
        return {
          id: mod.id,
          label: mod.label,
          icon: mod.icon,
          href: `${prefix}/${id === 'dashboard' ? 'tableau-bord' : id === 'ventes' ? 'vente-pos' : id === 'stock' ? 'stocks' : id === 'finances' ? 'tresorerie' : id === 'rapports' ? 'reporting' : id === 'audit' ? 'journal-audit' : mod.path}`,
          group: mod.group,
        } as NavItem
      })
      .filter(Boolean) as NavItem[]

    const grouped = groupNavItems(flat)
    return { grouped, flat }
  },

  /**
   * Retourne dynamiquement la liste exhaustive de TOUS les modules disponibles pour un secteur,
   * sans aucune limitation arbitraire de nombre.
   */
  getAvailableModulesForSector(sectorSlug?: string, company?: Company | null): Array<{
    id: string
    label: string
    category: 'commercial' | 'gestion' | 'finance' | 'admin' | 'apercu'
    icon?: string
  }> {
    try {
      const cleanSlug = sectorSlug ? normalizeSectorSlug(sectorSlug) : ''
      const nav = this.getDefaultNav(cleanSlug, company)
      const list = nav?.flat || []

      const seen = new Set<string>()
      const result: Array<{
        id: string
        label: string
        category: 'commercial' | 'gestion' | 'finance' | 'admin' | 'apercu'
        icon?: string
      }> = []

      list.forEach((item) => {
        if (!item || !item.id) return
        if (seen.has(item.id)) return
        seen.add(item.id)
        result.push({
          id: item.id,
          label: item.label,
          category: (item.group as any) || 'gestion',
          icon: item.icon,
        })
      })

      return result
    } catch (e) {
      console.warn('[SectorLoader] Erreur résolution modules secteur :', e)
      return []
    }
  },

  // ─── Vérification d'accès par rôle et permissions ────────────────────────

  canAccess(user: UserProfile | null | undefined, moduleId: string, action: string = 'view', company?: Company | null): boolean {
    if (!user) return true // Fallback d'affichage résilient si user est en cours de chargement

    // Super Admin, Administrateurs et Gérants disposent d'un accès intégral au catalogue des modules de leur secteur
    const isAdmin = Boolean(
      user.is_super_admin ||
      user.role === 'administrateur' ||
      user.role === 'admin' ||
      user.role === 'gerant'
    )

    // Vérification de l'état de l'entreprise (suspension / expiration)
    const comp = company || (user as any)?.company || null
    if (comp) {
      try {
        const planCheck = checkModuleAccess(moduleId, comp)
        if (!planCheck.allowed) {
          if (planCheck.reason === 'suspended' && moduleId !== 'abonnement') {
            return false
          }
          // Pour les collaborateurs non-admin lorsque l'abonnement est expiré ou restreint
          if (!isAdmin && (planCheck.reason === 'expired' || planCheck.reason === 'starter_restriction')) {
            return false
          }
        }
      } catch (err) {}
    }

    if (isAdmin) return true
    if (moduleId === 'dashboard' || moduleId === 'abonnement') return true

    // Accès spécifique au module Vendeur
    if (moduleId === 'vendeur' || moduleId === 'prise_commande' || moduleId === 'bons_commande') {
      const allowedRoles = ['vendeur', 'commercial', 'serveur', 'caissier', 'gerant', 'admin', 'administrateur', 'magasinier', 'responsable']
      if (allowedRoles.includes((user.role || '').toLowerCase())) return true
      if (user.permissions?.vendeur || user.permissions?.ventes) return true
    }

    // Dictionnaire d'alias pour compatibilité parfaite
    const MODULE_ALIASES: Record<string, string[]> = {
      finances: ['tresorerie', 'tresorerie_banques', 'banque', 'treasury'],
      tresorerie: ['finances', 'tresorerie_banques', 'banque', 'treasury'],
      tresorerie_banques: ['finances', 'tresorerie', 'banque', 'treasury'],
      syscohada: ['comptabilite_syscohada', 'compta', 'accounting'],
      comptabilite_syscohada: ['syscohada', 'compta', 'accounting'],
      rapports: ['reporting', 'reporting_rapports'],
      reporting: ['rapports', 'reporting_rapports'],
      reporting_rapports: ['rapports', 'reporting'],
      ventes: ['vente-pos', 'ventes_pos', 'pos', 'vendeur', 'commercial'],
      ventes_pos: ['ventes', 'vente-pos', 'pos', 'commercial'],
      caisse: ['caisse_clotures', 'caisse_du_jour', 'cloture_caisse'],
      caisse_du_jour: ['caisse', 'caisse_clotures'],
      fournisseurs: ['fournisseurs_achats', 'achats', 'purchases'],
      fournisseurs_achats: ['fournisseurs', 'achats', 'purchases'],
      stock: ['stocks', 'inventaire', 'stocks_inventaires'],
      stocks: ['stock', 'inventaire', 'stocks_inventaires'],
      stocks_inventaires: ['stock', 'stocks', 'inventaire'],
      reception_sejours: ['reception'],
      reception: ['reception_sejours'],
      chambres_reservations: ['chambres'],
      chambres: ['chambres_reservations'],
      services_consommations: ['services-consommations'],
      'services-consommations': ['services_consommations'],
      maintenance_hotel: ['maintenance', 'flotte_maintenance'],
      maintenance: ['maintenance_hotel', 'flotte_maintenance'],
      vendeur: ['prise_commande', 'bons_commande', 'ventes'],
      prise_commande: ['vendeur', 'bons_commande'],
      bons_commande: ['vendeur', 'prise_commande'],
      tables: ['tables_plan'],
      tables_plan: ['tables'],
      cuisine: ['cuisine_bar'],
      cuisine_bar: ['cuisine'],
      pertes: ['pertes_gaspillage'],
      pertes_gaspillage: ['pertes'],
      serveurs: ['serveurs_personnel'],
      serveurs_personnel: ['serveurs'],
      devis: ['devis_production'],
      devis_production: ['devis'],
      bat: ['bat_approbations'],
      bat_approbations: ['bat'],
      sous_traitance: ['soustraitance'],
      soustraitance: ['sous_traitance'],
      fiches: ['fiches_techniques'],
      fiches_techniques: ['fiches'],
      carburant: ['flotte_carburant'],
      flotte_carburant: ['carburant'],
      carte_gps: ['flotte_carte'],
      flotte_carte: ['carte_gps'],
      vehicules: ['flotte_vehicules'],
      flotte_vehicules: ['vehicules'],
      conducteurs: ['flotte_conducteurs'],
      flotte_conducteurs: ['conducteurs'],
      missions: ['flotte_missions'],
      flotte_missions: ['missions'],
      pompes: ['pompes_cuves'],
      pompes_cuves: ['pompes'],
      postes: ['postes_pompiste'],
      postes_pompiste: ['postes'],
      flottes: ['flottes_vehicules'],
      anomalies: ['anomalies_controles'],
      anomalies_controles: ['anomalies'],
      tontine: ['tontines', 'tontine_cycles'],
      tontines: ['tontine', 'tontine_cycles'],
      tontine_cycles: ['tontine', 'tontines'],
      agents: ['agents_collecteurs'],
      agents_collecteurs: ['agents'],
      membres: ['membres_epargne'],
      membres_epargne: ['membres'],
      agro_exploitations: ['exploitations', 'agro_ateliers', 'agro_installations'],
      exploitations: ['agro_exploitations'],
      agro_calendrier: ['calendrier_taches', 'agro_taches'],
      calendrier_taches: ['agro_calendrier'],
      agro_agriculture: ['agriculture', 'parcelles', 'cultures'],
      agriculture: ['agro_agriculture'],
      agro_aviculture: ['aviculture', 'poulets', 'pondeuses'],
      aviculture: ['agro_aviculture'],
      agro_pisciculture: ['pisciculture', 'bassins', 'poissons'],
      pisciculture: ['agro_pisciculture'],
      agro_elevages: ['elevages', 'porcs', 'sanitaire', 'especes'],
      elevages: ['agro_elevages'],
      agro_operations: ['operations', 'aliments', 'transformation', 'materiel', 'main_oeuvre'],
      operations: ['agro_operations'],
      agro_liaisons: ['liaisons_financieres', 'imputations', 'commercialisation_agro'],
      liaisons_financieres: ['agro_liaisons'],
      agro_rentabilite: ['rentabilite', 'consolidation_agro', 'pnl_agro'],
      rentabilite: ['agro_rentabilite'],
    }

    const keysToCheck = [moduleId, ...(MODULE_ALIASES[moduleId] || [])]

    // Permissions fines
    const perms = (user.permissions as any) || {}

    // Raccourcis booléens globaux et objets d'action
    for (const key of keysToCheck) {
      if (perms[key] === true) return true
      if (perms[key] === false) return false

      if (typeof perms[key] === 'object' && perms[key] !== null) {
        if (perms[key][action] !== undefined) {
          return !!perms[key][action]
        }
        return !!perms[key].view
      }
    }

    // Rôles métiers spécialisés par secteur d'activité
    const userSector = normalizeSectorSlug(perms.sector_slug || perms.sector || perms.assigned_sector || user.sector_id || user.sector_slug || '')
    if (userSector && user.role) {
      const sectorRoles = getRolesForSector(userSector)
      const roleDef = sectorRoles.find((r) => r.id === user.role)
      if (roleDef?.defaultPermissions) {
        for (const key of keysToCheck) {
          const rolePerm = (roleDef.defaultPermissions as any)[key]
          if (rolePerm !== undefined) {
            return Boolean(rolePerm)
          }
        }
      }
    }

    // Permissions spécifiques par rôle pour les modules clés standards
    if (moduleId === 'ventes' || moduleId === 'caisse' || moduleId === 'consignation') {
      return ['caissier', 'vendeur', 'commercial', 'magasinier', 'gestionnaire', 'gerant', 'pompiste', 'chef_piste', 'receptionniste'].includes(user.role)
    }
    if (moduleId === 'stock' || moduleId === 'matieres') {
      return [
        'magasinier',
        'gestionnaire',
        'gerant',
        'gestionnaire_stock_quincaillerie',
        'magasinier_imprimerie',
        'responsable_imprimerie',
        'production_imprimerie',
        'commercial_imprimerie',
        'graphiste_pao',
        'caissiere_imprimerie',
        'comptable_imprimerie',
        'vendeur',
        'commercial',
        'housekeeping',
        'chef_piste'
      ].includes(user.role)
    }
    if (moduleId === 'syscohada' || moduleId === 'finances' || moduleId === 'depenses') {
      return ['comptable', 'gestionnaire', 'gerant', 'tresorier', 'financier', 'directeur', 'administrateur', 'admin'].includes(user.role)
    }
    if (moduleId === 'clients') {
      return ['caissier', 'vendeur', 'commercial', 'comptable', 'gerant', 'agent_credit', 'receptionniste'].includes(user.role)
    }
    if (moduleId === 'fournisseurs') {
      return ['magasinier', 'gestionnaire', 'comptable', 'gerant', 'gestionnaire_stock_quincaillerie', 'magasinier_imprimerie', 'responsable_imprimerie'].includes(user.role)
    }

    if (moduleId === 'devis' || moduleId === 'prestations' || moduleId === 'sous_traitance') {
      return ['commercial_imprimerie', 'graphiste_pao', 'production_imprimerie', 'responsable_imprimerie', 'magasinier_imprimerie', 'caissiere_imprimerie', 'comptable_imprimerie', 'gerant', 'magasinier', 'gestionnaire', 'vendeur', 'commercial'].includes(user.role)
    }

    if (moduleId === 'agro_exploitations') {
      return ['proprietaire_exploitation', 'responsable_exploitation', 'responsable_agricole', 'chef_atelier', 'veterinaire_technicien', 'magasinier_agro', 'gerant', 'gestionnaire'].includes(user.role)
    }

    if (moduleId === 'agro_calendrier') {
      return ['proprietaire_exploitation', 'responsable_exploitation', 'responsable_agricole', 'chef_atelier', 'veterinaire_technicien', 'magasinier_agro', 'agent_ferme', 'gerant', 'gestionnaire'].includes(user.role)
    }

    if (['agro_agriculture', 'agro_aviculture', 'agro_pisciculture', 'agro_elevages', 'agro_operations'].includes(moduleId)) {
      return ['proprietaire_exploitation', 'responsable_exploitation', 'responsable_agricole', 'chef_atelier', 'veterinaire_technicien', 'magasinier_agro', 'agent_ferme', 'gerant', 'gestionnaire'].includes(user.role)
    }

    if (moduleId === 'agro_liaisons') {
      return ['proprietaire_exploitation', 'responsable_exploitation', 'responsable_agricole', 'commercial_agro', 'comptable_agro', 'caissier', 'gerant', 'gestionnaire'].includes(user.role)
    }

    if (moduleId === 'agro_rentabilite') {
      return ['proprietaire_exploitation', 'responsable_exploitation', 'responsable_agricole', 'comptable_agro', 'gerant', 'gestionnaire'].includes(user.role)
    }

    return false
  },
}

export default SectorLoader
