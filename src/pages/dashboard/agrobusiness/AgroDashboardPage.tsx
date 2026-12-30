// =============================================================================
// GESTIO 229 SaaS — Agro-Business & Élevage : Tableau de Bord Décisionnel
// Consolidation multi-exploitations, centre d'alertes unifié & exports PDF/Excel
// =============================================================================

import React, { useState, useEffect, useCallback, useMemo } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import {
  Sprout, AlertTriangle, RefreshCw, FileText, FileSpreadsheet,
  ArrowRight, Layers, Package, Calendar, Fish, ShieldAlert, Scale, Wrench, Wallet, Sparkles
} from 'lucide-react'
import { useAuthStore } from '../../../store/authStore'
import { useUIStore } from '../../../store/uiStore'
import { useTenant } from '../../../hooks/useTenant'
import { extractCotonouDate } from '../../../services/hubFinancialService'
import {
  SectorPeriodPreset,
  computePeriodBounds,
  calcPercentEvolution,
  buildDailyRevenueSeries,
  buildCategoryDistribution,
  buildReceiptsVsExpensesSeries,
  getCotonouTodayStr,
} from '../../../lib/sectorDashboardMetrics'
import { SectorPeriodFilterBar } from '../../../components/dashboard/sector/SectorPeriodFilterBar'
import {
  RevenueEvolutionChart,
  CategoryDonutChart,
  ReceiptsExpensesHistogram,
  EvolutionPill,
} from '../../../components/dashboard/sector/SectorChartsSuite'
import { showModal } from '../../../components/modals/CustomModalGestio'
import { seedAgroDemoDataset } from '../../../services/agrobusiness/agroSeedDemoService'
import {
  AgroExploitation,
  AgroAtelier,
  AgroLot,
  AgroTache,
  fetchExploitations,
  fetchAteliers,
  fetchAgroLots,
  fetchAgroTaches,
} from '../../../services/agrobusiness/agroCoreService'
import {
  AgroIntrantLot,
  AgroIntrantMouvement,
  AgroStockCommercialisable,
  AgroStockProduction,
  fetchIntrantsLots,
  fetchIntrantsMouvements,
  fetchStockCommercialisable,
  fetchStockProduction,
} from '../../../services/agrobusiness/agroStocksService'
import {
  AgroCampagneCulture,
  AgroInterventionCulturale,
  AgroPiscicultureCycle,
  AgroPiscicultureEau,
  AgroPisciculturePeche,
  AgroRecolte,
  fetchCampagnesCultures,
  fetchInterventionsCulturales,
  fetchRecoltes,
  fetchCyclesPiscicoles,
  fetchMesuresEau,
  fetchPechesPiscicoles,
} from '../../../services/agrobusiness/agroCulturesPiscicultureService'
import {
  AgroAvicultureBande,
  AgroAviculturePesee,
  AgroAvicultureSuiviQuotidien,
  AgroPondeusesCollecte,
  AgroSanitaireEvenement,
  fetchBandesAviculture,
  fetchSuivisAvicoles,
  fetchPeseesAvicoles,
  fetchCollectesOeufs,
  fetchSanitaireEvenements,
} from '../../../services/agrobusiness/agroElevageService'
import {
  AgroImputationFinanciere,
  AgroMateriel,
  AgroMaterielJournal,
  AgroPointageMainOeuvre,
  fetchImputationsFinancieres,
  fetchMateriels,
  fetchMaterielsJournaux,
  fetchPointagesMainOeuvre,
} from '../../../services/agrobusiness/agroOperationsFinancesService'
import { computeAgroRentabiliteReport } from '../../../services/agrobusiness/agroRentabiliteService'
import {
  AgroAlertSeverity,
  computeAgroExecutiveSummary,
  computeAgroUnifiedAlerts,
  exportAgroRentabiliteExcelCsv,
  exportAgroRentabilitePdf,
} from '../../../services/agrobusiness/agroDashboardAlertsExportService'

const fmt = (n: number) => `${Math.round(Number(n) || 0).toLocaleString('fr-FR')} FCFA`
const clsx = (...c: Array<string | false | null | undefined>) => c.filter(Boolean).join(' ')

export default function AgroDashboardPage() {
  const { user, company } = useAuthStore()
  const { toast } = useUIStore()
  const { companyId } = useTenant()
  const navigate = useNavigate()
  const location = useLocation()

  const [loading, setLoading] = useState(true)
  const [exploitationId, setExploitationId] = useState('')
  const [alertSeverityFilter, setAlertSeverityFilter] = useState<'TOUTES' | AgroAlertSeverity>('TOUTES')
  const [periodPreset, setPeriodPreset] = useState<SectorPeriodPreset>('month')
  const [customStart, setCustomStart] = useState<string>(() => getCotonouTodayStr())
  const [customEnd, setCustomEnd] = useState<string>(() => getCotonouTodayStr())
  const bounds = useMemo(
    () => computePeriodBounds(periodPreset, customStart, customEnd),
    [periodPreset, customStart, customEnd]
  )

  const [exploitations, setExploitations] = useState<AgroExploitation[]>([])
  const [ateliers, setAteliers] = useState<AgroAtelier[]>([])
  const [lots, setLots] = useState<AgroLot[]>([])
  const [taches, setTaches] = useState<AgroTache[]>([])
  const [intrants, setIntrants] = useState<AgroIntrantLot[]>([])
  const [intrantMvts, setIntrantMvts] = useState<AgroIntrantMouvement[]>([])
  const [commercialisables, setCommercialisables] = useState<AgroStockCommercialisable[]>([])
  const [productions, setProductions] = useState<AgroStockProduction[]>([])
  const [campagnes, setCampagnes] = useState<AgroCampagneCulture[]>([])
  const [interventions, setInterventions] = useState<AgroInterventionCulturale[]>([])
  const [recoltes, setRecoltes] = useState<AgroRecolte[]>([])
  const [bandes, setBandes] = useState<AgroAvicultureBande[]>([])
  const [suivisAvicoles, setSuivisAvicoles] = useState<AgroAvicultureSuiviQuotidien[]>([])
  const [pesees, setPesees] = useState<AgroAviculturePesee[]>([])
  const [collectes, setCollectes] = useState<AgroPondeusesCollecte[]>([])
  const [cyclesPisc, setCyclesPisc] = useState<AgroPiscicultureCycle[]>([])
  const [mesuresEau, setMesuresEau] = useState<AgroPiscicultureEau[]>([])
  const [pechesPisc, setPechesPisc] = useState<AgroPisciculturePeche[]>([])
  const [sanitaires, setSanitaires] = useState<AgroSanitaireEvenement[]>([])
  const [materiels, setMateriels] = useState<AgroMateriel[]>([])
  const [matJournaux, setMatJournaux] = useState<AgroMaterielJournal[]>([])
  const [pointagesMO, setPointagesMO] = useState<AgroPointageMainOeuvre[]>([])
  const [imputations, setImputations] = useState<AgroImputationFinanciere[]>([])

  const loadAll = useCallback(async () => {
    if (!companyId) return
    setLoading(true)
    try {
      const [
        exp, atl, lts, tch, ints, intM, comm, prod,
        cmp, intv, rec, bds, svAv, pes, cols, cyp, eau, pcp,
        san, mats, mjrn, pmo, imps,
      ] = await Promise.all([
        fetchExploitations(companyId),
        fetchAteliers(companyId),
        fetchAgroLots(companyId),
        fetchAgroTaches(companyId),
        fetchIntrantsLots(companyId),
        fetchIntrantsMouvements(companyId),
        fetchStockCommercialisable(companyId),
        fetchStockProduction(companyId),
        fetchCampagnesCultures(companyId),
        fetchInterventionsCulturales(companyId),
        fetchRecoltes(companyId),
        fetchBandesAviculture(companyId),
        fetchSuivisAvicoles(companyId),
        fetchPeseesAvicoles(companyId),
        fetchCollectesOeufs(companyId),
        fetchCyclesPiscicoles(companyId),
        fetchMesuresEau(companyId),
        fetchPechesPiscicoles(companyId),
        fetchSanitaireEvenements(companyId),
        fetchMateriels(companyId),
        fetchMaterielsJournaux(companyId),
        fetchPointagesMainOeuvre(companyId),
        fetchImputationsFinancieres(companyId),
      ])
      setExploitations(exp)
      setAteliers(atl)
      setLots(lts)
      setTaches(tch)
      setIntrants(ints)
      setIntrantMvts(intM)
      setCommercialisables(comm)
      setProductions(prod)
      setCampagnes(cmp)
      setInterventions(intv)
      setRecoltes(rec)
      setBandes(bds)
      setSuivisAvicoles(svAv)
      setPesees(pes)
      setCollectes(cols)
      setCyclesPisc(cyp)
      setMesuresEau(eau)
      setPechesPisc(pcp)
      setSanitaires(san)
      setMateriels(mats)
      setMatJournaux(mjrn)
      setPointagesMO(pmo)
      setImputations(imps)
    } catch (err: any) {
      toast.error('Erreur chargement tableau de bord agro', err.message)
    } finally {
      setLoading(false)
    }
  }, [companyId, toast])

  useEffect(() => {
    loadAll()
  }, [loadAll])

  const exec = useMemo(
    () =>
      computeAgroExecutiveSummary({
        exploitations,
        ateliers,
        lots,
        campagnes,
        bandes,
        cyclesPisc,
        commercialisables,
        productions,
        pointagesMO,
        exploitationId: exploitationId || null,
      }),
    [exploitations, ateliers, lots, campagnes, bandes, cyclesPisc, commercialisables, productions, pointagesMO, exploitationId]
  )

  const report = useMemo(
    () =>
      computeAgroRentabiliteReport({
        exploitations,
        ateliers,
        lots,
        imputations,
        intrantMouvements: intrantMvts,
        bandesAvicoles: bandes,
        peseesAvicoles: pesees,
        collectesOeufs: collectes,
        cyclesPiscicoles: cyclesPisc,
        pechesPiscicoles: pechesPisc,
        campagnesCultures: campagnes,
        interventionsCulturales: interventions,
        recoltesCultures: recoltes,
        sanitaireEvenements: sanitaires,
        pointagesMO,
        materielsJournaux: matJournaux,
        commercialisables,
        productions,
        exploitationId: exploitationId || null,
        modeRepartitionFraisCommuns: 'PRORATA_CHARGES',
      }),
    [
      exploitations, ateliers, lots, imputations, intrantMvts, bandes, pesees, collectes,
      cyclesPisc, pechesPisc, campagnes, interventions, recoltes, sanitaires, pointagesMO,
      matJournaux, commercialisables, productions, exploitationId,
    ]
  )

  const alerts = useMemo(
    () =>
      computeAgroUnifiedAlerts({
        taches,
        intrants,
        commercialisables,
        interventions,
        sanitaires,
        suivisAvicoles,
        bandes,
        mesuresEau,
        cyclesPisc,
        materiels,
        exploitationId: exploitationId || null,
      }),
    [taches, intrants, commercialisables, interventions, sanitaires, suivisAvicoles, bandes, mesuresEau, cyclesPisc, materiels, exploitationId]
  )

  const goAgroRoute = (subRoute: string) => {
    const base = location.pathname.replace(/\/(tableau-bord|dashboard)\/?$/, '')
    navigate(`${base}/${subRoute}`)
  }

  const handleLoadDemo = async () => {
    if (!companyId) return
    const ok = await showModal({
      type: 'info',
      title: 'Charger une ferme de démonstration ?',
      message: 'Cette action crée une exploitation de test multi-ateliers (Cultures, Poulets, Pondeuses, Pisciculture, Aliments, RH) isolée sur votre entreprise.',
      confirmText: 'Charger Démo',
    })
    if (!ok) return
    try {
      const res = await seedAgroDemoDataset(
        companyId,
        { userId: user?.id, userName: user?.full_name || user?.email || 'Responsable', userRole: user?.role || 'gerant' },
        user
      )
      toast.info('Jeu de données démo', res.message)
      loadAll()
    } catch (err: any) {
      toast.error('Erreur chargement démo', err.message)
    }
  }

  const expNom = exploitations.find((x) => x.id === exploitationId)?.nom || 'Toutes exploitations'
  const filteredAlerts = alerts.filter((a) => alertSeverityFilter === 'TOUTES' || a.severity === alertSeverityFilter)
  const critiquesCount = alerts.filter((a) => a.severity === 'CRITIQUE').length

  const scopedImputations = useMemo(() => {
    return imputations.filter((imp: any) => !exploitationId || imp.exploitation_id === exploitationId)
  }, [imputations, exploitationId])

  const isRecetteImp = (imp: any) => {
    const t = String(imp.sens || imp.type_operation || imp.type || '').toUpperCase()
    return t.includes('RECETTE') || t.includes('VENTE') || t.includes('ENTREE') || t.includes('PRODUIT')
  }

  const getImpDate = (imp: any) =>
    extractCotonouDate(imp.date_operation || imp.date_imputation, imp.created_at)

  const agroRecettesPeriod = useMemo(
    () =>
      scopedImputations.filter((imp) => {
        if (!isRecetteImp(imp)) return false
        const d = getImpDate(imp)
        return d >= bounds.startStr && d <= bounds.endStr
      }),
    [scopedImputations, bounds.startStr, bounds.endStr]
  )

  const agroRecettesPrev = useMemo(
    () =>
      scopedImputations.filter((imp) => {
        if (!isRecetteImp(imp)) return false
        const d = getImpDate(imp)
        return d >= bounds.prevStartStr && d <= bounds.prevEndStr
      }),
    [scopedImputations, bounds.prevStartStr, bounds.prevEndStr]
  )

  const agroChargesPeriod = useMemo(
    () =>
      scopedImputations.filter((imp) => {
        if (isRecetteImp(imp)) return false
        const d = getImpDate(imp)
        return d >= bounds.startStr && d <= bounds.endStr
      }),
    [scopedImputations, bounds.startStr, bounds.endStr]
  )

  const totalRecettesPeriod = useMemo(
    () => agroRecettesPeriod.reduce((s, x: any) => s + (Number(x.montant) || 0), 0),
    [agroRecettesPeriod]
  )
  const totalRecettesPrev = useMemo(
    () => agroRecettesPrev.reduce((s, x: any) => s + (Number(x.montant) || 0), 0),
    [agroRecettesPrev]
  )
  const agroEvolution = useMemo(
    () => calcPercentEvolution(totalRecettesPeriod, totalRecettesPrev),
    [totalRecettesPeriod, totalRecettesPrev]
  )
  const totalChargesPeriod = useMemo(
    () => agroChargesPeriod.reduce((s, x: any) => s + (Number(x.montant) || 0), 0),
    [agroChargesPeriod]
  )
  const agroRevenueSeries = useMemo(
    () =>
      buildDailyRevenueSeries(
        agroRecettesPeriod,
        bounds,
        getImpDate,
        (x: any) => Number(x.montant) || 0,
        (x: any) => x.created_at
      ),
    [agroRecettesPeriod, bounds]
  )
  const agroCategorySlices = useMemo(
    () =>
      buildCategoryDistribution(
        agroRecettesPeriod,
        (x: any) => x.atelier_nom || x.categorie || 'Production Agro',
        (x: any) => Number(x.montant) || 0
      ),
    [agroRecettesPeriod]
  )
  const agroHistogram = useMemo(
    () =>
      buildReceiptsVsExpensesSeries(
        agroRecettesPeriod,
        agroChargesPeriod,
        bounds,
        getImpDate,
        (x: any) => Number(x.montant) || 0,
        getImpDate,
        (x: any) => Number(x.montant) || 0
      ),
    [agroRecettesPeriod, agroChargesPeriod, bounds]
  )

  return (
    <div className="p-4 sm:p-6 max-w-7xl mx-auto space-y-6">
      {/* En-tête */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-slate-900 dark:text-white flex items-center gap-2.5">
            <Sprout className="w-7 h-7 text-emerald-600" />
            Pilotage Agro-Business & Élevage
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Bonjour {user?.full_name || 'Responsable'} — Vue consolidée de vos cultures, élevages, stocks, alertes et recettes d'exploitation
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {!loading && exploitations.length === 0 && (
            <button
              onClick={handleLoadDemo}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-500 text-white text-xs font-bold hover:bg-amber-600"
            >
              <Sparkles className="w-4 h-4" /> Charger Démo Ferme
            </button>
          )}
          <select
            value={exploitationId}
            onChange={(e) => setExploitationId(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold"
          >
            <option value="">Toutes les exploitations ({exploitations.length})</option>
            {exploitations.map((x) => (
              <option key={x.id} value={x.id}>{x.nom}</option>
            ))}
          </select>
          <button
            onClick={() => {
              exportAgroRentabilitePdf(report, alerts, { companyName: company?.name, exploitationNom: expNom })
              toast.success('PDF généré', 'Le rapport consolidé Agro-Business a été téléchargé.')
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold hover:bg-rose-700"
          >
            <FileText className="w-4 h-4" /> Export PDF
          </button>
          <button
            onClick={() => {
              exportAgroRentabiliteExcelCsv(report, { companyName: company?.name, exploitationNom: expNom })
              toast.success('Export Excel généré', 'Le classeur CSV compatible Excel a été téléchargé.')
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700"
          >
            <FileSpreadsheet className="w-4 h-4" /> Export Excel
          </button>
          <button
            onClick={loadAll}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold"
          >
            <RefreshCw className={clsx('w-4 h-4', loading && 'animate-spin')} />
          </button>
        </div>
      </div>

      {/* Filtre de Période */}
      <SectorPeriodFilterBar
        preset={periodPreset}
        onPresetChange={setPeriodPreset}
        customStart={customStart}
        customEnd={customEnd}
        onCustomStartChange={setCustomStart}
        onCustomEndChange={setCustomEnd}
        bounds={bounds}
      />

      {/* KPIs Exécutifs (Zéro marge affichée) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-1">
          <div className="text-xs font-bold text-slate-500">Chiffre d’Affaires ({bounds.label})</div>
          <div className="text-2xl font-black text-emerald-600">{fmt(totalRecettesPeriod)}</div>
          <div className="flex items-center justify-between gap-2 pt-0.5">
            <EvolutionPill evolution={agroEvolution} comparisonLabel={bounds.comparisonLabel} />
          </div>
          <div className="text-[11px] text-slate-500">
            Charges période : <strong className="text-rose-600">{fmt(totalChargesPeriod)}</strong>
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
          <div className="text-xs font-bold text-slate-500">Ateliers & Production Active</div>
          <div className="text-2xl font-black mt-1">{exec.nbAteliersActifs} ateliers</div>
          <div className="text-[11px] text-slate-500">
            {exec.nbCampagnesActives} cultures ({exec.surfaceActiveHa} ha) · {exec.nbBandesActives} bandes · {exec.nbCyclesPiscActifs} bassins
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
          <div className="text-xs font-bold text-slate-500">Cheptel Vivant vs Commercialisable</div>
          <div className="text-2xl font-black mt-1 text-blue-600">{exec.cheptelVivantEstime.toLocaleString('fr-FR')} vivant</div>
          <div className="text-[11px] text-slate-500">
            Libéré vendable : <strong className="text-emerald-600">{exec.stockCommercialisableDispo.toLocaleString('fr-FR')}</strong> · Production : {exec.stockProductionRestant.toLocaleString('fr-FR')}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
          <div className="text-xs font-bold text-slate-500">Centre d’Alertes</div>
          <div className={clsx('text-2xl font-black mt-1', critiquesCount > 0 ? 'text-rose-600' : 'text-emerald-600')}>
            {alerts.length} alertes
          </div>
          <div className="text-[11px] text-slate-500">
            {critiquesCount} critique(s) · Vérification terrain humaine requise
          </div>
        </div>
      </div>

      {/* Accès rapides Métiers */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5">
        {[
          { label: 'Exploitations', route: 'exploitations', icon: Sprout },
          { label: 'Calendrier', route: 'calendrier-taches', icon: Calendar },
          { label: 'Agriculture', route: 'agriculture', icon: Sprout },
          { label: 'Aviculture', route: 'aviculture', icon: Layers },
          { label: 'Pisciculture', route: 'pisciculture', icon: Fish },
          { label: 'Stocks 3 Reg.', route: 'stocks', icon: Package },
          { label: 'Aliments & RH', route: 'operations', icon: Wrench },
          { label: 'Rentabilité', route: 'rentabilite', icon: Scale },
        ].map((q) => {
          const Icon = q.icon
          return (
            <button
              key={q.route}
              onClick={() => goAgroRoute(q.route)}
              className="flex flex-col items-center justify-center gap-1.5 p-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-emerald-500 hover:bg-emerald-50/40 dark:hover:bg-emerald-950/20 text-xs font-bold transition"
            >
              <Icon className="w-4 h-4 text-emerald-600" />
              <span>{q.label}</span>
            </button>
          )
        })}
      </div>

      {/* Graphiques Permanents Agro-Business */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7">
          <RevenueEvolutionChart
            title="Évolution des Recettes Agro-Business"
            subtitle={`Période : ${bounds.label} • ${expNom}`}
            series={agroRevenueSeries}
            totalAmount={totalRecettesPeriod}
            evolution={agroEvolution}
            comparisonLabel={bounds.comparisonLabel}
            accentColor="#10b981"
          />
        </div>
        <div className="lg:col-span-5">
          <CategoryDonutChart
            title="Répartition des Recettes par Atelier"
            subtitle="Cultures, élevages et ventes commercialisables"
            slices={agroCategorySlices}
          />
        </div>
      </div>

      <ReceiptsExpensesHistogram
        title="Recettes vs Charges d'Exploitation"
        subtitle={`Imputations financières réelles sur ${bounds.label}`}
        buckets={agroHistogram}
        totalRecettes={totalRecettesPeriod}
        totalDepenses={totalChargesPeriod}
        depensesLabel="Charges"
      />

      {/* Grille principale : Centre d'alertes + Comparatif Ateliers */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Centre d'Alertes */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-black text-base flex items-center gap-2">
              <ShieldAlert className="w-5 h-5 text-amber-600" />
              Alertes Terrain, Stocks & Échéances
            </h2>
            <div className="flex gap-1 text-[11px]">
              {(['TOUTES', 'CRITIQUE', 'ATTENTION'] as const).map((s) => (
                <button
                  key={s}
                  onClick={() => setAlertSeverityFilter(s)}
                  className={clsx(
                    'px-2.5 py-1 rounded-lg font-bold',
                    alertSeverityFilter === s ? 'bg-slate-900 text-white dark:bg-emerald-600' : 'bg-slate-100 dark:bg-slate-800 text-slate-600'
                  )}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
          <p className="text-[11px] text-slate-400">
            Les alertes sanitaires, hydriques ou de mortalité signalent des écarts à vérifier par un humain ou un vétérinaire/agronome, sans poser de diagnostic automatique.
          </p>
          <div className="space-y-2.5 max-h-[380px] overflow-y-auto pr-1">
            {filteredAlerts.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">Aucune alerte active sur ce périmètre.</div>
            ) : (
              filteredAlerts.map((al) => (
                <div
                  key={al.id}
                  onClick={() => goAgroRoute(al.targetRoute)}
                  className={clsx(
                    'p-3 rounded-xl border cursor-pointer transition flex items-start justify-between gap-3',
                    al.severity === 'CRITIQUE'
                      ? 'bg-rose-50/70 dark:bg-rose-950/20 border-rose-200 dark:border-rose-900'
                      : 'bg-amber-50/60 dark:bg-amber-950/20 border-amber-200 dark:border-amber-900'
                  )}
                >
                  <div className="space-y-0.5 text-xs">
                    <div className="font-bold flex items-center gap-1.5">
                      <AlertTriangle className={clsx('w-3.5 h-3.5', al.severity === 'CRITIQUE' ? 'text-rose-600' : 'text-amber-600')} />
                      {al.title}
                    </div>
                    <div className="text-[11px] text-slate-600 dark:text-slate-300">{al.detail}</div>
                  </div>
                  <ArrowRight className="w-4 h-4 text-slate-400 flex-shrink-0 mt-1" />
                </div>
              ))
            )}
          </div>
        </div>

        {/* Performance par Atelier */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-black text-base flex items-center gap-2">
              <Wallet className="w-5 h-5 text-emerald-600" />
              Performance Comparée des Ateliers
            </h2>
            <button onClick={() => goAgroRoute('rentabilite')} className="text-xs font-bold text-emerald-600 hover:underline">
              Voir détail P&L →
            </button>
          </div>
          <div className="space-y-3 max-h-[410px] overflow-y-auto pr-1">
            {report.ateliers.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">
                Aucun atelier créé. Commencez par configurer votre exploitation dans Exploitations & Installations.
              </div>
            ) : (
              report.ateliers.map((a) => {
                const maxVal = Math.max(1, ...report.ateliers.map((x) => Math.max(x.recettes_totales, x.charges_totales)))
                const wRec = Math.min(100, Math.round((a.recettes_totales / maxVal) * 100))
                const wChg = Math.min(100, Math.round((a.charges_totales / maxVal) * 100))
                return (
                  <div key={a.atelier_id} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/40 space-y-2 text-xs">
                    <div className="flex justify-between items-center">
                      <div>
                        <span className="font-black">{a.atelier_nom}</span>
                        <span className="text-[11px] text-slate-400 ml-2">{a.exploitation_nom}</span>
                      </div>
                      <span className="font-black text-emerald-700">
                        {fmt(a.recettes_totales)}
                      </span>
                    </div>
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 text-[10px]">
                        <span className="w-16 text-slate-500">Recettes</span>
                        <div className="flex-1 h-2 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden">
                          <div className="h-full bg-emerald-500 rounded-full" style={{ width: `${wRec}%` }} />
                        </div>
                        <span className="w-24 text-right font-bold">{fmt(a.recettes_totales)}</span>
                      </div>
                      <div className="flex items-center gap-2 text-[10px]">
                        <span className="w-16 text-slate-500">Charges</span>
                        <div className="flex-1 h-2 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden">
                          <div className="h-full bg-rose-500 rounded-full" style={{ width: `${wChg}%` }} />
                        </div>
                        <span className="w-24 text-right font-bold">{fmt(a.charges_totales)}</span>
                      </div>
                    </div>
                  </div>
                )
              })
            )}
          </div>
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex justify-between text-xs text-slate-500">
            <span>Stock commercialisable invendu (indicatif hors P&L) :</span>
            <strong className="text-amber-600">{fmt(report.valeur_stock_commercialisable_invendu_vente)}</strong>
          </div>
        </div>
      </div>
    </div>
  )
}
