// =============================================================================
// GESTIO 229 — Tableau de Bord Spécialisé Station-Service & Hydrocarbures
// =============================================================================
// Supervision temps réel de la station : Volumes, CA carburants, jauges cuves,
// encaissements détaillés, graphiques BI permanents et centre d'alertes
// STRICT : Aucune marge affichée sur le tableau de bord
// =============================================================================

import React, { useState, useEffect, useCallback, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  DollarSign,
  Smartphone,
  CreditCard,
  RefreshCw,
  Truck,
  ShieldAlert,
  FileText,
  BarChart3,
  ArrowRight,
  Fuel,
} from 'lucide-react'
import { supabase } from '../../../lib/supabase'
import { useTenant } from '../../../hooks/useTenant'
import { formatFCFA } from '../../../utils/tax'
import { StationDailyFuelSheetModal } from '../../../components/station/StationDailyFuelSheetModal'
import { loadFuelCommercialConfigs, FuelCommercialConfig } from '../../../services/stationFuelService'
import { filterItemsForSector } from '../../../lib/sectorClient'
import { extractCotonouDate } from '../../../services/hubFinancialService'
import {
  SectorPeriodPreset,
  computePeriodBounds,
  calcPercentEvolution,
  buildDailyRevenueSeries,
  buildCategoryDistribution,
  buildReceiptsVsExpensesSeries,
  getExpenseCotonouDate,
  getCotonouTodayStr,
  isCancelledStatus,
} from '../../../lib/sectorDashboardMetrics'
import { SectorPeriodFilterBar } from '../../../components/dashboard/sector/SectorPeriodFilterBar'
import {
  RevenueEvolutionChart,
  CategoryDonutChart,
  ReceiptsExpensesHistogram,
  EvolutionPill,
} from '../../../components/dashboard/sector/SectorChartsSuite'

interface CuveStat {
  id: string
  nom: string
  produit: string
  capacite: number
  stock_actuel: number
  niveau_min: number
}

interface ShiftSummary {
  id: string
  date: string
  created_at?: string
  pompiste_nom: string
  pompe_numero: string
  produit: string
  volume_distribue: number
  montant_theorique: number
  montant_verse: number
  montant_especes: number
  montant_momo: number
  montant_credit: number
  ecart: number
}

interface JaugeageSummary {
  id: string
  cuve_nom: string
  produit: string
  ecart_volume: number
  date_jaugeage: string
}

interface TankerReceptionSummary {
  id: string
  reference: string
  fournisseur_nom: string
  cuve_nom: string
  produit: string
  quantite_recue: number
  ecart_livraison: number
  montant_total: number
  date_reception: string
  statut: string
}

const fmt = (n: number) => formatFCFA(n || 0)
const fmtVol = (n: number) =>
  new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 }).format(n || 0) + ' L'

export const StationDashboardPage: React.FC = () => {
  const navigate = useNavigate()
  const { companyId, sectorSlug, company } = useTenant()
  const [loading, setLoading] = useState(true)
  const [showDailySheet, setShowDailySheet] = useState(false)

  const [periodPreset, setPeriodPreset] = useState<SectorPeriodPreset>('month')
  const [customStart, setCustomStart] = useState<string>(() => getCotonouTodayStr())
  const [customEnd, setCustomEnd] = useState<string>(() => getCotonouTodayStr())
  const bounds = useMemo(
    () => computePeriodBounds(periodPreset, customStart, customEnd),
    [periodPreset, customStart, customEnd]
  )

  const [cuves, setCuves] = useState<CuveStat[]>([])
  const [allShifts, setAllShifts] = useState<ShiftSummary[]>([])
  const [allExpenses, setAllExpenses] = useState<any[]>([])
  const [jaugeagesRecent, setJaugeagesRecent] = useState<JaugeageSummary[]>([])
  const [receptionsRecent, setReceptionsRecent] = useState<TankerReceptionSummary[]>([])
  const [fuelConfigs, setFuelConfigs] = useState<FuelCommercialConfig[]>([])

  const loadDashboard = useCallback(async () => {
    if (!companyId) return
    setLoading(true)
    try {
      const cleanSlug = sectorSlug || 'station-service'

      const [cRes, sRes, jRes, rRes, expRes] = await Promise.all([
        supabase
          .from('station_cuves')
          .select('id, nom, produit, capacite, stock_actuel, niveau_min')
          .eq('company_id', companyId)
          .eq('sector_slug', cleanSlug),
        supabase
          .from('station_shifts_clotures')
          .select('*')
          .eq('company_id', companyId)
          .eq('sector_slug', cleanSlug)
          .order('date', { ascending: false })
          .limit(600),
        supabase
          .from('station_jaugeages')
          .select('id, cuve_nom, produit, ecart_volume, date_jaugeage')
          .eq('company_id', companyId)
          .eq('sector_slug', cleanSlug)
          .order('created_at', { ascending: false })
          .limit(10),
        supabase
          .from('station_receptions_carburant')
          .select(
            'id, reference, fournisseur_nom, cuve_nom, produit, quantite_recue, ecart_livraison, montant_total, date_reception, statut'
          )
          .eq('company_id', companyId)
          .eq('sector_slug', cleanSlug)
          .order('created_at', { ascending: false })
          .limit(5),
        supabase
          .from('expenses')
          .select('*')
          .eq('company_id', companyId)
          .order('created_at', { ascending: false })
          .limit(500),
      ])

      setCuves(cRes.data || [])
      setAllShifts(sRes.data || [])
      setJaugeagesRecent(jRes.data || [])
      setReceptionsRecent(rRes.data || [])
      setAllExpenses(
        filterItemsForSector(expRes.data || [], cleanSlug).filter(
          (e: any) => !isCancelledStatus(e.status || e.statut)
        )
      )

      try {
        const cfgs = await loadFuelCommercialConfigs(
          companyId,
          company?.regime_fiscal,
          company?.default_tva_rate
        )
        setFuelConfigs(cfgs || [])
      } catch (fErr) {
        console.warn('Erreur chargement fuelConfigs:', fErr)
      }
    } catch (err) {
      console.error(err)
    } finally {
      setLoading(false)
    }
  }, [companyId, sectorSlug, company?.regime_fiscal, company?.default_tva_rate])

  useEffect(() => {
    loadDashboard()
  }, [loadDashboard])

  const getShiftDate = (sh: ShiftSummary) => extractCotonouDate(sh.date, sh.created_at)

  const shiftsInPeriod = useMemo(
    () =>
      allShifts.filter((sh) => {
        const d = getShiftDate(sh)
        return d >= bounds.startStr && d <= bounds.endStr
      }),
    [allShifts, bounds.startStr, bounds.endStr]
  )

  const shiftsPrevPeriod = useMemo(
    () =>
      allShifts.filter((sh) => {
        const d = getShiftDate(sh)
        return d >= bounds.prevStartStr && d <= bounds.prevEndStr
      }),
    [allShifts, bounds.prevStartStr, bounds.prevEndStr]
  )

  const expensesInPeriod = useMemo(
    () =>
      allExpenses.filter((e) => {
        const d = getExpenseCotonouDate(e)
        return d >= bounds.startStr && d <= bounds.endStr
      }),
    [allExpenses, bounds.startStr, bounds.endStr]
  )

  const volPeriod = shiftsInPeriod.reduce((s, sh) => s + Number(sh.volume_distribue || 0), 0)
  const caPeriodTheorique = shiftsInPeriod.reduce(
    (s, sh) => s + Number(sh.montant_theorique || 0),
    0
  )
  const caPrevTheorique = shiftsPrevPeriod.reduce(
    (s, sh) => s + Number(sh.montant_theorique || 0),
    0
  )
  const caEvolution = useMemo(
    () => calcPercentEvolution(caPeriodTheorique, caPrevTheorique),
    [caPeriodTheorique, caPrevTheorique]
  )

  const caPeriodReel = shiftsInPeriod.reduce((s, sh) => s + Number(sh.montant_verse || 0), 0)
  const ecartPeriod = shiftsInPeriod.reduce((s, sh) => s + Number(sh.ecart || 0), 0)
  const especesPeriod = shiftsInPeriod.reduce((s, sh) => s + Number(sh.montant_especes || 0), 0)
  const momoPeriod = shiftsInPeriod.reduce((s, sh) => s + Number(sh.montant_momo || 0), 0)
  const creditPeriod = shiftsInPeriod.reduce((s, sh) => s + Number(sh.montant_credit || 0), 0)
  const totalDepensesPeriod = expensesInPeriod.reduce((s, e) => s + Number(e.amount || 0), 0)

  const carburantsMap: Record<string, { vol: number; ca: number }> = {}
  shiftsInPeriod.forEach((sh) => {
    const prod = sh.produit || 'Carburant'
    if (!carburantsMap[prod]) carburantsMap[prod] = { vol: 0, ca: 0 }
    carburantsMap[prod].vol += Number(sh.volume_distribue || 0)
    carburantsMap[prod].ca += Number(sh.montant_theorique || 0)
  })

  const revenueSeries = useMemo(
    () =>
      buildDailyRevenueSeries(
        shiftsInPeriod,
        bounds,
        getShiftDate,
        (sh) => Number(sh.montant_theorique || 0),
        (sh) => sh.created_at
      ),
    [shiftsInPeriod, bounds]
  )

  const fuelDonutSlices = useMemo(
    () =>
      buildCategoryDistribution(
        shiftsInPeriod,
        (sh) => sh.produit || 'Carburant',
        (sh) => Number(sh.montant_theorique || 0)
      ),
    [shiftsInPeriod]
  )

  const receiptsVsExpensesSeries = useMemo(
    () =>
      buildReceiptsVsExpensesSeries(
        shiftsInPeriod,
        expensesInPeriod,
        bounds,
        getShiftDate,
        (sh) => Number(sh.montant_verse || 0),
        getExpenseCotonouDate,
        (e) => Number(e.amount || 0)
      ),
    [shiftsInPeriod, expensesInPeriod, bounds]
  )

  const alertesCuves = cuves.filter((c) => Number(c.stock_actuel) <= Number(c.niveau_min))
  const alertesShifts = shiftsInPeriod.filter((s) => Number(s.ecart) < -1000)

  return (
    <div className="space-y-6 animate-fadeIn pb-12">
      {/* ─── En-tête Pilote ─── */}
      <div className="bg-gradient-to-r from-orange-600 via-amber-600 to-orange-700 rounded-3xl p-6 text-white shadow-lg flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="px-2.5 py-0.5 rounded-full bg-white/20 backdrop-blur-sm text-[11px] font-black uppercase tracking-wider">
              Station-Service & Hydrocarbures
            </span>
            <span className="text-xs text-orange-100">Supervision d'Exploitation</span>
          </div>
          <h1 className="text-2xl font-black tracking-tight">Tableau de Bord Station</h1>
          <p className="text-xs text-orange-100 mt-0.5">
            Situation des cuves, distributions pompes, évolution du chiffre d'affaires et flux financiers
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setShowDailySheet(true)}
            className="px-4 py-2.5 bg-slate-950 hover:bg-slate-900 text-white rounded-xl text-xs font-bold transition flex items-center gap-2 shadow-sm cursor-pointer"
          >
            <FileText className="w-4 h-4 text-amber-400" /> Fiche Journalière
          </button>
          <button
            onClick={() => navigate(`/app/${sectorSlug || 'station-service'}/reporting`)}
            className="px-4 py-2.5 bg-white/20 hover:bg-white/30 text-white rounded-xl text-xs font-bold transition flex items-center gap-2 cursor-pointer"
          >
            <BarChart3 className="w-4 h-4" /> Rapports Détaillés
          </button>
          <button
            onClick={loadDashboard}
            disabled={loading}
            className="px-3.5 py-2.5 bg-white text-orange-700 hover:bg-orange-50 rounded-xl text-xs font-bold transition flex items-center gap-2 shadow-sm cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-orange-600' : ''}`} />
            Actualiser
          </button>
        </div>
      </div>

      {/* ─── Filtre de Période ─── */}
      <SectorPeriodFilterBar
        preset={periodPreset}
        onPresetChange={setPeriodPreset}
        customStart={customStart}
        customEnd={customEnd}
        onCustomStartChange={setCustomStart}
        onCustomEndChange={setCustomEnd}
        bounds={bounds}
      />

      {/* ─── BANDEAU ALERTES ANOMALIES SI PRÉSENTES ─── */}
      {(alertesCuves.length > 0 || alertesShifts.length > 0) && (
        <div className="bg-rose-50 border-2 border-rose-200 rounded-3xl p-4 space-y-2">
          <p className="text-xs font-black text-rose-900 uppercase tracking-wider flex items-center gap-1.5">
            <ShieldAlert className="w-4 h-4 text-rose-600" />
            Alertes Prioritaires Détectées ({alertesCuves.length + alertesShifts.length})
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs">
            {alertesCuves.map((c) => (
              <div
                key={c.id}
                className="p-2.5 bg-white rounded-xl border border-rose-200 text-rose-800 flex items-center justify-between"
              >
                <span>
                  ⚠️ Cuve <strong>{c.nom}</strong> ({c.produit}) : Stock critique !
                </span>
                <span className="font-mono font-bold">{fmtVol(c.stock_actuel)} restant</span>
              </div>
            ))}
            {alertesShifts.map((s) => (
              <div
                key={s.id}
                className="p-2.5 bg-white rounded-xl border border-rose-200 text-rose-800 flex items-center justify-between"
              >
                <span>
                  ⚠️ Pompiste <strong>{s.pompiste_nom}</strong> : Manquant caisse ({s.date})
                </span>
                <span className="font-mono font-bold text-rose-600">{fmt(s.ecart)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ─── KPI PRINCIPAUX ─── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-3xl border border-slate-200 p-5 shadow-sm">
          <p className="text-xs font-bold text-slate-500 uppercase tracking-wider">
            Volume Distribué ({bounds.label})
          </p>
          <p className="text-2xl font-black text-orange-600 font-mono mt-2">{fmtVol(volPeriod)}</p>
          <p className="text-[11px] text-slate-400 mt-1">{shiftsInPeriod.length} relève(s) pompistes</p>
        </div>

        <div className="bg-white rounded-3xl border border-slate-200 p-5 shadow-sm space-y-1.5">
          <p className="text-xs font-bold text-slate-500 uppercase tracking-wider">
            CA Carburant Théorique
          </p>
          <p className="text-2xl font-black text-slate-900 font-mono">{fmt(caPeriodTheorique)}</p>
          <EvolutionPill evolution={caEvolution} comparisonLabel={bounds.comparisonLabel} />
        </div>

        <div className="bg-white rounded-3xl border border-slate-200 p-5 shadow-sm">
          <p className="text-xs font-bold text-slate-500 uppercase tracking-wider">
            Encaissement Réel Reversé
          </p>
          <p className="text-2xl font-black text-emerald-600 font-mono mt-2">{fmt(caPeriodReel)}</p>
          <p className="text-[11px] text-slate-400 mt-1">
            Dépenses période : <strong className="text-rose-600">{fmt(totalDepensesPeriod)}</strong>
          </p>
        </div>

        <div className="bg-white rounded-3xl border border-slate-200 p-5 shadow-sm">
          <p className="text-xs font-bold text-slate-500 uppercase tracking-wider">
            Écart Piste Période
          </p>
          <p
            className={`text-2xl font-black font-mono mt-2 ${
              ecartPeriod < 0 ? 'text-rose-600' : 'text-emerald-600'
            }`}
          >
            {ecartPeriod > 0 ? '+' : ''}
            {fmt(ecartPeriod)}
          </p>
          <p className="text-[11px] text-slate-400 mt-1">
            {ecartPeriod < 0 ? 'Manquant à régulariser' : 'Caisse équilibrée'}
          </p>
        </div>
      </div>

      {/* ─── GRAPHIQUES PERMANENTS STATION ─── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7">
          <RevenueEvolutionChart
            title="Évolution du CA Carburant"
            subtitle={`Période : ${bounds.label} • Basé sur les relèves index pompistes`}
            series={revenueSeries}
            totalAmount={caPeriodTheorique}
            evolution={caEvolution}
            comparisonLabel={bounds.comparisonLabel}
            accentColor="#ea580c"
          />
        </div>
        <div className="lg:col-span-5">
          <CategoryDonutChart
            title="Répartition des Ventes par Carburant"
            subtitle="Super, Gasoil, Pétrole et autres produits"
            slices={fuelDonutSlices}
          />
        </div>
      </div>

      <ReceiptsExpensesHistogram
        title="Recettes Encaissées vs Dépenses Station"
        subtitle={`Flux encaissés aux pompes vs charges (${bounds.label})`}
        buckets={receiptsVsExpensesSeries}
        totalRecettes={caPeriodReel}
        totalDepenses={totalDepensesPeriod}
      />

      {/* ─── DÉCOMPTE DES ENCAISSEMENTS PAR MOYEN DE PAIEMENT ─── */}
      <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-sm">
        <h3 className="font-black text-slate-900 text-sm uppercase tracking-wider mb-4 flex items-center gap-2">
          <DollarSign className="w-4 h-4 text-emerald-600" />
          Répartition des Règlements Encaissés ({bounds.label})
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="p-4 bg-emerald-50/60 rounded-2xl border border-emerald-200/60 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-emerald-100 text-emerald-700 rounded-xl">
                <DollarSign className="w-5 h-5" />
              </div>
              <div>
                <p className="text-xs font-bold text-slate-500">Espèces Caisse</p>
                <p className="text-lg font-black text-slate-900 font-mono">{fmt(especesPeriod)}</p>
              </div>
            </div>
            <span className="text-xs font-bold text-emerald-700">
              {caPeriodReel > 0 ? Math.round((especesPeriod / caPeriodReel) * 100) : 0}%
            </span>
          </div>

          <div className="p-4 bg-amber-50/60 rounded-2xl border border-amber-200/60 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-amber-100 text-amber-700 rounded-xl">
                <Smartphone className="w-5 h-5" />
              </div>
              <div>
                <p className="text-xs font-bold text-slate-500">MTN MoMo / Moov</p>
                <p className="text-lg font-black text-slate-900 font-mono">{fmt(momoPeriod)}</p>
              </div>
            </div>
            <span className="text-xs font-bold text-amber-700">
              {caPeriodReel > 0 ? Math.round((momoPeriod / caPeriodReel) * 100) : 0}%
            </span>
          </div>

          <div className="p-4 bg-blue-50/60 rounded-2xl border border-blue-200/60 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-blue-100 text-blue-700 rounded-xl">
                <CreditCard className="w-5 h-5" />
              </div>
              <div>
                <p className="text-xs font-bold text-slate-500">Bons & Crédits Flottes</p>
                <p className="text-lg font-black text-slate-900 font-mono">{fmt(creditPeriod)}</p>
              </div>
            </div>
            <span className="text-xs font-bold text-blue-700">
              {caPeriodReel > 0 ? Math.round((creditPeriod / caPeriodReel) * 100) : 0}%
            </span>
          </div>
        </div>
      </div>

      {/* ─── SUIVI DES CUVES DE STOCKAGE ─── */}
      <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-sm space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="font-black text-slate-900 text-base">État des Cuves de Carburant</h3>
            <p className="text-xs text-slate-500">
              Volume physique actuellement stocké vs Capacité nominale
            </p>
          </div>
          <span className="text-xs text-slate-400 font-mono">{cuves.length} cuve(s)</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {cuves.map((c) => {
            const remplissage = c.capacite > 0 ? Math.round((c.stock_actuel / c.capacite) * 100) : 0
            const isBas = Number(c.stock_actuel) <= Number(c.niveau_min)

            return (
              <div
                key={c.id}
                className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <span className="font-black text-slate-900 text-sm">{c.nom}</span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      isBas ? 'bg-rose-100 text-rose-800' : 'bg-emerald-100 text-emerald-800'
                    }`}
                  >
                    {isBas ? 'SEUIL CRITIQUE' : `${remplissage}%`}
                  </span>
                </div>

                <div className="text-xs font-bold text-orange-600">{c.produit}</div>

                <div className="w-full bg-slate-200 rounded-full h-3 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${
                      remplissage < 20
                        ? 'bg-rose-500'
                        : remplissage < 40
                        ? 'bg-amber-500'
                        : 'bg-orange-500'
                    }`}
                    style={{ width: `${Math.min(100, remplissage)}%` }}
                  />
                </div>

                <div className="flex justify-between text-xs font-mono">
                  <span className="text-slate-500">
                    Disponible : <strong>{fmtVol(c.stock_actuel)}</strong>
                  </span>
                  <span className="text-slate-400">Cap : {fmtVol(c.capacite)}</span>
                </div>
              </div>
            )
          })}
        </div>
      </div>

      {/* ─── DÉTAIL PAR TYPE DE CARBURANT & JAUGEAGES ─── */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-sm">
          <h3 className="font-black text-slate-900 text-sm uppercase tracking-wider mb-4">
            Ventes de Carburant par Produit ({bounds.label})
          </h3>
          {Object.keys(carburantsMap || {}).length === 0 ? (
            <p className="text-xs text-slate-400 py-6 text-center">
              Aucun shift clôturé sur la période sélectionnée.
            </p>
          ) : (
            <div className="space-y-3">
              {Object.entries(carburantsMap || {}).map(([prod, val]) => (
                <div
                  key={prod}
                  className="p-3 bg-slate-50 rounded-2xl border border-slate-100 flex items-center justify-between"
                >
                  <div>
                    <p className="font-black text-slate-900 text-xs">{prod}</p>
                    <p className="text-[11px] text-orange-600 font-mono font-bold mt-0.5">
                      {fmtVol(val.vol)} distribués
                    </p>
                  </div>
                  <p className="text-sm font-black text-slate-900 font-mono">{fmt(val.ca)}</p>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-sm">
          <h3 className="font-black text-slate-900 text-sm uppercase tracking-wider mb-4">
            Derniers Jaugeages Réalisés
          </h3>
          {jaugeagesRecent.length === 0 ? (
            <p className="text-xs text-slate-400 py-6 text-center">
              Aucun jaugeage récent enregistré.
            </p>
          ) : (
            <div className="space-y-2">
              {jaugeagesRecent.slice(0, 5).map((j) => {
                const ec = Number(j.ecart_volume || 0)
                return (
                  <div
                    key={j.id}
                    className="p-2.5 bg-slate-50 rounded-xl border border-slate-100 flex items-center justify-between text-xs"
                  >
                    <div>
                      <span className="font-bold text-slate-900">{j.cuve_nom}</span>
                      <span className="text-[10px] text-slate-400 ml-2">({j.date_jaugeage})</span>
                    </div>
                    <span
                      className={`font-mono font-bold ${
                        ec < 0 ? 'text-rose-600' : ec > 0 ? 'text-blue-600' : 'text-emerald-600'
                      }`}
                    >
                      Écart : {ec > 0 ? '+' : ''}
                      {fmtVol(ec)}
                    </span>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>

      {/* ─── TARIFS OFFICIELS CARBURANTS (Sans affichage de marge) ─── */}
      <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="font-black text-slate-900 text-base flex items-center gap-2">
              <Fuel className="w-5 h-5 text-orange-600" />
              Tarifs Officiels à la Pompe par Carburant
            </h3>
            <p className="text-xs text-slate-500">
              Prix réglementés TTC, base HT et statut fiscal appliqué en station
            </p>
          </div>
          <button
            onClick={() => navigate(`/app/${sectorSlug || 'station-service'}/pompes-cuves`)}
            className="text-xs font-bold text-orange-600 hover:text-orange-700 flex items-center gap-1 self-start sm:self-auto"
          >
            Gérer les tarifs <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {fuelConfigs.map((f) => {
            const puVenteTTC = f.prix_vente
            const isTax = f.is_tva_applicable
            const tauxTva = isTax ? f.taux_tva : 0
            const puVenteHT =
              isTax && tauxTva > 0
                ? Math.round((puVenteTTC / (1 + tauxTva / 100)) * 100) / 100
                : puVenteTTC

            return (
              <div
                key={f.code}
                className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-2"
              >
                <div className="flex items-center justify-between">
                  <span className="font-black text-slate-900 text-sm">{f.nom}</span>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-200 text-slate-700">
                    {f.code}
                  </span>
                </div>
                <div className="p-3 bg-white rounded-xl border border-slate-200">
                  <span className="text-[10px] text-slate-400 block font-bold">
                    Prix Vente Officiel TTC
                  </span>
                  <span className="text-lg font-black text-slate-900 font-mono mt-0.5 block">
                    {fmt(puVenteTTC)} / L
                  </span>
                  <span className="text-[10px] text-slate-500">
                    HT : {fmt(puVenteHT)} {isTax && tauxTva > 0 ? `(+${tauxTva}% TVA)` : '(Exonéré)'}
                  </span>
                </div>
              </div>
            )
          })}
        </div>
      </div>

      {/* ─── DERNIÈRES RÉCEPTIONS CITERNES ─── */}
      <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="font-black text-slate-900 text-base flex items-center gap-2">
              <Truck className="w-5 h-5 text-emerald-600" />
              Derniers Dépotages Camion-Citerne
            </h3>
            <p className="text-xs text-slate-500">
              Historique récent des livraisons, volumes dépotés et contrôle des écarts de livraison
            </p>
          </div>
          <button
            onClick={() => navigate(`/app/${sectorSlug || 'station-service'}/pompes-cuves`)}
            className="text-xs font-bold text-orange-600 hover:text-orange-700 flex items-center gap-1 self-start sm:self-auto"
          >
            Voir tous les approvisionnements <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {receptionsRecent.length === 0 ? (
          <p className="text-xs text-slate-400 py-6 text-center">
            Aucune réception de camion-citerne enregistrée.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-100 text-slate-500 font-semibold uppercase">
                <tr>
                  <th className="p-2.5">Date / Réf</th>
                  <th className="p-2.5">Fournisseur</th>
                  <th className="p-2.5">Cuve Réceptrice</th>
                  <th className="p-2.5 text-right">Volume Dépoté</th>
                  <th className="p-2.5 text-right">Écart Livraison</th>
                  <th className="p-2.5 text-right">Montant Total</th>
                  <th className="p-2.5 text-center">Statut</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {receptionsRecent.map((r) => {
                  const ec = Number(r.ecart_livraison || 0)
                  return (
                    <tr key={r.id} className="hover:bg-slate-50 transition">
                      <td className="p-2.5 whitespace-nowrap">
                        <span className="font-bold text-slate-900">{r.reference}</span>
                        <div className="text-[10px] text-slate-400">{r.date_reception}</div>
                      </td>
                      <td className="p-2.5 font-bold text-slate-700">{r.fournisseur_nom}</td>
                      <td className="p-2.5 text-orange-600 font-bold">
                        {r.cuve_nom} ({r.produit})
                      </td>
                      <td className="p-2.5 text-right font-mono font-black text-emerald-700">
                        {fmtVol(r.quantite_recue)}
                      </td>
                      <td
                        className={`p-2.5 text-right font-mono font-black ${
                          ec < 0 ? 'text-rose-600' : ec > 0 ? 'text-blue-600' : 'text-slate-400'
                        }`}
                      >
                        {ec > 0 ? '+' : ''}
                        {fmtVol(ec)}
                      </td>
                      <td className="p-2.5 text-right font-mono font-bold text-slate-900">
                        {fmt(r.montant_total)}
                      </td>
                      <td className="p-2.5 text-center">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            r.statut === 'AVEC_ECART'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-emerald-100 text-emerald-800'
                          }`}
                        >
                          {r.statut}
                        </span>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ─── MODALE FICHE JOURNALIÈRE ─── */}
      <StationDailyFuelSheetModal
        isOpen={showDailySheet}
        onClose={() => setShowDailySheet(false)}
        companyId={companyId || ''}
        company={company}
      />
    </div>
  )
}
export default StationDashboardPage
