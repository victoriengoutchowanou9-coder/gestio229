// =============================================================================
// GESTIO 229 SAAS — Module Universel d'Envoi d'Emails & Journalisation (Audit)
// Architecture multi-fournisseurs : Resend API (HTTPS), Brevo API (HTTPS), Gmail SMTP (465/587)
// Résistant aux restrictions d'hébergeurs cloud (Vercel, Supabase Edge, AWS Lambda)
// =============================================================================

import nodemailer from 'nodemailer'
import { createClient } from '@supabase/supabase-js'

export interface EmailAttachment {
  filename: string
  content: Buffer | string // Buffer ou Base64
  contentType?: string
}

export interface EmailSendOptions {
  to: string | string[]
  subject: string
  html: string
  text?: string
  emailType: 'cash_report' | 'signup_confirmation' | 'resend_confirmation' | 'test_email' | 'alert'
  clientIp?: string
  metadata?: Record<string, any>
  attachments?: EmailAttachment[]
}

export interface EmailSendResult {
  success: boolean
  provider: 'resend_api' | 'brevo_api' | 'smtp_gmail_465' | 'smtp_gmail_587' | 'none'
  providerLabel: string
  messageId?: string
  error?: string
  diagnostic?: string
  logId?: string
  recipients?: string[]
}

const OFFICIAL_SUPABASE_URL = 'https://inknljnhqmrykcrgglts.supabase.co'
const OFFICIAL_SUPABASE_ANON_KEY = 'sb_publishable_GxeQWvSKrMpnH9VkAEfGFQ_I_uKxaXr'

function sanitizeSupabaseUrl(raw?: string): string {
  if (!raw || typeof raw !== 'string') return OFFICIAL_SUPABASE_URL
  const trimmed = raw.trim().replace(/[\r\n\t"']/g, '').replace(/\/+$/, '')
  // Sécurité absolue : Une adresse email (contenant @) ne peut JAMAIS être une URL Supabase
  if (!trimmed || trimmed.includes('@')) {
    console.warn('[emailHelper] Attention : La variable d\'environnement SUPABASE_URL contient une valeur invalide. Repli automatique sur l\'URL Supabase certifiée.')
    return OFFICIAL_SUPABASE_URL
  }
  let withProto = trimmed
  if (!withProto.startsWith('http://') && !withProto.startsWith('https://')) {
    withProto = `https://${withProto}`
  }
  try {
    const parsed = new URL(withProto)
    const host = parsed.hostname.toLowerCase()
    const isValidSupabaseHost = host.endsWith('.supabase.co') || host.endsWith('.supabase.in')
    if ((parsed.protocol === 'http:' || parsed.protocol === 'https:') && isValidSupabaseHost) {
      return `${parsed.protocol}//${parsed.host}`
    }
    console.warn(`[emailHelper] Hostname SUPABASE_URL suspect (${host}). Repli sur l'URL certifiée.`)
  } catch (_) {}
  return OFFICIAL_SUPABASE_URL
}

function sanitizeSupabaseKey(raw?: string): string {
  if (!raw || typeof raw !== 'string') return OFFICIAL_SUPABASE_ANON_KEY
  // Supprimer tout espace, retour à la ligne ou caractère de contrôle qui fait échouer undici fetch()
  const trimmed = raw.replace(/[\r\n\t\s"']/g, '')
  if (!trimmed || trimmed.includes('@') || trimmed.length < 15 || !/^[\x21-\x7E]+$/.test(trimmed)) {
    console.warn('[emailHelper] Clé Supabase invalide ou contenant des caractères non-ASCII. Repli sur la clé officielle.')
    return OFFICIAL_SUPABASE_ANON_KEY
  }
  return trimmed
}

function getResolvedSupabaseConfig(): { url: string; key: string; isServiceRole: boolean } {
  const rawUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL
  const finalUrl = sanitizeSupabaseUrl(rawUrl)

  const srk = (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_SECRET_ROLE_KEY || '').replace(/[\r\n\t\s"']/g, '')
  const hasValidSrk = Boolean(srk && srk.length >= 20 && !srk.includes('@') && /^[\x21-\x7E]+$/.test(srk))
  const rawKey = hasValidSrk
    ? srk
    : (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY)
  const finalKey = sanitizeSupabaseKey(rawKey)
  return { url: finalUrl, key: finalKey, isServiceRole: hasValidSrk }
}

/**
 * Fetch resilient avec timeout explicite (évite les blocages infinis undici sur Vercel)
 */
function createServerResilientFetch(timeoutMs = 7000) {
  return async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    try {
      const mergedInit: RequestInit = {
        ...init,
        signal: init?.signal || controller.signal,
      }
      return await fetch(input, mergedInit)
    } finally {
      clearTimeout(timer)
    }
  }
}

export function getSupabaseClient() {
  const { url: finalUrl, key: finalKey } = getResolvedSupabaseConfig()

  try {
    return createClient(finalUrl, finalKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { fetch: createServerResilientFetch(7000) },
    })
  } catch (err) {
    console.warn('[emailHelper] Erreur initialisation client Supabase, repli certifié :', err)
    return createClient(OFFICIAL_SUPABASE_URL, OFFICIAL_SUPABASE_ANON_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { fetch: createServerResilientFetch(7000) },
    })
  }
}

/**
 * Lecture résiliente de parametres_destinataires (retry réseau + repli REST direct sur l'URL certifiée).
 * Élimine définitivement les échecs transitoires "TypeError: fetch failed" sur Vercel Serverless.
 */
export async function fetchDestinatairesResilient(companyId: string): Promise<{
  data: any[] | null
  error: string | null
  attempts: number
}> {
  const { url, key } = getResolvedSupabaseConfig()
  const candidates: Array<{ baseUrl: string; apiKey: string; label: string }> = [
    { baseUrl: url, apiKey: key, label: 'env_sdk' },
    { baseUrl: url, apiKey: key, label: 'env_rest_retry' },
  ]
  if (url !== OFFICIAL_SUPABASE_URL || key !== OFFICIAL_SUPABASE_ANON_KEY) {
    candidates.push({ baseUrl: OFFICIAL_SUPABASE_URL, apiKey: OFFICIAL_SUPABASE_ANON_KEY, label: 'official_fallback' })
  }

  let lastError = 'Erreur inconnue'
  let attempts = 0

  for (const cand of candidates) {
    attempts += 1
    try {
      const endpoint =
        `${cand.baseUrl}/rest/v1/parametres_destinataires` +
        `?select=id,email,nom,actif,is_active,company_id,site_id,sector_id,sector_slug` +
        `&company_id=eq.${encodeURIComponent(companyId)}` +
        `&order=created_at.desc&limit=500`

      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), 7000)
      const res = await fetch(endpoint, {
        method: 'GET',
        headers: {
          apikey: cand.apiKey,
          Authorization: `Bearer ${cand.apiKey}`,
          Accept: 'application/json',
        },
        signal: controller.signal,
      })
      clearTimeout(timer)

      if (!res.ok) {
        const errBody = await res.text().catch(() => '')
        lastError = `HTTP ${res.status} (${cand.label}): ${errBody.slice(0, 200)}`
        // 401/403 avec service_role invalide -> essayer immédiatement le candidat suivant
        if (res.status === 401 || res.status === 403 || res.status >= 500) {
          continue
        }
        return { data: null, error: lastError, attempts }
      }

      const rows = await res.json()
      if (Array.isArray(rows)) {
        return { data: rows, error: null, attempts }
      }
      lastError = `Réponse inattendue (${cand.label})`
    } catch (err: any) {
      const isAbort = err?.name === 'AbortError'
      lastError = isAbort
        ? `Délai dépassé (timeout 7s, ${cand.label})`
        : `${err?.name || 'Error'}: ${err?.message || String(err)} (${cand.label})`
      console.warn(`[emailHelper] Tentative ${attempts} lecture parametres_destinataires échouée :`, lastError)
      // Courte pause avant retry réseau
      await new Promise((r) => setTimeout(r, 250 * attempts))
    }
  }

  return { data: null, error: lastError, attempts }
}

/**
 * Détecte les identifiants et les clés de service disponibles côté serveur.
 * Ne retourne JAMAIS les valeurs secrètes pour garantir la sécurité.
 */
export function getActiveEmailProviderInfo(): {
  provider: 'resend_api' | 'brevo_api' | 'smtp_gmail' | 'unconfigured'
  label: string
  details: string
  isHttps: boolean
} {
  const resendKey = (process.env.RESEND_API_KEY || process.env.VITE_RESEND_API_KEY || '').trim()
  if (resendKey && resendKey.startsWith('re_')) {
    return {
      provider: 'resend_api',
      label: 'Resend API (Transactionnel HTTPS)',
      details: 'Port HTTPS 443 — Transit garanti 100% sans restriction socket',
      isHttps: true,
    }
  }

  const brevoKey = (process.env.BREVO_API_KEY || process.env.SENDINBLUE_API_KEY || '').trim()
  if (brevoKey) {
    return {
      provider: 'brevo_api',
      label: 'Brevo API (Transactionnel HTTPS)',
      details: 'Port HTTPS 443 — Transit garanti 100% via API REST',
      isHttps: true,
    }
  }

  const smtpPass = (process.env.SMTP_PASS || '').trim().replace(/\s+/g, '')
  const smtpUser = (process.env.SMTP_USER || process.env.SMTP_FROM_EMAIL || '').trim()
  if (smtpPass && smtpUser) {
    const port = Number(process.env.SMTP_PORT || '587') || 587
    return {
      provider: 'smtp_gmail',
      label: `Gmail SMTP (${smtpUser} sur port ${port})`,
      details: 'Protocole SMTP TCP direct (Nodemailer)',
      isHttps: false,
    }
  }

  return {
    provider: 'unconfigured',
    label: 'Aucun service email configuré',
    details: 'Veuillez configurer RESEND_API_KEY (recommandé) ou SMTP_PASS dans Vercel.',
    isHttps: false,
  }
}

/**
 * Analyse technique approfondie des erreurs d'envoi pour guider l'administrateur
 */
export function diagnoseEmailError(err: any): { diagnostic: string; code: string } {
  const rawMsg = String(err?.message || err || '')
  const code = String(err?.code || '')

  if (rawMsg.includes('Connection closed unexpectedly') || code === 'ECONNECTION') {
    return {
      code: 'SMTP_SOCKET_CLOSED',
      diagnostic:
        "La connexion SMTP directe a été interrompue inopinément (Connection closed unexpectedly). " +
        "L'infrastructure cloud (Vercel / AWS Lambda) ou les filtres anti-abus de Google bloquent les connexions TCP SMTP sortantes sur les ports 587/465. " +
        "SOLUTION RECOMMANDÉE : Utilisez l'API transactionnelle HTTPS (définissez la variable RESEND_API_KEY dans vos paramètres Vercel). " +
        "Le protocole HTTPS (Port 443) n'est jamais bloqué par l'hébergeur.",
    }
  }

  if (
    code === 'EAUTH' ||
    rawMsg.includes('535') ||
    rawMsg.includes('BadCredentials') ||
    rawMsg.includes('Invalid login') ||
    rawMsg.includes('Username and Password not accepted')
  ) {
    return {
      code: 'AUTH_FAILED',
      diagnostic:
        "Échec d'authentification Google (Erreur 535 5.7.8). " +
        "Google n'accepte plus les mots de passe standards. " +
        "Vous devez activer la validation en 2 étapes sur votre compte Google et générer un 'Mot de passe d'application' à 16 caractères sur https://myaccount.google.com/apppasswords, " +
        "puis le renseigner dans la variable SMTP_PASS de Vercel sans espaces.",
    }
  }

  if (code === 'ETIMEDOUT' || rawMsg.includes('timeout') || rawMsg.includes('Greeting never received')) {
    return {
      code: 'SMTP_TIMEOUT',
      diagnostic:
        "Délai d'attente dépassé (ETIMEDOUT) lors de la poignée de main SMTP. " +
        "Le port SMTP distant est inaccessible depuis l'adresse IP du serveur d'hébergement. " +
        "Recommandation : Activez RESEND_API_KEY pour contourner les pare-feux réseau.",
    }
  }

  return {
    code: code || 'UNKNOWN_ERROR',
    diagnostic: rawMsg || 'Une erreur imprévue a empêché la transmission du message.',
  }
}

/**
 * Envoi direct via Resend API (HTTPS Port 443 — Standard Cloud Moderne)
 */
async function sendViaResend(
  apiKey: string,
  fromName: string,
  fromEmail: string,
  recipients: string[],
  options: EmailSendOptions
): Promise<{ success: boolean; messageId?: string; error?: string }> {
  try {
    // Adapter l'expéditeur selon le domaine validé ou le fallback sécurisé
    let senderAddress = `${fromName} <${fromEmail}>`
    if (fromEmail.includes('@gmail.com') || fromEmail.includes('@yahoo.') || fromEmail.includes('@hotmail.')) {
      // Les API transactionnelles requièrent un domaine ou le fallback officiel
      senderAddress = `${fromName} <onboarding@resend.dev>`
    }

    const payload: any = {
      from: senderAddress,
      to: recipients,
      reply_to: fromEmail,
      subject: options.subject,
      html: options.html,
      text: options.text || options.html.replace(/<[^>]+>/g, ' '),
    }

    if (options.attachments && options.attachments.length > 0) {
      payload.attachments = options.attachments.map((att) => ({
        filename: att.filename,
        content: typeof att.content === 'string' ? att.content : Buffer.from(att.content).toString('base64'),
      }))
    }

    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 9000)
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      signal: controller.signal,
      body: JSON.stringify(payload),
    })
    clearTimeout(timer)

    const data = await res.json()
    if (!res.ok || data.error) {
      const errMsg = data.error?.message || data.message || `Erreur Resend HTTP ${res.status}`
      return { success: false, error: errMsg }
    }

    return { success: true, messageId: data.id }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Erreur réseau appel API Resend' }
  }
}

/**
 * Envoi direct via Brevo API (HTTPS Port 443)
 */
async function sendViaBrevo(
  apiKey: string,
  fromName: string,
  fromEmail: string,
  recipients: string[],
  options: EmailSendOptions
): Promise<{ success: boolean; messageId?: string; error?: string }> {
  try {
    const payload: any = {
      sender: { name: fromName, email: fromEmail },
      to: recipients.map((email) => ({ email })),
      subject: options.subject,
      htmlContent: options.html,
      textContent: options.text || options.html.replace(/<[^>]+>/g, ' '),
    }

    if (options.attachments && options.attachments.length > 0) {
      payload.attachment = options.attachments.map((att) => ({
        name: att.filename,
        content: typeof att.content === 'string' ? att.content : Buffer.from(att.content).toString('base64'),
      }))
    }

    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 9000)
    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'api-key': apiKey,
      },
      signal: controller.signal,
      body: JSON.stringify(payload),
    })
    clearTimeout(timer)

    const data = await res.json()
    if (!res.ok || data.code) {
      const errMsg = data.message || `Erreur Brevo HTTP ${res.status}`
      return { success: false, error: errMsg }
    }

    return { success: true, messageId: data.messageId || data.id }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Erreur réseau appel API Brevo' }
  }
}

/**
 * Crée un transporteur Nodemailer résilient avec timeouts stricts
 */
function createSmtpTransporter(port: number, secure: boolean) {
  const host = (process.env.SMTP_HOST || 'smtp.gmail.com').trim()
  const user = (process.env.SMTP_USER || process.env.SMTP_FROM_EMAIL || '').trim()
  const pass = (process.env.SMTP_PASS || '').trim().replace(/\s+/g, '')

  return nodemailer.createTransport({
    host,
    port,
    secure,
    requireTLS: !secure,
    auth: { user, pass },
    tls: {
      minVersion: 'TLSv1.2',
      servername: host,
      rejectUnauthorized: false,
    },
    connectionTimeout: 6000,
    greetingTimeout: 6000,
    socketTimeout: 12000,
  })
}

async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return await Promise.race([
    promise,
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error(label)), ms)),
  ])
}

export const createResilientTransporter = createSmtpTransporter

/**
 * Envoie un email avec traçabilité complète et cascade de secours intelligente :
 * 1. Resend API (HTTPS Port 443 — Priorité 1 si configuré)
 * 2. Brevo API (HTTPS Port 443 — Priorité 2 si configuré)
 * 3. Gmail SMTP selon le port configuré (587 STARTTLS ou 465 SSL — Priorité par défaut)
 * 4. Repli automatique vers l'autre port SMTP en cas de fermeture de socket
 */
export async function sendTrackedEmail(options: EmailSendOptions): Promise<EmailSendResult> {
  const sb = getSupabaseClient()
  const fromName = (process.env.SMTP_FROM_NAME || 'GESTIO 229').trim()
  const fromEmail = (process.env.SMTP_FROM_EMAIL || process.env.SMTP_USER || 'rapports@gestio229.com').trim()
  const fromHeader = `"${fromName}" <${fromEmail}>`

  // Nettoyer la liste des destinataires
  const rawList = Array.isArray(options.to) ? options.to : [options.to]
  const cleanRecipients = Array.from(
    new Set(rawList.map((e) => (e || '').trim().toLowerCase()).filter((e) => e && e.includes('@')))
  )

  if (cleanRecipients.length === 0) {
    return {
      success: false,
      provider: 'none',
      providerLabel: 'Aucun destinataire',
      error: 'Aucune adresse email destinataire valide fournie.',
    }
  }

  let logId: string | undefined
  let logIds: string[] = []
  const primaryRecipient = cleanRecipients[0]
  const meta = options.metadata || {}
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
  const scopedCompanyId = meta.companyId && uuidRegex.test(String(meta.companyId)) ? String(meta.companyId) : null
  const scopedSiteId = meta.siteId ? String(meta.siteId) : null
  const rawSec = meta.sectorSlug || meta.secteurId || meta.sectorId || ''
  const scopedSectorSlug = rawSec ? String(rawSec).toLowerCase().trim().replace(/^sec-/, '') : null
  const scopedSectorId = meta.sectorId ? String(meta.sectorId) : scopedSectorSlug
  const scopedCaisseId = meta.caisseId ? String(meta.caisseId) : null

  // 1. Enregistrement initial dans email_delivery_logs (une entrée par destinataire, isolée par entreprise, site et secteur)
  try {
    const logRowsToInsert = cleanRecipients.map((recipientEmail) => ({
      company_id: scopedCompanyId,
      site_id: scopedSiteId,
      sector_id: scopedSectorId,
      sector_slug: scopedSectorSlug,
      caisse_id: scopedCaisseId,
      recipient_email: recipientEmail,
      email_type: options.emailType,
      status: 'demande',
      provider: 'pending',
      subject: options.subject,
      ip_address: options.clientIp || null,
      metadata: {
        ...meta,
        all_recipients: cleanRecipients,
        has_attachments: !!(options.attachments && options.attachments.length > 0),
      },
    }))

    const { data: insertedRows } = await sb
      .from('email_delivery_logs')
      .insert(logRowsToInsert)
      .select('id')

    if (Array.isArray(insertedRows) && insertedRows.length > 0) {
      logIds = insertedRows.map((r: any) => r.id).filter(Boolean)
      logId = logIds[0]
    }
  } catch (err: any) {
    // Fallback transparent sur audit_logs
    try {
      await sb.from('audit_logs').insert({
        company_id: scopedCompanyId,
        action: 'EMAIL_DISPATCH_REQUESTED',
        entity_name: 'email_service',
        details: {
          recipient: primaryRecipient,
          recipients: cleanRecipients,
          recipientsCount: cleanRecipients.length,
          type: options.emailType,
          subject: options.subject,
          sectorSlug: scopedSectorSlug,
          sector_slug: scopedSectorSlug,
          siteId: scopedSiteId,
        },
      })
    } catch (_) {}
  }

  // ─── 2. CAS A : API TRANSACTIONNELLE RESEND (HTTPS PORT 443) ───────────────
  const resendKey = (process.env.RESEND_API_KEY || process.env.VITE_RESEND_API_KEY || '').trim()
  if (resendKey && resendKey.startsWith('re_')) {
    const resendRes = await sendViaResend(resendKey, fromName, fromEmail, cleanRecipients, options)
    if (resendRes.success) {
      await recordEmailSuccess(sb, logIds, 'resend_api', resendRes.messageId, cleanRecipients, options, scopedCompanyId, scopedSectorSlug)
      return {
        success: true,
        provider: 'resend_api',
        providerLabel: 'Resend API (HTTPS)',
        messageId: resendRes.messageId,
        recipients: cleanRecipients,
        logId,
      }
    } else {
      console.warn('[EmailHelper] Échec Resend API, repli automatique vers les autres canaux...', resendRes.error)
    }
  }

  // ─── 3. CAS B : API TRANSACTIONNELLE BREVO (HTTPS PORT 443) ────────────────
  const brevoKey = (process.env.BREVO_API_KEY || process.env.SENDINBLUE_API_KEY || '').trim()
  if (brevoKey) {
    const brevoRes = await sendViaBrevo(brevoKey, fromName, fromEmail, cleanRecipients, options)
    if (brevoRes.success) {
      await recordEmailSuccess(sb, logIds, 'brevo_api', brevoRes.messageId, cleanRecipients, options, scopedCompanyId, scopedSectorSlug)
      return {
        success: true,
        provider: 'brevo_api',
        providerLabel: 'Brevo API (HTTPS)',
        messageId: brevoRes.messageId,
        recipients: cleanRecipients,
        logId,
      }
    } else {
      console.warn('[EmailHelper] Échec Brevo API, repli vers SMTP...', brevoRes.error)
    }
  }

  // ─── 4. CAS C : GMAIL SMTP VIA NODEMAILER (PORT 465 SSL / PORT 587 STARTTLS) ─
  const smtpPass = (process.env.SMTP_PASS || '').trim().replace(/\s+/g, '')
  const smtpUser = (process.env.SMTP_USER || process.env.SMTP_FROM_EMAIL || '').trim()

  if (smtpPass && smtpUser) {
    let lastSmtpError: any = null
    let info: any = null
    let activeSmtpProvider: 'smtp_gmail_465' | 'smtp_gmail_587' = 'smtp_gmail_465'

    // Utiliser l'adresse SMTP authentifiée pour l'en-tête From afin d'éviter le rejet Gmail
    const smtpFromHeader = `"${fromName}" <${smtpUser}>`

    // Formater les pièces jointes pour Nodemailer
    const nodemailerAttachments = options.attachments?.map((att) => {
      let content: Buffer
      if (Buffer.isBuffer(att.content)) {
        content = att.content
      } else if (typeof att.content === 'string') {
        const cleanBase64 = att.content.replace(/^data:[^;]+;base64,/, '').trim()
        content = Buffer.from(cleanBase64, 'base64')
      } else {
        content = Buffer.from(String(att.content || ''))
      }
      return {
        filename: att.filename,
        content,
        contentType: att.contentType || 'application/pdf',
      }
    })

    // Ordre dynamique selon SMTP_PORT configuré (465 SSL ou 587 STARTTLS)
    const configuredPort = Number(process.env.SMTP_PORT || '465') || 465
    const prefer587 = configuredPort === 587
    const firstPort = prefer587 ? 587 : 465
    const firstSecure = prefer587 ? false : true
    const secondPort = prefer587 ? 465 : 587
    const secondSecure = prefer587 ? true : false

    // Tentative 1 : Port prioritaire avec budget global 18s (repli automatique si échec socket)
    const smtpDeadline = Date.now() + 18000
    let transporterFirst: any = null
    try {
      transporterFirst = createSmtpTransporter(firstPort, firstSecure)
      const sendRes = await withTimeout(
        transporterFirst.sendMail({
          from: smtpFromHeader,
          to: cleanRecipients.join(', '),
          replyTo: fromEmail !== smtpUser ? fromEmail : undefined,
          subject: options.subject,
          html: options.html,
          text: options.text || options.html.replace(/<[^>]+>/g, ' '),
          attachments: nodemailerAttachments,
        }),
        Math.max(4000, smtpDeadline - Date.now()),
        `Délai SMTP port ${firstPort} dépassé`
      )
      if (!sendRes || ((!sendRes.accepted || sendRes.accepted.length === 0) && !sendRes.messageId)) {
        throw new Error(`Le serveur SMTP port ${firstPort} n'a accepté aucun destinataire.`)
      }
      info = sendRes
      activeSmtpProvider = firstPort === 465 ? 'smtp_gmail_465' : 'smtp_gmail_587'
    } catch (errFirst: any) {
      lastSmtpError = errFirst
      console.warn(`[EmailHelper] Port ${firstPort} échoué (${errFirst?.message})`)

      const remainingMs = smtpDeadline - Date.now()
      // Tentative 2 sur le port alternatif si du budget reste disponible
      if (remainingMs > 4000) {
        let transporterSecond: any = null
        try {
          transporterSecond = createSmtpTransporter(secondPort, secondSecure)
          const sendRes2 = await withTimeout(
            transporterSecond.sendMail({
              from: smtpFromHeader,
              to: cleanRecipients.join(', '),
              replyTo: fromEmail !== smtpUser ? fromEmail : undefined,
              subject: options.subject,
              html: options.html,
              text: options.text || options.html.replace(/<[^>]+>/g, ' '),
              attachments: nodemailerAttachments,
            }),
            remainingMs,
            `Délai SMTP port ${secondPort} dépassé`
          )
          if (!sendRes2 || ((!sendRes2.accepted || sendRes2.accepted.length === 0) && !sendRes2.messageId)) {
            throw new Error(`Le serveur SMTP port ${secondPort} n'a accepté aucun destinataire.`)
          }
          info = sendRes2
          activeSmtpProvider = secondPort === 465 ? 'smtp_gmail_465' : 'smtp_gmail_587'
          lastSmtpError = null
        } catch (errSecond: any) {
          lastSmtpError = errSecond
          console.error(`[EmailHelper] Port ${secondPort} échoué également :`, errSecond?.message)
        } finally {
          try { transporterSecond?.close?.() } catch (_) {}
        }
      }
    } finally {
      try { transporterFirst?.close?.() } catch (_) {}
    }

    const acceptedList: string[] = Array.isArray(info?.accepted)
      ? info.accepted.map((a: any) => String(a).trim().toLowerCase()).filter(Boolean)
      : []

    if (info && (acceptedList.length > 0 || info.messageId)) {
      const finalAccepted = acceptedList.length > 0 ? acceptedList : cleanRecipients
      await recordEmailSuccess(sb, logIds, activeSmtpProvider, info.messageId, finalAccepted, options, scopedCompanyId, scopedSectorSlug)
      return {
        success: true,
        provider: activeSmtpProvider,
        providerLabel: activeSmtpProvider === 'smtp_gmail_465' ? 'Gmail SMTP (Port 465 SSL)' : 'Gmail SMTP (Port 587 TLS)',
        messageId: info.messageId,
        recipients: finalAccepted,
        logId,
      }
    }

    // Diagnostic précis de l'échec SMTP
    const diag = diagnoseEmailError(lastSmtpError)
    await recordEmailFailure(
      sb,
      logIds,
      configuredPort === 465 ? 'smtp_gmail_465' : 'smtp_gmail_587',
      lastSmtpError?.message,
      diag.diagnostic,
      cleanRecipients,
      options,
      scopedCompanyId,
      scopedSectorSlug
    )

    return {
      success: false,
      provider: 'none',
      providerLabel: `Gmail SMTP (Port ${configuredPort})`,
      error: lastSmtpError?.message || 'Connexion SMTP fermée inopinément.',
      diagnostic: diag.diagnostic,
      recipients: cleanRecipients,
      logId,
    }
  }

  // ─── 5. CAS D : AUCUN SECRET EMAIL VALIDE SUR LE SERVEUR ──────────────────
  const missingError =
    'Aucun service d\'envoi email opérationnel. ' +
    'Veuillez configurer RESEND_API_KEY (recommandé pour Vercel) ou SMTP_PASS (mot de passe d\'application Google) dans vos variables d\'environnement Vercel.'

  await recordEmailFailure(sb, logIds, 'none', 'Credentials missing', missingError, cleanRecipients, options, scopedCompanyId, scopedSectorSlug)

  return {
    success: false,
    provider: 'none',
    providerLabel: 'Non configuré',
    error: missingError,
    diagnostic:
      'Pour activer l\'envoi automatique et les tests : ' +
      '1. Ouvrez votre dashboard Vercel > Settings > Environment Variables. ' +
      '2. Ajoutez RESEND_API_KEY (clé API gratuite sur https://resend.com) ou SMTP_PASS (mot de passe d\'application 16 caractères sur Google). ' +
      '3. Redéployez votre application.',
    recipients: cleanRecipients,
    logId,
  }
}

/**
 * Journalise un succès de livraison dans Supabase
 */
async function recordEmailSuccess(
  sb: any,
  logIds: string[],
  provider: string,
  messageId: string | undefined,
  recipients: string[],
  options: EmailSendOptions,
  companyId: string | null,
  sectorSlug: string | null
) {
  try {
    if (logIds.length > 0) {
      await sb
        .from('email_delivery_logs')
        .update({
          status: 'envoye',
          provider,
          error_message: null,
          metadata: {
            ...(options.metadata || {}),
            messageId,
            recipients,
            delivered_at: new Date().toISOString(),
          },
        })
        .in('id', logIds)
    }

    // Journalisation d'audit complémentaire isolée par entreprise et secteur
    await sb.from('audit_logs').insert({
      company_id: companyId,
      action: 'EMAIL_SENT_SUCCESS',
      entity_name: 'email_delivery',
      details: {
        recipients,
        provider,
        messageId,
        subject: options.subject,
        type: options.emailType,
        sectorSlug,
        sector_slug: sectorSlug,
        siteId: options.metadata?.siteId || null,
      },
    })
  } catch (_) {}
}

/**
 * Journalise un échec de livraison dans Supabase (avec motif précis et conservation du contexte secteur)
 */
async function recordEmailFailure(
  sb: any,
  logIds: string[],
  provider: string,
  rawError: string | undefined,
  diagnostic: string,
  recipients: string[],
  options: EmailSendOptions,
  companyId: string | null,
  sectorSlug: string | null
) {
  const exactReason = [rawError, diagnostic && diagnostic !== rawError ? diagnostic : ''].filter(Boolean).join(' — ')
  try {
    if (logIds.length > 0) {
      await sb
        .from('email_delivery_logs')
        .update({
          status: 'echec',
          provider,
          error_message: exactReason || 'Échec de transmission SMTP',
          metadata: {
            ...(options.metadata || {}),
            diagnostic,
            rawError: rawError || null,
            recipients,
            failed_at: new Date().toISOString(),
          },
        })
        .in('id', logIds)
    }

    await sb.from('audit_logs').insert({
      company_id: companyId,
      action: 'EMAIL_SENT_FAILURE',
      entity_name: 'email_delivery',
      details: {
        recipients,
        provider,
        error: exactReason || rawError,
        diagnostic,
        subject: options.subject,
        type: options.emailType,
        sectorSlug,
        sector_slug: sectorSlug,
        siteId: options.metadata?.siteId || null,
      },
    })
  } catch (_) {}
}

/**
 * Modèle HTML de l'email de confirmation d'inscription GESTIO 229
 */
export function buildRegistrationEmailHtml(params: {
  responsibleName: string
  companyName: string
  confirmationUrl: string
  selectedSectors: string[]
}) {
  const { responsibleName, companyName, confirmationUrl, selectedSectors } = params
  const sectorsListHtml = selectedSectors.map((s) => `<li style="padding: 4px 0; color: #1e293b;">• <strong>${s.toUpperCase()}</strong></li>`).join('')

  return `
<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8">
  <title>Confirmez votre inscription à GESTIO 229 ERP</title>
</head>
<body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f8fafc; margin: 0; padding: 24px;">
  <table width="100%" border="0" cellspacing="0" cellpadding="0">
    <tr>
      <td align="center">
        <table width="600" border="0" cellspacing="0" cellpadding="0" style="background-color: #ffffff; border-radius: 16px; overflow: hidden; box-shadow: 0 4px 12px rgba(0,0,0,0.08); border: 1px solid #e2e8f0;">
          <tr style="background: linear-gradient(135deg, #059669 0%, #047857 100%);">
            <td style="padding: 32px 40px; text-align: center;">
              <h1 style="color: #ffffff; margin: 0; font-size: 26px; font-weight: 800; letter-spacing: -0.5px;">GESTIO 229 ERP</h1>
              <p style="color: #d1fae5; margin: 8px 0 0 0; font-size: 14px;">Plateforme de Gestion Intégrée Multi-Activités</p>
            </td>
          </tr>
          <tr>
            <td style="padding: 40px;">
              <h2 style="color: #0f172a; margin-top: 0; font-size: 20px;">Bonjour ${responsibleName || 'Cher Partenaire'},</h2>
              <p style="color: #475569; font-size: 15px; line-height: 1.6;">
                Nous sommes ravis d'accueillir votre entreprise <strong>${companyName}</strong> sur <strong>GESTIO 229</strong>.
              </p>
              <p style="color: #475569; font-size: 15px; line-height: 1.6;">
                Pour activer définitivement votre compte administrateur et accéder à votre <strong>HUB Central</strong>, veuillez confirmer votre adresse email en cliquant sur le bouton ci-dessous :
              </p>
              <div style="text-align: center; margin: 36px 0;">
                <a href="${confirmationUrl}" style="background-color: #059669; color: #ffffff; text-decoration: none; padding: 14px 32px; border-radius: 10px; font-size: 16px; font-weight: bold; display: inline-block; box-shadow: 0 4px 8px rgba(5, 150, 105, 0.25);">
                  ✅ Confirmer mon adresse email
                </a>
              </div>
              <div style="background-color: #f1f5f9; border-radius: 12px; padding: 20px; margin: 24px 0;">
                <p style="margin: 0 0 10px 0; font-size: 13px; font-weight: bold; color: #334155;">Secteurs sélectionnés (${selectedSectors.length}) :</p>
                <ul style="margin: 0; padding-left: 20px; font-size: 13px;">
                  ${sectorsListHtml}
                </ul>
                <p style="margin: 12px 0 0 0; font-size: 12px; color: #64748b;">
                  🎁 <em>Votre période d'essai gratuit de 30 jours (pour un maximum de 3 secteurs) débutera dès l'activation de votre compte.</em>
                </p>
              </div>
              <p style="color: #94a3b8; font-size: 13px; line-height: 1.5; margin-top: 30px;">
                Si le bouton ne fonctionne pas, copiez et collez le lien suivant dans votre navigateur :<br>
                <a href="${confirmationUrl}" style="color: #059669; word-break: break-all;">${confirmationUrl}</a>
              </p>
              <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 30px 0;">
              <p style="color: #64748b; font-size: 12px; line-height: 1.5; margin: 0;">
                Ce message a été envoyé automatiquement suite à votre inscription sur <strong>gestio229.com</strong>.
              </p>
            </td>
          </tr>
          <tr style="background-color: #f8fafc; border-top: 1px solid #e2e8f0;">
            <td style="padding: 20px; text-align: center; color: #94a3b8; font-size: 12px;">
              © ${new Date().getFullYear()} GESTIO 229 ERP — République du Bénin & Espace UEMOA.<br>
              Support d'assistance : <a href="mailto:support@gestio229.com" style="color: #059669;">support@gestio229.com</a>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
`
}
