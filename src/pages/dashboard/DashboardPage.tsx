// =============================================================================
// GESTIO 229 SaaS — Tableau de Bord Métier par Secteur d'Activité
// =============================================================================
// 100% basé sur les données réelles de l'entreprise et du secteur actif
// Zéro donnée fictive ou de démonstration
// =============================================================================

import React, { useState, useEffect, useCallback, useMemo } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  LayoutDashboard, TrendingUp, Wallet, CreditCard,
  Package, ShoppingCart, ArrowUpRight, Clock, Store, RefreshCw,
  ChevronRight, CheckCircle, AlertCircle
} from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useAuthStore } from '../../store/authStore'
import { useUIStore } from '../../store/uiStore'
import { useTenant } from '../../hooks/useTenant'
import { fetchResumeActivite } from '../../lib/supabaseTenant'
import { getAllAvoirs, FactureAvoirRecord } from '../../services/factureAvoirService'
import { getActiveSectorSlug, getActiveSectorMeta, filterItemsForSector } from '../../lib/sectorClient'
import { getCotonouDates, extractCotonouDate } from '../../services/hubFinancialService'
import { calculateStockValuation } from '../../lib/stockCalcul'

const fmt = (n: number) =>
  new Intl.NumberFormat('fr-BJ').format(Math.round(n || 0)) + ' FCFA'

interface TodaySale {
  id: string
  order_number: string
  created_at: string
  total_amount: number
  payment_method: string
  customer_name?: string
  status?: string
  notes?: any
}

export const DashboardPage: React.FC = () => {
  const navigate = useNavigate()
  const { company, user } = useAuthStore()
  const { toast } = useUIStore()
  const { companyId, sectorSlug, sectorMeta, supabaseTenant } = useTenant()

  const [loading, setLoading] = useState(true)
  const [salesToday, setSalesToday] = useState<TodaySale[]>([])
  const [activeProductsCount, setActiveProductsCount] = useState<number>(0)
  const [totalProductsValue, setTotalProductsValue] = useState<number>(0)
  const [totalCustomersDebt, setTotalCustomersDebt] = useState<number>(0)
  const [resumeActivite, setResumeActivite] = useState<{ ca_ht: number, marge_brute: number }>({ ca_ht: 0, marge_brute: 0 })
  const [avoirsDuMois, setAvoirsDuMois] = useState<FactureAvoirRecord[]>([])
  const [repaymentsToday, setRepaymentsToday] = useState<any[]>([])

  const currentSectorSlug = sectorSlug
  const sectorDisplayName = sectorMeta?.name || 'Sous-Logiciel'

  // Charger les indicateurs réels du jour pour l'entreprise & le secteur avec isolation stricte
  const loadDashboardData = useCallback(async () => {
    if (!companyId) return
    setLoading(true)
    try {
      // 1. Ventes du jour réelles (isolées strictement par company_id et sector_slug, heure Cotonou)
      const { todayStr } = getCotonouDates()

      const { data: salesData, error: salesErr } = await supabaseTenant('sales_orders')
        .select('*, customer:customers(id, name, ifu_number)')
        .not('status', 'in', '("annule","annulée","cancelled","CANCELLED")')
        .order('created_at', { ascending: false })
        .limit(1000)

      if (salesErr) throw salesErr

      // Filtrer strictement les ventes enregistrées à la date du jour (Cotonou)
      const filteredToday = (salesData || []).filter((s: any) => {
        const sDate = extractCotonouDate(s.order_date, s.created_at)
        return sDate === todayStr
      })

      const mappedSales: TodaySale[] = filteredToday.map((s: any) => {
        let meta: any = {}
        if (s.notes) {
          try {
            meta = typeof s.notes === 'string' ? JSON.parse(s.notes) : s.notes
          } catch (e) {}
        }
        if (s.e_mecef_uid) {
          try {
            if (s.e_mecef_uid.startsWith('{')) {
              meta = { ...meta, ...JSON.parse(s.e_mecef_uid) }
            } else {
              s.e_mecef_uid.split('|').forEach((part: string) => {
                const [k, v] = part.split(':')
                if (k === 'PAY') meta.pm = v
                if (k === 'CL') meta.cn = v
                if (k === 'ST') meta.st = v
              })
            }
          } catch (e) {}
        }

        const pMethod = meta.pm || s.payment_method || (s.payment_status === 'credit' ? 'credit' : (s.payment_status || 'especes'))
        const cName = s.customer?.name || s.customer_name || meta.customer_name || meta.cn || 'Client Comptoir'

        return {
          id: s.id,
          order_number: s.order_number,
          created_at: s.created_at,
          total_amount: Number(s.total_amount) || 0,
          payment_method: pMethod,
          customer_name: cName,
          status: s.status || meta.st || 'COMPLET',
          notes: meta
        }
      })

      setSalesToday(mappedSales)

      // 2. Produits actifs réels (isolés strictement par company_id et sector_slug)
      const { data: prodData, error: prodErr } = await supabaseTenant('products')
        .select('*')
        .eq('is_active', true)

      if (prodErr) throw prodErr
      const prods = prodData || []
      setActiveProductsCount(prods.length)

      const valuation = calculateStockValuation(prods)
      setTotalProductsValue(valuation.totalStockValAchat)

      // 3. Total créances clients exigibles (isolées strictement par company_id et sector_slug)
      const { data: custData } = await supabaseTenant('customers')
        .select('*')

      if (custData) {
        const debtSum = custData.reduce((sum: number, c: any) => sum + (Number(c.current_debt) || 0), 0)
        setTotalCustomersDebt(debtSum)
      }

      // 4. Résumé officiel d'activité (CA HT et Marge Brute calculés depuis v_resume_activite)
      try {
        const resume = await fetchResumeActivite(companyId, currentSectorSlug) as any
        if (resume && typeof resume.ca_ht === 'number') {
          setResumeActivite({
            ca_ht: Number(resume.ca_ht) || 0,
            marge_brute: Number(resume.marge_brute) || 0
          })
        }
      } catch (rErr) {
        console.warn('Avertissement chargement v_resume_activite:', rErr)
      }

      try {
        const avList = await getAllAvoirs(companyId, currentSectorSlug)
        setAvoirsDuMois(avList)
      } catch (avErr) {
        console.warn('Avertissement chargement avoirs:', avErr)
      }

      // 5. Recouvrements des créances clients du jour (date réelle d'encaissement, Cotonou)
      try {
        const cleanSlug = (currentSectorSlug || '').toLowerCase().trim().replace(/^sec-/, '')
        const { data: debtPays } = await supabase
          .from('debt_payments')
          .select('id, amount, payment_method, payment_date, created_at, sector_code')
          .eq('company_id', companyId)
          .order('created_at', { ascending: false })
          .limit(200)

        if (debtPays && debtPays.length > 0) {
          const filteredReps = debtPays.filter((d: any) => {
            const rawDate = d.payment_date || d.created_at
            if (!rawDate) return false
            const pDate = extractCotonouDate(d.payment_date, d.created_at)
            if (pDate !== todayStr) return false
            const dSector = (d.sector_code || '').toLowerCase().trim().replace(/^sec-/, '')
            return !cleanSlug || (dSector ? dSector === cleanSlug : cleanSlug === 'boutique')
          })
          setRepaymentsToday(filteredReps)
        } else {
          setRepaymentsToday([])
        }
      } catch (repErr) {
        console.warn('Avertissement chargement debt_payments dashboard:', repErr)
        setRepaymentsToday([])
      }
    } catch (err: any) {
      console.error('Erreur chargement Dashboard :', err)
      setSalesToday([])
      setActiveProductsCount(0)
      setTotalProductsValue(0)
      setRepaymentsToday([])
    } finally {
      setLoading(false)
    }
  }, [companyId, currentSectorSlug, supabaseTenant])

  useEffect(() => {
    loadDashboardData()
  }, [loadDashboardData])

  // ─── Calculs Réels des Indicateurs Principaux du Secteur ───────────────────

  // 0. Indicateurs Avoirs Globaux Étape 8 (Déclaré en premier pour éviter TDZ dans caDuJourNet)
  const avoirsMetrics = useMemo(() => {
    const currentYearMonth = new Date().toISOString().slice(0, 7) // YYYY-MM
    const currentToday = new Date().toISOString().slice(0, 10)

    let totalAvoirsMois = 0
    let totalRemboursementsEspeces = 0
    let totalRemboursementsMoMo = 0
    let totalCreditsClientsAvoirs = 0
    let totalAvoirsAujourdhui = 0

    avoirsDuMois.forEach((a) => {
      if (a.statut === 'annule') return
      const aMonth = a.date_avoir ? a.date_avoir.slice(0, 7) : ''
      const aDate = a.date_avoir ? a.date_avoir.slice(0, 10) : ''
      const mnt = Number(a.montant_total_avoir) || 0

      if (aMonth === currentYearMonth) {
        totalAvoirsMois += mnt
        if (a.remboursement_effectue) {
          if (a.mode_remboursement === 'especes') {
            totalRemboursementsEspeces += mnt
          } else if (a.mode_remboursement === 'momo') {
            totalRemboursementsMoMo += mnt
          }
        }
        if (a.mode_remboursement === 'credit_client') {
          totalCreditsClientsAvoirs += mnt
        }
      }

      if (aDate === currentToday) {
        totalAvoirsAujourdhui += mnt
      }
    })

    return {
      totalAvoirsMois,
      totalRemboursementsEspeces,
      totalRemboursementsMoMo,
      totalCreditsClientsAvoirs,
      totalAvoirsAujourdhui
    }
  }, [avoirsDuMois])

  // 1. CA du jour (Total des ventes enregistrées aujourd'hui)
  const isCashMethodDash = (method?: string | null) => {
    const m = String(method || '').toLowerCase().trim()
    return m === 'cash' || m === 'espece' || m === 'especes' || m === 'espèces'
  }

  const isMomoMethodDash = (method?: string | null) => {
    const m = String(method || '').toLowerCase().trim()
    return (
      m.includes('momo') ||
      m.includes('mtn') ||
      m.includes('moov') ||
      m.includes('wave') ||
      m.includes('flooz') ||
      m.includes('mobile') ||
      m.includes('orange') ||
      m.includes('celtiis')
    )
  }

  const caDuJourBrut = useMemo(() => {
    return salesToday
      .filter((s) => {
        const stUpper = String(s.status || '').toUpperCase()
        const isCancelledOrAvoir = s.payment_status === 'avoir' || ['AVOIR', 'CANCELLED', 'ANNULE', 'ANNULÉE'].includes(stUpper)
        const isUnpaidPending = ['pending_cashier', 'pending_delivery'].includes(String(s.status || '').toLowerCase()) && Number(s.paid_amount || 0) <= 0
        return !isCancelledOrAvoir && !isUnpaidPending
      })
      .reduce((sum, s) => sum + (Number(s.total_amount) || 0), 0)
  }, [salesToday])

  const caDuJourNet = useMemo(() => {
    return Math.max(0, caDuJourBrut - (avoirsMetrics?.totalAvoirsAujourdhui || 0))
  }, [caDuJourBrut, avoirsMetrics])

  const caDuJour = caDuJourNet

  // Ventilation des règlements (Espèces, MoMo, Crédit) supportant le multi-paiement et les recouvrements créances
  const { especesDuJour, momoDuJour, creancesDuJour } = useMemo(() => {
    let cash = 0
    let momo = 0
    let credit = 0

    salesToday.forEach((s) => {
      const stUpper = String(s.status || '').toUpperCase()
      const isCancelledOrAvoir = s.payment_status === 'avoir' || ['AVOIR', 'CANCELLED', 'ANNULE', 'ANNULÉE'].includes(stUpper)
      const isUnpaidPending = ['pending_cashier', 'pending_delivery'].includes(String(s.status || '').toLowerCase()) && Number(s.paid_amount || 0) <= 0
      if (isCancelledOrAvoir || isUnpaidPending) return

      let pList: any[] = []
      if (s.notes) {
        try {
          const parsed = typeof s.notes === 'string' ? JSON.parse(s.notes) : s.notes
          if (Array.isArray(parsed.payments) && parsed.payments.length > 0) {
            pList = parsed.payments
          }
        } catch (_) {}
      }

      if (pList.length === 0 && s.e_mecef_uid) {
        try {
          if (typeof s.e_mecef_uid === 'string' && s.e_mecef_uid.startsWith('{')) {
            const uMeta = JSON.parse(s.e_mecef_uid)
            if (Array.isArray(uMeta.payments)) pList = uMeta.payments
            else if (uMeta.pm) {
              const pAmt = (s.payment_status === 'credit' || s.payment_status === 'en_attente')
                ? Number(s.paid_amount || 0)
                : (Number(s.paid_amount ?? s.total_amount) || 0)
              pList = [{ method: uMeta.pm, amount: pAmt }]
            }
          }
        } catch (_) {}
      }

      if (pList.length > 0) {
        pList.forEach((p) => {
          const m = String(p.method || '').toLowerCase()
          const amt = Number(p.amount) || 0
          if (isCashMethodDash(m)) {
            cash += amt
          } else if (isMomoMethodDash(m)) {
            momo += amt
          } else if (m === 'credit' || m === 'dette') {
            credit += amt
          }
        })
      } else {
        const pm = String(s.payment_method || s.payment_status || '').toLowerCase()
        const tot = Number(s.total_amount) || 0
        const paidTot = (s.payment_status === 'credit' || s.payment_status === 'en_attente')
          ? Number(s.paid_amount || 0)
          : (Number(s.paid_amount ?? s.total_amount) || 0)
        if (isCashMethodDash(pm)) {
          cash += paidTot
        } else if (isMomoMethodDash(pm)) {
          momo += paidTot
        } else if (pm === 'credit' || pm === 'dette') {
          credit += Math.max(0, tot - paidTot)
        }
      }
    })

    // Intégrer les recouvrements des anciennes créances clients selon le moyen de paiement utilisé
    repaymentsToday.forEach((r) => {
      const m = String(r.payment_method || '').toLowerCase()
      const amt = Number(r.amount) || 0
      if (isCashMethodDash(m)) {
        cash += amt
      } else if (isMomoMethodDash(m)) {
        momo += amt
      }
    })

    return { especesDuJour: cash, momoDuJour: momo, creancesDuJour: credit }
  }, [salesToday, repaymentsToday])

  const todayDateStr = new Date().toLocaleDateString('fr-BJ', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  })

  return (
    <div className="space-y-6 animate-fadeIn">
      {/* ── En-tête du Tableau de Bord du Secteur ────────────────────────────── */}
      <div 
        className="bg-white rounded-3xl border border-slate-200 p-6 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4 no-drag"
        style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
      >
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="px-3 py-1 bg-emerald-100 text-emerald-800 font-bold text-xs rounded-full flex items-center gap-1.5">
              <Store className="w-3.5 h-3.5 text-emerald-600" />
              Secteur : {sectorDisplayName}
            </span>
            <span className="text-xs text-slate-400 capitalize">• {todayDateStr}</span>
          </div>
          <h1 className="text-2xl font-black text-slate-900 tracking-tight flex items-center gap-2">
            <LayoutDashboard className="w-6 h-6 text-emerald-600" />
            Tableau de Bord — {sectorDisplayName}
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Indicateurs d'activité en temps réel pour l'établissement{' '}
            <strong className="text-slate-700">{company?.name || 'Entreprise'}</strong>
          </p>
        </div>

        <div className="flex items-center gap-2 no-drag" style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}>
          <button
            onClick={loadDashboardData}
            disabled={loading}
            className="p-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition flex items-center gap-1.5"
            title="Actualiser les données réelles"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-emerald-600' : ''}`} />
            <span className="hidden sm:inline">Actualiser</span>
          </button>
          <Link
            to="/hub"
            className="px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold transition flex items-center gap-1.5 shadow-sm"
          >
            ← Retour au HUB
          </Link>
        </div>
      </div>

      {/* ── Indicateurs Principaux du Secteur ───────────────────────────────────── */}
      {/* ── WIDGETS FACTURES D'AVOIRS (CONFORME ÉTAPE 8 DU PROMPT) ── */}
      <div className="bg-gradient-to-r from-rose-900/90 via-slate-900 to-amber-950 text-white rounded-3xl p-5 border border-rose-800/40 shadow-sm space-y-3">
        <div className="flex items-center justify-between border-b border-white/10 pb-2">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-pulse"></span>
            <h3 className="text-xs font-bold uppercase tracking-wider text-rose-300">
              Synthèse Factures d'Avoir & Régularisations
            </h3>
          </div>
          <span className="text-[11px] text-slate-400">Ce mois • Filtré {sectorDisplayName}</span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div className="bg-white/5 border border-white/10 p-3 rounded-2xl">
            <span className="text-[10px] text-slate-300 uppercase block font-semibold">Total Avoirs Mois</span>
            <p className="text-lg font-black text-rose-400 font-mono mt-0.5">{fmt(avoirsMetrics.totalAvoirsMois)}</p>
            <span className="text-[10px] text-slate-400">Toutes factures confondues</span>
          </div>

          <div className="bg-white/5 border border-white/10 p-3 rounded-2xl">
            <span className="text-[10px] text-slate-300 uppercase block font-semibold">Remboursements Espèces</span>
            <p className="text-lg font-black text-amber-300 font-mono mt-0.5">{fmt(avoirsMetrics.totalRemboursementsEspeces)}</p>
            <span className="text-[10px] text-slate-400">Sorties fond de caisse</span>
          </div>

          <div className="bg-white/5 border border-white/10 p-3 rounded-2xl">
            <span className="text-[10px] text-slate-300 uppercase block font-semibold">Remboursements MoMo</span>
            <p className="text-lg font-black text-cyan-300 font-mono mt-0.5">{fmt(avoirsMetrics.totalRemboursementsMoMo)}</p>
            <span className="text-[10px] text-slate-400">Sorties fond Mobile Money</span>
          </div>

          <div className="bg-white/5 border border-white/10 p-3 rounded-2xl">
            <span className="text-[10px] text-slate-300 uppercase block font-semibold">Crédits Clients Issus Avoirs</span>
            <p className="text-lg font-black text-emerald-300 font-mono mt-0.5">{fmt(avoirsMetrics.totalCreditsClientsAvoirs)}</p>
            <span className="text-[10px] text-slate-400">Réductions créances & avoirs</span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* 1. CA du Jour */}
        <div className="bg-white rounded-3xl border border-slate-200 p-5 shadow-sm hover:border-emerald-200 transition">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">
              CA du Jour
            </span>
            <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <TrendingUp className="w-5 h-5" />
            </div>
          </div>
          <p className="text-xl font-black text-slate-900 font-mono">
            {fmt(caDuJour)}
          </p>
          <div className="mt-2 text-[11px] text-slate-500 flex items-center justify-between border-t border-slate-100 pt-2">
            <span>Ventes du jour :</span>
            <strong className="text-emerald-700 font-bold">{salesToday.length} enregistrée(s)</strong>
          </div>
        </div>

        {/* 2. Espèces du Jour */}
        <div className="bg-white rounded-3xl border border-slate-200 p-5 shadow-sm hover:border-emerald-200 transition">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">
              Espèces du Jour
            </span>
            <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
              <Wallet className="w-5 h-5" />
            </div>
          </div>
          <p className="text-xl font-black text-emerald-700 font-mono">
            {fmt(especesDuJour)}
          </p>
          <div className="mt-2 text-[11px] text-slate-500 flex items-center justify-between border-t border-slate-100 pt-2">
            <span>MoMo encaissé :</span>
            <span className="text-purple-700 font-mono font-bold">
              {fmt(momoDuJour)}
            </span>
          </div>
        </div>

        {/* 3. Créances Clients */}
        <div className="bg-white rounded-3xl border border-slate-200 p-5 shadow-sm hover:border-rose-200 transition">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">
              Créances Clients
            </span>
            <div className="w-9 h-9 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center">
              <CreditCard className="w-5 h-5" />
            </div>
          </div>
          <p className="text-xl font-black text-rose-600 font-mono">
            {fmt(totalCustomersDebt)}
          </p>
          <div className="mt-2 text-[11px] text-slate-500 flex items-center justify-between border-t border-slate-100 pt-2">
            <span>Du jour :</span>
            <span className="text-rose-700 font-bold font-mono">
              {fmt(creancesDuJour)}
            </span>
          </div>
        </div>

        {/* 4. Produits Actifs */}
        <div className="bg-white rounded-3xl border border-slate-200 p-5 shadow-sm hover:border-indigo-200 transition">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">
              Produits Actifs
            </span>
            <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <Package className="w-5 h-5" />
            </div>
          </div>
          <p className="text-xl font-black text-slate-900 font-mono">
            {activeProductsCount}
          </p>
          <div className="mt-2 text-[11px] text-slate-500 flex items-center justify-between border-t border-slate-100 pt-2">
            <span>Valeur stock coût :</span>
            <span className="font-mono text-indigo-700 font-bold">{fmt(totalProductsValue)}</span>
          </div>
        </div>
      </div>

      {/* ── Tableau des Ventes Réelles Enregistrées Aujourd'hui ──────────────── */}
      <div className="bg-white rounded-3xl border border-slate-200 overflow-hidden shadow-sm">
        <div className="p-5 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Clock className="w-5 h-5 text-slate-500" />
            <h3 className="text-sm font-bold text-slate-800">
              Transactions Réelles de la Journée ({salesToday.length})
            </h3>
          </div>
          <Link
            to={`/app/${currentSectorSlug}/vente-pos`}
            className="text-xs font-bold text-emerald-600 hover:text-emerald-700 flex items-center gap-1"
          >
            <span>Ouvrir la caisse POS</span>
            <ChevronRight className="w-4 h-4" />
          </Link>
        </div>

        {loading ? (
          <div className="p-12 text-center text-slate-400 text-xs flex items-center justify-center gap-2">
            <RefreshCw className="w-4 h-4 animate-spin text-emerald-600" />
            <span>Chargement des opérations en cours...</span>
          </div>
        ) : salesToday.length === 0 ? (
          <div className="p-12 text-center text-slate-400 space-y-2">
            <p className="text-sm font-bold text-slate-600">Aucune vente enregistrée aujourd'hui pour ce secteur</p>
            <p className="text-xs max-w-sm mx-auto text-slate-400">
              Toutes les nouvelles ventes enregistrées depuis le Point de Vente (POS) apparaîtront immédiatement ici avec leurs encaissements en direct.
            </p>
            <div className="pt-2">
              <Link
                to={`/app/${currentSectorSlug}/vente-pos`}
                className="inline-flex items-center gap-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl transition"
              >
                <ShoppingCart className="w-4 h-4" />
                <span>Effectuer la première vente</span>
              </Link>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-100 text-slate-500 uppercase font-semibold">
                <tr>
                  <th className="p-4">N° Facture</th>
                  <th className="p-4">Heure</th>
                  <th className="p-4">Client</th>
                  <th className="p-4 text-center">Mode de Paiement</th>
                  <th className="p-4 text-right">Montant TTC</th>
                  <th className="p-4 text-center">Statut</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {salesToday.map((sale) => (
                  <tr key={sale.id} className="hover:bg-slate-50/80 transition">
                    <td className="p-4 font-mono font-bold text-slate-800">
                      {sale.order_number}
                    </td>
                    <td className="p-4 text-slate-500">
                      {new Date(sale.created_at).toLocaleTimeString('fr-BJ', {
                        hour: '2-digit',
                        minute: '2-digit'
                      })}
                    </td>
                    <td className="p-4 font-bold text-slate-700">
                      {sale.customer_name || 'Client Comptoir'}
                    </td>
                    <td className="p-4 text-center">
                      <span className={`px-2.5 py-1 rounded-full text-[10px] font-bold ${
                        sale.payment_method === 'cash'
                          ? 'bg-emerald-100 text-emerald-800'
                          : sale.payment_method === 'momo'
                          ? 'bg-amber-100 text-amber-800'
                          : sale.payment_method === 'credit'
                          ? 'bg-rose-100 text-rose-800'
                          : 'bg-indigo-100 text-indigo-800'
                      }`}>
                        {sale.payment_method === 'cash' ? 'Espèces' :
                         sale.payment_method === 'momo' ? 'Mobile Money' :
                         sale.payment_method === 'credit' ? 'Crédit' :
                         sale.payment_method}
                      </span>
                    </td>
                    <td className="p-4 text-right font-mono font-black text-slate-900">
                      {fmt(sale.total_amount)}
                    </td>
                    <td className="p-4 text-center">
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                        <CheckCircle className="w-3 h-3 text-emerald-600" />
                        Validé
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}

export default DashboardPage
