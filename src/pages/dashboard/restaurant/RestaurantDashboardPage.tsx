import React, { useState, useEffect, useCallback, useMemo } from 'react'
import {
  UtensilsCrossed,
  TrendingUp,
  Users,
  DollarSign,
  ChefHat,
  Wine,
  Flame,
  ShoppingBag,
  RefreshCw,
  Trash2,
} from 'lucide-react'
import { useTenant } from '../../../hooks/useTenant'
import { formatFCFA } from '../../../utils/tax'
import { Link } from 'react-router-dom'
import clsx from 'clsx'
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
  HorizontalRankBarChart,
  EvolutionPill,
} from '../../../components/dashboard/sector/SectorChartsSuite'

const fmt = (n: number) => formatFCFA(n)

export const RestaurantDashboardPage: React.FC = () => {
  const { companyId, sectorSlug, supabaseTenant } = useTenant()

  const [loading, setLoading] = useState(true)
  const [periodPreset, setPeriodPreset] = useState<SectorPeriodPreset>('month')
  const [customStart, setCustomStart] = useState<string>(() => getCotonouTodayStr())
  const [customEnd, setCustomEnd] = useState<string>(() => getCotonouTodayStr())

  const bounds = useMemo(
    () => computePeriodBounds(periodPreset, customStart, customEnd),
    [periodPreset, customStart, customEnd]
  )

  const [tables, setTables] = useState<any[]>([])
  const [commandes, setCommandes] = useState<any[]>([])
  const [kdsLignes, setKdsLignes] = useState<any[]>([])
  const [allLignes, setAllLignes] = useState<any[]>([])
  const [pertes, setPertes] = useState<any[]>([])
  const [serveurs, setServeurs] = useState<any[]>([])
  const [sessionsServeurs, setSessionsServeurs] = useState<any[]>([])
  const [fiches, setFiches] = useState<any[]>([])
  const [expenses, setExpenses] = useState<any[]>([])

  const loadData = useCallback(async () => {
    if (!companyId) return
    setLoading(true)
    try {
      const [tabRes, cmdRes, lignesRes, prtRes, srvRes, fchRes, sessRes, expRes] =
        await Promise.all([
          supabaseTenant('restaurant_tables').select('*'),
          supabaseTenant('restaurant_commandes')
            .select('*')
            .order('created_at', { ascending: false })
            .limit(800),
          supabaseTenant('restaurant_commande_lignes')
            .select('*')
            .order('created_at', { ascending: false })
            .limit(1200),
          supabaseTenant('restaurant_pertes_gaspillage')
            .select('*')
            .order('date_constat', { ascending: false })
            .limit(200),
          supabaseTenant('restaurant_serveurs')
            .select('*')
            .order('total_ventes', { ascending: false }),
          supabaseTenant('restaurant_fiches_techniques').select('*'),
          supabaseTenant('restaurant_sessions_serveurs')
            .select('*')
            .order('created_at', { ascending: false })
            .limit(200),
          supabaseTenant('expenses').select('*').limit(500),
        ])

      const allL = lignesRes.data || []
      setTables(tabRes.data || [])
      setCommandes(cmdRes.data || [])
      setAllLignes(allL)
      setKdsLignes(allL.filter((l: any) => l.statut_preparation !== 'SERVI').slice(0, 20))
      setPertes(prtRes.data || [])
      setServeurs(srvRes.data || [])
      setSessionsServeurs(sessRes.data || [])
      setFiches(fchRes.data || [])
      setExpenses(expRes.data || [])
    } catch (err: any) {
      console.error('[RestaurantDashboard] Erreur chargement:', err.message)
      setTables([])
      setCommandes([])
      setAllLignes([])
      setKdsLignes([])
      setPertes([])
      setServeurs([])
      setFiches([])
      setSessionsServeurs([])
      setExpenses([])
    } finally {
      setLoading(false)
    }
  }, [companyId, supabaseTenant])

  useEffect(() => {
    loadData()
  }, [loadData])

  const validCommandes = useMemo(
    () => commandes.filter((c) => !isCancelledStatus(c.statut)),
    [commandes]
  )

  const getCmdDate = (c: any) => extractCotonouDate(c.date_commande, c.created_at)

  const cmdsPeriod = useMemo(
    () =>
      validCommandes.filter((c) => {
        const d = getCmdDate(c)
        return d >= bounds.startStr && d <= bounds.endStr
      }),
    [validCommandes, bounds.startStr, bounds.endStr]
  )

  const cmdsPrevPeriod = useMemo(
    () =>
      validCommandes.filter((c) => {
        const d = getCmdDate(c)
        return d >= bounds.prevStartStr && d <= bounds.prevEndStr
      }),
    [validCommandes, bounds.prevStartStr, bounds.prevEndStr]
  )

  const pertesPeriod = useMemo(
    () =>
      pertes.filter((p) => {
        const d = extractCotonouDate(p.date_constat, p.created_at)
        return d >= bounds.startStr && d <= bounds.endStr
      }),
    [pertes, bounds.startStr, bounds.endStr]
  )

  const expensesPeriod = useMemo(
    () =>
      expenses.filter((e) => {
        if (isCancelledStatus(e.status || e.statut)) return false
        const d = getExpenseCotonouDate(e)
        return d >= bounds.startStr && d <= bounds.endStr
      }),
    [expenses, bounds.startStr, bounds.endStr]
  )

  const kpis = useMemo(() => {
    const totalTables = tables.length
    const occupTables = tables.filter((t) => t.statut === 'OCCUPEE').length
    const txOccupation = totalTables > 0 ? Math.round((occupTables / totalTables) * 100) : 0
    const caEnCours = tables.reduce((acc, t) => acc + (Number(t.montant_actuel) || 0), 0)

    const caPeriod = cmdsPeriod.reduce((acc, c) => acc + (Number(c.total_ttc) || 0), 0)
    const caPrev = cmdsPrevPeriod.reduce((acc, c) => acc + (Number(c.total_ttc) || 0), 0)
    const caEvolution = calcPercentEvolution(caPeriod, caPrev)

    const nbCommandes = cmdsPeriod.length
    const panierMoyen = nbCommandes > 0 ? Math.round(caPeriod / nbCommandes) : 0
    const totalPertes = pertesPeriod.reduce((acc, p) => acc + (Number(p.valeur_estimee) || 0), 0)
    const totalDepenses = expensesPeriod.reduce((acc, e) => acc + (Number(e.amount) || 0), 0)

    const totalCoutMatiere = fiches.reduce(
      (acc, f) => acc + (Number(f.cout_matiere_ligne) || 0),
      0
    )
    const nbPlats = new Set(fiches.map((f) => f.plat_nom)).size
    const coutMoyenPortion = nbPlats > 0 ? Math.round(totalCoutMatiere / nbPlats) : 0

    const totalSoldeServeuses = sessionsServeurs
      .filter((s) => s.statut === 'OUVERTE')
      .reduce((acc, s) => acc + (Number(s.solde_restant_a_remettre) || 0), 0)

    const totalBoissonsConfiees = sessionsServeurs
      .filter((s) => s.statut === 'OUVERTE')
      .reduce((acc, s) => acc + (Number(s.total_boissons_confiees_ttc) || 0), 0)

    return {
      caPeriod,
      caEvolution,
      nbCommandes,
      panierMoyen,
      totalTables,
      occupTables,
      txOccupation,
      caEnCours,
      totalPertes,
      totalDepenses,
      coutMoyenPortion,
      nbPlatsConfigures: nbPlats,
      totalSoldeServeuses,
      totalBoissonsConfiees,
    }
  }, [tables, cmdsPeriod, cmdsPrevPeriod, pertesPeriod, expensesPeriod, fiches, sessionsServeurs])

  // Courbe CA quotidienne Bar & Restaurant
  const revenueSeries = useMemo(
    () =>
      buildDailyRevenueSeries(
        cmdsPeriod,
        bounds,
        getCmdDate,
        (c) => Number(c.total_ttc) || 0,
        (c) => c.created_at
      ),
    [cmdsPeriod, bounds]
  )

  // Répartition des ventes par circuit / catégorie (Bar vs Cuisine / Famille)
  const categorySlices = useMemo(() => {
    const periodCmdIds = new Set(cmdsPeriod.map((c) => String(c.id)))
    const linesInPeriod = allLignes.filter((l) => periodCmdIds.has(String(l.commande_id)))
    if (linesInPeriod.length > 0) {
      return buildCategoryDistribution(
        linesInPeriod,
        (l) => l.categorie || l.destination || 'Bar & Cuisine',
        (l) => Number(l.sous_total || (Number(l.quantite || 1) * Number(l.prix_unitaire || 0))) || 0
      )
    }
    return buildCategoryDistribution(
      cmdsPeriod,
      (c) => (c.circuit === 'CUISINE' ? 'Cuisine & Plats' : 'Bar & Boissons'),
      (c) => Number(c.total_ttc) || 0
    )
  }, [cmdsPeriod, allLignes])

  // Histogramme Recettes vs Dépenses
  const receiptsVsExpensesSeries = useMemo(
    () =>
      buildReceiptsVsExpensesSeries(
        cmdsPeriod,
        expensesPeriod,
        bounds,
        getCmdDate,
        (c) => Number(c.total_ttc) || 0,
        getExpenseCotonouDate,
        (e) => Number(e.amount) || 0
      ),
    [cmdsPeriod, expensesPeriod, bounds]
  )

  // Chiffre d'affaires par Serveuse (commandes ou sessions sur la période)
  const serveusesRank = useMemo(() => {
    const nameById = new Map<string, string>()
    serveurs.forEach((s) => {
      if (s.id) nameById.set(String(s.id), s.nom || s.full_name || 'Serveuse')
    })

    const caMap = new Map<string, { name: string; ca: number; count: number }>()
    cmdsPeriod.forEach((c) => {
      const sid = String(c.serveur_id || c.serveuse_id || c.serveur_nom || '')
      const sName =
        c.serveur_nom ||
        c.serveuse_nom ||
        (c.serveur_id && nameById.get(String(c.serveur_id))) ||
        ''
      if (!sName && !sid) return
      const key = sName || sid
      const cur = caMap.get(key) || { name: key, ca: 0, count: 0 }
      cur.ca += Number(c.total_ttc) || 0
      cur.count += 1
      caMap.set(key, cur)
    })

    // Compléter avec sessions serveuses de la période si commandes n'ont pas de serveur_id
    if (caMap.size === 0) {
      sessionsServeurs.forEach((sess) => {
        const d = extractCotonouDate(sess.date_session, sess.created_at)
        if (d < bounds.startStr || d > bounds.endStr) return
        const sName =
          sess.serveuse_nom ||
          (sess.serveuse_id && nameById.get(String(sess.serveuse_id))) ||
          'Serveuse'
        const val = Number(sess.total_boissons_confiees_ttc) || 0
        if (val <= 0) return
        const cur = caMap.get(sName) || { name: sName, ca: 0, count: 0 }
        cur.ca += val
        cur.count += 1
        caMap.set(sName, cur)
      })
    }

    return Array.from(caMap.values())
      .sort((a, b) => b.ca - a.ca)
      .slice(0, 8)
      .map((item, idx) => ({
        label: item.name,
        sublabel: `${item.count} service(s) / commande(s)`,
        value: item.ca,
        formattedValue: fmt(item.ca),
        color: idx === 0 ? '#e11d48' : '#2563eb',
      }))
  }, [cmdsPeriod, serveurs, sessionsServeurs, bounds])

  return (
    <div className="space-y-6 animate-fadeIn pb-10">
      {/* En-tête */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-gradient-to-r from-slate-900 via-rose-950 to-slate-900 text-white p-6 rounded-3xl shadow-xl border border-rose-900/30">
        <div>
          <div className="flex items-center gap-2">
            <span className="bg-rose-500/20 text-rose-300 text-xs font-black px-2.5 py-0.5 rounded-full border border-rose-500/30 uppercase tracking-wider">
              Pilotage CHR • Bar, Restaurant & Maquis
            </span>
          </div>
          <h1 className="text-2xl font-black text-white mt-1 flex items-center gap-2">
            <UtensilsCrossed className="w-6 h-6 text-rose-400" />
            Tableau de Bord Exploitation
          </h1>
          <p className="text-xs text-slate-300 mt-1">
            Vision en temps réel du service : chiffre d'affaires, performances serveuses, recettes, dépenses et tables
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={loadData}
            className="p-2.5 bg-white/10 hover:bg-white/20 text-white rounded-2xl transition cursor-pointer"
            title="Rafraîchir les données"
          >
            <RefreshCw className={clsx('w-4 h-4', loading && 'animate-spin')} />
          </button>
          <Link
            to={`/app/${sectorSlug}/stocks`}
            className="px-3.5 py-2.5 bg-white/10 hover:bg-white/20 text-white rounded-2xl text-xs font-bold transition flex items-center gap-1.5 border border-white/10"
          >
            <span>📦</span> Stocks Bar & Cuisine
          </Link>
          <Link
            to={`/app/${sectorSlug}/recettes`}
            className="px-3.5 py-2.5 bg-white/10 hover:bg-white/20 text-white rounded-2xl text-xs font-bold transition flex items-center gap-1.5 border border-white/10"
          >
            <span>📖</span> Fiches Recettes
          </Link>
          <Link
            to={`/app/${sectorSlug}/tables`}
            className="px-4 py-2.5 bg-rose-600 hover:bg-rose-700 text-white rounded-2xl text-xs font-black shadow-lg shadow-rose-600/30 transition flex items-center gap-2"
          >
            Plan de Salle →
          </Link>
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

      {/* Cartes KPI Principales (Sans aucune marge) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-sm space-y-2">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-[10px] font-bold uppercase tracking-wider">
              CA Période ({bounds.label})
            </span>
            <DollarSign className="w-4 h-4 text-rose-600" />
          </div>
          <p className="text-2xl font-black text-slate-900 font-mono">{fmt(kpis.caPeriod)}</p>
          <div className="flex items-center justify-between gap-2">
            <EvolutionPill evolution={kpis.caEvolution} comparisonLabel={bounds.comparisonLabel} />
            <span className="text-[11px] text-emerald-600 font-bold">
              En cours : {fmt(kpis.caEnCours)}
            </span>
          </div>
        </div>

        <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-sm">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-[10px] font-bold uppercase tracking-wider">Occupation des Tables</span>
            <Users className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="flex items-baseline gap-2">
            <p className="text-2xl font-black text-indigo-700 font-mono">
              {kpis.occupTables} / {kpis.totalTables}
            </p>
            <span className="text-xs font-bold text-slate-500">({kpis.txOccupation}%)</span>
          </div>
          <div className="w-full bg-slate-100 h-2 rounded-full mt-2 overflow-hidden">
            <div
              className={clsx(
                'h-full rounded-full transition-all duration-500',
                kpis.txOccupation >= 80
                  ? 'bg-rose-500'
                  : kpis.txOccupation >= 50
                  ? 'bg-amber-500'
                  : 'bg-emerald-500'
              )}
              style={{ width: `${kpis.txOccupation}%` }}
            />
          </div>
        </div>

        <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-sm">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-[10px] font-bold uppercase tracking-wider">Panier Moyen / Addition</span>
            <ShoppingBag className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="text-2xl font-black text-emerald-700 font-mono">{fmt(kpis.panierMoyen)}</p>
          <p className="text-[11px] text-slate-400 font-semibold mt-1">
            Sur {kpis.nbCommandes} commande(s)
          </p>
        </div>

        <div className="bg-rose-50/60 p-5 rounded-3xl border border-rose-200/80 shadow-sm">
          <div className="flex items-center justify-between text-rose-800 mb-2">
            <span className="text-[10px] font-bold uppercase tracking-wider">Pertes & Casses ({bounds.label})</span>
            <Trash2 className="w-4 h-4 text-rose-600" />
          </div>
          <p className="text-2xl font-black text-rose-600 font-mono">{fmt(kpis.totalPertes)}</p>
          <p className="text-[11px] text-rose-700 font-semibold mt-1">
            Verres brisés & avaries enregistrées
          </p>
        </div>
      </div>

      {/* Indicateurs Opérationnels Complémentaires (Sans aucune marge) */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-sm flex items-center justify-between">
          <div>
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Dépenses Enregistrées</span>
            <p className="text-2xl font-black text-rose-600 font-mono mt-0.5">{fmt(kpis.totalDepenses)}</p>
            <p className="text-[11px] text-slate-500 mt-1">Charges sur {bounds.label}</p>
          </div>
          <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center">
            <TrendingUp className="w-6 h-6" />
          </div>
        </div>

        <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-sm flex items-center justify-between">
          <div>
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Coût Matière / Portion</span>
            <p className="text-2xl font-black text-orange-600 font-mono mt-0.5">
              {kpis.coutMoyenPortion > 0 ? fmt(kpis.coutMoyenPortion) : '0 FCFA'}
            </p>
            <p className="text-[11px] text-slate-500 mt-1">
              {kpis.nbPlatsConfigures > 0
                ? `${kpis.nbPlatsConfigures} recette(s) configurée(s)`
                : 'Dans Fiches & Recettes'}
            </p>
          </div>
          <div className="w-12 h-12 rounded-2xl bg-orange-50 text-orange-600 flex items-center justify-center">
            <Flame className="w-6 h-6" />
          </div>
        </div>

        <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-sm flex items-center justify-between">
          <div>
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Boissons Confiées Bar</span>
            <p className="text-2xl font-black text-indigo-600 font-mono mt-0.5">
              {fmt(kpis.totalBoissonsConfiees)}
            </p>
            <p className="text-[11px] text-slate-500 mt-1">Sessions serveuses ouvertes</p>
          </div>
          <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
            <Wine className="w-6 h-6" />
          </div>
        </div>

        <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-sm flex items-center justify-between">
          <div>
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Solde Dû par Serveuses</span>
            <p
              className={clsx(
                'text-2xl font-black font-mono mt-0.5',
                kpis.totalSoldeServeuses > 0 ? 'text-rose-600' : 'text-emerald-600'
              )}
            >
              {fmt(kpis.totalSoldeServeuses)}
            </p>
            <p className="text-[11px] text-slate-500 mt-1">À remettre au gérant</p>
          </div>
          <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center">
            <DollarSign className="w-6 h-6" />
          </div>
        </div>
      </div>

      {/* Graphiques Permanents Bar & Restaurant */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7">
          <RevenueEvolutionChart
            title="Évolution du Chiffre d'Affaires Bar & Cuisine"
            subtitle={`Période : ${bounds.label} • Commandes enregistrées`}
            series={revenueSeries}
            totalAmount={kpis.caPeriod}
            evolution={kpis.caEvolution}
            comparisonLabel={bounds.comparisonLabel}
            accentColor="#e11d48"
          />
        </div>
        <div className="lg:col-span-5">
          <CategoryDonutChart
            title="Ventes par Catégorie (Bar vs Cuisine)"
            subtitle="Part de chaque famille de consommations"
            slices={categorySlices}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6">
          <HorizontalRankBarChart
            title="Chiffre d'Affaires par Serveuse"
            subtitle={`Classement réel sur ${bounds.label}`}
            items={serveusesRank}
            emptyLabel="Aucune commande attribuée à une serveuse sur cette période."
            icon={<Users className="w-4 h-4 text-rose-600" />}
          />
        </div>
        <div className="lg:col-span-6">
          <ReceiptsExpensesHistogram
            title="Recettes et Dépenses Bar / Restaurant"
            subtitle={`Comparaison sur ${bounds.label}`}
            buckets={receiptsVsExpensesSeries}
            totalRecettes={kpis.caPeriod}
            totalDepenses={kpis.totalDepenses}
          />
        </div>
      </div>

      {/* Grille Double : Tables Actives + KDS Direct */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white rounded-3xl border border-slate-200 p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-black text-slate-900 text-sm flex items-center gap-2">
              <Users className="w-4 h-4 text-rose-600" />
              Tables Occupées & Additions en cours
            </h3>
            <Link to={`/app/${sectorSlug}/tables`} className="text-xs font-bold text-rose-600 hover:underline">
              Voir tout le plan →
            </Link>
          </div>

          {tables.filter((t) => t.statut === 'OCCUPEE').length === 0 ? (
            <p className="text-xs text-slate-400 py-8 text-center bg-slate-50 rounded-2xl">
              Toutes les tables sont actuellement libres.
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {tables
                .filter((t) => t.statut === 'OCCUPEE')
                .map((t) => (
                  <div
                    key={t.id}
                    className="p-4 rounded-2xl border border-rose-200/80 bg-rose-50/30 flex items-center justify-between"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-black text-xs text-rose-900 bg-rose-200 px-2 py-0.5 rounded-lg">
                          {t.numero_table}
                        </span>
                        <span className="font-black text-xs text-slate-900">{t.nom || t.numero_table}</span>
                      </div>
                      <p className="text-[10px] text-slate-500 mt-1">{t.zone}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-xs text-slate-400 font-bold uppercase">Note</p>
                      <p className="text-sm font-black font-mono text-rose-600">
                        {fmt(Number(t.montant_actuel) || 0)}
                      </p>
                    </div>
                  </div>
                ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-5 bg-white rounded-3xl border border-slate-200 p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-black text-slate-900 text-sm flex items-center gap-2">
              <ChefHat className="w-4 h-4 text-orange-600" />
              Direct Cuisine & Bar (KDS)
            </h3>
            <Link to={`/app/${sectorSlug}/cuisine-bar`} className="text-xs font-bold text-orange-600 hover:underline">
              Ouvrir l'écran KDS →
            </Link>
          </div>

          <div className="space-y-2.5">
            {kdsLignes.length === 0 ? (
              <p className="text-xs text-slate-400 py-8 text-center bg-slate-50 rounded-2xl">
                Aucun plat en cours de préparation.
              </p>
            ) : (
              kdsLignes.slice(0, 5).map((it) => (
                <div
                  key={it.id}
                  className="p-3 bg-slate-50 rounded-2xl border border-slate-100 flex items-center justify-between"
                >
                  <div className="flex items-center gap-2.5">
                    <span className="w-6 h-6 rounded-lg bg-slate-200 text-slate-800 font-mono font-bold text-xs flex items-center justify-center">
                      {it.quantite}x
                    </span>
                    <div>
                      <p className="font-bold text-xs text-slate-900">{it.designation}</p>
                      <p className="text-[10px] text-slate-400">
                        Table {it.table_numero || '-'} • {it.destination}
                      </p>
                    </div>
                  </div>
                  <span
                    className={clsx(
                      'text-[10px] font-black px-2 py-0.5 rounded-full',
                      it.statut_preparation === 'PRET'
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-amber-100 text-amber-800'
                    )}
                  >
                    {it.statut_preparation}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

export default RestaurantDashboardPage
