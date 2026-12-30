// =============================================================================
// GESTIO 229 SaaS — Tableau de Bord Métier Modernisé par Secteur d'Activité
// =============================================================================
// 100% basé sur les données réelles de l'entreprise, du site et du secteur actif
// Zéro donnée fictive • Zéro marge affichée • Graphiques BI permanents
// =============================================================================

import React, { useState, useEffect, useCallback, useMemo } from 'react'
import { Link } from 'react-router-dom'
import {
  LayoutDashboard,
  TrendingUp,
  Wallet,
  CreditCard,
  Package,
  ShoppingCart,
  Clock,
  Store,
  RefreshCw,
  ChevronRight,
  CheckCircle,
  AlertTriangle,
  Warehouse,
  Snowflake,
  Beer,
  Receipt,
} from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useAuthStore } from '../../store/authStore'
import { useTenant } from '../../hooks/useTenant'
import { getAllAvoirs, FactureAvoirRecord } from '../../services/factureAvoirService'
import {
  getActiveSectorSlug,
  getActiveSectorMeta,
  getScopedSiteId,
  filterItemsForSector,
  canonicalSectorSlug,
} from '../../lib/sectorClient'
import { extractCotonouDate } from '../../services/hubFinancialService'
import { calculateStockValuation } from '../../lib/stockCalcul'
import { isTrueOperatingExpense } from '../../lib/financialCalcul'
import {
  SectorPeriodPreset,
  computePeriodBounds,
  calcPercentEvolution,
  buildDailyRevenueSeries,
  buildReceiptsVsExpensesSeries,
  buildProductAnalysis,
  extractSaleLineItems,
  getSaleCotonouDate,
  getExpenseCotonouDate,
  getCotonouTodayStr,
  isCancelledStatus,
} from '../../lib/sectorDashboardMetrics'
import { SectorPeriodFilterBar } from '../../components/dashboard/sector/SectorPeriodFilterBar'
import {
  RevenueEvolutionChart,
  CategoryDonutChart,
  ReceiptsExpensesHistogram,
  ProductAnalysisPanel,
  HorizontalRankBarChart,
  EvolutionPill,
} from '../../components/dashboard/sector/SectorChartsSuite'

const fmt = (n: number) =>
  new Intl.NumberFormat('fr-BJ').format(Math.round(n || 0)) + ' FCFA'

interface SaleRecord {
  id: string
  order_number: string
  order_date?: string
  date_vente?: string
  created_at: string
  total_amount: number
  paid_amount?: number
  payment_method: string
  payment_status?: string
  customer_name?: string
  status?: string
  notes?: any
  e_mecef_uid?: string
  items?: any[]
  site_id?: string
}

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

function isValidSaleForMetrics(s: any): boolean {
  const stUpper = String(s?.status || '').toUpperCase()
  const isCancelledOrAvoir =
    s?.payment_status === 'avoir' ||
    ['AVOIR', 'CANCELLED', 'ANNULE', 'ANNULÉE', 'CANCELED'].includes(stUpper)
  const isUnpaidPending =
    ['pending_cashier', 'pending_delivery'].includes(String(s?.status || '').toLowerCase()) &&
    Number(s?.paid_amount || 0) <= 0
  return !isCancelledOrAvoir && !isUnpaidPending
}

function extractSaleCashBreakdown(s: any): { cash: number; momo: number; credit: number } {
  let cash = 0
  let momo = 0
  let credit = 0

  let pList: any[] = []
  if (s.notes) {
    try {
      const parsed = typeof s.notes === 'string' ? JSON.parse(s.notes) : s.notes
      if (Array.isArray(parsed?.payments) && parsed.payments.length > 0) {
        pList = parsed.payments
      }
    } catch {
      // ignore
    }
  }

  if (pList.length === 0 && s.e_mecef_uid) {
    try {
      if (typeof s.e_mecef_uid === 'string' && s.e_mecef_uid.startsWith('{')) {
        const uMeta = JSON.parse(s.e_mecef_uid)
        if (Array.isArray(uMeta.payments)) pList = uMeta.payments
        else if (uMeta.pm) {
          const pAmt =
            s.payment_status === 'credit' || s.payment_status === 'en_attente'
              ? Number(s.paid_amount || 0)
              : Number(s.paid_amount ?? s.total_amount) || 0
          pList = [{ method: uMeta.pm, amount: pAmt }]
        }
      }
    } catch {
      // ignore
    }
  }

  if (pList.length > 0) {
    pList.forEach((p) => {
      const m = String(p.method || '').toLowerCase()
      const amt = Number(p.amount) || 0
      if (isCashMethodDash(m)) cash += amt
      else if (isMomoMethodDash(m)) momo += amt
      else if (m === 'credit' || m === 'dette') credit += amt
    })
  } else {
    const pm = String(s.payment_method || s.payment_status || '').toLowerCase()
    const tot = Number(s.total_amount) || 0
    const paidTot =
      s.payment_status === 'credit' || s.payment_status === 'en_attente'
        ? Number(s.paid_amount || 0)
        : Number(s.paid_amount ?? s.total_amount) || 0
    if (isCashMethodDash(pm)) cash += paidTot
    else if (isMomoMethodDash(pm)) momo += paidTot
    else if (pm === 'credit' || pm === 'dette') credit += Math.max(0, tot - paidTot)
  }

  return { cash, momo, credit }
}

function matchesScopedSite(row: any, scopedSiteId?: string): boolean {
  if (!scopedSiteId || !row) return true
  const rowSite =
    row.site_id ||
    row.activite_id ||
    row.activity_id ||
    row.sector_meta?.site_id ||
    (typeof row.notes === 'object' && row.notes?.site_id) ||
    ''
  if (!rowSite) return true
  return String(rowSite) === String(scopedSiteId)
}

export const DashboardPage: React.FC = () => {
  const { company } = useAuthStore()
  const { companyId, sectorSlug, sectorMeta, supabaseTenant } = useTenant()

  const activeFallbackSlug = getActiveSectorSlug()
  const currentSectorSlug = sectorSlug || activeFallbackSlug || 'boutique'
  const canonicalSlug = canonicalSectorSlug(currentSectorSlug)
  const scopedSiteId = getScopedSiteId(currentSectorSlug)

  const currentMeta = sectorMeta || getActiveSectorMeta(currentSectorSlug)
  const sectorDisplayName =
    currentMeta?.name || currentSectorSlug.charAt(0).toUpperCase() + currentSectorSlug.slice(1)

  const [loading, setLoading] = useState(true)
  const [periodPreset, setPeriodPreset] = useState<SectorPeriodPreset>('month')
  const [customStart, setCustomStart] = useState<string>(() => getCotonouTodayStr())
  const [customEnd, setCustomEnd] = useState<string>(() => getCotonouTodayStr())

  const bounds = useMemo(
    () => computePeriodBounds(periodPreset, customStart, customEnd),
    [periodPreset, customStart, customEnd]
  )

  const [allSales, setAllSales] = useState<SaleRecord[]>([])
  const [allExpenses, setAllExpenses] = useState<any[]>([])
  const [allProducts, setAllProducts] = useState<any[]>([])
  const [totalCustomersDebt, setTotalCustomersDebt] = useState<number>(0)
  const [avoirsList, setAvoirsList] = useState<FactureAvoirRecord[]>([])
  const [allRepayments, setAllRepayments] = useState<any[]>([])

  // Données sectorielles spécifiques (Poissonnerie / Brasserie)
  const [allPurchases, setAllPurchases] = useState<any[]>([])
  const [poissonnerieAvaries, setPoissonnerieAvaries] = useState<any[]>([])
  const [brasserieEmballages, setBrasserieEmballages] = useState<any[]>([])
  const [brasserieMouvements, setBrasserieMouvements] = useState<any[]>([])
  const [brasserieConsignations, setBrasserieConsignations] = useState<any[]>([])

  const loadDashboardData = useCallback(async () => {
    if (!companyId) return
    setLoading(true)

    try {
      const salesPromise = supabaseTenant('sales_orders')
        .select('*, customer:customers(id, name), items:sales_order_items(*)')
        .order('created_at', { ascending: false })
        .limit(1500)

      const prodPromise = supabaseTenant('products').select('*').eq('is_active', true)
      const custPromise = supabaseTenant('customers').select('*')
      const expPromise = supabaseTenant('expenses')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(800)

      const caissePromise = supabase
        .from('caisse_mouvements')
        .select('id, montant, created_at, sector_slug, secteur_slug, sens, type, motif, user_name, caisse_id, source_id, source_module, statut')
        .eq('company_id', companyId)
        .order('created_at', { ascending: false })
        .limit(800)

      const avoirsPromise = getAllAvoirs(companyId, currentSectorSlug).catch(() => [])

      const debtPaysPromise = supabase
        .from('debt_payments')
        .select('id, amount, payment_method, payment_date, created_at, sector_code')
        .eq('company_id', companyId)
        .order('created_at', { ascending: false })
        .limit(500)

      const extraPromises: Array<PromiseLike<any>> = []
      if (canonicalSlug === 'poissonnerie') {
        extraPromises.push(
          supabaseTenant('purchase_orders')
            .select('id, order_number, total_amount, order_date, created_at, status, sector_slug')
            .order('created_at', { ascending: false })
            .limit(400),
          supabase
            .from('poissonnerie_avaries')
            .select('*')
            .eq('company_id', companyId)
            .order('date_constat', { ascending: false })
            .limit(300)
        )
      } else if (canonicalSlug === 'brasserie') {
        extraPromises.push(
          supabaseTenant('brasserie_emballages').select('*').eq('is_active', true),
          supabaseTenant('brasserie_mouvements_emballages')
            .select('id, emballage_id, type_mouvement, quantite, created_at, reference')
            .order('created_at', { ascending: false })
            .limit(500),
          supabaseTenant('brasserie_consignations')
            .select('id, emballage_id, total_sorti, total_retourne, solde_du')
        )
      }

      const [salesRes, prodRes, custRes, expRes, caisseRes, avRes, debtRes, ...extraRes] =
        await Promise.allSettled([
          salesPromise,
          prodPromise,
          custPromise,
          expPromise,
          caissePromise,
          avoirsPromise,
          debtPaysPromise,
          ...extraPromises,
        ])

      // 1. Ventes mappées & filtrées par site/secteur
      const rawSales =
        salesRes.status === 'fulfilled' && salesRes.value?.data ? salesRes.value.data : []
      const mappedSales: SaleRecord[] = rawSales
        .filter((s: any) => matchesScopedSite(s, scopedSiteId))
        .map((s: any) => {
          let meta: any = {}
          if (s.notes) {
            try {
              meta = typeof s.notes === 'string' ? JSON.parse(s.notes) : s.notes
            } catch {
              // ignore
            }
          }
          if (s.e_mecef_uid) {
            try {
              if (typeof s.e_mecef_uid === 'string' && s.e_mecef_uid.startsWith('{')) {
                meta = { ...meta, ...JSON.parse(s.e_mecef_uid) }
              } else if (typeof s.e_mecef_uid === 'string') {
                s.e_mecef_uid.split('|').forEach((part: string) => {
                  const [k, v] = part.split(':')
                  if (k === 'PAY') meta.pm = v
                  if (k === 'CL') meta.cn = v
                  if (k === 'ST') meta.st = v
                })
              }
            } catch {
              // ignore
            }
          }
          const pMethod =
            meta.pm ||
            s.payment_method ||
            (s.payment_status === 'credit' ? 'credit' : s.payment_status || 'especes')
          const cName =
            s.customer?.name || s.customer_name || meta.customer_name || meta.cn || 'Client Comptoir'

          return {
            id: s.id,
            order_number: s.order_number,
            order_date: s.order_date,
            date_vente: s.date_vente,
            created_at: s.created_at,
            total_amount: Number(s.total_amount) || 0,
            paid_amount: Number(s.paid_amount ?? s.total_amount) || 0,
            payment_method: pMethod,
            payment_status: s.payment_status,
            customer_name: cName,
            status: s.status || meta.st || 'COMPLET',
            notes: s.notes,
            e_mecef_uid: s.e_mecef_uid,
            items: s.items,
            site_id: s.site_id || meta.site_id,
          }
        })
      setAllSales(mappedSales)

      // 2. Produits actifs
      const rawProds =
        prodRes.status === 'fulfilled' && prodRes.value?.data ? prodRes.value.data : []
      setAllProducts(rawProds.filter((p: any) => matchesScopedSite(p, scopedSiteId)))

      // 3. Créances clients exigibles
      const rawCusts =
        custRes.status === 'fulfilled' && custRes.value?.data ? custRes.value.data : []
      const debtSum = rawCusts
        .filter((c: any) => matchesScopedSite(c, scopedSiteId))
        .reduce((sum: number, c: any) => sum + (Number(c.current_debt) || 0), 0)
      setTotalCustomersDebt(debtSum)

      // 4. Dépenses d'exploitation unifiées sans doublon (expenses + caisse_mouvements)
      const rawExp = expRes.status === 'fulfilled' && expRes.value?.data ? expRes.value.data : []
      const rawCaisse =
        caisseRes.status === 'fulfilled' && caisseRes.value?.data ? caisseRes.value.data : []
      const scopedCaisse = filterItemsForSector(rawCaisse, currentSectorSlug)

      const unifiedExp: any[] = []
      const seenExpIds = new Set<string>()
      rawExp.forEach((e: any) => {
        if (!matchesScopedSite(e, scopedSiteId) || isCancelledStatus(e.status || e.statut)) return
        seenExpIds.add(String(e.id))
        unifiedExp.push({
          ...e,
          amount: Number(e.amount) || 0,
          date_depense: e.expense_date || e.date_depense,
        })
      })
      scopedCaisse.forEach((m: any) => {
        if (m.source_id && seenExpIds.has(String(m.source_id))) return
        if (seenExpIds.has(String(m.id))) return
        if (!isTrueOperatingExpense({ ...m, description: m.motif })) return
        if (isCancelledStatus(m.statut)) return
        seenExpIds.add(String(m.id))
        unifiedExp.push({
          ...m,
          amount: Number(m.montant) || 0,
          date_depense: extractCotonouDate(null, m.created_at),
        })
      })
      setAllExpenses(unifiedExp)

      // 5. Factures d'avoir
      const rawAvoirs =
        avRes.status === 'fulfilled' && Array.isArray(avRes.value) ? avRes.value : []
      setAvoirsList(rawAvoirs)

      // 6. Recouvrements créances clients
      const rawDebtPays =
        debtRes.status === 'fulfilled' && debtRes.value?.data ? debtRes.value.data : []
      const cleanSlug = currentSectorSlug.toLowerCase().trim().replace(/^sec-/, '')
      const isolatedReps = rawDebtPays.filter((d: any) => {
        const dSector = (d.sector_code || '').toLowerCase().trim().replace(/^sec-/, '')
        return !cleanSlug || (dSector ? dSector === cleanSlug : cleanSlug === 'boutique')
      })
      setAllRepayments(isolatedReps)

      // 7. Données sectorielles spécialisées
      if (canonicalSlug === 'poissonnerie') {
        const poRes = extraRes[0]
        const avarieRes = extraRes[1]
        setAllPurchases(
          poRes?.status === 'fulfilled' && Array.isArray(poRes.value?.data)
            ? poRes.value.data
            : []
        )
        setPoissonnerieAvaries(
          avarieRes?.status === 'fulfilled' && Array.isArray(avarieRes.value?.data)
            ? avarieRes.value.data
            : []
        )
      } else if (canonicalSlug === 'brasserie') {
        const embRes = extraRes[0]
        const mvtRes = extraRes[1]
        const consRes = extraRes[2]
        setBrasserieEmballages(
          embRes?.status === 'fulfilled' && Array.isArray(embRes.value?.data)
            ? embRes.value.data
            : []
        )
        setBrasserieMouvements(
          mvtRes?.status === 'fulfilled' && Array.isArray(mvtRes.value?.data)
            ? mvtRes.value.data
            : []
        )
        setBrasserieConsignations(
          consRes?.status === 'fulfilled' && Array.isArray(consRes.value?.data)
            ? consRes.value.data
            : []
        )
      }
    } catch (err) {
      console.error('Erreur chargement Dashboard :', err)
      setAllSales([])
      setAllExpenses([])
      setAllProducts([])
      setAllRepayments([])
    } finally {
      setLoading(false)
    }
  }, [companyId, currentSectorSlug, canonicalSlug, scopedSiteId, supabaseTenant])

  useEffect(() => {
    loadDashboardData()
  }, [loadDashboardData])

  // ─── Métriques Cotonou (Aujourd'hui + Période sélectionnée + Période précédente) ───
  const todayStr = getCotonouTodayStr()
  const currentYearMonth = todayStr.slice(0, 7)

  const validSales = useMemo(() => allSales.filter(isValidSaleForMetrics), [allSales])

  const salesToday = useMemo(
    () => validSales.filter((s) => getSaleCotonouDate(s) === todayStr),
    [validSales, todayStr]
  )

  const salesInPeriod = useMemo(
    () =>
      validSales.filter((s) => {
        const d = getSaleCotonouDate(s)
        return d >= bounds.startStr && d <= bounds.endStr
      }),
    [validSales, bounds.startStr, bounds.endStr]
  )

  const salesInPrevPeriod = useMemo(
    () =>
      validSales.filter((s) => {
        const d = getSaleCotonouDate(s)
        return d >= bounds.prevStartStr && d <= bounds.prevEndStr
      }),
    [validSales, bounds.prevStartStr, bounds.prevEndStr]
  )

  const expensesInPeriod = useMemo(
    () =>
      allExpenses.filter((e) => {
        const d = getExpenseCotonouDate(e)
        return d >= bounds.startStr && d <= bounds.endStr
      }),
    [allExpenses, bounds.startStr, bounds.endStr]
  )

  const repaymentsToday = useMemo(
    () =>
      allRepayments.filter(
        (r) => extractCotonouDate(r.payment_date, r.created_at) === todayStr
      ),
    [allRepayments, todayStr]
  )

  const repaymentsInPeriod = useMemo(
    () =>
      allRepayments.filter((r) => {
        const d = extractCotonouDate(r.payment_date, r.created_at)
        return d >= bounds.startStr && d <= bounds.endStr
      }),
    [allRepayments, bounds.startStr, bounds.endStr]
  )

  // Synthèse Factures d'Avoir (Cotonou)
  const avoirsMetrics = useMemo(() => {
    let totalAvoirsMois = 0
    let totalRemboursementsEspeces = 0
    let totalRemboursementsMoMo = 0
    let totalCreditsClientsAvoirs = 0
    let totalAvoirsAujourdhui = 0
    let totalAvoirsPeriod = 0
    let totalAvoirsPrevPeriod = 0

    avoirsList.forEach((a) => {
      if (a.statut === 'annule') return
      const aDate = extractCotonouDate(a.date_avoir, (a as any).created_at)
      const aMonth = aDate.slice(0, 7)
      const mnt = Number(a.montant_total_avoir) || 0

      if (aMonth === currentYearMonth) {
        totalAvoirsMois += mnt
        if (a.remboursement_effectue) {
          if (a.mode_remboursement === 'especes') totalRemboursementsEspeces += mnt
          else if (a.mode_remboursement === 'momo') totalRemboursementsMoMo += mnt
        }
        if (a.mode_remboursement === 'credit_client') totalCreditsClientsAvoirs += mnt
      }
      if (aDate === todayStr) totalAvoirsAujourdhui += mnt
      if (aDate >= bounds.startStr && aDate <= bounds.endStr) totalAvoirsPeriod += mnt
      if (aDate >= bounds.prevStartStr && aDate <= bounds.prevEndStr) totalAvoirsPrevPeriod += mnt
    })

    return {
      totalAvoirsMois,
      totalRemboursementsEspeces,
      totalRemboursementsMoMo,
      totalCreditsClientsAvoirs,
      totalAvoirsAujourdhui,
      totalAvoirsPeriod,
      totalAvoirsPrevPeriod,
    }
  }, [avoirsList, currentYearMonth, todayStr, bounds])

  // CA du Jour & CA de la période + % évolution
  const caDuJour = useMemo(() => {
    const brut = salesToday.reduce((s, x) => s + x.total_amount, 0)
    return Math.max(0, brut - avoirsMetrics.totalAvoirsAujourdhui)
  }, [salesToday, avoirsMetrics.totalAvoirsAujourdhui])

  const caPeriod = useMemo(() => {
    const brut = salesInPeriod.reduce((s, x) => s + x.total_amount, 0)
    return Math.max(0, brut - avoirsMetrics.totalAvoirsPeriod)
  }, [salesInPeriod, avoirsMetrics.totalAvoirsPeriod])

  const caPrevPeriod = useMemo(() => {
    const brut = salesInPrevPeriod.reduce((s, x) => s + x.total_amount, 0)
    return Math.max(0, brut - avoirsMetrics.totalAvoirsPrevPeriod)
  }, [salesInPrevPeriod, avoirsMetrics.totalAvoirsPrevPeriod])

  const caEvolution = useMemo(
    () => calcPercentEvolution(caPeriod, caPrevPeriod),
    [caPeriod, caPrevPeriod]
  )

  // Encaissements (Espèces, MoMo, Crédits) sur le jour et sur la période
  const { especesDuJour, momoDuJour } = useMemo(() => {
    let cash = 0
    let momo = 0
    salesToday.forEach((s) => {
      const b = extractSaleCashBreakdown(s)
      cash += b.cash
      momo += b.momo
    })
    repaymentsToday.forEach((r) => {
      const m = String(r.payment_method || '').toLowerCase()
      const amt = Number(r.amount) || 0
      if (isCashMethodDash(m)) cash += amt
      else if (isMomoMethodDash(m)) momo += amt
    })
    return { especesDuJour: cash, momoDuJour: momo }
  }, [salesToday, repaymentsToday])

  const { encaissementsPeriod, especesPeriod, momoPeriod } = useMemo(() => {
    let cash = 0
    let momo = 0
    salesInPeriod.forEach((s) => {
      const b = extractSaleCashBreakdown(s)
      cash += b.cash
      momo += b.momo
    })
    repaymentsInPeriod.forEach((r) => {
      const m = String(r.payment_method || '').toLowerCase()
      const amt = Number(r.amount) || 0
      if (isCashMethodDash(m)) cash += amt
      else if (isMomoMethodDash(m)) momo += amt
    })
    return {
      especesPeriod: cash,
      momoPeriod: momo,
      encaissementsPeriod: cash + momo,
    }
  }, [salesInPeriod, repaymentsInPeriod])

  const totalDepensesPeriod = useMemo(
    () => expensesInPeriod.reduce((s, e) => s + (Number(e.amount) || 0), 0),
    [expensesInPeriod]
  )

  // Stock & Analyse Produits
  const stockValuation = useMemo(() => calculateStockValuation(allProducts), [allProducts])
  const productAnalysis = useMemo(
    () => buildProductAnalysis(allProducts, salesInPeriod),
    [allProducts, salesInPeriod]
  )

  // Courbe d'évolution du CA
  const revenueSeries = useMemo(
    () =>
      buildDailyRevenueSeries(
        salesInPeriod,
        bounds,
        getSaleCotonouDate,
        (s) => s.total_amount,
        (s) => s.created_at
      ),
    [salesInPeriod, bounds]
  )

  // Histogramme Recettes vs Dépenses (recettes encaissées = ventes encaissées + remboursements créances)
  const receiptItems = useMemo(() => {
    const list: Array<{ date: string; amount: number }> = []
    salesInPeriod.forEach((s) => {
      const b = extractSaleCashBreakdown(s)
      const enc = b.cash + b.momo
      if (enc > 0) list.push({ date: getSaleCotonouDate(s), amount: enc })
    })
    repaymentsInPeriod.forEach((r) => {
      const amt = Number(r.amount) || 0
      if (amt > 0) list.push({ date: extractCotonouDate(r.payment_date, r.created_at), amount: amt })
    })
    return list
  }, [salesInPeriod, repaymentsInPeriod])

  const receiptsVsExpensesSeries = useMemo(
    () =>
      buildReceiptsVsExpensesSeries(
        receiptItems,
        expensesInPeriod,
        bounds,
        (r) => r.date,
        (r) => r.amount,
        getExpenseCotonouDate,
        (e) => Number(e.amount) || 0
      ),
    [receiptItems, expensesInPeriod, bounds]
  )

  // ─── Agrégats Spécifiques Secteur ─────────────────────────────────────────
  const poissonnerieMetrics = useMemo(() => {
    if (canonicalSlug !== 'poissonnerie') return null
    const purchasesInPeriod = allPurchases.filter((po) => {
      if (isCancelledStatus(po.status)) return false
      const d = extractCotonouDate(po.order_date, po.created_at)
      return d >= bounds.startStr && d <= bounds.endStr
    })
    const totalAchats = purchasesInPeriod.reduce((s, p) => s + (Number(p.total_amount) || 0), 0)

    const avariesInPeriod = poissonnerieAvaries.filter((av) => {
      const d = extractCotonouDate(av.date_constat, av.created_at)
      return d >= bounds.startStr && d <= bounds.endStr
    })
    const pertesValeur = avariesInPeriod.reduce((s, a) => s + (Number(a.valeur_estimee) || 0), 0)
    const pertesKg = avariesInPeriod.reduce((s, a) => s + (Number(a.quantite_kg) || 0), 0)

    let qtyVendue = 0
    salesInPeriod.forEach((s) => {
      extractSaleLineItems(s).forEach((l) => {
        qtyVendue += l.qty
      })
    })

    return {
      totalAchats,
      pertesValeur,
      pertesKg,
      qtyVendue: Math.round(qtyVendue * 100) / 100,
      nbAvaries: avariesInPeriod.length,
    }
  }, [canonicalSlug, allPurchases, poissonnerieAvaries, salesInPeriod, bounds])

  const brasserieMetrics = useMemo(() => {
    if (canonicalSlug !== 'brasserie') return null
    const mvtPeriod = brasserieMouvements.filter((m) => {
      const d = extractCotonouDate(null, m.created_at)
      return d >= bounds.startStr && d <= bounds.endStr
    })
    let sorties = 0
    let retours = 0
    mvtPeriod.forEach((m) => {
      const t = String(m.type_mouvement || '').toUpperCase()
      const q = Number(m.quantite) || 0
      if (t.includes('SORTIE')) sorties += q
      else if (t.includes('RETOUR')) retours += q
    })
    const stockCasiersTotal = brasserieEmballages.reduce(
      (s, e) => s + (Number(e.stock_depot) || 0),
      0
    )
    const soldeDuClients = brasserieConsignations.reduce(
      (s, c) => s + (Number(c.solde_du) || 0),
      0
    )
    const embRank = brasserieEmballages.slice(0, 6).map((e) => ({
      label: e.designation || e.code || 'Casier',
      sublabel: `Consigne : ${fmt(Number(e.valeur_consignation) || 0)}`,
      value: Number(e.stock_depot) || 0,
      formattedValue: `${(Number(e.stock_depot) || 0).toLocaleString('fr-FR')} casier(s)`,
      color: '#d97706',
    }))
    return { sorties, retours, stockCasiersTotal, soldeDuClients, embRank }
  }, [canonicalSlug, brasserieMouvements, brasserieEmballages, brasserieConsignations, bounds])

  const todayDateStr = new Date().toLocaleDateString('fr-BJ', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })

  return (
    <div className="space-y-6 animate-fadeIn pb-10">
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
            Pilotage analytique et opérations réelles pour l'établissement{' '}
            <strong className="text-slate-700">{company?.name || 'Entreprise'}</strong>
          </p>
        </div>

        <div className="flex items-center gap-2 no-drag" style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}>
          <button
            onClick={loadDashboardData}
            disabled={loading}
            className="p-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer"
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

      {/* ── Filtre de Période Accessible ──────────────────────────────────────── */}
      <SectorPeriodFilterBar
        preset={periodPreset}
        onPresetChange={setPeriodPreset}
        customStart={customStart}
        customEnd={customEnd}
        onCustomStartChange={setCustomStart}
        onCustomEndChange={setCustomEnd}
        bounds={bounds}
      />

      {/* ── Grille Principale de 4 Cartes KPI Harmonisées (Zéro marge) ───────── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* KPI 1 : Chiffre d'affaires & Évolution */}
        <div className="bg-white rounded-3xl border border-slate-200 p-5 shadow-sm flex flex-col justify-between space-y-2">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-[11px] font-bold uppercase tracking-wider">
              {periodPreset === 'today' ? 'CA du Jour' : "Chiffre d'Affaires"}
            </span>
            <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
              <TrendingUp className="w-4 h-4" />
            </div>
          </div>
          <div>
            <p className="text-2xl font-black text-slate-900 font-mono">
              {fmt(periodPreset === 'today' ? caDuJour : caPeriod)}
            </p>
            <div className="mt-1.5 flex items-center justify-between gap-2">
              <EvolutionPill evolution={caEvolution} comparisonLabel={bounds.comparisonLabel} />
            </div>
          </div>
          <div className="text-[11px] text-slate-500 flex items-center justify-between border-t border-slate-100 pt-2">
            <span>{salesInPeriod.length} vente(s) sur la période</span>
            <span className="font-mono font-semibold text-slate-700">
              Jour : {fmt(caDuJour)}
            </span>
          </div>
        </div>

        {/* KPI 2 : Encaissements (Espèces & Mobile Money) */}
        <div className="bg-white rounded-3xl border border-slate-200 p-5 shadow-sm flex flex-col justify-between space-y-2">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-[11px] font-bold uppercase tracking-wider">
              {periodPreset === 'today' ? 'Espèces du Jour' : 'Encaissements Période'}
            </span>
            <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <Wallet className="w-4 h-4" />
            </div>
          </div>
          <div>
            <p className="text-2xl font-black text-emerald-700 font-mono">
              {fmt(periodPreset === 'today' ? especesDuJour : encaissementsPeriod)}
            </p>
            <p className="text-[11px] text-slate-500 mt-1">
              Espèces : <strong className="text-slate-700">{fmt(periodPreset === 'today' ? especesDuJour : especesPeriod)}</strong> • MoMo : <strong className="text-slate-700">{fmt(periodPreset === 'today' ? momoDuJour : momoPeriod)}</strong>
            </p>
          </div>
          <div className="text-[11px] text-slate-500 flex items-center justify-between border-t border-slate-100 pt-2">
            <span>Espèces du jour :</span>
            <span className="font-mono font-bold text-emerald-700">{fmt(especesDuJour)}</span>
          </div>
        </div>

        {/* KPI 3 : Créances Clients & Dépenses */}
        <div className="bg-white rounded-3xl border border-slate-200 p-5 shadow-sm flex flex-col justify-between space-y-2">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-[11px] font-bold uppercase tracking-wider">Créances Clients</span>
            <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
              <CreditCard className="w-4 h-4" />
            </div>
          </div>
          <div>
            <p className="text-2xl font-black text-amber-700 font-mono">{fmt(totalCustomersDebt)}</p>
            <p className="text-[11px] text-slate-500 mt-1">
              Soldes exigibles clients du secteur
            </p>
          </div>
          <div className="text-[11px] text-slate-500 flex items-center justify-between border-t border-slate-100 pt-2">
            <span>Dépenses ({bounds.label}) :</span>
            <span className="font-mono font-bold text-rose-600">{fmt(totalDepensesPeriod)}</span>
          </div>
        </div>

        {/* KPI 4 : Produits Actifs, Valeur Stock & Ruptures */}
        <div className="bg-white rounded-3xl border border-slate-200 p-5 shadow-sm flex flex-col justify-between space-y-2">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-[11px] font-bold uppercase tracking-wider">Produits Actifs</span>
            <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <Package className="w-4 h-4" />
            </div>
          </div>
          <div>
            <div className="flex items-baseline gap-2">
              <p className="text-2xl font-black text-slate-900 font-mono">
                {allProducts.length}
              </p>
              <span className="text-xs font-bold text-rose-600">
                • {productAnalysis.outOfStock.length} rupture(s)
              </span>
            </div>
            <p className="text-[11px] text-slate-500 mt-1">
              Catalogue disponible & alertes stock
            </p>
          </div>
          <div className="text-[11px] text-slate-500 flex items-center justify-between border-t border-slate-100 pt-2">
            <span>Valeur stock disponible :</span>
            <span className="font-mono text-indigo-700 font-bold">
              {fmt(stockValuation.totalStockValAchat)}
            </span>
          </div>
        </div>
      </div>

      {/* ── Graphiques Permanents Principaux (A. Courbe CA + B. Donut Catégories) ── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7">
          <RevenueEvolutionChart
            title={`Évolution du Chiffre d'Affaires — ${sectorDisplayName}`}
            subtitle={`Période : ${bounds.label} • Montants réels nets d'avoirs`}
            series={revenueSeries}
            totalAmount={caPeriod}
            evolution={caEvolution}
            comparisonLabel={bounds.comparisonLabel}
            accentColor="#2563eb"
          />
        </div>

        <div className="lg:col-span-5">
          <CategoryDonutChart
            title={
              canonicalSlug === 'supermarche'
                ? 'Ventes par Rayon / Catégorie'
                : 'Répartition des Ventes par Catégorie'
            }
            subtitle="Part en % et montant par famille de produits"
            slices={productAnalysis.categorySlices}
          />
        </div>
      </div>

      {/* ── Graphique C. Recettes vs Dépenses + Panneau Spécifique Secteur ──────── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className={canonicalSlug === 'quincaillerie' || canonicalSlug === 'poissonnerie' || canonicalSlug === 'brasserie' ? 'lg:col-span-7' : 'lg:col-span-12'}>
          <ReceiptsExpensesHistogram
            title="Analyse des Recettes et Dépenses"
            subtitle={`Encaissements réels vs charges décaissées (${bounds.label})`}
            buckets={receiptsVsExpensesSeries}
            totalRecettes={encaissementsPeriod}
            totalDepenses={totalDepensesPeriod}
          />
        </div>

        {/* Personnalisation Quincaillerie : Stock Magasin vs Stock Vente */}
        {canonicalSlug === 'quincaillerie' && (
          <div className="lg:col-span-5 bg-white rounded-3xl border border-slate-200 p-5 sm:p-6 shadow-sm space-y-4">
            <div>
              <h3 className="font-black text-sm sm:text-base text-slate-900 flex items-center gap-2">
                <Warehouse className="w-4 h-4 text-amber-600" />
                Double Stock Quincaillerie (Magasin vs Vente)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Répartition entre réserve UCD (Magasin) et rayon POS (Vente)
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="p-4 rounded-2xl bg-indigo-50/70 border border-indigo-200">
                <span className="text-[11px] font-bold text-indigo-800 uppercase block">Stock Magasin</span>
                <p className="text-xl font-black text-indigo-900 font-mono mt-1">
                  {productAnalysis.stockLocationSummary.magasinQty.toLocaleString('fr-FR')} u.
                </p>
                <p className="text-[11px] text-indigo-700 font-mono mt-1">
                  {fmt(productAnalysis.stockLocationSummary.magasinVal)}
                </p>
              </div>
              <div className="p-4 rounded-2xl bg-emerald-50/70 border border-emerald-200">
                <span className="text-[11px] font-bold text-emerald-800 uppercase block">Stock Vente (POS)</span>
                <p className="text-xl font-black text-emerald-900 font-mono mt-1">
                  {productAnalysis.stockLocationSummary.venteQty.toLocaleString('fr-FR')} u.
                </p>
                <p className="text-[11px] text-emerald-700 font-mono mt-1">
                  {fmt(productAnalysis.stockLocationSummary.venteVal)}
                </p>
              </div>
            </div>
            <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 flex items-center justify-between text-xs">
              <span className="font-bold text-rose-900 flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-rose-600" />
                Articles en rupture totale
              </span>
              <span className="font-black text-rose-700 font-mono">
                {productAnalysis.outOfStock.length} article(s)
              </span>
            </div>
          </div>
        )}

        {/* Personnalisation Poissonnerie : Achats, Ventes, Quantités, Pertes */}
        {canonicalSlug === 'poissonnerie' && poissonnerieMetrics && (
          <div className="lg:col-span-5 bg-white rounded-3xl border border-slate-200 p-5 sm:p-6 shadow-sm space-y-4">
            <div>
              <h3 className="font-black text-sm sm:text-base text-slate-900 flex items-center gap-2">
                <Snowflake className="w-4 h-4 text-cyan-600" />
                Suivi Frais, Achats & Avaries ({bounds.label})
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Volume vendu, approvisionnements et pertes frigorifiques constatées
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-3.5 rounded-2xl bg-cyan-50/70 border border-cyan-200">
                <span className="text-[10px] font-bold text-cyan-800 uppercase block">Achats Enregistrés</span>
                <p className="text-lg font-black text-cyan-950 font-mono mt-1">
                  {fmt(poissonnerieMetrics.totalAchats)}
                </p>
              </div>
              <div className="p-3.5 rounded-2xl bg-emerald-50/70 border border-emerald-200">
                <span className="text-[10px] font-bold text-emerald-800 uppercase block">Quantités Vendues</span>
                <p className="text-lg font-black text-emerald-950 font-mono mt-1">
                  {poissonnerieMetrics.qtyVendue.toLocaleString('fr-FR')} kg / u.
                </p>
              </div>
              <div className="p-3.5 rounded-2xl bg-rose-50/70 border border-rose-200 col-span-2 flex items-center justify-between">
                <div>
                  <span className="text-[10px] font-bold text-rose-800 uppercase block">
                    Pertes & Avaries Frigorifiques ({poissonnerieMetrics.nbAvaries})
                  </span>
                  <p className="text-base font-black text-rose-700 font-mono mt-0.5">
                    {fmt(poissonnerieMetrics.pertesValeur)}
                  </p>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-rose-100 text-rose-800 font-bold">
                  {poissonnerieMetrics.pertesKg.toLocaleString('fr-FR')} kg perdus
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Personnalisation Brasserie / Dépôt SOBEBRA : Casiers & Consignations */}
        {canonicalSlug === 'brasserie' && brasserieMetrics && (
          <div className="lg:col-span-5">
            <HorizontalRankBarChart
              title="Mouvements & Stock de Casiers (Dépôt SOBEBRA)"
              subtitle={`Sorties période : ${brasserieMetrics.sorties} • Retours : ${brasserieMetrics.retours} • Solde clients : ${brasserieMetrics.soldeDuClients}`}
              items={brasserieMetrics.embRank}
              emptyLabel="Aucun type d'emballage enregistré."
              icon={<Beer className="w-4 h-4 text-amber-600" />}
            />
          </div>
        )}
      </div>

      {/* ── D. Analyse Complète des Produits (Top 10, Ruptures, Faible Rotation) ── */}
      <ProductAnalysisPanel
        top10={productAnalysis.top10}
        outOfStock={productAnalysis.outOfStock}
        lowRotation={productAnalysis.lowRotation}
      />

      {/* ── Synthèse Factures d'Avoir & Régularisations ──────────────────────── */}
      <div className="bg-gradient-to-r from-rose-900/90 via-slate-900 to-amber-950 text-white rounded-3xl p-5 border border-rose-800/40 shadow-sm space-y-3">
        <div className="flex items-center justify-between border-b border-white/10 pb-2">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-pulse" />
            <h3 className="text-xs font-bold uppercase tracking-wider text-rose-300 flex items-center gap-1.5">
              <Receipt className="w-3.5 h-3.5" />
              Synthèse Factures d'Avoir & Régularisations
            </h3>
          </div>
          <span className="text-[11px] text-slate-400">Ce mois • Filtré {sectorDisplayName}</span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div className="bg-white/5 border border-white/10 p-3 rounded-2xl">
            <span className="text-[10px] text-slate-300 uppercase block font-semibold">Total Avoirs Mois</span>
            <span className="text-base font-black font-mono text-rose-300 mt-0.5 block">
              {fmt(avoirsMetrics.totalAvoirsMois)}
            </span>
          </div>
          <div className="bg-white/5 border border-white/10 p-3 rounded-2xl">
            <span className="text-[10px] text-slate-300 uppercase block font-semibold">Remb. Espèces</span>
            <span className="text-base font-black font-mono text-white mt-0.5 block">
              {fmt(avoirsMetrics.totalRemboursementsEspeces)}
            </span>
          </div>
          <div className="bg-white/5 border border-white/10 p-3 rounded-2xl">
            <span className="text-[10px] text-slate-300 uppercase block font-semibold">Remb. Mobile Money</span>
            <span className="text-base font-black font-mono text-amber-300 mt-0.5 block">
              {fmt(avoirsMetrics.totalRemboursementsMoMo)}
            </span>
          </div>
          <div className="bg-white/5 border border-white/10 p-3 rounded-2xl">
            <span className="text-[10px] text-slate-300 uppercase block font-semibold">Crédits Clients</span>
            <span className="text-base font-black font-mono text-emerald-300 mt-0.5 block">
              {fmt(avoirsMetrics.totalCreditsClientsAvoirs)}
            </span>
          </div>
        </div>
      </div>

      {/* ── Tableau des Transactions Réelles ─────────────────────────────────── */}
      <div className="bg-white rounded-3xl border border-slate-200 overflow-hidden shadow-sm">
        <div className="p-5 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Clock className="w-5 h-5 text-slate-500" />
            <h3 className="text-sm font-bold text-slate-800">
              Transactions Réelles de la Journée ({salesToday.length}) • Période : {salesInPeriod.length}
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
        ) : salesInPeriod.length === 0 ? (
          <div className="p-12 text-center text-slate-400 space-y-2">
            <p className="text-sm font-bold text-slate-600">
              Aucune vente enregistrée sur la période sélectionnée pour ce secteur
            </p>
            <p className="text-xs max-w-sm mx-auto text-slate-400">
              Toutes les nouvelles ventes enregistrées depuis le Point de Vente (POS) apparaîtront immédiatement ici avec leurs encaissements et graphiques en direct.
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
                  <th className="p-4">Date & Heure</th>
                  <th className="p-4">Client</th>
                  <th className="p-4 text-center">Mode de Paiement</th>
                  <th className="p-4 text-right">Montant TTC</th>
                  <th className="p-4 text-center">Statut</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {salesInPeriod.slice(0, 25).map((sale) => (
                  <tr key={sale.id} className="hover:bg-slate-50/80 transition">
                    <td className="p-4 font-mono font-bold text-slate-800">{sale.order_number}</td>
                    <td className="p-4 text-slate-500">
                      {getSaleCotonouDate(sale)}{' '}
                      {new Date(sale.created_at).toLocaleTimeString('fr-BJ', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </td>
                    <td className="p-4 font-bold text-slate-700">
                      {sale.customer_name || 'Client Comptoir'}
                    </td>
                    <td className="p-4 text-center">
                      <span
                        className={`px-2.5 py-1 rounded-full text-[10px] font-bold ${
                          sale.payment_method === 'cash'
                            ? 'bg-emerald-100 text-emerald-800'
                            : sale.payment_method === 'momo'
                            ? 'bg-amber-100 text-amber-800'
                            : sale.payment_method === 'credit'
                            ? 'bg-rose-100 text-rose-800'
                            : 'bg-indigo-100 text-indigo-800'
                        }`}
                      >
                        {sale.payment_method === 'cash'
                          ? 'Espèces'
                          : sale.payment_method === 'momo'
                          ? 'Mobile Money'
                          : sale.payment_method === 'credit'
                          ? 'Crédit'
                          : sale.payment_method}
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
