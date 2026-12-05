// =============================================================================
// GESTIO 229 SaaS — Agro-Business & Élevage : Calendrier Central & Tâches (Étape 2)
// =============================================================================

import React, { useState, useEffect, useCallback, useMemo } from 'react'
import {
  Calendar, Plus, RefreshCw, AlertTriangle, CheckCircle2, Clock,
  Play, Check, X, Filter, User, ShieldCheck
} from 'lucide-react'
import { useAuthStore } from '../../../store/authStore'
import { useUIStore } from '../../../store/uiStore'
import { useTenant } from '../../../hooks/useTenant'
import { ModalPortal } from '../../../components/modals'
import { showPrompt } from '../../../components/modals/CustomModalGestio'
import {
  AgroExploitation,
  AgroAtelier,
  AgroInstallation,
  AgroTache,
  AgroTypeOperation,
  AgroPrioriteTache,
  AgroStatutTache,
  TYPE_OPERATION_LABELS,
  fetchExploitations,
  fetchAteliers,
  fetchInstallations,
  fetchAgroTaches,
  createAgroTache,
  updateAgroTacheStatus,
  fetchAgroTransferts,
  fetchInstallationsEntretiens,
  computeAgroStep2Alerts,
  canPerformAgroAction,
} from '../../../services/agrobusiness/agroCoreService'
import clsx from 'clsx'

const today = () => new Date().toISOString().slice(0, 10)

export const AgroCalendrierTachesPage: React.FC = () => {
  const { user } = useAuthStore()
  const { toast } = useUIStore()
  const { companyId } = useTenant()

  const actor = useMemo(() => ({
    userId: user?.id || null,
    userName: user?.full_name || 'Utilisateur',
    userRole: user?.role || 'utilisateur',
  }), [user])

  const canCreate = canPerformAgroAction(user, 'create_tache')
  const canValidate = canPerformAgroAction(user, 'validate_tache')

  const [loading, setLoading] = useState(true)
  const [exploitations, setExploitations] = useState<AgroExploitation[]>([])
  const [ateliers, setAteliers] = useState<AgroAtelier[]>([])
  const [installations, setInstallations] = useState<AgroInstallation[]>([])
  const [taches, setTaches] = useState<AgroTache[]>([])
  const [alertsCount, setAlertsCount] = useState({ retard: 0, aVenir: 0, aValider: 0, transferts: 0, entretiens: 0 })

  const [filterExpId, setFilterExpId] = useState<string>('ALL')
  const [filterStatut, setFilterStatut] = useState<string>('ACTIVES')
  const [filterType, setFilterType] = useState<string>('ALL')
  const [viewMode, setViewMode] = useState<'LISTE' | 'CALENDRIER'>('LISTE')
  const [selectedMonth, setSelectedMonth] = useState<string>(today().slice(0, 7))

  const [showModal, setShowModal] = useState(false)
  const [form, setForm] = useState({
    exploitation_id: '',
    atelier_id: '',
    installation_id: '',
    titre: '',
    type_operation: 'VACCINATION' as AgroTypeOperation,
    date_echeance: today(),
    heure_echeance: '08:00',
    priorite: 'NORMALE' as AgroPrioriteTache,
    assigne_a_nom: user?.full_name || '',
    responsable_validation_nom: user?.full_name || '',
    consignes: '',
    recurrence: 'AUCUNE' as AgroTache['recurrence'],
  })

  const loadData = useCallback(async () => {
    if (!companyId) return
    setLoading(true)
    try {
      const [expList, atlList, instList, tacheList, trfList, entList] = await Promise.all([
        fetchExploitations(companyId),
        fetchAteliers(companyId),
        fetchInstallations(companyId),
        fetchAgroTaches(companyId),
        fetchAgroTransferts(companyId),
        fetchInstallationsEntretiens(companyId),
      ])
      setExploitations(expList)
      setAteliers(atlList)
      setInstallations(instList)
      setTaches(tacheList)

      const alerts = computeAgroStep2Alerts(tacheList, trfList, entList)
      setAlertsCount({
        retard: alerts.tachesEnRetard.length,
        aVenir: alerts.tachesAVenir48h.length,
        aValider: alerts.tachesAValider.length,
        transferts: alerts.transfertsEnAttente.length,
        entretiens: alerts.entretiensEchus.length,
      })
    } catch (err: any) {
      toast.error('Erreur chargement', err.message)
    } finally {
      setLoading(false)
    }
  }, [companyId, toast])

  useEffect(() => {
    loadData()
  }, [loadData])

  const expMap = useMemo(() => new Map(exploitations.map((e) => [e.id, e.nom])), [exploitations])
  const atlMap = useMemo(() => new Map(ateliers.map((a) => [a.id, a.nom])), [ateliers])
  const instMap = useMemo(() => new Map(installations.map((i) => [i.id, i.nom])), [installations])

  const filteredTaches = useMemo(() => {
    const todayStr = today()
    return taches.filter((t) => {
      if (filterExpId !== 'ALL' && t.exploitation_id !== filterExpId) return false
      if (filterType !== 'ALL' && t.type_operation !== filterType) return false
      if (filterStatut === 'ACTIVES' && (t.statut === 'TERMINEE' || t.statut === 'ANNULEE')) return false
      if (filterStatut === 'EN_RETARD' && !(t.date_echeance < todayStr && t.statut !== 'TERMINEE' && t.statut !== 'ANNULEE')) return false
      if (filterStatut !== 'ALL' && filterStatut !== 'ACTIVES' && filterStatut !== 'EN_RETARD' && t.statut !== filterStatut) return false
      return true
    })
  }, [taches, filterExpId, filterStatut, filterType])

  const monthDays = useMemo(() => {
    const [y, m] = selectedMonth.split('-').map(Number)
    if (!y || !m) return []
    const last = new Date(y, m, 0).getDate()
    return Array.from({ length: last }, (_, idx) => {
      const d = String(idx + 1).padStart(2, '0')
      const iso = `${selectedMonth}-${d}`
      return {
        day: idx + 1,
        iso,
        tasks: filteredTaches.filter((t) => t.date_echeance === iso),
      }
    })
  }, [selectedMonth, filteredTaches])

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!companyId || !form.exploitation_id || !form.titre.trim() || !form.assigne_a_nom.trim()) {
      toast.error('Champs requis', 'Exploitation, titre et agent assigné sont obligatoires.')
      return
    }
    try {
      await createAgroTache(
        companyId,
        {
          exploitation_id: form.exploitation_id,
          atelier_id: form.atelier_id || null,
          installation_id: form.installation_id || null,
          lot_id: null,
          titre: form.titre.trim(),
          type_operation: form.type_operation,
          date_echeance: form.date_echeance,
          heure_echeance: form.heure_echeance,
          priorite: form.priorite,
          consignes: form.consignes,
          assigne_a_nom: form.assigne_a_nom.trim(),
          responsable_validation_nom: form.responsable_validation_nom.trim(),
          statut: 'A_FAIRE',
          recurrence: form.recurrence,
        },
        actor
      )
      toast.success('Tâche planifiée', `« ${form.titre} » ajoutée au calendrier.`)
      setShowModal(false)
      loadData()
    } catch (err: any) {
      toast.error('Erreur', err.message)
    }
  }

  const handleTransition = async (tache: AgroTache, nextStatut: AgroStatutTache) => {
    if (!companyId) return
    let preuveCommentaire = tache.preuve_commentaire
    if (nextStatut === 'EN_ATTENTE_VALIDATION') {
      const p = await showPrompt(
        `Commentaire ou preuve d'exécution pour « ${tache.titre} » :`,
        tache.preuve_commentaire || '',
        'Preuve d’exécution'
      )
      if (p === null) return
      preuveCommentaire = p
    }
    try {
      await updateAgroTacheStatus(
        companyId,
        tache,
        { statut: nextStatut, preuve_commentaire: preuveCommentaire },
        actor
      )
      toast.success('Tâche mise à jour', `${tache.reference} → ${nextStatut}`)
      loadData()
    } catch (err: any) {
      toast.error('Erreur', err.message)
    }
  }

  const todayStr = today()

  return (
    <div className="space-y-6 pb-10">
      {/* En-tête */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-2xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 flex items-center justify-center flex-shrink-0">
            <Calendar className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-black text-slate-900 dark:text-white">
              Calendrier Central & Tâches Terrain
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Semis, vaccinations, pesées, distribution d’aliments, contrôle d’eau, récoltes, maintenance et validation responsable
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setViewMode(viewMode === 'LISTE' ? 'CALENDRIER' : 'LISTE')}
            className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold"
          >
            Vue : {viewMode === 'LISTE' ? 'Calendrier mensuel' : 'Liste détaillée'}
          </button>
          <button
            onClick={loadData}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold"
          >
            <RefreshCw className={clsx('w-3.5 h-3.5', loading && 'animate-spin')} />
            Actualiser
          </button>
          {canCreate && (
            <button
              onClick={() => {
                if (exploitations.length === 0) {
                  toast.warning('Exploitation requise', 'Créez d’abord une exploitation dans Exploitations & Installations.')
                  return
                }
                setForm({
                  exploitation_id: exploitations[0].id,
                  atelier_id: '',
                  installation_id: '',
                  titre: '',
                  type_operation: 'VACCINATION',
                  date_echeance: today(),
                  heure_echeance: '08:00',
                  priorite: 'NORMALE',
                  assigne_a_nom: user?.full_name || '',
                  responsable_validation_nom: user?.full_name || '',
                  consignes: '',
                  recurrence: 'AUCUNE',
                })
                setShowModal(true)
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm"
            >
              <Plus className="w-4 h-4" />
              Planifier une Tâche
            </button>
          )}
        </div>
      </div>

      {/* Bandeau Alertes */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <button
          onClick={() => setFilterStatut('EN_RETARD')}
          className="text-left bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 rounded-2xl p-4"
        >
          <div className="flex items-center justify-between text-rose-700 dark:text-rose-400">
            <span className="text-[11px] font-bold uppercase">Tâches en retard</span>
            <AlertTriangle className="w-4 h-4" />
          </div>
          <p className="text-2xl font-black text-rose-700 dark:text-rose-300 mt-1">{alertsCount.retard}</p>
        </button>

        <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-2xl p-4">
          <div className="flex items-center justify-between text-amber-700 dark:text-amber-400">
            <span className="text-[11px] font-bold uppercase">À faire (48h)</span>
            <Clock className="w-4 h-4" />
          </div>
          <p className="text-2xl font-black text-amber-700 dark:text-amber-300 mt-1">{alertsCount.aVenir}</p>
        </div>

        <button
          onClick={() => setFilterStatut('EN_ATTENTE_VALIDATION')}
          className="text-left bg-indigo-50 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800 rounded-2xl p-4"
        >
          <div className="flex items-center justify-between text-indigo-700 dark:text-indigo-400">
            <span className="text-[11px] font-bold uppercase">À valider</span>
            <ShieldCheck className="w-4 h-4" />
          </div>
          <p className="text-2xl font-black text-indigo-700 dark:text-indigo-300 mt-1">{alertsCount.aValider}</p>
        </button>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
          <span className="text-[11px] font-bold uppercase text-slate-400">Transferts en attente</span>
          <p className="text-2xl font-black text-slate-800 dark:text-white mt-1">{alertsCount.transferts}</p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
          <span className="text-[11px] font-bold uppercase text-slate-400">Entretiens échus</span>
          <p className="text-2xl font-black text-slate-800 dark:text-white mt-1">{alertsCount.entretiens}</p>
        </div>
      </div>

      {/* Filtres */}
      <div className="flex flex-wrap items-center gap-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3 text-xs">
        <Filter className="w-4 h-4 text-slate-400 ml-1" />
        <select value={filterExpId} onChange={(e) => setFilterExpId(e.target.value)} className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent font-semibold">
          <option value="ALL">Toutes exploitations</option>
          {exploitations.map((exp) => <option key={exp.id} value={exp.id}>{exp.nom}</option>)}
        </select>

        <select value={filterStatut} onChange={(e) => setFilterStatut(e.target.value)} className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent font-semibold">
          <option value="ACTIVES">Tâches actives</option>
          <option value="EN_RETARD">En retard uniquement</option>
          <option value="EN_ATTENTE_VALIDATION">En attente validation</option>
          <option value="TERMINEE">Terminées & validées</option>
          <option value="ALL">Tout afficher</option>
        </select>

        <select value={filterType} onChange={(e) => setFilterType(e.target.value)} className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent font-semibold">
          <option value="ALL">Tous types d’opérations</option>
          {Object.entries(TYPE_OPERATION_LABELS).map(([k, lbl]) => <option key={k} value={k}>{lbl}</option>)}
        </select>

        {viewMode === 'CALENDRIER' && (
          <input
            type="month"
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            className="ml-auto px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent font-semibold"
          />
        )}
      </div>

      {/* Vue Liste ou Calendrier */}
      {viewMode === 'CALENDRIER' ? (
        <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-2">
          {monthDays.map((d) => (
            <div
              key={d.iso}
              className={clsx(
                'min-h-[110px] rounded-xl border p-2 text-xs space-y-1',
                d.iso === todayStr
                  ? 'border-emerald-500 bg-emerald-50/40 dark:bg-emerald-950/20'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
              )}
            >
              <div className="font-bold text-[11px] text-slate-500">{d.day}</div>
              {d.tasks.map((t) => (
                <div
                  key={t.id}
                  className={clsx(
                    'px-1.5 py-1 rounded text-[10px] font-semibold truncate',
                    t.statut === 'TERMINEE'
                      ? 'bg-emerald-100 text-emerald-800'
                      : t.date_echeance < todayStr
                      ? 'bg-rose-100 text-rose-800'
                      : 'bg-indigo-100 text-indigo-800'
                  )}
                  title={`${t.titre} (${t.assigne_a_nom})`}
                >
                  {t.titre}
                </div>
              ))}
            </div>
          ))}
        </div>
      ) : (
        <div className="space-y-3">
          {filteredTaches.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-10 text-center text-xs text-slate-400">
              Aucune tâche correspondant aux filtres sélectionnés.
            </div>
          ) : (
            filteredTaches.map((t) => {
              const isOverdue = t.date_echeance < todayStr && t.statut !== 'TERMINEE' && t.statut !== 'ANNULEE'
              return (
                <div
                  key={t.id}
                  className={clsx(
                    'bg-white dark:bg-slate-900 border rounded-2xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-sm',
                    isOverdue ? 'border-rose-300 dark:border-rose-800' : 'border-slate-200 dark:border-slate-800'
                  )}
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-[11px] font-bold text-slate-500">{t.reference}</span>
                      <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                        {TYPE_OPERATION_LABELS[t.type_operation]}
                      </span>
                      <span
                        className={clsx(
                          'px-2 py-0.5 rounded-full text-[10px] font-bold',
                          t.priorite === 'URGENTE'
                            ? 'bg-rose-100 text-rose-700'
                            : t.priorite === 'HAUTE'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-slate-100 text-slate-600'
                        )}
                      >
                        {t.priorite}
                      </span>
                      {isOverdue && (
                        <span className="px-2 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-bold">
                          EN RETARD
                        </span>
                      )}
                    </div>

                    <h3 className="text-sm font-black text-slate-900 dark:text-white">{t.titre}</h3>
                    <p className="text-xs text-slate-500">
                      {expMap.get(t.exploitation_id) || 'Exploitation'}
                      {t.atelier_id ? ` • ${atlMap.get(t.atelier_id)}` : ''}
                      {t.installation_id ? ` • ${instMap.get(t.installation_id)}` : ''}
                    </p>
                    {t.consignes && <p className="text-xs text-slate-600 dark:text-slate-300">{t.consignes}</p>}
                    {t.preuve_commentaire && (
                      <p className="text-xs text-indigo-700 bg-indigo-50 dark:bg-indigo-950/40 px-2.5 py-1 rounded-lg inline-block">
                        Preuve : {t.preuve_commentaire}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-center gap-3 flex-shrink-0 text-xs">
                    <div className="text-slate-500 space-y-0.5">
                      <div className="flex items-center gap-1">
                        <User className="w-3.5 h-3.5" />
                        <strong>{t.assigne_a_nom}</strong>
                      </div>
                      <div>Échéance : <strong>{t.date_echeance}</strong> {t.heure_echeance || ''}</div>
                      {t.valide_par_nom && (
                        <div className="text-emerald-600">Validée par : {t.valide_par_nom}</div>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5">
                      {t.statut === 'A_FAIRE' && (
                        <button
                          onClick={() => handleTransition(t, 'EN_COURS')}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 text-white font-bold"
                        >
                          <Play className="w-3 h-3" /> Démarrer
                        </button>
                      )}
                      {(t.statut === 'A_FAIRE' || t.statut === 'EN_COURS') && (
                        <button
                          onClick={() => handleTransition(t, 'EN_ATTENTE_VALIDATION')}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-600 text-white font-bold"
                        >
                          <CheckCircle2 className="w-3 h-3" /> Soumettre preuve
                        </button>
                      )}
                      {t.statut === 'EN_ATTENTE_VALIDATION' && canValidate && (
                        <button
                          onClick={() => handleTransition(t, 'TERMINEE')}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-bold"
                        >
                          <Check className="w-3 h-3" /> Valider
                        </button>
                      )}
                      {t.statut === 'TERMINEE' && (
                        <span className="px-3 py-1 rounded-full bg-emerald-100 text-emerald-800 font-bold">
                          TERMINÉE
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              )
            })
          )}
        </div>
      )}

      {/* Modale Planifier Tâche */}
      {showModal && (
        <ModalPortal isOpen={showModal} onClose={() => setShowModal(false)}>
          <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
            <form onSubmit={handleCreate} className="bg-white dark:bg-slate-900 rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-2xl border border-slate-200 dark:border-slate-800 max-h-[90vh] overflow-y-auto">
              <div className="flex items-center justify-between">
                <h3 className="font-black text-base">Planifier une Opération Terrain</h3>
                <button type="button" onClick={() => setShowModal(false)}><X className="w-5 h-5" /></button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="font-bold block mb-1">Exploitation *</label>
                  <select required value={form.exploitation_id} onChange={(e) => setForm({ ...form, exploitation_id: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800">
                    {exploitations.map((exp) => <option key={exp.id} value={exp.id}>{exp.nom}</option>)}
                  </select>
                </div>
                <div>
                  <label className="font-bold block mb-1">Atelier</label>
                  <select value={form.atelier_id} onChange={(e) => setForm({ ...form, atelier_id: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800">
                    <option value="">— Général —</option>
                    {ateliers.filter((a) => a.exploitation_id === form.exploitation_id).map((a) => (
                      <option key={a.id} value={a.id}>{a.nom}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="font-bold block mb-1">Type d’opération *</label>
                  <select value={form.type_operation} onChange={(e) => setForm({ ...form, type_operation: e.target.value as AgroTypeOperation })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800">
                    {Object.entries(TYPE_OPERATION_LABELS).map(([k, lbl]) => <option key={k} value={k}>{lbl}</option>)}
                  </select>
                </div>
                <div>
                  <label className="font-bold block mb-1">Priorité</label>
                  <select value={form.priorite} onChange={(e) => setForm({ ...form, priorite: e.target.value as AgroPrioriteTache })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800">
                    <option value="BASSE">Basse</option>
                    <option value="NORMALE">Normale</option>
                    <option value="HAUTE">Haute</option>
                    <option value="URGENTE">Urgente</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="font-bold block mb-1">Titre de la tâche *</label>
                  <input required value={form.titre} onChange={(e) => setForm({ ...form, titre: e.target.value })} placeholder="Rappel vaccin Gumboro J14 - Poulailler P1" className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent" />
                </div>
                <div>
                  <label className="font-bold block mb-1">Date d’échéance *</label>
                  <input required type="date" value={form.date_echeance} onChange={(e) => setForm({ ...form, date_echeance: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent" />
                </div>
                <div>
                  <label className="font-bold block mb-1">Agent assigné *</label>
                  <input required value={form.assigne_a_nom} onChange={(e) => setForm({ ...form, assigne_a_nom: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent" />
                </div>
                <div className="sm:col-span-2">
                  <label className="font-bold block mb-1">Consignes</label>
                  <textarea rows={2} value={form.consignes} onChange={(e) => setForm({ ...form, consignes: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent" />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowModal(false)} className="px-4 py-2 rounded-xl border text-xs font-bold">Annuler</button>
                <button type="submit" className="px-5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold">Enregistrer</button>
              </div>
            </form>
          </div>
        </ModalPortal>
      )}
    </div>
  )
}

export default AgroCalendrierTachesPage
