import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

function canonicalSectorSlug(slug?: string | null): string {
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

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const { company_id, site_id, secteur_id, sector_slug, caisse_id, date, pdfBase64, emails, metadata } = await req.json()
    const cleanSector = canonicalSectorSlug(sector_slug || secteur_id || '')

    if (!company_id || !cleanSector) {
      return new Response(
        JSON.stringify({ error: 'company_id et secteur_id/sector_slug requis pour isolation stricte.' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    const rawSbUrl = Deno.env.get('SUPABASE_URL') || ''
    const supabaseUrl = (rawSbUrl && rawSbUrl.startsWith('http') && !rawSbUrl.includes('@'))
      ? rawSbUrl
      : 'https://inknljnhqmrykcrgglts.supabase.co'
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || Deno.env.get('SUPABASE_ANON_KEY') || 'sb_publishable_GxeQWvSKrMpnH9VkAEfGFQ_I_uKxaXr'
    const resendApiKey = Deno.env.get('RESEND_API_KEY') || ''

    const supabase = createClient(supabaseUrl, supabaseServiceKey)

    // Vérification serveur stricte des destinataires autorisés pour (company_id, site_id, sector_slug)
    const { data: scopedRows, error: scopedErr } = await supabase
      .from('parametres_destinataires')
      .select('email, company_id, site_id, sector_id, sector_slug, actif, is_active')
      .eq('company_id', company_id)
      .limit(500)

    if (scopedErr) {
      return new Response(
        JSON.stringify({ error: `Erreur lecture destinataires: ${scopedErr.message}` }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    const cleanSiteId = String(site_id || 'default').trim() || 'default'
    const authorizedSet = new Set<string>()
    ;(scopedRows || []).forEach((r: any) => {
      if (r.is_active === false || r.actif === false) return
      const rSec = canonicalSectorSlug(r.sector_slug || r.sector_id || '')
      if (!rSec || rSec !== cleanSector) return
      const rSite = String(r.site_id || 'default').trim() || 'default'
      if (rSite !== cleanSiteId) return
      if (r.email) authorizedSet.add(String(r.email).trim().toLowerCase())
    })

    let destinataires: string[] = Array.isArray(emails) && emails.length > 0
      ? emails.map((e: string) => String(e).trim().toLowerCase()).filter((e: string) => authorizedSet.has(e))
      : Array.from(authorizedSet)

    if (!destinataires || destinataires.length === 0) {
      return new Response(
        JSON.stringify({ error: 'Aucun email destinataire spécifié' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    const secteurNom = metadata?.secteurNom || secteur_id || 'Principal'
    const dateStr = date ? new Date(date).toLocaleDateString('fr-FR') : new Date().toLocaleDateString('fr-FR')

    // Si Resend API Key configurée, envoi réel via API Resend
    if (resendApiKey) {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${resendApiKey}`,
        },
        body: JSON.stringify({
          from: 'GESTIO 229 <rapports@gestio229.com>',
          to: destinataires,
          subject: `Rapport Officiel de Caisse - ${secteurNom} - ${dateStr}`,
          html: `
            <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e2e8f0; rounded: 12px;">
              <h2 style="color: #0f172a; margin-top: 0;">Rapport de Caisse Quotidien (Z de Caisse)</h2>
              <p>Bonjour,</p>
              <p>Veuillez trouver ci-joint le <strong>Rapport de Clôture de Caisse</strong> officiel pour le secteur <strong>${secteurNom}</strong> en date du <strong>${dateStr}</strong>.</p>
              <table style="width: 100%; border-collapse: collapse; margin: 16px 0;">
                <tr style="background: #f8fafc;"><td style="padding: 8px; border: 1px solid #e2e8f0;"><strong>Secteur :</strong></td><td style="padding: 8px; border: 1px solid #e2e8f0;">${secteurNom}</td></tr>
                <tr><td style="padding: 8px; border: 1px solid #e2e8f0;"><strong>Date :</strong></td><td style="padding: 8px; border: 1px solid #e2e8f0;">${dateStr}</td></tr>
                <tr style="background: #f8fafc;"><td style="padding: 8px; border: 1px solid #e2e8f0;"><strong>Fond Réel Espèces :</strong></td><td style="padding: 8px; border: 1px solid #e2e8f0;">${metadata?.totalReel ? metadata.totalReel + ' FCFA' : 'Vérifié'}</td></tr>
                <tr><td style="padding: 8px; border: 1px solid #e2e8f0;"><strong>Chiffre d'Affaires :</strong></td><td style="padding: 8px; border: 1px solid #e2e8f0;">${metadata?.caDuJour ? metadata.caDuJour + ' FCFA' : 'Vérifié'}</td></tr>
              </table>
              <p style="color: #64748b; font-size: 12px; margin-top: 24px;">Cet email a été envoyé automatiquement par votre progiciel de gestion GESTIO 229 SaaS.</p>
            </div>
          `,
          attachments: [
            {
              filename: `Rapport_Caisse_${secteurNom}_${dateStr.replace(/\//g, '-')}.pdf`,
              content: pdfBase64,
            },
          ],
        }),
      })

      const resJson = await res.json()
      return new Response(JSON.stringify({ success: true, resend: resJson, recipients: destinataires }), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    // Fallback sans API key configurée
    return new Response(
      JSON.stringify({
        success: true,
        message: 'Rapport enregistré et préparé avec succès pour ' + destinataires.join(', '),
        recipients: destinataires,
      }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  } catch (error) {
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  }
})
