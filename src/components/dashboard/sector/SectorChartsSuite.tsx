import React, { useState, useMemo } from 'react'
import {
  TrendingUp,
  TrendingDown,
  Minus,
  PieChart as PieIcon,
  BarChart3,
  Package,
  AlertTriangle,
  Clock,
  Award,
} from 'lucide-react'
import {
  DailyPoint,
  CategorySlice,
  HistogramBucket,
  ProductPerformanceItem,
  EvolutionResult,
} from '../../../lib/sectorDashboardMetrics'

const fmtFCFA = (n: number) => `${Math.round(Number(n) || 0).toLocaleString('fr-FR')} FCFA`
const fmtCompact = (n: number) => {
  const v = Number(n) || 0
  if (Math.abs(v) >= 1_000_000) return `${(v / 1_000_000).toFixed(1).replace('.', ',')}M`
  if (Math.abs(v) >= 1_000) return `${Math.round(v / 1_000)}k`
  return `${Math.round(v)}`
}

export const EvolutionPill: React.FC<{ evolution: EvolutionResult; comparisonLabel?: string }> = ({
  evolution,
  comparisonLabel,
}) => {
  const cls =
    evolution.direction === 'up'
      ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
      : evolution.direction === 'down'
      ? 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800'
      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'

  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold border ${cls}`}>
      {evolution.direction === 'up' && <TrendingUp className="w-3 h-3" />}
      {evolution.direction === 'down' && <TrendingDown className="w-3 h-3" />}
      {evolution.direction === 'flat' && <Minus className="w-3 h-3" />}
      <span>{evolution.label}</span>
      {comparisonLabel && <span className="font-normal opacity-80 hidden sm:inline">{comparisonLabel}</span>}
    </span>
  )
}

// =============================================================================
// A. COURBE D'ÉVOLUTION DU CHIFFRE D'AFFAIRES (Interactive, 0 sur jours vides)
// =============================================================================
interface RevenueEvolutionChartProps {
  title?: string
  subtitle?: string
  series: DailyPoint[]
  totalAmount: number
  evolution: EvolutionResult
  comparisonLabel?: string
  accentColor?: string
  dark?: boolean
  unitSuffix?: string
}

export const RevenueEvolutionChart: React.FC<RevenueEvolutionChartProps> = ({
  title = "Évolution du Chiffre d'Affaires",
  subtitle,
  series,
  totalAmount,
  evolution,
  comparisonLabel,
  accentColor = '#2563eb',
  dark = false,
  unitSuffix = 'FCFA',
}) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null)

  const width = 640
  const height = 220
  const padL = 52
  const padR = 16
  const padT = 18
  const padB = 34
  const plotW = width - padL - padR
  const plotH = height - padT - padB

  const maxVal = useMemo(() => {
    const m = Math.max(0, ...series.map((p) => p.amount))
    return m > 0 ? m * 1.15 : 100
  }, [series])

  const points = useMemo(() => {
    if (series.length === 0) return []
    return series.map((p, idx) => {
      const x =
        series.length === 1
          ? padL + plotW / 2
          : padL + (idx / (series.length - 1)) * plotW
      const y = padT + plotH - (p.amount / maxVal) * plotH
      return { ...p, x, y, idx }
    })
  }, [series, maxVal, plotW, plotH])

  const linePath = useMemo(() => {
    if (points.length === 0) return ''
    if (points.length === 1) return `M ${points[0].x} ${points[0].y}`
    // Courbe lissée monotone douce sans dépassement négatif
    let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`
    for (let i = 0; i < points.length - 1; i++) {
      const p0 = points[i]
      const p1 = points[i + 1]
      const cx = (p0.x + p1.x) / 2
      d += ` C ${cx.toFixed(1)} ${p0.y.toFixed(1)}, ${cx.toFixed(1)} ${p1.y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`
    }
    return d
  }, [points])

  const areaPath = useMemo(() => {
    if (points.length < 2) return ''
    const baseY = padT + plotH
    return `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${baseY} L ${points[0].x.toFixed(1)} ${baseY} Z`
  }, [linePath, points, plotH])

  const tickIndices = useMemo(() => {
    const n = points.length
    if (n <= 7) return points.map((_, i) => i)
    const step = Math.ceil(n / 6)
    const indices: number[] = []
    for (let i = 0; i < n; i += step) indices.push(i)
    if (indices[indices.length - 1] !== n - 1) indices.push(n - 1)
    return indices
  }, [points])

  const activePoint = hoverIdx !== null && points[hoverIdx] ? points[hoverIdx] : null
  const cardCls = dark
    ? 'bg-slate-900 border-slate-800 text-slate-100'
    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100'

  const gradId = useMemo(() => `revGrad_${accentColor.replace('#', '')}`, [accentColor])

  return (
    <div className={`rounded-3xl border p-5 sm:p-6 shadow-sm space-y-4 ${cardCls}`}>
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
        <div>
          <h3 className="font-black text-sm sm:text-base flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-blue-600 shrink-0" />
            <span>{title}</span>
          </h3>
          {subtitle && (
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{subtitle}</p>
          )}
        </div>
        <div className="flex flex-col sm:items-end gap-1">
          <div className="text-lg sm:text-xl font-black font-mono">
            {unitSuffix === 'FCFA'
              ? fmtFCFA(totalAmount)
              : `${Math.round(totalAmount).toLocaleString('fr-FR')} ${unitSuffix}`}
          </div>
          <EvolutionPill evolution={evolution} comparisonLabel={comparisonLabel} />
        </div>
      </div>

      <div className="relative w-full">
        {activePoint && (
          <div className="mb-2 px-3 py-1.5 rounded-xl bg-slate-900 text-white dark:bg-slate-800 text-xs inline-flex items-center gap-3 shadow-sm">
            <span className="font-semibold text-slate-300">
              {activePoint.date} ({activePoint.label})
            </span>
            <span className="font-black font-mono text-emerald-400">
              {unitSuffix === 'FCFA'
                ? fmtFCFA(activePoint.amount)
                : `${activePoint.amount.toLocaleString('fr-FR')} ${unitSuffix}`}
            </span>
            <span className="text-[11px] text-slate-400">
              {activePoint.count} opération{activePoint.count > 1 ? 's' : ''}
            </span>
          </div>
        )}

        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-52 sm:h-60 overflow-visible select-none"
          onMouseLeave={() => setHoverIdx(null)}
        >
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={accentColor} stopOpacity="0.28" />
              <stop offset="100%" stopColor={accentColor} stopOpacity="0.02" />
            </linearGradient>
          </defs>

          {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
            const y = padT + plotH * (1 - ratio)
            const val = maxVal * ratio
            return (
              <g key={ratio}>
                <line
                  x1={padL}
                  y1={y}
                  x2={width - padR}
                  y2={y}
                  stroke={dark ? '#334155' : '#e2e8f0'}
                  strokeDasharray={ratio === 0 ? undefined : '4 4'}
                  strokeWidth="1"
                />
                <text
                  x={padL - 8}
                  y={y + 3}
                  textAnchor="end"
                  fontSize="10"
                  fill={dark ? '#94a3b8' : '#64748b'}
                  fontFamily="monospace"
                >
                  {fmtCompact(val)}
                </text>
              </g>
            )
          })}

          {areaPath && <path d={areaPath} fill={`url(#${gradId})`} />}
          {linePath && (
            <path
              d={linePath}
              fill="none"
              stroke={accentColor}
              strokeWidth="2.75"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          {activePoint && (
            <line
              x1={activePoint.x}
              y1={padT}
              x2={activePoint.x}
              y2={padT + plotH}
              stroke={accentColor}
              strokeDasharray="3 3"
              strokeWidth="1.2"
              opacity="0.65"
            />
          )}

          {points.map((pt) => {
            const isHovered = hoverIdx === pt.idx
            const showDot = points.length <= 31 || isHovered || pt.amount > 0
            return (
              <g key={pt.key}>
                {showDot && (
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r={isHovered ? 5.5 : points.length > 35 ? 2 : 3.2}
                    fill={isHovered ? '#ffffff' : accentColor}
                    stroke={accentColor}
                    strokeWidth={isHovered ? 3 : 1.5}
                  />
                )}
                <rect
                  x={
                    pt.x -
                    Math.max(6, plotW / Math.max(1, points.length) / 2)
                  }
                  y={padT}
                  width={Math.max(12, plotW / Math.max(1, points.length))}
                  height={plotH + 10}
                  fill="transparent"
                  className="cursor-pointer"
                  onMouseEnter={() => setHoverIdx(pt.idx)}
                  onClick={() => setHoverIdx(pt.idx)}
                />
              </g>
            )
          })}

          {tickIndices.map((idx) => {
            const pt = points[idx]
            if (!pt) return null
            return (
              <text
                key={`lbl-${pt.key}`}
                x={pt.x}
                y={height - 10}
                textAnchor="middle"
                fontSize="10"
                fill={dark ? '#94a3b8' : '#64748b'}
              >
                {pt.label}
              </text>
            )
          })}
        </svg>

        {totalAmount === 0 && (
          <p className="text-center text-xs text-slate-400 mt-1">
            Aucune vente enregistrée sur la période sélectionnée (courbe maintenue à 0).
          </p>
        )}
      </div>
    </div>
  )
}

// =============================================================================
// B. RÉPARTITION EN ANNEAU (DONUT) PAR CATÉGORIE / RAYON / ACTIVITÉ
// =============================================================================
interface CategoryDonutChartProps {
  title?: string
  subtitle?: string
  slices: CategorySlice[]
  emptyLabel?: string
  dark?: boolean
}

export const CategoryDonutChart: React.FC<CategoryDonutChartProps> = ({
  title = 'Répartition des Ventes par Catégorie',
  subtitle,
  slices,
  emptyLabel = 'Aucune répartition disponible sur la période',
  dark = false,
}) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null)
  const total = useMemo(() => slices.reduce((s, c) => s + c.amount, 0), [slices])

  const r = 64
  const c = 2 * Math.PI * r
  let accOffset = 0

  const cardCls = dark
    ? 'bg-slate-900 border-slate-800 text-slate-100'
    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100'

  const focused = hoverIdx !== null && slices[hoverIdx] ? slices[hoverIdx] : null

  return (
    <div className={`rounded-3xl border p-5 sm:p-6 shadow-sm space-y-4 ${cardCls}`}>
      <div>
        <h3 className="font-black text-sm sm:text-base flex items-center gap-2">
          <PieIcon className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{title}</span>
        </h3>
        {subtitle && <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{subtitle}</p>}
      </div>

      {slices.length === 0 || total <= 0 ? (
        <div className="py-12 text-center text-xs text-slate-400 bg-slate-50 dark:bg-slate-800/40 rounded-2xl">
          {emptyLabel}
        </div>
      ) : (
        <div className="flex flex-col sm:flex-row items-center gap-6">
          <div className="relative w-44 h-44 shrink-0 flex items-center justify-center">
            <svg viewBox="0 0 180 180" className="w-full h-full -rotate-90">
              {slices.map((s, idx) => {
                const len = (s.amount / total) * c
                const dashArray = `${len} ${c - len}`
                const dashOffset = -accOffset
                accOffset += len
                const isHover = hoverIdx === idx
                return (
                  <circle
                    key={s.name}
                    cx="90"
                    cy="90"
                    r={r}
                    fill="transparent"
                    stroke={s.color}
                    strokeWidth={isHover ? 26 : 22}
                    strokeDasharray={dashArray}
                    strokeDashoffset={dashOffset}
                    className="transition-all duration-200 cursor-pointer"
                    onMouseEnter={() => setHoverIdx(idx)}
                    onMouseLeave={() => setHoverIdx(null)}
                  />
                )
              })}
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-4 pointer-events-none">
              <span className="text-[10px] uppercase font-bold text-slate-400 truncate max-w-[100px]">
                {focused ? focused.name : 'Total'}
              </span>
              <span className="text-sm font-black font-mono">
                {focused ? `${focused.percent}%` : fmtCompact(total)}
              </span>
              <span className="text-[10px] text-slate-500 dark:text-slate-400 font-mono">
                {focused ? fmtFCFA(focused.amount) : 'FCFA'}
              </span>
            </div>
          </div>

          <div className="flex-1 w-full space-y-2 max-h-56 overflow-y-auto pr-1">
            {slices.map((s, idx) => (
              <div
                key={s.name}
                onMouseEnter={() => setHoverIdx(idx)}
                onMouseLeave={() => setHoverIdx(null)}
                className={`flex items-center justify-between gap-2 p-2 rounded-xl text-xs transition cursor-pointer ${
                  hoverIdx === idx
                    ? 'bg-slate-100 dark:bg-slate-800'
                    : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-3 h-3 rounded-full shrink-0"
                    style={{ backgroundColor: s.color }}
                  />
                  <span className="font-bold truncate">{s.name}</span>
                </div>
                <div className="flex items-center gap-2.5 shrink-0 font-mono">
                  <span className="font-black">{fmtFCFA(s.amount)}</span>
                  <span className="px-1.5 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[11px] font-bold">
                    {s.percent}%
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

// =============================================================================
// C. HISTOGRAMME RECETTES VS DÉPENSES (Zéro mention de marge)
// =============================================================================
interface ReceiptsExpensesHistogramProps {
  title?: string
  subtitle?: string
  buckets: HistogramBucket[]
  totalRecettes: number
  totalDepenses: number
  recettesLabel?: string
  depensesLabel?: string
  dark?: boolean
}

export const ReceiptsExpensesHistogram: React.FC<ReceiptsExpensesHistogramProps> = ({
  title = 'Analyse des Recettes et Dépenses',
  subtitle = 'Comparaison périodique des flux encaissés et décaissés',
  buckets,
  totalRecettes,
  totalDepenses,
  recettesLabel = 'Recettes',
  depensesLabel = 'Dépenses',
  dark = false,
}) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null)
  const maxVal = useMemo(() => {
    const m = Math.max(0, ...buckets.flatMap((b) => [b.recettes, b.depenses]))
    return m > 0 ? m * 1.15 : 100
  }, [buckets])

  const cardCls = dark
    ? 'bg-slate-900 border-slate-800 text-slate-100'
    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100'

  const focused = hoverIdx !== null && buckets[hoverIdx] ? buckets[hoverIdx] : null

  return (
    <div className={`rounded-3xl border p-5 sm:p-6 shadow-sm space-y-4 ${cardCls}`}>
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div>
          <h3 className="font-black text-sm sm:text-base flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-indigo-600 shrink-0" />
            <span>{title}</span>
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs">
          <div className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-sm bg-emerald-500" />
            <span className="text-slate-500 dark:text-slate-400">{recettesLabel} :</span>
            <strong className="font-mono text-emerald-600 dark:text-emerald-400">
              {fmtFCFA(totalRecettes)}
            </strong>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-sm bg-rose-500" />
            <span className="text-slate-500 dark:text-slate-400">{depensesLabel} :</span>
            <strong className="font-mono text-rose-600 dark:text-rose-400">
              {fmtFCFA(totalDepenses)}
            </strong>
          </div>
        </div>
      </div>

      {focused && (
        <div className="px-3 py-1.5 rounded-xl bg-slate-900 text-white dark:bg-slate-800 text-xs inline-flex flex-wrap items-center gap-3">
          <span className="font-bold">{focused.label}</span>
          <span className="text-emerald-400 font-mono">
            {recettesLabel} : {fmtFCFA(focused.recettes)}
          </span>
          <span className="text-rose-400 font-mono">
            {depensesLabel} : {fmtFCFA(focused.depenses)}
          </span>
        </div>
      )}

      {buckets.length === 0 ? (
        <div className="py-12 text-center text-xs text-slate-400 bg-slate-50 dark:bg-slate-800/40 rounded-2xl">
          Aucun flux enregistré sur la période.
        </div>
      ) : (
        <div className="w-full overflow-x-auto pb-1">
          <div className="min-w-[360px] h-52 flex items-end justify-between gap-2 pt-4 px-2 border-b border-slate-200 dark:border-slate-700">
            {buckets.map((b, idx) => {
              const hRec = Math.max(b.recettes > 0 ? 4 : 1, Math.round((b.recettes / maxVal) * 165))
              const hExp = Math.max(b.depenses > 0 ? 4 : 1, Math.round((b.depenses / maxVal) * 165))
              const active = hoverIdx === idx
              return (
                <div
                  key={`${b.label}-${idx}`}
                  onMouseEnter={() => setHoverIdx(idx)}
                  onMouseLeave={() => setHoverIdx(null)}
                  className={`flex-1 min-w-[26px] flex flex-col items-center gap-1.5 rounded-t-xl px-1 py-1 transition cursor-pointer ${
                    active ? 'bg-slate-100/80 dark:bg-slate-800/70' : ''
                  }`}
                >
                  <div className="w-full h-44 flex items-end justify-center gap-1">
                    <div
                      className="w-3 sm:w-4 rounded-t-md bg-emerald-500 transition-all duration-300"
                      style={{ height: `${hRec}px` }}
                      title={`${recettesLabel} (${b.label}) : ${fmtFCFA(b.recettes)}`}
                    />
                    <div
                      className="w-3 sm:w-4 rounded-t-md bg-rose-500 transition-all duration-300"
                      style={{ height: `${hExp}px` }}
                      title={`${depensesLabel} (${b.label}) : ${fmtFCFA(b.depenses)}`}
                    />
                  </div>
                  <span className="text-[10px] text-slate-500 dark:text-slate-400 font-medium truncate max-w-full">
                    {b.label}
                  </span>
                </div>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}

// =============================================================================
// D. ANALYSE PRODUITS PERMANENTE (Top 10, Répartition, Ruptures, Faible Rotation)
// =============================================================================
interface ProductAnalysisPanelProps {
  top10: ProductPerformanceItem[]
  outOfStock: ProductPerformanceItem[]
  lowRotation: ProductPerformanceItem[]
  dark?: boolean
}

export const ProductAnalysisPanel: React.FC<ProductAnalysisPanelProps> = ({
  top10,
  outOfStock,
  lowRotation,
  dark = false,
}) => {
  const [tab, setTab] = useState<'top10' | 'rupture' | 'rotation'>('top10')
  const cardCls = dark
    ? 'bg-slate-900 border-slate-800 text-slate-100'
    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100'

  const maxRev = useMemo(() => Math.max(1, ...top10.map((p) => p.revenue)), [top10])

  return (
    <div className={`rounded-3xl border p-5 sm:p-6 shadow-sm space-y-4 ${cardCls}`}>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="font-black text-sm sm:text-base flex items-center gap-2">
            <Award className="w-4 h-4 text-amber-500 shrink-0" />
            <span>Analyse Complète des Produits</span>
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Top 10 des ventes, ruptures immédiates et articles à faible rotation
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5 text-xs">
          <button
            type="button"
            onClick={() => setTab('top10')}
            className={`px-3 py-1.5 rounded-xl font-bold transition cursor-pointer ${
              tab === 'top10'
                ? 'bg-blue-600 text-white'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            Top 10 vendus ({top10.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('rupture')}
            className={`px-3 py-1.5 rounded-xl font-bold transition cursor-pointer ${
              tab === 'rupture'
                ? 'bg-rose-600 text-white'
                : 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300'
            }`}
          >
            Ruptures ({outOfStock.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('rotation')}
            className={`px-3 py-1.5 rounded-xl font-bold transition cursor-pointer ${
              tab === 'rotation'
                ? 'bg-amber-600 text-white'
                : 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300'
            }`}
          >
            Faible rotation ({lowRotation.length})
          </button>
        </div>
      </div>

      {tab === 'top10' && (
        <div className="space-y-2.5">
          {top10.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-400 bg-slate-50 dark:bg-slate-800/40 rounded-2xl">
              Aucune vente d'article détaillée sur la période sélectionnée.
            </div>
          ) : (
            top10.map((p, idx) => {
              const w = Math.max(4, Math.round((p.revenue / maxRev) * 100))
              return (
                <div
                  key={p.id}
                  className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-100 dark:border-slate-800 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-6 h-6 rounded-lg bg-blue-600 text-white font-black flex items-center justify-center text-[11px] shrink-0">
                        {idx + 1}
                      </span>
                      <div className="min-w-0">
                        <div className="font-bold truncate">{p.name}</div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {p.category} • {p.qtySold.toLocaleString('fr-FR')} vendu(s)
                        </div>
                      </div>
                    </div>
                    <div className="text-right shrink-0 font-mono">
                      <div className="font-black text-slate-900 dark:text-white">
                        {fmtFCFA(p.revenue)}
                      </div>
                      <div className="text-[11px] font-bold text-blue-600 dark:text-blue-400">
                        {p.sharePct}% des ventes
                      </div>
                    </div>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-blue-600 transition-all duration-300"
                      style={{ width: `${w}%` }}
                    />
                  </div>
                </div>
              )
            })
          )}
        </div>
      )}

      {tab === 'rupture' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 max-h-80 overflow-y-auto pr-1">
          {outOfStock.length === 0 ? (
            <div className="col-span-full py-10 text-center text-xs text-emerald-600 bg-emerald-50/60 dark:bg-emerald-950/20 rounded-2xl">
              Aucun produit en rupture totale de stock.
            </div>
          ) : (
            outOfStock.map((p) => (
              <div
                key={p.id}
                className="p-3 rounded-2xl bg-rose-50/70 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-900 flex items-center justify-between gap-2 text-xs"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                  <div className="min-w-0">
                    <div className="font-bold text-slate-900 dark:text-white truncate">{p.name}</div>
                    <div className="text-[11px] text-slate-500">{p.category}</div>
                  </div>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-rose-100 dark:bg-rose-900 text-rose-800 dark:text-rose-200 font-black text-[11px] shrink-0">
                  Stock : {p.stockTotal}
                </span>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'rotation' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 max-h-80 overflow-y-auto pr-1">
          {lowRotation.length === 0 ? (
            <div className="col-span-full py-10 text-center text-xs text-slate-400 bg-slate-50 dark:bg-slate-800/40 rounded-2xl">
              Tous les articles en stock présentent une rotation satisfaisante.
            </div>
          ) : (
            lowRotation.map((p) => (
              <div
                key={p.id}
                className="p-3 rounded-2xl bg-amber-50/60 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900 flex items-center justify-between gap-2 text-xs"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Clock className="w-4 h-4 text-amber-600 shrink-0" />
                  <div className="min-w-0">
                    <div className="font-bold text-slate-900 dark:text-white truncate">{p.name}</div>
                    <div className="text-[11px] text-slate-500">
                      Stock dispo : {p.stockTotal} ({fmtFCFA(p.stockValue)})
                    </div>
                  </div>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-900 text-amber-800 dark:text-amber-200 font-bold text-[11px] shrink-0">
                  {p.qtySold} vendu(s)
                </span>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  )
}

// =============================================================================
// E. BARRES HORIZONTALES DE CLASSEMENT MÉTIER (Serveuses, Rayons, Casiers, etc.)
// =============================================================================
interface HorizontalRankItem {
  label: string
  sublabel?: string
  value: number
  formattedValue: string
  color?: string
}

interface HorizontalRankBarChartProps {
  title: string
  subtitle?: string
  items: HorizontalRankItem[]
  emptyLabel?: string
  dark?: boolean
  icon?: React.ReactNode
}

export const HorizontalRankBarChart: React.FC<HorizontalRankBarChartProps> = ({
  title,
  subtitle,
  items,
  emptyLabel = 'Aucune donnée enregistrée sur la période.',
  dark = false,
  icon,
}) => {
  const maxVal = useMemo(() => Math.max(1, ...items.map((i) => i.value)), [items])
  const cardCls = dark
    ? 'bg-slate-900 border-slate-800 text-slate-100'
    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100'

  return (
    <div className={`rounded-3xl border p-5 sm:p-6 shadow-sm space-y-4 ${cardCls}`}>
      <div>
        <h3 className="font-black text-sm sm:text-base flex items-center gap-2">
          {icon || <Package className="w-4 h-4 text-blue-600 shrink-0" />}
          <span>{title}</span>
        </h3>
        {subtitle && <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{subtitle}</p>}
      </div>

      {items.length === 0 ? (
        <div className="py-10 text-center text-xs text-slate-400 bg-slate-50 dark:bg-slate-800/40 rounded-2xl">
          {emptyLabel}
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((it, idx) => {
            const pct = Math.max(3, Math.round((it.value / maxVal) * 100))
            return (
              <div key={`${it.label}-${idx}`} className="space-y-1">
                <div className="flex items-center justify-between text-xs gap-2">
                  <div className="min-w-0">
                    <span className="font-bold truncate block">{it.label}</span>
                    {it.sublabel && (
                      <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                        {it.sublabel}
                      </span>
                    )}
                  </div>
                  <span className="font-black font-mono shrink-0">{it.formattedValue}</span>
                </div>
                <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{
                      width: `${pct}%`,
                      backgroundColor: it.color || '#2563eb',
                    }}
                  />
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
