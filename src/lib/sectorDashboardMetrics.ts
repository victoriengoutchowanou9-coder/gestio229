// =============================================================================
// GESTIO 229 SaaS — Moteur d'Agrégation & Périodes pour Tableaux de Bord Sectoriels
// =============================================================================
// RÈGLES STRICTES :
// 1. Fuseau horaire : Africa/Porto-Novo (UTC+1 Bénin)
// 2. Zéro donnée fictive, zéro marge affichée (aucun calcul de marge ici)
// 3. Respect des jours/périodes sans vente (valeur 0, aucune distorsion)
// 4. Comptage sans doublons sur les commandes et lignes de vente
// =============================================================================

import { extractCotonouDate } from './stats'
import { getProductValuationDetails } from './stockCalcul'

export type SectorPeriodPreset =
  | 'today'
  | '7d'
  | '30d'
  | 'month'
  | 'prev_month'
  | 'year'
  | 'custom'

export interface PeriodBounds {
  preset: SectorPeriodPreset
  startStr: string // YYYY-MM-DD
  endStr: string // YYYY-MM-DD
  prevStartStr: string // YYYY-MM-DD
  prevEndStr: string // YYYY-MM-DD
  label: string
  comparisonLabel: string
  dayCount: number
  datesInRange: string[]
}

export interface DailyPoint {
  key: string
  date: string
  label: string
  amount: number
  count: number
}

export interface CategorySlice {
  name: string
  amount: number
  percent: number
  count: number
  color: string
}

export interface HistogramBucket {
  label: string
  recettes: number
  depenses: number
}

export interface ProductPerformanceItem {
  id: string
  name: string
  category: string
  qtySold: number
  revenue: number
  sharePct: number
  stockTotal: number
  stockMagasin: number
  stockVente: number
  stockValue: number
}

export interface EvolutionResult {
  pct: number | null
  direction: 'up' | 'down' | 'flat'
  label: string
}

export const SECTOR_PERIOD_OPTIONS: Array<{ id: SectorPeriodPreset; label: string }> = [
  { id: 'today', label: "Aujourd'hui" },
  { id: '7d', label: '7 derniers jours' },
  { id: '30d', label: '30 derniers jours' },
  { id: 'month', label: 'Ce mois' },
  { id: 'prev_month', label: 'Mois précédent' },
  { id: 'year', label: 'Cette année' },
  { id: 'custom', label: 'Période personnalisée' },
]

export const CHART_PALETTE = [
  '#2563eb', // blue-600
  '#10b981', // emerald-500
  '#f59e0b', // amber-500
  '#8b5cf6', // violet-500
  '#ec4899', // pink-500
  '#06b6d4', // cyan-500
  '#64748b', // slate-500
]

/**
 * Retourne YYYY-MM-DD en heure locale Cotonou (UTC+1)
 */
export function getCotonouTodayStr(baseDate?: Date | string): string {
  const d = baseDate ? new Date(baseDate) : new Date()
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Africa/Porto-Novo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(d)
  } catch {
    return d.toISOString().slice(0, 10)
  }
}

/**
 * Ajoute N jours à une date YYYY-MM-DD (arithmétique UTC pure, sans dérive DST)
 */
export function addDaysYYYYMMDD(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split('-').map((n) => parseInt(n, 10))
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays))
  return dt.toISOString().slice(0, 10)
}

/**
 * Liste exhaustive des jours YYYY-MM-DD entre startStr et endStr inclus
 */
export function enumerateDates(startStr: string, endStr: string): string[] {
  if (!startStr || !endStr || startStr > endStr) return []
  const res: string[] = []
  let cur = startStr
  let guard = 0
  while (cur <= endStr && guard < 400) {
    res.push(cur)
    cur = addDaysYYYYMMDD(cur, 1)
    guard++
  }
  return res
}

/**
 * Formate une date YYYY-MM-DD en libellé court lisible (ex: 14/05 ou 14 mai)
 */
export function formatShortDateFR(dateStr: string): string {
  if (!dateStr || dateStr.length < 10) return dateStr
  const [, m, d] = dateStr.split('-')
  return `${d}/${m}`
}

/**
 * Calcule les bornes exactes (Cotonou UTC+1) de la période sélectionnée + période précédente équivalente
 */
export function computePeriodBounds(
  preset: SectorPeriodPreset,
  customStart?: string,
  customEnd?: string,
  baseDate?: Date | string
): PeriodBounds {
  const todayStr = getCotonouTodayStr(baseDate)
  const [yStr, mStr] = todayStr.split('-')
  const year = parseInt(yStr, 10)
  const month = parseInt(mStr, 10)

  let startStr = todayStr
  let endStr = todayStr
  let prevStartStr = addDaysYYYYMMDD(todayStr, -1)
  let prevEndStr = addDaysYYYYMMDD(todayStr, -1)
  let label = "Aujourd'hui"
  let comparisonLabel = 'vs hier'

  if (preset === 'today') {
    startStr = todayStr
    endStr = todayStr
    prevStartStr = addDaysYYYYMMDD(todayStr, -1)
    prevEndStr = prevStartStr
    label = "Aujourd'hui"
    comparisonLabel = 'vs hier'
  } else if (preset === '7d') {
    endStr = todayStr
    startStr = addDaysYYYYMMDD(todayStr, -6)
    prevEndStr = addDaysYYYYMMDD(startStr, -1)
    prevStartStr = addDaysYYYYMMDD(prevEndStr, -6)
    label = '7 derniers jours'
    comparisonLabel = 'vs 7j précédents'
  } else if (preset === '30d') {
    endStr = todayStr
    startStr = addDaysYYYYMMDD(todayStr, -29)
    prevEndStr = addDaysYYYYMMDD(startStr, -1)
    prevStartStr = addDaysYYYYMMDD(prevEndStr, -29)
    label = '30 derniers jours'
    comparisonLabel = 'vs 30j précédents'
  } else if (preset === 'month') {
    startStr = `${yStr}-${mStr}-01`
    endStr = todayStr
    const prevMonthYear = month === 1 ? year - 1 : year
    const prevMonthNum = month === 1 ? 12 : month - 1
    const pmStr = String(prevMonthNum).padStart(2, '0')
    const prevLastDay = new Date(Date.UTC(prevMonthYear, prevMonthNum, 0)).getUTCDate()
    const currentDayNum = parseInt(todayStr.slice(8, 10), 10)
    const compareEndDay = String(Math.min(currentDayNum, prevLastDay)).padStart(2, '0')
    prevStartStr = `${prevMonthYear}-${pmStr}-01`
    prevEndStr = `${prevMonthYear}-${pmStr}-${compareEndDay}`
    label = 'Ce mois'
    comparisonLabel = 'vs même période mois préc.'
  } else if (preset === 'prev_month') {
    const pmYear = month === 1 ? year - 1 : year
    const pmNum = month === 1 ? 12 : month - 1
    const pmStr = String(pmNum).padStart(2, '0')
    const pmLastDay = String(new Date(Date.UTC(pmYear, pmNum, 0)).getUTCDate()).padStart(2, '0')
    startStr = `${pmYear}-${pmStr}-01`
    endStr = `${pmYear}-${pmStr}-${pmLastDay}`

    const ppmYear = pmNum === 1 ? pmYear - 1 : pmYear
    const ppmNum = pmNum === 1 ? 12 : pmNum - 1
    const ppmStr = String(ppmNum).padStart(2, '0')
    const ppmLastDay = String(new Date(Date.UTC(ppmYear, ppmNum, 0)).getUTCDate()).padStart(2, '0')
    prevStartStr = `${ppmYear}-${ppmStr}-01`
    prevEndStr = `${ppmYear}-${ppmStr}-${ppmLastDay}`
    label = 'Mois précédent'
    comparisonLabel = 'vs mois d’avant'
  } else if (preset === 'year') {
    startStr = `${yStr}-01-01`
    endStr = todayStr
    prevStartStr = `${year - 1}-01-01`
    prevEndStr = `${year - 1}-${todayStr.slice(5, 10)}`
    label = 'Cette année'
    comparisonLabel = `vs ${year - 1} (même date)`
  } else if (preset === 'custom') {
    const s = customStart && /^\d{4}-\d{2}-\d{2}$/.test(customStart) ? customStart : todayStr
    const e = customEnd && /^\d{4}-\d{2}-\d{2}$/.test(customEnd) ? customEnd : s
    if (s <= e) {
      startStr = s
      endStr = e
    } else {
      startStr = e
      endStr = s
    }
    const span = Math.max(1, enumerateDates(startStr, endStr).length)
    prevEndStr = addDaysYYYYMMDD(startStr, -1)
    prevStartStr = addDaysYYYYMMDD(prevEndStr, -(span - 1))
    label = `Du ${formatShortDateFR(startStr)} au ${formatShortDateFR(endStr)}`
    comparisonLabel = 'vs période précédente'
  }

  const datesInRange = enumerateDates(startStr, endStr)
  return {
    preset,
    startStr,
    endStr,
    prevStartStr,
    prevEndStr,
    label,
    comparisonLabel,
    dayCount: Math.max(1, datesInRange.length),
    datesInRange,
  }
}

/**
 * Vérifie si un statut de vente/dépense est annulé
 */
export function isCancelledStatus(status?: string | null): boolean {
  const st = String(status || '').toLowerCase().trim()
  return st === 'annule' || st === 'annulée' || st === 'cancelled' || st === 'canceled' || st === 'rejete' || st === 'refuse'
}

/**
 * Calcule l'évolution en pourcentage par rapport à la période précédente
 */
export function calcPercentEvolution(current: number, previous: number): EvolutionResult {
  const cur = Number(current) || 0
  const prev = Number(previous) || 0
  if (prev <= 0 && cur <= 0) {
    return { pct: 0, direction: 'flat', label: '0,0%' }
  }
  if (prev <= 0 && cur > 0) {
    return { pct: 100, direction: 'up', label: '+100%' }
  }
  const raw = ((cur - prev) / prev) * 100
  const rounded = Math.round(raw * 10) / 10
  const direction: 'up' | 'down' | 'flat' = rounded > 0 ? 'up' : rounded < 0 ? 'down' : 'flat'
  const sign = rounded > 0 ? '+' : ''
  return {
    pct: rounded,
    direction,
    label: `${sign}${rounded.toFixed(1).replace('.', ',')}%`,
  }
}

/**
 * Construit la courbe d'évolution du chiffre d'affaires
 * - Multi-jours : exactement un point par jour (0 pour les jours sans vente)
 * - Jour unique (Aujourd'hui) : tranches horaires 06h -> 22h si timestamps disponibles, ou jour complet sans fausser le total
 */
export function buildDailyRevenueSeries<T>(
  records: T[],
  bounds: PeriodBounds,
  getDate: (item: T) => string,
  getAmount: (item: T) => number,
  getTimestamp?: (item: T) => string | undefined | null
): DailyPoint[] {
  if (bounds.dayCount === 1) {
    // Pour la journée en cours, découper par tranches de 2h (06h..22h + Hors plage si besoin)
    // afin d'afficher une courbe réelle tout en maintenant la somme exacte de la période
    const slots = [
      { key: '00-07', label: '00h-07h', minH: 0, maxH: 7 },
      { key: '08-09', label: '08h-09h', minH: 8, maxH: 9 },
      { key: '10-11', label: '10h-11h', minH: 10, maxH: 11 },
      { key: '12-13', label: '12h-13h', minH: 12, maxH: 13 },
      { key: '14-15', label: '14h-15h', minH: 14, maxH: 15 },
      { key: '16-17', label: '16h-17h', minH: 16, maxH: 17 },
      { key: '18-19', label: '18h-19h', minH: 18, maxH: 19 },
      { key: '20-23', label: '20h-23h', minH: 20, maxH: 23 },
    ]
    const buckets: DailyPoint[] = slots.map((s) => ({
      key: s.key,
      date: bounds.startStr,
      label: s.label,
      amount: 0,
      count: 0,
    }))

    for (const item of records) {
      const d = getDate(item)
      if (d !== bounds.startStr) continue
      const amt = Number(getAmount(item)) || 0
      const ts = getTimestamp?.(item)
      let hour = 12
      if (ts && ts.includes('T')) {
        try {
          const hStr = new Intl.DateTimeFormat('fr-FR', {
            timeZone: 'Africa/Porto-Novo',
            hour: '2-digit',
            hour12: false,
          }).format(new Date(ts))
          const parsedH = parseInt(hStr, 10)
          if (!Number.isNaN(parsedH)) hour = parsedH
        } catch {
          hour = 12
        }
      }
      const idx = slots.findIndex((s) => hour >= s.minH && hour <= s.maxH)
      const targetIdx = idx >= 0 ? idx : 3
      buckets[targetIdx].amount += amt
      buckets[targetIdx].count += 1
    }
    return buckets
  }

  // Multi-jours : 1 point strict par jour calendaire (0 si aucune vente)
  const map = new Map<string, { amount: number; count: number }>()
  for (const dt of bounds.datesInRange) {
    map.set(dt, { amount: 0, count: 0 })
  }
  for (const item of records) {
    const dt = getDate(item)
    if (!dt || !map.has(dt)) continue
    const entry = map.get(dt)!
    entry.amount += Number(getAmount(item)) || 0
    entry.count += 1
  }

  return bounds.datesInRange.map((dt) => {
    const entry = map.get(dt)!
    return {
      key: dt,
      date: dt,
      label: formatShortDateFR(dt),
      amount: Math.round(entry.amount * 100) / 100,
      count: entry.count,
    }
  })
}

/**
 * Construit la répartition en anneau (Donut) par catégorie/rayon
 */
export function buildCategoryDistribution<T>(
  records: T[],
  getCategory: (item: T) => string,
  getAmount: (item: T) => number,
  maxSlices = 6
): CategorySlice[] {
  const agg = new Map<string, { amount: number; count: number }>()
  let total = 0

  for (const item of records) {
    const rawCat = (getCategory(item) || '').trim()
    const cat = rawCat || 'Non classé'
    const amt = Math.max(0, Number(getAmount(item)) || 0)
    if (amt <= 0) continue
    total += amt
    const cur = agg.get(cat) || { amount: 0, count: 0 }
    cur.amount += amt
    cur.count += 1
    agg.set(cat, cur)
  }

  if (total <= 0) return []

  const sorted = Array.from(agg.entries())
    .map(([name, val]) => ({ name, amount: val.amount, count: val.count }))
    .sort((a, b) => b.amount - a.amount)

  const head = sorted.slice(0, maxSlices)
  const tail = sorted.slice(maxSlices)
  if (tail.length > 0) {
    const otherAmt = tail.reduce((s, t) => s + t.amount, 0)
    const otherCnt = tail.reduce((s, t) => s + t.count, 0)
    head.push({ name: 'Autres', amount: otherAmt, count: otherCnt })
  }

  return head.map((item, idx) => ({
    name: item.name,
    amount: Math.round(item.amount),
    count: item.count,
    percent: Math.round((item.amount / total) * 1000) / 10,
    color: CHART_PALETTE[idx % CHART_PALETTE.length],
  }))
}

/**
 * Construit l'histogramme Recettes vs Dépenses sur la période
 */
export function buildReceiptsVsExpensesSeries<R, E>(
  receipts: R[],
  expenses: E[],
  bounds: PeriodBounds,
  getReceiptDate: (r: R) => string,
  getReceiptAmount: (r: R) => number,
  getExpenseDate: (e: E) => string,
  getExpenseAmount: (e: E) => number
): HistogramBucket[] {
  const dates = bounds.datesInRange
  if (dates.length === 0) return []

  // Regroupement adaptatif lisible :
  // - 1 jour -> 1 barre globale "Aujourd'hui" ou 4 tranches horaires
  // - <= 14 jours -> par jour
  // - 15..90 jours -> par semaine
  // - > 90 jours -> par mois
  if (bounds.dayCount === 1) {
    const totRec = receipts.reduce((s, r) => s + (getReceiptDate(r) === bounds.startStr ? Number(getReceiptAmount(r)) || 0 : 0), 0)
    const totExp = expenses.reduce((s, e) => s + (getExpenseDate(e) === bounds.startStr ? Number(getExpenseAmount(e)) || 0 : 0), 0)
    return [{ label: formatShortDateFR(bounds.startStr), recettes: Math.round(totRec), depenses: Math.round(totExp) }]
  }

  if (bounds.dayCount <= 14) {
    const recMap = new Map<string, number>()
    const expMap = new Map<string, number>()
    dates.forEach((d) => {
      recMap.set(d, 0)
      expMap.set(d, 0)
    })
    receipts.forEach((r) => {
      const d = getReceiptDate(r)
      if (recMap.has(d)) recMap.set(d, (recMap.get(d) || 0) + (Number(getReceiptAmount(r)) || 0))
    })
    expenses.forEach((e) => {
      const d = getExpenseDate(e)
      if (expMap.has(d)) expMap.set(d, (expMap.get(d) || 0) + (Number(getExpenseAmount(e)) || 0))
    })
    return dates.map((d) => ({
      label: formatShortDateFR(d),
      recettes: Math.round(recMap.get(d) || 0),
      depenses: Math.round(expMap.get(d) || 0),
    }))
  }

  if (bounds.dayCount <= 90) {
    // Regrouper par blocs de 7 jours (ou semaines)
    const buckets: HistogramBucket[] = []
    for (let i = 0; i < dates.length; i += 7) {
      const slice = dates.slice(i, i + 7)
      const first = slice[0]
      const last = slice[slice.length - 1]
      const set = new Set(slice)
      let rec = 0
      let exp = 0
      receipts.forEach((r) => {
        if (set.has(getReceiptDate(r))) rec += Number(getReceiptAmount(r)) || 0
      })
      expenses.forEach((e) => {
        if (set.has(getExpenseDate(e))) exp += Number(getExpenseAmount(e)) || 0
      })
      buckets.push({
        label: first === last ? formatShortDateFR(first) : `${formatShortDateFR(first)}-${formatShortDateFR(last)}`,
        recettes: Math.round(rec),
        depenses: Math.round(exp),
      })
    }
    return buckets
  }

  // > 90 jours -> par mois (YYYY-MM)
  const monthNames = ['Jan', 'Fév', 'Mar', 'Avr', 'Mai', 'Juin', 'Juil', 'Août', 'Sep', 'Oct', 'Nov', 'Déc']
  const monthKeys: string[] = []
  const monthSet = new Set<string>()
  dates.forEach((d) => {
    const ym = d.slice(0, 7)
    if (!monthSet.has(ym)) {
      monthSet.add(ym)
      monthKeys.push(ym)
    }
  })

  return monthKeys.map((ym) => {
    const mIdx = Math.max(0, Math.min(11, parseInt(ym.slice(5, 7), 10) - 1))
    let rec = 0
    let exp = 0
    receipts.forEach((r) => {
      if (getReceiptDate(r).startsWith(ym)) rec += Number(getReceiptAmount(r)) || 0
    })
    expenses.forEach((e) => {
      if (getExpenseDate(e).startsWith(ym)) exp += Number(getExpenseAmount(e)) || 0
    })
    return {
      label: `${monthNames[mIdx]} ${ym.slice(2, 4)}`,
      recettes: Math.round(rec),
      depenses: Math.round(exp),
    }
  })
}

/**
 * Extrait les lignes de vente depuis sales_orders (items relationnels OU JSON notes.lines sans doublons)
 */
export function extractSaleLineItems(sale: any): Array<{
  productId: string
  productName: string
  category: string
  qty: number
  amount: number
}> {
  const out: Array<{ productId: string; productName: string; category: string; qty: number; amount: number }> = []

  if (Array.isArray(sale?.items) && sale.items.length > 0) {
    for (const it of sale.items) {
      const qty = Number(it.quantity ?? it.qty ?? 1) || 0
      const unitP = Number(it.unit_price ?? it.unitPrice ?? 0) || 0
      const lineTotal = Number(it.total_ttc ?? it.total_price ?? it.line_total ?? qty * unitP) || 0
      out.push({
        productId: String(it.product_id || it.productId || ''),
        productName: String(it.product_name || it.name || it.designation || 'Article'),
        category: String(it.category || it.categorie || ''),
        qty,
        amount: lineTotal,
      })
    }
    return out
  }

  if (sale?.notes && typeof sale.notes === 'string' && sale.notes.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(sale.notes)
      const lines = Array.isArray(parsed?.lines) ? parsed.lines : Array.isArray(parsed?.items) ? parsed.items : []
      for (const l of lines) {
        const qty = Number(l.qty ?? l.quantity ?? 1) || 0
        const unitP = Number(l.unitPrice ?? l.unit_price ?? l.product?.selling_price ?? 0) || 0
        const lineTotal = Number(l.total_ttc ?? l.lineTotal ?? l.total ?? qty * unitP) || 0
        out.push({
          productId: String(l.productId || l.product_id || l.product?.id || ''),
          productName: String(l.productName || l.product_name || l.name || l.product?.name || 'Article'),
          category: String(l.category || l.product?.category || l.product?.sector_meta?.categorie || ''),
          qty,
          amount: lineTotal,
        })
      }
    } catch {
      // ignore non-JSON notes
    }
  }

  return out
}

/**
 * Analyse produits complète : Top 10, Répartition par produit, Ruptures, Faible rotation
 */
export function buildProductAnalysis(products: any[], periodSales: any[]) {
  const productById = new Map<string, any>()
  const productByName = new Map<string, any>()

  for (const p of products) {
    if (p?.id) productById.set(String(p.id), p)
    if (p?.name) productByName.set(String(p.name).trim().toLowerCase(), p)
  }

  const perfMap = new Map<string, { id: string; name: string; category: string; qtySold: number; revenue: number }>()
  const categoryRevenueMap = new Map<string, { amount: number; count: number }>()
  let totalProductRevenue = 0

  for (const sale of periodSales) {
    const lines = extractSaleLineItems(sale)
    if (lines.length === 0) {
      // Vente sans détail ligne -> affecter à la catégorie générale sans inventer de produit
      const amt = Number(sale.total_amount) || 0
      if (amt > 0) {
        const prev = categoryRevenueMap.get('Ventes directes') || { amount: 0, count: 0 }
        prev.amount += amt
        prev.count += 1
        categoryRevenueMap.set('Ventes directes', prev)
      }
      continue
    }

    for (const line of lines) {
      const matched =
        (line.productId && productById.get(line.productId)) ||
        productByName.get(line.productName.trim().toLowerCase())

      const key = matched?.id ? String(matched.id) : `name:${line.productName.trim().toLowerCase()}`
      const resolvedName = matched?.name || line.productName || 'Article'
      const resolvedCat =
        (matched?.category ||
          matched?.sector_meta?.categorie ||
          matched?.sector_meta?.rayon ||
          line.category ||
          'Général').trim() || 'Général'

      const cur = perfMap.get(key) || {
        id: matched?.id || key,
        name: resolvedName,
        category: resolvedCat,
        qtySold: 0,
        revenue: 0,
      }
      cur.qtySold += line.qty
      cur.revenue += line.amount
      perfMap.set(key, cur)
      totalProductRevenue += line.amount

      const catCur = categoryRevenueMap.get(resolvedCat) || { amount: 0, count: 0 }
      catCur.amount += line.amount
      catCur.count += line.qty
      categoryRevenueMap.set(resolvedCat, catCur)
    }
  }

  const allSold = Array.from(perfMap.values()).sort((a, b) => b.revenue - a.revenue)
  const top10: ProductPerformanceItem[] = allSold.slice(0, 10).map((it) => {
    const p = productById.get(it.id)
    const val = p ? getProductValuationDetails(p) : null
    return {
      ...it,
      sharePct: totalProductRevenue > 0 ? Math.round((it.revenue / totalProductRevenue) * 1000) / 10 : 0,
      stockTotal: val ? val.stockTotalUv : 0,
      stockMagasin: val ? val.stockMagasin : 0,
      stockVente: val ? val.stockVente : 0,
      stockValue: val ? val.valorisationTotaleAchat : 0,
    }
  })

  const outOfStock: ProductPerformanceItem[] = []
  const lowRotation: ProductPerformanceItem[] = []
  let totalStockMagasinQty = 0
  let totalStockVenteQty = 0
  let totalStockMagasinVal = 0
  let totalStockVenteVal = 0

  for (const p of products) {
    if (p?.is_active === false) continue
    const val = getProductValuationDetails(p)
    totalStockMagasinQty += val.stockMagasin
    totalStockVenteQty += val.stockVente
    totalStockMagasinVal += val.valeurStockMagasinAchat
    totalStockVenteVal += val.valeurStockVenteAchat

    const soldEntry = perfMap.get(String(p.id))
    const qtySold = soldEntry ? soldEntry.qtySold : 0
    const revenue = soldEntry ? soldEntry.revenue : 0
    const cat = String(p.category || p.sector_meta?.categorie || p.sector_meta?.rayon || 'Général')

    const item: ProductPerformanceItem = {
      id: String(p.id),
      name: String(p.name || 'Article'),
      category: cat,
      qtySold,
      revenue,
      sharePct: totalProductRevenue > 0 ? Math.round((revenue / totalProductRevenue) * 1000) / 10 : 0,
      stockTotal: val.stockTotalUv,
      stockMagasin: val.stockMagasin,
      stockVente: val.stockVente,
      stockValue: val.valorisationTotaleAchat,
    }

    if (val.stockTotalUv <= 0) {
      outOfStock.push(item)
    } else if (qtySold <= 1) {
      lowRotation.push(item)
    }
  }

  lowRotation.sort((a, b) => a.qtySold - b.qtySold || b.stockValue - a.stockValue)

  // Répartition catégories pour graphique en anneau
  const catTotal = Array.from(categoryRevenueMap.values()).reduce((s, v) => s + v.amount, 0)
  const rawCats = Array.from(categoryRevenueMap.entries())
    .map(([name, val]) => ({ name, amount: val.amount, count: val.count }))
    .sort((a, b) => b.amount - a.amount)

  const catHead = rawCats.slice(0, 6)
  const catTail = rawCats.slice(6)
  if (catTail.length > 0) {
    catHead.push({
      name: 'Autres',
      amount: catTail.reduce((s, c) => s + c.amount, 0),
      count: catTail.reduce((s, c) => s + c.count, 0),
    })
  }
  const categorySlices: CategorySlice[] =
    catTotal > 0
      ? catHead.map((c, idx) => ({
          name: c.name,
          amount: Math.round(c.amount),
          count: Math.round(c.count),
          percent: Math.round((c.amount / catTotal) * 1000) / 10,
          color: CHART_PALETTE[idx % CHART_PALETTE.length],
        }))
      : []

  return {
    top10,
    outOfStock,
    lowRotation: lowRotation.slice(0, 12),
    categorySlices,
    totalProductRevenue: Math.round(totalProductRevenue),
    stockLocationSummary: {
      magasinQty: Math.round(totalStockMagasinQty * 100) / 100,
      venteQty: Math.round(totalStockVenteQty * 100) / 100,
      magasinVal: Math.round(totalStockMagasinVal),
      venteVal: Math.round(totalStockVenteVal),
    },
  }
}

/**
 * Helper date pour une vente (priorité à date_vente / order_date puis created_at)
 */
export function getSaleCotonouDate(sale: any): string {
  return extractCotonouDate(sale?.date_vente || sale?.order_date, sale?.created_at)
}

/**
 * Helper date pour une dépense (priorité à date_depense / expense_date puis created_at)
 */
export function getExpenseCotonouDate(exp: any): string {
  return extractCotonouDate(exp?.date_depense || exp?.expense_date, exp?.created_at)
}
