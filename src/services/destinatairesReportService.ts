// =============================================================================
// GESTIO 229 SaaS — Service Gestion des Destinataires du Rapport de Caisse
// Isolation stricte Multi-Entreprise, Multi-Site et Multi-Secteur + Cache Intelligent
// =============================================================================

import { supabase } from '../lib/supabase'
import { canonicalSectorSlug, getActiveSectorSlug, getScopedSiteId } from '../lib/sectorClient'

export interface RecipientScope {
  companyId?: string | null
  siteId?: string | null
  sectorId?: string | null
  sectorSlug?: string | null
  sectorName?: string | null
}

export interface DestinataireRapport {
  id: string
  company_id?: string | null
  site_id?: string | null
  sector_id?: string | null
  sector_slug?: string | null
  email: string
  nom: string
  actif: boolean
  is_active?: boolean
  created_at?: string
  updated_at?: string
}

export interface EmailDeliveryItem {
  id: string
  company_id?: string | null
  site_id?: string | null
  sector_id?: string | null
  sector_slug?: string | null
  recipient_email: string
  email_type: string
  status: 'envoye' | 'echec' | 'demande' | 'en_attente'
  provider: string
  created_at: string
  error_message?: string
  subject?: string
  metadata?: Record<string, any>
}

export interface ActiveProviderStatus {
  provider: 'resend_api' | 'brevo_api' | 'smtp_gmail' | 'unconfigured'
  label: string
  details: string
  isHttps: boolean
}

// Cache mémoire intelligent (TTL 60s) strictement cloisonné par (company_id, site_id, sector_id)
const CACHE_TTL_MS = 60 * 1000
const recipientsMemoryCache = new Map<string, { ts: number; data: DestinataireRapport[] }>()

/**
 * Résout de manière canonique et stricte le contexte (company_id, site_id, sector_id, sector_slug)
 */
export function resolveActiveRecipientScope(
  companyId: string,
  scope?: RecipientScope
): {
  companyId: string
  siteId: string
  sectorId: string
  sectorSlug: string
  sectorName: string
  cacheKey: string
} {
  let rawSlug = scope?.sectorSlug || scope?.sectorId || ''
  let rawSiteId = scope?.siteId || ''
  let rawSectorId = scope?.sectorId || ''
  let rawSectorName = scope?.sectorName || ''

  if (typeof window !== 'undefined' && window.localStorage) {
    if (!rawSlug) {
      rawSlug =
        getActiveSectorSlug() ||
        localStorage.getItem('gestio229_active_sector') ||
        localStorage.getItem('secteur_actif_slug') ||
        ''
    }
    if (!rawSectorId) {
      rawSectorId =
        localStorage.getItem('secteur_actif_id') ||
        localStorage.getItem('gestio229_active_activity_id') ||
        rawSlug
    }
    if (!rawSectorName) {
      rawSectorName =
        localStorage.getItem('gestio229_active_activity_name') ||
        localStorage.getItem('secteur_actif_nom') ||
        ''
    }
  }

  const cleanSlug = canonicalSectorSlug(rawSlug) || String(rawSlug || 'boutique').toLowerCase().trim().replace(/^sec-/, '') || 'boutique'
  if (!rawSiteId) {
    rawSiteId = getScopedSiteId(cleanSlug) || 'default'
  }
  const cleanSiteId = String(rawSiteId || 'default').trim() || 'default'
  const cleanSectorId = String(rawSectorId || cleanSlug).trim() || cleanSlug
  const cacheKey = `destinataires_${companyId}_${cleanSiteId}_${cleanSlug}`

  return {
    companyId,
    siteId: cleanSiteId,
    sectorId: cleanSectorId,
    sectorSlug: cleanSlug,
    sectorName: rawSectorName || cleanSlug.toUpperCase(),
    cacheKey,
  }
}

function getScopedStorageKey(companyId: string, siteId: string, sectorKey: string): string {
  return `destinataires_${companyId}_${siteId}_${sectorKey}`
}

function getScopedLocalCache(companyId: string, siteId: string, sectorKey: string): DestinataireRapport[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return []
    const raw = localStorage.getItem(getScopedStorageKey(companyId, siteId, sectorKey))
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter((d) => matchesRecipientScope(d, companyId, siteId, sectorKey))
  } catch {
    return []
  }
}

function saveScopedLocalCache(companyId: string, siteId: string, sectorKey: string, items: DestinataireRapport[]) {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return
    const key = getScopedStorageKey(companyId, siteId, sectorKey)
    localStorage.setItem(key, JSON.stringify(items))
    recipientsMemoryCache.set(key, { ts: Date.now(), data: items })
  } catch {}
}

function normalizeSiteId(siteId?: string | null): string {
  const s = String(siteId || '').trim()
  return s || 'default'
}

/**
 * Résout de manière canonique, déterministe et stricte le contexte (company_id, site_id, sector_id, sector_slug).
 * Si aucun siteId n'est encore présent en localStorage (ex: accès direct URL), résout depuis company_activities
 * lorsqu'une seule activité active existe pour ce secteur afin d'éviter toute dérive vers 'default'.
 */
export async function resolveScopedRecipientContext(
  companyId: string,
  scope?: RecipientScope
): Promise<{
  companyId: string
  siteId: string
  sectorId: string
  sectorSlug: string
  sectorName: string
  cacheKey: string
}> {
  const base = resolveActiveRecipientScope(companyId, scope)
  if (!companyId || base.siteId !== 'default') {
    return base
  }

  try {
    const { data: acts, error } = await supabase
      .from('company_activities')
      .select('id, sector_slug, sector_code, activity_name, status, settings')
      .eq('company_id', companyId)
      .limit(50)

    if (!error && Array.isArray(acts)) {
      const activeMatches = acts.filter((a: any) => {
        if (String(a.status || 'ACTIVE').toUpperCase() === 'ARCHIVEE') return false
        const aSlug = canonicalSectorSlug(a.sector_slug || a.sector_code || '')
        return aSlug === base.sectorSlug
      })

      if (activeMatches.length === 1) {
        const resolvedSiteId = String(activeMatches[0].id || '').trim() || 'default'
        if (resolvedSiteId !== 'default') {
          if (typeof window !== 'undefined' && window.localStorage) {
            const currentStoredSector = canonicalSectorSlug(localStorage.getItem('gestio229_active_sector') || '')
            if (!currentStoredSector || currentStoredSector === base.sectorSlug) {
              localStorage.setItem('gestio229_active_activity_id', resolvedSiteId)
              localStorage.setItem('gestio229_active_activity_sector', base.sectorSlug)
              if (activeMatches[0].activity_name) {
                localStorage.setItem('gestio229_active_activity_name', activeMatches[0].activity_name)
              }
            }
          }
          return {
            ...base,
            siteId: resolvedSiteId,
            sectorName: base.sectorName || activeMatches[0].activity_name || base.sectorSlug.toUpperCase(),
            cacheKey: `destinataires_${companyId}_${resolvedSiteId}_${base.sectorSlug}`,
          }
        }
      }
    }
  } catch (_) {}

  return base
}

/**
 * Vérification stricte d'appartenance (company_id + site_id + sector_id/sector_slug)
 * Isolation absolue : aucune fuite entre entreprises, entre sites (y compris 'default'), ni entre secteurs.
 */
export function matchesRecipientScope(
  item: any,
  companyId: string,
  siteId: string,
  sectorSlug: string,
  sectorId?: string
): boolean {
  if (!item || !companyId) return false
  if (item.company_id !== companyId) return false

  const itemSlug = canonicalSectorSlug(item.sector_slug || item.sector_id || '')
  const targetSlug = canonicalSectorSlug(sectorSlug)
  const itemSectorId = String(item.sector_id || '').trim()
  const targetSectorId = String(sectorId || '').trim()

  const matchesSector = Boolean(
    (itemSlug && targetSlug && itemSlug === targetSlug) ||
    (itemSectorId && targetSectorId && itemSectorId === targetSectorId)
  )
  if (!matchesSector) return false

  // Correspondance stricte du site : un destinataire d'un site A (ou 'default') n'est jamais mélangé avec un site B
  const itemSite = normalizeSiteId(item.site_id)
  const cleanSite = normalizeSiteId(siteId)
  if (itemSite !== cleanSite) {
    return false
  }

  return true
}

/**
 * Invalide le cache pour un contexte précis (company_id, site_id, sector_id)
 */
export function invalidateDestinatairesCache(companyId: string, scope?: RecipientScope) {
  if (!companyId) return
  const ctx = resolveActiveRecipientScope(companyId, scope)
  recipientsMemoryCache.delete(ctx.cacheKey)
}

/**
 * Récupère la liste des destinataires STRICTEMENT isolée par (company_id, site_id, sector_id)
 * Source de vérité : Supabase uniquement (jamais de faux destinataire fantôme issu du cache local en cas d'erreur).
 */
export async function getDestinatairesRapport(
  companyId: string,
  scope?: RecipientScope,
  forceRefresh: boolean = false
): Promise<DestinataireRapport[]> {
  if (!companyId) return []
  const ctx = await resolveScopedRecipientContext(companyId, scope)

  if (!forceRefresh) {
    const mem = recipientsMemoryCache.get(ctx.cacheKey)
    if (mem && Date.now() - mem.ts < CACHE_TTL_MS) {
      return mem.data
    }
  }

  try {
    const { data, error } = await supabase
      .from('parametres_destinataires')
      .select('id, company_id, site_id, sector_id, sector_slug, email, nom, actif, is_active, created_at, updated_at')
      .eq('company_id', companyId)
      .order('created_at', { ascending: false })
      .limit(500)

    if (!error && Array.isArray(data)) {
      const isolated = data
        .filter((d) => matchesRecipientScope(d, companyId, ctx.siteId, ctx.sectorSlug, ctx.sectorId))
        .map((d: any) => ({
          ...d,
          actif: d.actif !== false && d.is_active !== false,
          is_active: d.actif !== false && d.is_active !== false,
        })) as DestinataireRapport[]

      saveScopedLocalCache(companyId, ctx.siteId, ctx.sectorSlug, isolated)
      return isolated
    }
    if (error) {
      console.warn('[DestinatairesReportService] Erreur lecture Supabase parametres_destinataires :', error.message)
      return []
    }
  } catch (err) {
    console.warn('[DestinatairesReportService] Exception lecture distante :', err)
    return []
  }

  return []
}

/**
 * Récupère uniquement les destinataires actifs du secteur et du site courants pour l'envoi
 */
export async function getDestinatairesActifs(
  companyId: string,
  scope?: RecipientScope,
  forceRefresh: boolean = true
): Promise<DestinataireRapport[]> {
  const all = await getDestinatairesRapport(companyId, scope, forceRefresh)
  return all.filter((d) => d.actif === true && d.is_active === true)
}

/**
 * Ajoute un nouveau destinataire STRICTEMENT rattaché au (company_id, site_id, sector_id/sector_slug)
 * Confirmation Supabase obligatoire (jamais de faux succès si l'insertion échoue)
 */
export async function ajouterDestinataireRapport(
  companyId: string,
  email: string,
  nom: string = '',
  actif: boolean = true,
  scope?: RecipientScope
): Promise<{ success: boolean; destinataire?: DestinataireRapport; error?: string }> {
  if (!companyId) {
    return { success: false, error: 'Entreprise non identifiée.' }
  }

  const ctx = await resolveScopedRecipientContext(companyId, scope)
  if (!ctx.sectorSlug) {
    return { success: false, error: 'Secteur actif introuvable. Veuillez sélectionner un secteur.' }
  }

  const cleanEmail = email.trim().toLowerCase()
  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return { success: false, error: 'Adresse email invalide.' }
  }

  const cleanNom = nom.trim() || cleanEmail.split('@')[0]

  // Vérification doublon uniquement dans CE secteur/site/entreprise
  const current = await getDestinatairesRapport(companyId, { ...scope, siteId: ctx.siteId }, true)
  if (current.some((d) => d.email.trim().toLowerCase() === cleanEmail)) {
    return { success: false, error: 'Cet email est déjà enregistré pour ce secteur et ce site.' }
  }

  try {
    const payload = {
      company_id: companyId,
      site_id: ctx.siteId,
      sector_id: ctx.sectorSlug,
      sector_slug: ctx.sectorSlug,
      email: cleanEmail,
      nom: cleanNom,
      actif,
      is_active: actif,
    }

    const { data, error } = await supabase
      .from('parametres_destinataires')
      .insert(payload)
      .select('id, company_id, site_id, sector_id, sector_slug, email, nom, actif, is_active, created_at, updated_at')
      .single()

    if (error || !data) {
      const msg = error?.code === '23505'
        ? 'Cet email est déjà enregistré pour ce secteur et ce site.'
        : (error?.message || 'Échec de l\'enregistrement dans la base de données Supabase.')
      return { success: false, error: msg }
    }

    const confirmed: DestinataireRapport = {
      ...(data as any),
      actif: (data as any).actif !== false && (data as any).is_active !== false,
      is_active: (data as any).actif !== false && (data as any).is_active !== false,
    }

    // Mise à jour incrémentale immédiate du cache (pas de rechargement complet)
    const updated = [confirmed, ...current.filter((x) => x.id !== confirmed.id)]
    saveScopedLocalCache(companyId, ctx.siteId, ctx.sectorSlug, updated)

    return { success: true, destinataire: confirmed }
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || 'Erreur réseau ou base de données lors de l\'enregistrement du destinataire.',
    }
  }
}

/**
 * Active / désactive ou met à jour un destinataire dans le périmètre strict (company_id, site_id, sector_slug)
 */
export async function modifierDestinataireRapport(
  companyId: string,
  id: string,
  updates: Partial<Omit<DestinataireRapport, 'id' | 'company_id'>>,
  scope?: RecipientScope
): Promise<boolean> {
  if (!companyId || !id) return false
  const ctx = await resolveScopedRecipientContext(companyId, scope)

  const dbUpdates: Record<string, any> = {
    ...updates,
    updated_at: new Date().toISOString(),
  }
  if (typeof updates.actif === 'boolean') {
    dbUpdates.is_active = updates.actif
  }
  if (typeof updates.is_active === 'boolean') {
    dbUpdates.actif = updates.is_active
  }

  try {
    // Vérifier d'abord que la ligne appartient bien au périmètre (company_id, site_id, sector_slug)
    const { data: existing, error: readErr } = await supabase
      .from('parametres_destinataires')
      .select('id, company_id, site_id, sector_id, sector_slug')
      .eq('id', id)
      .eq('company_id', companyId)
      .maybeSingle()

    if (readErr || !existing || !matchesRecipientScope(existing, companyId, ctx.siteId, ctx.sectorSlug, ctx.sectorId)) {
      console.warn('[DestinatairesReportService] Modification refusée : destinataire hors périmètre.')
      return false
    }

    const { error } = await supabase
      .from('parametres_destinataires')
      .update(dbUpdates)
      .eq('id', id)
      .eq('company_id', companyId)

    if (error) {
      console.warn('[DestinatairesReportService] Erreur update BDD :', error)
      return false
    }
  } catch (err) {
    console.warn('[DestinatairesReportService] Erreur update BDD :', err)
    return false
  }

  // Mise à jour incrémentale du cache local uniquement sur l'élément ciblé
  const current = getScopedLocalCache(companyId, ctx.siteId, ctx.sectorSlug)
  const updated = current.map((d) => (d.id === id ? { ...d, ...dbUpdates } : d))
  saveScopedLocalCache(companyId, ctx.siteId, ctx.sectorSlug, updated)
  return true
}

/**
 * Supprime un destinataire dans le périmètre strict (company_id, site_id, sector_slug)
 */
export async function supprimerDestinataireRapport(
  companyId: string,
  id: string,
  scope?: RecipientScope
): Promise<boolean> {
  if (!companyId || !id) return false
  const ctx = await resolveScopedRecipientContext(companyId, scope)

  try {
    const { data: existing, error: readErr } = await supabase
      .from('parametres_destinataires')
      .select('id, company_id, site_id, sector_id, sector_slug')
      .eq('id', id)
      .eq('company_id', companyId)
      .maybeSingle()

    if (readErr || !existing || !matchesRecipientScope(existing, companyId, ctx.siteId, ctx.sectorSlug, ctx.sectorId)) {
      console.warn('[DestinatairesReportService] Suppression refusée : destinataire hors périmètre.')
      return false
    }

    const { error } = await supabase
      .from('parametres_destinataires')
      .delete()
      .eq('id', id)
      .eq('company_id', companyId)

    if (error) {
      console.warn('[DestinatairesReportService] Erreur suppression BDD :', error)
      return false
    }
  } catch (err) {
    console.warn('[DestinatairesReportService] Erreur suppression BDD :', err)
    return false
  }

  const current = getScopedLocalCache(companyId, ctx.siteId, ctx.sectorSlug)
  const updated = current.filter((d) => d.id !== id)
  saveScopedLocalCache(companyId, ctx.siteId, ctx.sectorSlug, updated)
  return true
}

/**
 * Récupère le statut du fournisseur d'email actif depuis le serveur (/api/test-email GET)
 */
export async function getActiveEmailProvider(): Promise<ActiveProviderStatus> {
  try {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null
    const timer = controller ? setTimeout(() => controller.abort(), 5000) : null
    const res = await fetch('/api/test-email', {
      method: 'GET',
      signal: controller?.signal,
    })
    if (timer) clearTimeout(timer)
    const text = await res.text()
    let data: any
    try {
      data = JSON.parse(text)
    } catch {
      data = null
    }

    if (res.ok && data) {
      return {
        provider: data.provider || 'unconfigured',
        label: data.label || 'Service Email GESTIO 229',
        details: data.details || '',
        isHttps: !!data.isHttps,
      }
    }
  } catch (_) {}

  return {
    provider: 'smtp_gmail',
    label: 'Gmail SMTP / Cloud Email',
    details: 'Service d\'expédition GESTIO 229',
    isHttps: false,
  }
}

/**
 * Envoie un email de test réel (timeout max 12s côté client pour ne jamais geler l'UI)
 */
export async function testEmailConnection(
  targetEmail: string,
  scope?: RecipientScope
): Promise<{
  success: boolean
  message: string
  providerLabel?: string
  diagnostic?: string
  error?: string
}> {
  try {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null
    const timer = controller ? setTimeout(() => controller.abort(), 25000) : null
    const resolved = scope?.companyId ? resolveActiveRecipientScope(scope.companyId, scope) : null

    const response = await fetch('/api/test-email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller?.signal,
      body: JSON.stringify({
        testEmail: targetEmail.trim(),
        companyId: resolved?.companyId || scope?.companyId || undefined,
        siteId: resolved?.siteId || scope?.siteId || undefined,
        sectorId: resolved?.sectorId || scope?.sectorId || scope?.sectorSlug || undefined,
        sectorSlug: resolved?.sectorSlug || scope?.sectorSlug || undefined,
      }),
    })
    if (timer) clearTimeout(timer)

    const text = await response.text()
    let data: any
    try {
      data = JSON.parse(text)
    } catch {
      let cleanMsg = text.replace(/<[^>]+>/g, '').trim().slice(0, 300)
      if (cleanMsg.includes('FUNCTION_INVOCATION_FAILED')) {
        cleanMsg = "Échec d'exécution serveur Vercel. Vérifiez les variables d'environnement SMTP dans Vercel."
      }
      throw new Error(cleanMsg || `Erreur serveur HTTP ${response.status}`)
    }

    if (response.ok && data?.success) {
      return {
        success: true,
        message: data.message || `Email de test transmis avec succès à ${targetEmail} !`,
        providerLabel: data.providerLabel,
      }
    } else {
      return {
        success: false,
        message: data?.error || data?.message || 'Échec du test de connexion.',
        diagnostic: data?.diagnostic || `Réponse serveur HTTP ${response.status}`,
        providerLabel: data?.providerLabel,
        error: data?.error,
      }
    }
  } catch (err: any) {
    const isAbort = err?.name === 'AbortError'
    return {
      success: false,
      message: isAbort
        ? 'Délai dépassé (> 25s) lors de l\'appel SMTP.'
        : (err?.message || 'Erreur réseau lors de l\'appel de test.'),
      diagnostic: isAbort
        ? 'Le serveur SMTP met trop de temps à répondre (timeout client 25s).'
        : ('Détails retournés : ' + (err?.message?.slice(0, 200) || 'Impossible de joindre le serveur API.')),
    }
  }
}

/**
 * Récupère l'historique récent des envois d'emails STRICTEMENT isolé par (company_id, site_id, sector_id)
 */
export async function getEmailDeliveryHistory(
  companyId?: string,
  scope?: RecipientScope
): Promise<EmailDeliveryItem[]> {
  if (!companyId) return []
  const ctx = await resolveScopedRecipientContext(companyId, scope)
  const items: EmailDeliveryItem[] = []

  // 1. Lecture stricte depuis email_delivery_logs filtrée par entreprise + site + secteur
  try {
    const { data: logs, error: logErr } = await supabase
      .from('email_delivery_logs')
      .select('id, company_id, site_id, sector_id, sector_slug, recipient_email, email_type, status, provider, created_at, error_message, subject, metadata')
      .eq('company_id', companyId)
      .order('created_at', { ascending: false })
      .limit(100)

    if (!logErr && Array.isArray(logs)) {
      const scopedLogs = logs.filter((l: any) => {
        const lSlug = canonicalSectorSlug(l.sector_slug || l.sector_id || l.metadata?.sectorSlug || l.metadata?.secteurId || '')
        const lSite = normalizeSiteId(l.site_id || l.metadata?.siteId)
        if (!lSlug || lSlug !== ctx.sectorSlug) return false
        if (lSite !== ctx.siteId) return false
        return true
      })
      if (scopedLogs.length > 0) {
        return scopedLogs.slice(0, 25).map((l: any) => ({
          ...l,
          sector_slug: canonicalSectorSlug(l.sector_slug || l.sector_id || ctx.sectorSlug),
          error_message: l.error_message || l.metadata?.diagnostic || undefined,
        })) as EmailDeliveryItem[]
      }
    }
  } catch (_) {}

  // 2. Fallback de traçabilité isolé depuis audit_logs (par company_id, site et secteur dans details)
  try {
    const { data: audit, error: auditErr } = await supabase
      .from('audit_logs')
      .select('id, company_id, action, details, created_at')
      .eq('company_id', companyId)
      .in('action', ['EMAIL_SENT_SUCCESS', 'EMAIL_SENT_FAILURE', 'EMAIL_DISPATCH_REQUESTED'])
      .order('created_at', { ascending: false })
      .limit(50)

    if (!auditErr && Array.isArray(audit) && audit.length > 0) {
      audit.forEach((a: any) => {
        let det: any = {}
        try {
          det = typeof a.details === 'string' ? JSON.parse(a.details) : a.details || {}
        } catch (_) {}

        const aSlug = canonicalSectorSlug(det.sector_slug || det.sectorSlug || det.secteurId || '')
        const aSite = normalizeSiteId(det.siteId || det.site_id)
        if (!aSlug || aSlug !== ctx.sectorSlug) return
        if (aSite !== ctx.siteId) return

        const isSuccess = a.action === 'EMAIL_SENT_SUCCESS'
        items.push({
          id: a.id,
          company_id: companyId,
          site_id: aSite,
          sector_slug: aSlug,
          recipient_email: Array.isArray(det.recipients) ? det.recipients.join(', ') : (det.recipient || 'Destinataire'),
          email_type: det.type || 'Rapport de caisse',
          status: isSuccess ? 'envoye' : (a.action === 'EMAIL_DISPATCH_REQUESTED' ? 'en_attente' : 'echec'),
          provider: det.provider || 'cloud_email',
          created_at: a.created_at,
          error_message: det.error || det.diagnostic,
          subject: det.subject,
        })
      })
      return items.slice(0, 20)
    }
  } catch (_) {}

  return items
}
