// =============================================================================
// GESTIO 229 SaaS — Agro-Business : Rentabilité par Atelier, Lot & Consolidation
// (Étape 6) — Sans double comptabilisation, avec valorisation stock séparée
// =============================================================================

import React, { useState, useEffect, useCallback, useMemo } from 'react'
import {
  Scale, Building2, Layers, ShieldCheck, RefreshCw, BookmarkCheck,
  TrendingUp, Package, X, AlertCircle, FileText, FileSpreadsheet
} from 'lucide-react'
import { useAuthStore } from '../../../store/authStore'
import { useUIStore } from '../../../store/uiStore'
import { useTenant } from '../../../hooks/useTenant'
import { ModalPortal } from '../../../components/modals'
import {
  AgroExploitation,
  AgroAtelier,
  AgroLot,
  fetchExploitations,
  fetchAteliers,
  fetchAgroLots,
} from '../../../services/agrobusiness/agroCoreService'
import {
  AgroIntrantMouvement,
  AgroStockCommercialisable,
  AgroStockProduction,
  fetchIntrantsMouvements,
  fetchStockCommercialisable,
  fetchStockProduction,
} from '../../../services/agrobusiness/agroStocksService'
import {
  AgroCampagneCulture,
  AgroInterventionCulturale,
  AgroPiscicultureCycle,
  AgroPisciculturePeche,
  AgroRecolte,
  fetchCampagnesCultures,
  fetchInterventionsCulturales,
  fetchRecoltes,
  fetchCyclesPiscicoles,
  fetchPechesPiscicoles,
} from '../../../services/agrobusiness/agroCulturesPiscicultureService'
import {
  AgroAvicultureBande,
  AgroAviculturePesee,
  AgroPondeusesCollecte,
  AgroSanitaireEvenement,
  fetchBandesAviculture,
  fetchPeseesAvicoles,
  fetchCollectesOeufs,
  fetchSanitaireEvenements,
} from '../../../services/agrobusiness/agroElevageService'
import {
  AgroImputationFinanciere,
  AgroMaterielJournal,
  AgroPointageMainOeuvre,
  fetchImputationsFinancieres,
  fetchMaterielsJournaux,
  fetchPointagesMainOeuvre,
} from '../../../services/agrobusiness/agroOperationsFinancesService'
import {
  AgroRentabiliteCloture,
  ModeRepartitionFraisCommuns,
  computeAgroRentabiliteReport,
  fetchCloturesRentabilite,
  saveSnapshotClotureRentabilite,
} from '../../../services/agrobusiness/agroRentabiliteService'
import {
  exportAgroRentabiliteExcelCsv,
  exportAgroRentabilitePdf,
} from '../../../services/agrobusiness/agroDashboardAlertsExportService'

type TabRnt = 'ATELIERS' | 'LOTS' | 'ANTIDOUBLON' | 'CLOTURES'

const fmt = (n: number) => `${Math.round(Number(n) || 0).toLocaleString('fr-FR')} FCFA`
const clsx = (...c: Array<string | false | null | undefined>) => c.filter(Boolean).join(' ')

export default function AgroRentabilitePage() {
  const { user, company } = useAuthStore()
  const { toast } = useUIStore()
  const { companyId } = useTenant()
  const actor = useMemo(
    () => ({ userId: user?.id, userName: user?.full_name || user?.email || 'Responsable', userRole: user?.role || 'gerant' }),
    [user]
  )

  const [tab, setTab] = useState<TabRnt>('ATELIERS')
  const [loading, setLoading] = useState(true)
  const [exploitationId, setExploitationId] = useState('')
  const [dateDebut, setDateDebut] = useState('')
  const [dateFin, setDateFin] = useState('')
  const [modeCommuns, setModeCommuns] = useState<ModeRepartitionFraisCommuns>('PRORATA_CHARGES')
  const [lotTypeFilter, setLotTypeFilter] = useState('')

  const [exploitations, setExploitations] = useState<AgroExploitation[]>([])
  const [ateliers, setAteliers] = useState<AgroAtelier[]>([])
  const [lots, setLots] = useState<AgroLot[]>([])
  const [imputations, setImputations] = useState<AgroImputationFinanciere[]>([])
  const [intrantMvts, setIntrantMvts] = useState<AgroIntrantMouvement[]>([])
  const [bandes, setBandes] = useState<AgroAvicultureBande[]>([])
  const [pesees, setPesees] = useState<AgroAviculturePesee[]>([])
  const [collectes, setCollectes] = useState<AgroPondeusesCollecte[]>([])
  const [cyclesPisc, setCyclesPisc] = useState<AgroPiscicultureCycle[]>([])
  const [pechesPisc, setPechesPisc] = useState<AgroPisciculturePeche[]>([])
  const [campagnes, setCampagnes] = useState<AgroCampagneCulture[]>([])
  const [interventions, setInterventions] = useState<AgroInterventionCulturale[]>([])
  const [recoltes, setRecoltes] = useState<AgroRecolte[]>([])
  const [sanitaires, setSanitaires] = useState<AgroSanitaireEvenement[]>([])
  const [pointagesMO, setPointagesMO] = useState<AgroPointageMainOeuvre[]>([])
  const [matJournaux, setMatJournaux] = useState<AgroMaterielJournal[]>([])
  const [commercialisables, setCommercialisables] = useState<AgroStockCommercialisable[]>([])
  const [productions, setProductions] = useState<AgroStockProduction[]>([])
  const [clotures, setClotures] = useState<AgroRentabiliteCloture[]>([])

  const [showClotureModal, setShowClotureModal] = useState(false)
  const [clotureNotes, setClotureNotes] = useState('')

  const loadAll = useCallback(async () => {
    if (!companyId) return
    setLoading(true)
    try {
      const [
        exp, atl, lts, imps, intM, bds, pes, cols, cyp, pcp,
        cmp, intv, rec, san, pmo, mjrn, comm, prod, clts,
      ] = await Promise.all([
        fetchExploitations(companyId),
        fetchAteliers(companyId),
        fetchAgroLots(companyId),
        fetchImputationsFinancieres(companyId),
        fetchIntrantsMouvements(companyId),
        fetchBandesAviculture(companyId),
        fetchPeseesAvicoles(companyId),
        fetchCollectesOeufs(companyId),
        fetchCyclesPiscicoles(companyId),
        fetchPechesPiscicoles(companyId),
        fetchCampagnesCultures(companyId),
        fetchInterventionsCulturales(companyId),
        fetchRecoltes(companyId),
        fetchSanitaireEvenements(companyId),
        fetchPointagesMainOeuvre(companyId),
        fetchMaterielsJournaux(companyId),
        fetchStockCommercialisable(companyId),
        fetchStockProduction(companyId),
        fetchCloturesRentabilite(companyId),
      ])
      setExploitations(exp)
      setAteliers(atl)
      setLots(lts)
      setImputations(imps)
      setIntrantMvts(intM)
      setBandes(bds)
      setPesees(pes)
      setCollectes(cols)
      setCyclesPisc(cyp)
      setPechesPisc(pcp)
      setCampagnes(cmp)
      setInterventions(intv)
      setRecoltes(rec)
      setSanitaires(san)
      setPointagesMO(pmo)
      setMatJournaux(mjrn)
      setCommercialisables(comm)
      setProductions(prod)
      setClotures(clts)
    } catch (err: any) {
      toast.error('Erreur chargement rentabilité', err.message)
    } finally {
      setLoading(false)
    }
  }, [companyId, toast])

  useEffect(() => {
    loadAll()
  }, [loadAll])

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
        dateDebut: dateDebut || undefined,
        dateFin: dateFin || undefined,
        modeRepartitionFraisCommuns: modeCommuns,
      }),
    [
      exploitations, ateliers, lots, imputations, intrantMvts, bandes, pesees, collectes,
      cyclesPisc, pechesPisc, campagnes, interventions, recoltes, sanitaires, pointagesMO,
      matJournaux, commercialisables, productions, exploitationId, dateDebut, dateFin, modeCommuns,
    ]
  )

  const handleSaveCloture = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!companyId) return
    const expNom = exploitations.find((x) => x.id === exploitationId)?.nom || 'Toutes exploitations'
    try {
      const saved = await saveSnapshotClotureRentabilite(
        companyId,
        report,
        { exploitation_id: exploitationId || null, exploitation_nom: expNom, notes: clotureNotes },
        actor
      )
      toast.success('Clôture enregistrée', `Snapshot ${saved.reference} sauvegardé (${fmt(saved.resultat_net_consolide)}).`)
      setShowClotureModal(false)
      setClotureNotes('')
      loadAll()
    } catch (err: any) {
      toast.error('Erreur clôture', err.message)
    }
  }

  const filteredLots = report.lots.filter((l) => !lotTypeFilter || l.type_unite_metier === lotTypeFilter)

  return (
    <div className="p-4 sm:p-6 max-w-7xl mx-auto space-y-6">
      {/* En-tête */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-slate-900 dark:text-white flex items-center gap-2.5">
            <Scale className="w-7 h-7 text-emerald-600" />
            Rentabilité Multi-Ateliers & Consolidation
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Résultat réel par exploitation, atelier, bande, parcelle et bassin — sans double comptabilisation ni mélange avec la valeur de stock non vendue
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => {
              const expNom = exploitations.find((x) => x.id === exploitationId)?.nom || 'Toutes exploitations'
              exportAgroRentabilitePdf(report, [], { companyName: company?.name, exploitationNom: expNom })
              toast.success('PDF généré', 'Export PDF de rentabilité téléchargé.')
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold hover:bg-rose-700"
          >
            <FileText className="w-4 h-4" /> PDF
          </button>
          <button
            onClick={() => {
              const expNom = exploitations.find((x) => x.id === exploitationId)?.nom || 'Toutes exploitations'
              exportAgroRentabiliteExcelCsv(report, { companyName: company?.name, exploitationNom: expNom })
              toast.success('Excel généré', 'Export CSV compatible Excel téléchargé.')
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-emerald-600 text-emerald-700 dark:text-emerald-400 text-xs font-bold hover:bg-emerald-50 dark:hover:bg-emerald-950/30"
          >
            <FileSpreadsheet className="w-4 h-4" /> Excel
          </button>
          <button
            onClick={() => setShowClotureModal(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700"
          >
            <BookmarkCheck className="w-4 h-4" /> Clôturer / Figer Période
          </button>
          <button
            onClick={loadAll}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold"
          >
            <RefreshCw className={clsx('w-4 h-4', loading && 'animate-spin')} /> Actualiser
          </button>
        </div>
      </div>

      {/* Filtres */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
        <div>
          <label className="font-bold block mb-1 text-slate-500">Exploitation</label>
          <select value={exploitationId} onChange={(e) => setExploitationId(e.target.value)} className="w-full px-3 py-2 rounded-xl border dark:bg-slate-800">
            <option value="">Toutes les exploitations (Consolidé)</option>
            {exploitations.map((x) => (
              <option key={x.id} value={x.id}>{x.nom}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="font-bold block mb-1 text-slate-500">Du</label>
          <input type="date" value={dateDebut} onChange={(e) => setDateDebut(e.target.value)} className="w-full px-3 py-2 rounded-xl border dark:bg-slate-800" />
        </div>
        <div>
          <label className="font-bold block mb-1 text-slate-500">Au</label>
          <input type="date" value={dateFin} onChange={(e) => setDateFin(e.target.value)} className="w-full px-3 py-2 rounded-xl border dark:bg-slate-800" />
        </div>
        <div>
          <label className="font-bold block mb-1 text-slate-500">Répartition frais communs</label>
          <select value={modeCommuns} onChange={(e) => setModeCommuns(e.target.value as ModeRepartitionFraisCommuns)} className="w-full px-3 py-2 rounded-xl border dark:bg-slate-800">
            <option value="PRORATA_CHARGES">Prorata des charges directes</option>
            <option value="PRORATA_CA">Prorata du chiffre d’affaires</option>
            <option value="PARTS_EGALES">Parts égales par atelier</option>
            <option value="AUCUNE_REPARTITION">Aucune (Niveau exploitation)</option>
          </select>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
          <div className="text-xs font-bold text-slate-500">Chiffre d’Affaires Réalisé</div>
          <div className="text-xl font-black mt-1 text-emerald-600">{fmt(report.total_recettes)}</div>
          <div className="text-[11px] text-slate-400">Ventes facturées / encaissées</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
          <div className="text-xs font-bold text-slate-500">Charges Nettes Imputées</div>
          <div className="text-xl font-black mt-1 text-rose-600">{fmt(report.total_charges_nettes)}</div>
          <div className="text-[11px] text-slate-400">Directes {fmt(report.total_charges_directes)} + Communs {fmt(report.total_charges_communes)}</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
          <div className="text-xs font-bold text-slate-500">Résultat Net Consolidé</div>
          <div className={clsx('text-xl font-black mt-1', report.resultat_net_consolide >= 0 ? 'text-emerald-600' : 'text-rose-600')}>
            {fmt(report.resultat_net_consolide)}
          </div>
          <div className="text-[11px] text-slate-400">Taux de marge : {report.taux_marge_consolide_pct}%</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
          <div className="text-xs font-bold text-slate-500">Anti-Double Comptage</div>
          <div className="text-xl font-black mt-1 text-blue-600">{report.nb_ecritures_exclues_antidoublon} écritures</div>
          <div className="text-[11px] text-slate-400">{fmt(report.montant_exclu_antidoublon)} écartés (stock magasin)</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
          <div className="text-xs font-bold text-slate-500 flex items-center gap-1"><Package className="w-3.5 h-3.5" /> Stock Invendu (Indicatif)</div>
          <div className="text-xl font-black mt-1 text-amber-600">{fmt(report.valeur_stock_commercialisable_invendu_vente)}</div>
          <div className="text-[11px] text-slate-400">Hors résultat · Coût {fmt(report.valeur_stock_commercialisable_invendu_cout + report.valeur_stock_production_restant_cout)}</div>
        </div>
      </div>

      {/* Onglets */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: 'ATELIERS', label: 'Exploitations & Ateliers', icon: Building2 },
          { id: 'LOTS', label: 'Bandes, Lots & Parcelles', icon: Layers },
          { id: 'ANTIDOUBLON', label: 'Frais Communs & Anti-Doublon', icon: ShieldCheck },
          { id: 'CLOTURES', label: `Clôtures (${clotures.length})`, icon: TrendingUp },
        ].map((t) => {
          const Icon = t.icon
          return (
            <button
              key={t.id}
              onClick={() => setTab(t.id as TabRnt)}
              className={clsx(
                'inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition',
                tab === t.id
                  ? 'bg-emerald-600 text-white shadow'
                  : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
              )}
            >
              <Icon className="w-4 h-4" /> {t.label}
            </button>
          )
        })}
      </div>

      {/* ONGLET 1 : CONSOLIDATION EXPLOITATIONS & ATELIERS */}
      {tab === 'ATELIERS' && (
        <div className="space-y-6">
          {report.exploitations.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {report.exploitations.map((exp) => (
                <div key={exp.exploitation_id} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-2">
                  <div className="flex justify-between items-center">
                    <div className="font-black text-sm">{exp.exploitation_nom}</div>
                    <span className="text-[11px] font-bold text-slate-400">{exp.nb_ateliers} ateliers</span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-xs pt-1">
                    <div><div className="text-slate-400 text-[10px]">Recettes</div><div className="font-bold text-emerald-600">{fmt(exp.recettes_totales)}</div></div>
                    <div><div className="text-slate-400 text-[10px]">Charges</div><div className="font-bold text-rose-600">{fmt(exp.charges_totales)}</div></div>
                    <div><div className="text-slate-400 text-[10px]">Résultat</div><div className={clsx('font-black', exp.resultat_net >= 0 ? 'text-emerald-600' : 'text-rose-600')}>{fmt(exp.resultat_net)}</div></div>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-x-auto">
            <table className="w-full text-xs min-w-[920px]">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 uppercase text-[11px]">
                <tr>
                  <th className="p-3 text-left">Atelier</th>
                  <th className="p-3 text-right">Cheptel / Sem.</th>
                  <th className="p-3 text-right">Aliments / Intrants</th>
                  <th className="p-3 text-right">Main-d’œuvre</th>
                  <th className="p-3 text-right">Santé</th>
                  <th className="p-3 text-right">Matériel / Divers</th>
                  <th className="p-3 text-right">Frais communs</th>
                  <th className="p-3 text-right">Total Charges</th>
                  <th className="p-3 text-right">Recettes</th>
                  <th className="p-3 text-right">Résultat Net</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {report.ateliers.length === 0 ? (
                  <tr><td colSpan={10} className="p-6 text-center text-slate-400">Aucun atelier trouvé pour ces filtres.</td></tr>
                ) : (
                  report.ateliers.map((a) => (
                    <tr key={a.atelier_id}>
                      <td className="p-3">
                        <div className="font-bold">{a.atelier_nom}</div>
                        <div className="text-[11px] text-slate-400">{a.exploitation_nom} · {a.type_atelier}{!a.is_active ? ' (Désactivé)' : ''}</div>
                      </td>
                      <td className="p-3 text-right">{fmt(a.charges_cheptel_semences)}</td>
                      <td className="p-3 text-right">{fmt(a.charges_aliments_intrants)}</td>
                      <td className="p-3 text-right">{fmt(a.charges_main_oeuvre)}</td>
                      <td className="p-3 text-right">{fmt(a.charges_sante)}</td>
                      <td className="p-3 text-right">{fmt(a.charges_materiel_transfo_divers)}</td>
                      <td className="p-3 text-right text-slate-500">{fmt(a.quote_part_frais_communs)}</td>
                      <td className="p-3 text-right font-bold text-rose-600">{fmt(a.charges_totales)}</td>
                      <td className="p-3 text-right font-bold text-emerald-600">{fmt(a.recettes_totales)}</td>
                      <td className="p-3 text-right">
                        <div className={clsx('font-black', a.resultat_net >= 0 ? 'text-emerald-600' : 'text-rose-600')}>{fmt(a.resultat_net)}</div>
                        <div className="text-[10px] text-slate-400">Marge {a.taux_marge_pct}% · ROI {a.roi_pct}%</div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ONGLET 2 : RENTABILITÉ PAR LOT / BANDE / CAMPAGNE */}
      {tab === 'LOTS' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <select value={lotTypeFilter} onChange={(e) => setLotTypeFilter(e.target.value)} className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold">
              <option value="">Toutes filières</option>
              <option value="CULTURE">Cultures & Parcelles</option>
              <option value="AVICULTURE_CHAIR">Poulets de chair</option>
              <option value="AVICULTURE_PONTE">Poules pondeuses</option>
              <option value="PISCICULTURE">Pisciculture & Bassins</option>
              <option value="ELEVAGE_LOT">Porcs & Autres élevages</option>
            </select>
          </div>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-x-auto">
            <table className="w-full text-xs min-w-[820px]">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 uppercase text-[11px]">
                <tr>
                  <th className="p-3 text-left">Bande / Lot / Campagne</th>
                  <th className="p-3 text-left">Atelier & Indicateur</th>
                  <th className="p-3 text-right">Volume & Coût unitaire</th>
                  <th className="p-3 text-right">Charges</th>
                  <th className="p-3 text-right">Recettes</th>
                  <th className="p-3 text-right">Résultat Net</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredLots.length === 0 ? (
                  <tr><td colSpan={6} className="p-6 text-center text-slate-400">Aucune bande, campagne ou cycle enregistré.</td></tr>
                ) : (
                  filteredLots.map((l) => (
                    <tr key={l.id}>
                      <td className="p-3">
                        <div className="font-bold">{l.libelle}</div>
                        <div className="text-[11px] text-slate-400">{l.code_ou_ref} · {l.type_unite_metier}</div>
                      </td>
                      <td className="p-3">
                        <div className="font-semibold">{l.atelier_nom}</div>
                        <div className="text-[11px] text-slate-500">{l.indicateur_metier_label}</div>
                      </td>
                      <td className="p-3 text-right">
                        <div>{l.volume_produit_label}</div>
                        <div className="text-[11px] font-bold text-blue-600">{l.cout_revient_unitaire_label}</div>
                      </td>
                      <td className="p-3 text-right font-bold text-rose-600">{fmt(l.charges_totales)}</td>
                      <td className="p-3 text-right font-bold text-emerald-600">{fmt(l.recettes_totales)}</td>
                      <td className={clsx('p-3 text-right font-black', l.resultat_net >= 0 ? 'text-emerald-600' : 'text-rose-600')}>
                        {fmt(l.resultat_net)}
                        <div className="text-[10px] font-normal text-slate-400">{l.taux_marge_pct}% marge</div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ONGLET 3 : FRAIS COMMUNS & AUDIT ANTI-DOUBLON */}
      {tab === 'ANTIDOUBLON' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3">
            <h2 className="font-black text-sm flex items-center gap-2"><AlertCircle className="w-4 h-4 text-amber-600" /> Charges Communes d’Exploitation ({fmt(report.total_charges_communes)})</h2>
            {report.frais_communs_details.length === 0 ? (
              <p className="text-xs text-slate-400">Aucune charge commune non rattachée à un atelier sur cette période.</p>
            ) : (
              report.frais_communs_details.map((f) => (
                <div key={f.id} className="flex justify-between text-xs py-2 border-b border-slate-100 dark:border-slate-800 last:border-0">
                  <div>
                    <div className="font-bold">{f.libelle}</div>
                    <div className="text-[11px] text-slate-400">{f.date_operation} · {f.reference}</div>
                  </div>
                  <div className="font-bold text-rose-600">{fmt(f.montant)}</div>
                </div>
              ))
            )}
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3">
            <h2 className="font-black text-sm flex items-center gap-2"><ShieldCheck className="w-4 h-4 text-blue-600" /> Écritures Exclues Anti-Doublon ({report.nb_ecritures_exclues_antidoublon})</h2>
            {report.ecritures_exclues_details.length === 0 ? (
              <p className="text-xs text-slate-400">Aucune écriture d’achat stocké en attente de consommation.</p>
            ) : (
              report.ecritures_exclues_details.map((e) => (
                <div key={e.id} className="flex justify-between text-xs py-2 border-b border-slate-100 dark:border-slate-800 last:border-0">
                  <div>
                    <div className="font-bold">{e.libelle}</div>
                    <div className="text-[11px] text-blue-600">{e.motif_exclusion || 'Exclu pour éviter une double charge'}</div>
                  </div>
                  <div className="font-bold text-slate-400 line-through">{fmt(e.montant)}</div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* ONGLET 4 : CLÔTURES & HISTORIQUE */}
      {tab === 'CLOTURES' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 uppercase text-[11px]">
              <tr>
                <th className="p-3 text-left">Référence & Période</th>
                <th className="p-3 text-left">Exploitation & Répartition</th>
                <th className="p-3 text-right">Recettes</th>
                <th className="p-3 text-right">Charges Nettes</th>
                <th className="p-3 text-right">Résultat Consolidé</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {clotures.length === 0 ? (
                <tr><td colSpan={5} className="p-6 text-center text-slate-400">Aucune période clôturée. Utilisez « Clôturer / Figer Période » pour archiver un état de rentabilité.</td></tr>
              ) : (
                clotures.map((c) => (
                  <tr key={c.id}>
                    <td className="p-3"><div className="font-bold">{c.reference}</div><div className="text-[11px] text-slate-400">{c.periode_debut} → {c.periode_fin}</div></td>
                    <td className="p-3"><div>{c.exploitation_nom}</div><div className="text-[11px] text-slate-400">{c.mode_repartition_communs} · Par {c.cloture_par_nom}</div></td>
                    <td className="p-3 text-right font-bold text-emerald-600">{fmt(c.total_recettes)}</td>
                    <td className="p-3 text-right font-bold text-rose-600">{fmt(c.total_charges_nettes)}</td>
                    <td className={clsx('p-3 text-right font-black', c.resultat_net_consolide >= 0 ? 'text-emerald-600' : 'text-rose-600')}>
                      {fmt(c.resultat_net_consolide)} ({c.taux_marge_pct}%)
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* MODALE CLÔTURE */}
      {showClotureModal && (
        <ModalPortal isOpen={showClotureModal} onClose={() => setShowClotureModal(false)}>
          <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
            <form onSubmit={handleSaveCloture} className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full p-6 space-y-4 border border-slate-200 dark:border-slate-800">
              <div className="flex justify-between items-center">
                <h3 className="font-black text-base">Figer / Clôturer la Rentabilité</h3>
                <button type="button" onClick={() => setShowClotureModal(false)}><X className="w-5 h-5" /></button>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 text-xs space-y-1">
                <div>Recettes : <strong className="text-emerald-600">{fmt(report.total_recettes)}</strong></div>
                <div>Charges nettes : <strong className="text-rose-600">{fmt(report.total_charges_nettes)}</strong></div>
                <div>Résultat net consolidé : <strong>{fmt(report.resultat_net_consolide)} ({report.taux_marge_consolide_pct}%)</strong></div>
                <div className="text-[11px] text-slate-400">Stock invendu indicatif ({fmt(report.valeur_stock_commercialisable_invendu_vente)}) exclu du résultat.</div>
              </div>
              <div className="text-xs">
                <label className="font-bold block mb-1">Observations de clôture</label>
                <textarea rows={3} value={clotureNotes} onChange={(e) => setClotureNotes(e.target.value)} placeholder="Commentaires de gestion ou validation comptable..." className="w-full px-3 py-2 rounded-xl border dark:bg-slate-800" />
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setShowClotureModal(false)} className="px-4 py-2 rounded-xl border text-xs font-bold">Annuler</button>
                <button type="submit" className="px-5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold">Enregistrer Clôture</button>
              </div>
            </form>
          </div>
        </ModalPortal>
      )}
    </div>
  )
}
