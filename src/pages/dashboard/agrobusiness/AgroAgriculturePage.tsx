// =============================================================================
// GESTIO 229 SaaS — Agriculture : Parcelles, Rotation, Campagnes & Récoltes (Étape 4)
// =============================================================================

import React, { useState, useEffect, useCallback, useMemo } from 'react'
import {
  Sprout, Plus, RefreshCw, AlertTriangle, Calendar, ClipboardList,
  Eye, PackageCheck, X
} from 'lucide-react'
import { useAuthStore } from '../../../store/authStore'
import { useUIStore } from '../../../store/uiStore'
import { useTenant } from '../../../hooks/useTenant'
import { ModalPortal } from '../../../components/modals'
import {
  AgroExploitation,
  AgroAtelier,
  AgroInstallation,
  fetchExploitations,
  fetchAteliers,
  fetchInstallations,
} from '../../../services/agrobusiness/agroCoreService'
import {
  AgroCampagneCulture,
  AgroInterventionCulturale,
  AgroObservationCulturale,
  AgroRecolte,
  TypeInterventionCulturale,
  CONFIGURABLE_CULTURES_PRESETS,
  checkCropRotationAlert,
  computeCampagneIndicators,
  computePhytoSafetyAlerts,
  fetchCampagnesCultures,
  fetchInterventionsCulturales,
  fetchObservationsCulturales,
  fetchRecoltes,
  creerCampagneCulture,
  enregistrerInterventionCulturale,
  enregistrerObservationCulturale,
  enregistrerRecolteAvecStock,
} from '../../../services/agrobusiness/agroCulturesPiscicultureService'
import clsx from 'clsx'

const today = () => new Date().toISOString().slice(0, 10)
const fmtMoney = (n: number) => `${new Intl.NumberFormat('fr-FR').format(Math.round(n || 0))} FCFA`

export const AgroAgriculturePage: React.FC = () => {
  const { user } = useAuthStore()
  const { toast } = useUIStore()
  const { companyId } = useTenant()

  const actor = useMemo(() => ({
    userId: user?.id || null,
    userName: user?.full_name || 'Utilisateur',
    userRole: user?.role || 'utilisateur',
  }), [user])

  const [loading, setLoading] = useState(true)
  const [exploitations, setExploitations] = useState<AgroExploitation[]>([])
  const [ateliers, setAteliers] = useState<AgroAtelier[]>([])
  const [parcelles, setParcelles] = useState<AgroInstallation[]>([])
  const [campagnes, setCampagnes] = useState<AgroCampagneCulture[]>([])
  const [interventions, setInterventions] = useState<AgroInterventionCulturale[]>([])
  const [observations, setObservations] = useState<AgroObservationCulturale[]>([])
  const [recoltes, setRecoltes] = useState<AgroRecolte[]>([])

  const [selectedCampagneId, setSelectedCampagneId] = useState<string>('ALL')
  const [showCampModal, setShowCampModal] = useState(false)
  const [campForm, setCampForm] = useState({
    exploitation_id: '',
    atelier_id: '',
    installation_id: '',
    culture: 'Maïs',
    famille_botanique: 'Poacées (Céréales)',
    variete: '',
    superficie_ha: 1,
    date_preparation: today(),
    date_semis: today(),
    cycle_prevu_jours: 105,
    objectif_rendement_kg_ha: 3000,
    responsable_nom: user?.full_name || '',
    notes: '',
  })

  const [intervCamp, setIntervCamp] = useState<AgroCampagneCulture | null>(null)
  const [intervForm, setIntervForm] = useState({
    type_intervention: 'FERTILISATION' as TypeInterventionCulturale,
    date_intervention: today(),
    intrant_nom: '',
    dose_prevue: 0,
    quantite_reelle: 0,
    unite: 'kg',
    delai_securite_jours: 0,
    main_oeuvre_jours: 1,
    cout_main_oeuvre: 0,
    cout_intrant_estime: 0,
    valide_par_pro: '',
    notes: '',
  })

  const [obsCamp, setObsCamp] = useState<AgroCampagneCulture | null>(null)
  const [obsForm, setObsForm] = useState({
    date_observation: today(),
    stade_ou_theme: 'CROISSANCE' as AgroObservationCulturale['stade_ou_theme'],
    severite: 'INFO' as AgroObservationCulturale['severite'],
    description: '',
    recommandation_pro: '',
  })

  const [recCamp, setRecCamp] = useState<AgroCampagneCulture | null>(null)
  const [recForm, setRecForm] = useState({
    date_recolte: today(),
    equipe_nom: user?.full_name || '',
    unite: 'kg',
    quantite_brute: 0,
    quantite_commercialisable: 0,
    quantite_pertes: 0,
    qualite: 'Bonne',
    taux_humidite_pct: 13,
    etat_post_recolte: 'SECHE' as AgroRecolte['etat_post_recolte'],
    lieu_stockage: 'Magasin Central',
    cout_recolte: 0,
  })

  const loadAll = useCallback(async () => {
    if (!companyId) return
    setLoading(true)
    try {
      const [expL, atlL, instL, campL, intL, obsL, recL] = await Promise.all([
        fetchExploitations(companyId),
        fetchAteliers(companyId),
        fetchInstallations(companyId),
        fetchCampagnesCultures(companyId),
        fetchInterventionsCulturales(companyId),
        fetchObservationsCulturales(companyId),
        fetchRecoltes(companyId),
      ])
      setExploitations(expL)
      setAteliers(atlL)
      setParcelles(instL.filter((i) => i.type_installation === 'PARCELLE' || i.type_installation === 'SERRE'))
      setCampagnes(campL)
      setInterventions(intL)
      setObservations(obsL)
      setRecoltes(recL)
    } catch (err: any) {
      toast.error('Erreur chargement agriculture', err.message)
    } finally {
      setLoading(false)
    }
  }, [companyId, toast])

  useEffect(() => {
    loadAll()
  }, [loadAll])

  const parcelleMap = useMemo(() => new Map(parcelles.map((p) => [p.id, p])), [parcelles])
  const phytoAlerts = useMemo(() => computePhytoSafetyAlerts(interventions), [interventions])

  const rotationAlert = useMemo(() => {
    if (!campForm.installation_id || !campForm.culture) return { warning: false, message: null }
    const hist = campagnes.filter((c) => c.installation_id === campForm.installation_id)
    return checkCropRotationAlert(hist, campForm.culture, campForm.famille_botanique)
  }, [campagnes, campForm.installation_id, campForm.culture, campForm.famille_botanique])

  const handleSaveCampagne = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!companyId || !campForm.exploitation_id || !campForm.atelier_id || !campForm.installation_id) {
      toast.error('Champs requis', 'Exploitation, atelier cultures et parcelle sont obligatoires.')
      return
    }
    try {
      await creerCampagneCulture(
        companyId,
        {
          ...campForm,
          statut: 'EN_COURS',
        },
        actor
      )
      toast.success('Campagne lancée', `Campagne ${campForm.culture} démarrée.`)
      setShowCampModal(false)
      loadAll()
    } catch (err: any) {
      toast.error('Erreur', err.message)
    }
  }

  const handleSaveInterv = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!companyId || !intervCamp) return
    try {
      await enregistrerInterventionCulturale(
        companyId,
        {
          exploitation_id: intervCamp.exploitation_id,
          campagne_id: intervCamp.id,
          installation_id: intervCamp.installation_id,
          type_intervention: intervForm.type_intervention,
          date_intervention: intervForm.date_intervention,
          intrant_nom: intervForm.intrant_nom,
          dose_prevue: Number(intervForm.dose_prevue) || 0,
          quantite_reelle: Number(intervForm.quantite_reelle) || 0,
          unite: intervForm.unite,
          delai_securite_jours: Number(intervForm.delai_securite_jours) || 0,
          main_oeuvre_jours: Number(intervForm.main_oeuvre_jours) || 0,
          cout_main_oeuvre: Number(intervForm.cout_main_oeuvre) || 0,
          cout_intrant_estime: Number(intervForm.cout_intrant_estime) || 0,
          intervenant_nom: actor.userName,
          valide_par_pro: intervForm.valide_par_pro,
          notes: intervForm.notes,
        },
        actor
      )
      toast.success('Intervention enregistrée', `${intervForm.type_intervention} ajoutée.`)
      setIntervCamp(null)
      loadAll()
    } catch (err: any) {
      toast.error('Erreur', err.message)
    }
  }

  const handleSaveObs = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!companyId || !obsCamp || !obsForm.description.trim()) return
    try {
      await enregistrerObservationCulturale(companyId, {
        campagne_id: obsCamp.id,
        date_observation: obsForm.date_observation,
        stade_ou_theme: obsForm.stade_ou_theme,
        severite: obsForm.severite,
        description: obsForm.description.trim(),
        recommandation_pro: obsForm.recommandation_pro,
        observateur_nom: actor.userName,
      })
      toast.success('Observation enregistrée', 'Suivi cultural mis à jour.')
      setObsCamp(null)
      loadAll()
    } catch (err: any) {
      toast.error('Erreur', err.message)
    }
  }

  const handleSaveRecolte = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!companyId || !recCamp || recForm.quantite_brute <= 0) return
    const ind = computeCampagneIndicators(recCamp, interventions, recoltes)
    const totalCout = ind.coutTotal + Number(recForm.cout_recolte || 0)
    const totalQte = ind.totalCommercialisable + Number(recForm.quantite_commercialisable || 0)
    const coutUnit = totalQte > 0 ? Math.round(totalCout / totalQte) : 0

    try {
      await enregistrerRecolteAvecStock(
        companyId,
        {
          exploitation_id: recCamp.exploitation_id,
          atelier_id: recCamp.atelier_id,
          campagne_id: recCamp.id,
          installation_id: recCamp.installation_id,
          date_recolte: recForm.date_recolte,
          equipe_nom: recForm.equipe_nom || actor.userName,
          unite: recForm.unite,
          quantite_brute: Number(recForm.quantite_brute),
          quantite_commercialisable: Number(recForm.quantite_commercialisable),
          quantite_pertes: Number(recForm.quantite_pertes) || 0,
          qualite: recForm.qualite,
          taux_humidite_pct: Number(recForm.taux_humidite_pct) || null,
          etat_post_recolte: recForm.etat_post_recolte,
          lieu_stockage: recForm.lieu_stockage,
          cout_recolte: Number(recForm.cout_recolte) || 0,
        },
        recCamp.culture,
        recCamp.lot_id,
        coutUnit,
        actor
      )
      toast.success('Récolte enregistrée', 'Entrée automatique créée dans le Stock de Production.')
      setRecCamp(null)
      loadAll()
    } catch (err: any) {
      toast.error('Erreur récolte', err.message)
    }
  }

  const shownIntervs = useMemo(
    () => (selectedCampagneId === 'ALL' ? interventions : interventions.filter((i) => i.campagne_id === selectedCampagneId)),
    [interventions, selectedCampagneId]
  )
  const shownObs = useMemo(
    () => (selectedCampagneId === 'ALL' ? observations : observations.filter((o) => o.campagne_id === selectedCampagneId)),
    [observations, selectedCampagneId]
  )

  return (
    <div className="space-y-6 pb-10">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-2xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 flex items-center justify-center">
            <Sprout className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-black text-slate-900 dark:text-white">
              Agriculture — Parcelles, Rotation, Campagnes & Récoltes
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Cultures configurables, interventions (prévu/réel), délais de sécurité, observations pro et rendement/ha
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button onClick={loadAll} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold">
            <RefreshCw className={clsx('w-3.5 h-3.5', loading && 'animate-spin')} /> Actualiser
          </button>
          <button
            onClick={() => {
              if (parcelles.length === 0) {
                toast.warning('Parcelle requise', 'Créez d’abord une parcelle ou serre dans Exploitations & Installations.')
                return
              }
              const p0 = parcelles[0]
              const a0 = ateliers.find((a) => a.exploitation_id === p0.exploitation_id && a.type_atelier === 'CULTURES') || ateliers.find((a) => a.exploitation_id === p0.exploitation_id)
              setCampForm({
                exploitation_id: p0.exploitation_id,
                atelier_id: a0?.id || '',
                installation_id: p0.id,
                culture: 'Maïs',
                famille_botanique: 'Poacées (Céréales)',
                variete: '',
                superficie_ha: Number(p0.superficie_ou_volume) || 1,
                date_preparation: today(),
                date_semis: today(),
                cycle_prevu_jours: 105,
                objectif_rendement_kg_ha: 3000,
                responsable_nom: user?.full_name || '',
                notes: '',
              })
              setShowCampModal(true)
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold shadow-sm"
          >
            <Plus className="w-4 h-4" /> Nouvelle Campagne
          </button>
        </div>
      </div>

      {phytoAlerts.length > 0 && (
        <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-2xl p-4 flex items-center gap-3 text-xs text-amber-800 dark:text-amber-300">
          <AlertTriangle className="w-5 h-5 flex-shrink-0" />
          <span>
            <strong>{phytoAlerts.length}</strong> traitement(s) phytosanitaire(s) avec délai de sécurité avant récolte toujours actif.
          </span>
        </div>
      )}

      {/* Liste des campagnes */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {campagnes.length === 0 ? (
          <div className="lg:col-span-2 bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 rounded-2xl p-10 text-center text-xs text-slate-400">
            Aucune campagne culturale active. Créez une parcelle dans « Exploitations & Installations » puis lancez une campagne ici.
          </div>
        ) : (
          campagnes.map((c) => {
            const ind = computeCampagneIndicators(c, interventions, recoltes)
            const parc = parcelleMap.get(c.installation_id)
            return (
              <div key={c.id} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3 shadow-sm">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[11px] font-bold bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded">{c.code_campagne}</span>
                      <span className="text-[11px] font-bold text-slate-500">{parc?.nom || 'Parcelle'} ({c.superficie_ha} ha)</span>
                    </div>
                    <h3 className="text-base font-black text-slate-900 dark:text-white mt-1">
                      {c.culture} {c.variete ? `— ${c.variete}` : ''}
                    </h3>
                    <p className="text-[11px] text-slate-400">
                      Semis : {c.date_semis} • Récolte prévue : {c.date_recolte_prevue || '—'} • Resp. : {c.responsable_nom}
                    </p>
                  </div>
                  <button
                    onClick={() => setSelectedCampagneId(selectedCampagneId === c.id ? 'ALL' : c.id)}
                    className={clsx('px-2.5 py-1 rounded-lg text-[11px] font-bold border', selectedCampagneId === c.id ? 'bg-slate-900 text-white' : 'text-slate-600')}
                  >
                    {selectedCampagneId === c.id ? 'Filtré' : 'Détails'}
                  </button>
                </div>

                <div className="grid grid-cols-4 gap-2 bg-slate-50 dark:bg-slate-800/60 rounded-xl p-3 text-xs">
                  <div>
                    <span className="text-[10px] text-slate-400 block">Récolté brut</span>
                    <strong className="font-mono">{ind.totalBrut} kg</strong>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 block">Rendement</span>
                    <strong className="font-mono text-emerald-700">{ind.rendementParHa} kg/ha</strong>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 block">Pertes</span>
                    <strong className="font-mono text-rose-600">{ind.tauxPertesPct}%</strong>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 block">Coût revient</span>
                    <strong className="font-mono">{ind.coutRevientUnitaire} F/kg</strong>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    onClick={() => {
                      setIntervCamp(c)
                      setIntervForm({
                        type_intervention: 'FERTILISATION',
                        date_intervention: today(),
                        intrant_nom: '',
                        dose_prevue: 0,
                        quantite_reelle: 0,
                        unite: 'kg',
                        delai_securite_jours: 0,
                        main_oeuvre_jours: 1,
                        cout_main_oeuvre: 0,
                        cout_intrant_estime: 0,
                        valide_par_pro: '',
                        notes: '',
                      })
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border text-[11px] font-bold"
                  >
                    <ClipboardList className="w-3.5 h-3.5" /> + Intervention
                  </button>
                  <button
                    onClick={() => {
                      setObsCamp(c)
                      setObsForm({ date_observation: today(), stade_ou_theme: 'CROISSANCE', severite: 'INFO', description: '', recommandation_pro: '' })
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border text-[11px] font-bold"
                  >
                    <Eye className="w-3.5 h-3.5" /> + Observation
                  </button>
                  <button
                    onClick={() => {
                      setRecCamp(c)
                      setRecForm({
                        date_recolte: today(),
                        equipe_nom: user?.full_name || '',
                        unite: 'kg',
                        quantite_brute: 0,
                        quantite_commercialisable: 0,
                        quantite_pertes: 0,
                        qualite: 'Bonne',
                        taux_humidite_pct: 13,
                        etat_post_recolte: 'SECHE',
                        lieu_stockage: 'Magasin Central',
                        cout_recolte: 0,
                      })
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-[11px] font-bold ml-auto"
                  >
                    <PackageCheck className="w-3.5 h-3.5" /> Récolter → Stock
                  </button>
                </div>
              </div>
            )
          })
        )}
      </div>

      {/* Journaux interventions & observations */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
          <div className="p-4 border-b border-slate-100 dark:border-slate-800 font-bold text-xs uppercase text-slate-600">
            Interventions culturales ({shownIntervs.length})
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-80 overflow-y-auto text-xs">
            {shownIntervs.length === 0 ? (
              <p className="p-6 text-center text-slate-400">Aucune intervention.</p>
            ) : (
              shownIntervs.map((i) => (
                <div key={i.id} className="p-3.5 flex items-center justify-between gap-2">
                  <div>
                    <span className="font-bold text-emerald-700">{i.type_intervention}</span> • {i.date_intervention}
                    <div className="text-slate-600 dark:text-slate-300">
                      {i.intrant_nom || 'Opération culturale'} — Prévu: {i.dose_prevue} / Réel: {i.quantite_reelle} {i.unite}
                    </div>
                    {i.delai_securite_jours > 0 && (
                      <div className="text-[11px] text-amber-600">Délai sécurité : {i.delai_securite_jours}j</div>
                    )}
                  </div>
                  <div className="text-right font-mono font-bold">
                    {fmtMoney(Number(i.cout_main_oeuvre) + Number(i.cout_intrant_estime))}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
          <div className="p-4 border-b border-slate-100 dark:border-slate-800 font-bold text-xs uppercase text-slate-600">
            Observations & Recommandations pro ({shownObs.length})
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-80 overflow-y-auto text-xs">
            {shownObs.length === 0 ? (
              <p className="p-6 text-center text-slate-400">Aucune observation.</p>
            ) : (
              shownObs.map((o) => (
                <div key={o.id} className="p-3.5 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-bold">{o.stade_ou_theme} • {o.date_observation}</span>
                    <span className={clsx('px-2 py-0.5 rounded-full text-[10px] font-bold', o.severite === 'CRITIQUE' ? 'bg-rose-100 text-rose-700' : o.severite === 'ATTENTION' ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-600')}>
                      {o.severite}
                    </span>
                  </div>
                  <p className="text-slate-600 dark:text-slate-300">{o.description}</p>
                  {o.recommandation_pro && (
                    <p className="text-[11px] text-indigo-700">Reco. validée : {o.recommandation_pro}</p>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Modales */}
      {showCampModal && (
        <ModalPortal isOpen={showCampModal} onClose={() => setShowCampModal(false)}>
          <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
            <form onSubmit={handleSaveCampagne} className="bg-white dark:bg-slate-900 rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-2xl border border-slate-200 dark:border-slate-800 max-h-[90vh] overflow-y-auto">
              <div className="flex items-center justify-between">
                <h3 className="font-black text-base">Planifier une Campagne Culturale</h3>
                <button type="button" onClick={() => setShowCampModal(false)}><X className="w-5 h-5" /></button>
              </div>
              {rotationAlert.warning && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                  <span>{rotationAlert.message}</span>
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="font-bold block mb-1">Parcelle / Serre *</label>
                  <select
                    required
                    value={campForm.installation_id}
                    onChange={(e) => {
                      const p = parcelles.find((x) => x.id === e.target.value)
                      const a = ateliers.find((x) => x.exploitation_id === p?.exploitation_id && x.type_atelier === 'CULTURES') || ateliers.find((x) => x.exploitation_id === p?.exploitation_id)
                      setCampForm({
                        ...campForm,
                        installation_id: e.target.value,
                        exploitation_id: p?.exploitation_id || campForm.exploitation_id,
                        atelier_id: a?.id || campForm.atelier_id,
                        superficie_ha: Number(p?.superficie_ou_volume) || campForm.superficie_ha,
                      })
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  >
                    {parcelles.map((p) => <option key={p.id} value={p.id}>{p.nom} ({p.superficie_ou_volume} {p.superficie_volume_unite})</option>)}
                  </select>
                </div>
                <div>
                  <label className="font-bold block mb-1">Atelier Cultures *</label>
                  <select required value={campForm.atelier_id} onChange={(e) => setCampForm({ ...campForm, atelier_id: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800">
                    <option value="">— Choisir —</option>
                    {ateliers.filter((a) => a.exploitation_id === campForm.exploitation_id).map((a) => (
                      <option key={a.id} value={a.id}>{a.nom}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="font-bold block mb-1">Culture (ou saisie libre) *</label>
                  <input
                    required
                    list="agro-cultures-list"
                    value={campForm.culture}
                    onChange={(e) => {
                      const preset = CONFIGURABLE_CULTURES_PRESETS.find((p) => p.culture.toLowerCase() === e.target.value.toLowerCase())
                      setCampForm({
                        ...campForm,
                        culture: e.target.value,
                        famille_botanique: preset?.famille || campForm.famille_botanique,
                        cycle_prevu_jours: preset?.cycle || campForm.cycle_prevu_jours,
                      })
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent"
                  />
                  <datalist id="agro-cultures-list">
                    {CONFIGURABLE_CULTURES_PRESETS.map((p) => <option key={p.culture} value={p.culture} />)}
                  </datalist>
                </div>
                <div>
                  <label className="font-bold block mb-1">Variété</label>
                  <input value={campForm.variete} onChange={(e) => setCampForm({ ...campForm, variete: e.target.value })} placeholder="EVDT, TZPB, IR841..." className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent" />
                </div>
                <div>
                  <label className="font-bold block mb-1">Superficie (ha) *</label>
                  <input required type="number" step="0.01" min="0.01" value={campForm.superficie_ha} onChange={(e) => setCampForm({ ...campForm, superficie_ha: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent" />
                </div>
                <div>
                  <label className="font-bold block mb-1">Date semis / repiquage *</label>
                  <input required type="date" value={campForm.date_semis} onChange={(e) => setCampForm({ ...campForm, date_semis: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent" />
                </div>
                <div>
                  <label className="font-bold block mb-1">Cycle prévu (jours)</label>
                  <input type="number" value={campForm.cycle_prevu_jours} onChange={(e) => setCampForm({ ...campForm, cycle_prevu_jours: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent" />
                </div>
                <div>
                  <label className="font-bold block mb-1">Objectif rendement (kg/ha)</label>
                  <input type="number" value={campForm.objectif_rendement_kg_ha} onChange={(e) => setCampForm({ ...campForm, objectif_rendement_kg_ha: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent" />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setShowCampModal(false)} className="px-4 py-2 rounded-xl border text-xs font-bold">Annuler</button>
                <button type="submit" className="px-5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold">Démarrer Campagne</button>
              </div>
            </form>
          </div>
        </ModalPortal>
      )}

      {intervCamp && (
        <ModalPortal isOpen={Boolean(intervCamp)} onClose={() => setIntervCamp(null)}>
          <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
            <form onSubmit={handleSaveInterv} className="bg-white dark:bg-slate-900 rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-2xl border border-slate-200 dark:border-slate-800">
              <div className="flex items-center justify-between">
                <h3 className="font-black text-base">Intervention — {intervCamp.culture}</h3>
                <button type="button" onClick={() => setIntervCamp(null)}><X className="w-5 h-5" /></button>
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="font-bold block mb-1">Opération</label>
                  <select value={intervForm.type_intervention} onChange={(e) => setIntervForm({ ...intervForm, type_intervention: e.target.value as TypeInterventionCulturale })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800">
                    <option value="DEFRICHAGE">Défrichage</option>
                    <option value="LABOUR">Labour</option>
                    <option value="BILLONNAGE">Billonnage</option>
                    <option value="SEMIS_REPIQUAGE">Semis / Repiquage</option>
                    <option value="IRRIGATION">Irrigation</option>
                    <option value="DESHERBAGE">Désherbage</option>
                    <option value="FERTILISATION">Fertilisation</option>
                    <option value="TRAITEMENT_PHYTO">Traitement phytosanitaire</option>
                    <option value="MAIN_OEUVRE">Main-d’œuvre</option>
                  </select>
                </div>
                <div>
                  <label className="font-bold block mb-1">Date</label>
                  <input type="date" value={intervForm.date_intervention} onChange={(e) => setIntervForm({ ...intervForm, date_intervention: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent" />
                </div>
                <div>
                  <label className="font-bold block mb-1">Intrant utilisé</label>
                  <input value={intervForm.intrant_nom} onChange={(e) => setIntervForm({ ...intervForm, intrant_nom: e.target.value })} placeholder="Urée, NPK..." className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent" />
                </div>
                <div>
                  <label className="font-bold block mb-1">Délai sécurité (jours)</label>
                  <input type="number" value={intervForm.delai_securite_jours} onChange={(e) => setIntervForm({ ...intervForm, delai_securite_jours: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent" />
                </div>
                <div>
                  <label className="font-bold block mb-1">Dose prévue</label>
                  <input type="number" step="0.01" value={intervForm.dose_prevue} onChange={(e) => setIntervForm({ ...intervForm, dose_prevue: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent" />
                </div>
                <div>
                  <label className="font-bold block mb-1">Quantité réelle utilisée</label>
                  <input type="number" step="0.01" value={intervForm.quantite_reelle} onChange={(e) => setIntervForm({ ...intervForm, quantite_reelle: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent" />
                </div>
                <div>
                  <label className="font-bold block mb-1">Coût intrants (FCFA)</label>
                  <input type="number" value={intervForm.cout_intrant_estime} onChange={(e) => setIntervForm({ ...intervForm, cout_intrant_estime: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent" />
                </div>
                <div>
                  <label className="font-bold block mb-1">Coût main-d’œuvre (FCFA)</label>
                  <input type="number" value={intervForm.cout_main_oeuvre} onChange={(e) => setIntervForm({ ...intervForm, cout_main_oeuvre: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent" />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setIntervCamp(null)} className="px-4 py-2 rounded-xl border text-xs font-bold">Annuler</button>
                <button type="submit" className="px-5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold">Enregistrer</button>
              </div>
            </form>
          </div>
        </ModalPortal>
      )}

      {obsCamp && (
        <ModalPortal isOpen={Boolean(obsCamp)} onClose={() => setObsCamp(null)}>
          <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
            <form onSubmit={handleSaveObs} className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl border border-slate-200 dark:border-slate-800">
              <div className="flex items-center justify-between">
                <h3 className="font-black text-base">Observation Terrain — {obsCamp.culture}</h3>
                <button type="button" onClick={() => setObsCamp(null)}><X className="w-5 h-5" /></button>
              </div>
              <div className="space-y-3 text-xs">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="font-bold block mb-1">Thème / Stade</label>
                    <select value={obsForm.stade_ou_theme} onChange={(e) => setObsForm({ ...obsForm, stade_ou_theme: e.target.value as any })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800">
                      <option value="LEVEE">Levée</option>
                      <option value="CROISSANCE">Croissance</option>
                      <option value="MALADIE">Maladie</option>
                      <option value="RAVAGEUR">Ravageur</option>
                      <option value="STRESS_HYDRIQUE">Stress hydrique</option>
                      <option value="DEGAT_CLIMATIQUE">Dégât climatique</option>
                    </select>
                  </div>
                  <div>
                    <label className="font-bold block mb-1">Gravité</label>
                    <select value={obsForm.severite} onChange={(e) => setObsForm({ ...obsForm, severite: e.target.value as any })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800">
                      <option value="INFO">Info</option>
                      <option value="ATTENTION">Attention</option>
                      <option value="CRITIQUE">Critique</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="font-bold block mb-1">Description *</label>
                  <textarea required rows={3} value={obsForm.description} onChange={(e) => setObsForm({ ...obsForm, description: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent" />
                </div>
                <div>
                  <label className="font-bold block mb-1">Recommandation validée par un professionnel</label>
                  <input value={obsForm.recommandation_pro} onChange={(e) => setObsForm({ ...obsForm, recommandation_pro: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent" />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setObsCamp(null)} className="px-4 py-2 rounded-xl border text-xs font-bold">Annuler</button>
                <button type="submit" className="px-5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold">Enregistrer</button>
              </div>
            </form>
          </div>
        </ModalPortal>
      )}

      {recCamp && (
        <ModalPortal isOpen={Boolean(recCamp)} onClose={() => setRecCamp(null)}>
          <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
            <form onSubmit={handleSaveRecolte} className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl border border-slate-200 dark:border-slate-800">
              <div className="flex items-center justify-between">
                <h3 className="font-black text-base">Récolte — {recCamp.culture}</h3>
                <button type="button" onClick={() => setRecCamp(null)}><X className="w-5 h-5" /></button>
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="font-bold block mb-1">Date récolte</label>
                  <input type="date" value={recForm.date_recolte} onChange={(e) => setRecForm({ ...recForm, date_recolte: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent" />
                </div>
                <div>
                  <label className="font-bold block mb-1">État post-récolte</label>
                  <select value={recForm.etat_post_recolte} onChange={(e) => setRecForm({ ...recForm, etat_post_recolte: e.target.value as any })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800">
                    <option value="FRAIS">Récolte fraîche</option>
                    <option value="SECHE">Produit séché</option>
                    <option value="TRIE">Produit trié</option>
                    <option value="TRANSFORME">Produit transformé</option>
                    <option value="PRET_VENTE">Prêt à la vente</option>
                  </select>
                </div>
                <div>
                  <label className="font-bold block mb-1">Quantité brute ({recForm.unite}) *</label>
                  <input required type="number" step="0.01" min="0.01" value={recForm.quantite_brute} onChange={(e) => setRecForm({ ...recForm, quantite_brute: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent" />
                </div>
                <div>
                  <label className="font-bold block mb-1">Qté commercialisable *</label>
                  <input required type="number" step="0.01" min="0" value={recForm.quantite_commercialisable} onChange={(e) => setRecForm({ ...recForm, quantite_commercialisable: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent" />
                </div>
                <div>
                  <label className="font-bold block mb-1">Pertes ({recForm.unite})</label>
                  <input type="number" step="0.01" value={recForm.quantite_pertes} onChange={(e) => setRecForm({ ...recForm, quantite_pertes: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent" />
                </div>
                <div>
                  <label className="font-bold block mb-1">Humidité (%)</label>
                  <input type="number" step="0.1" value={recForm.taux_humidite_pct} onChange={(e) => setRecForm({ ...recForm, taux_humidite_pct: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent" />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setRecCamp(null)} className="px-4 py-2 rounded-xl border text-xs font-bold">Annuler</button>
                <button type="submit" className="px-5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold">Enregistrer Récolte</button>
              </div>
            </form>
          </div>
        </ModalPortal>
      )}
    </div>
  )
}

export default AgroAgriculturePage
