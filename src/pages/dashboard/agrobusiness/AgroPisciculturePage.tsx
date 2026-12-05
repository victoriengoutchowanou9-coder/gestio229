// =============================================================================
// GESTIO 229 SaaS — Pisciculture : Bassins, Cycles, Eau, Échantillonnage & Pêches (Étape 4)
// =============================================================================

import React, { useState, useEffect, useCallback, useMemo } from 'react'
import {
  Fish, Plus, RefreshCw, Droplets, Scale, AlertTriangle, X, PackageCheck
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
  fetchStockCommercialisable,
  AgroStockCommercialisable,
} from '../../../services/agrobusiness/agroStocksService'
import {
  AgroPiscicultureCycle,
  AgroPiscicultureEau,
  AgroPiscicultureEchantillonnage,
  AgroPisciculturePeche,
  computeCyclePiscicoleIndicators,
  fetchCyclesPiscicoles,
  fetchMesuresEau,
  fetchEchantillonnagesPiscicoles,
  fetchPechesPiscicoles,
  creerCyclePiscicole,
  enregistrerMesureEau,
  enregistrerEchantillonnagePiscicole,
  enregistrerPechePiscicole,
} from '../../../services/agrobusiness/agroCulturesPiscicultureService'
import clsx from 'clsx'

const today = () => new Date().toISOString().slice(0, 10)
const fmtMoney = (n: number) => `${new Intl.NumberFormat('fr-FR').format(Math.round(n || 0))} FCFA`

export const AgroPisciculturePage: React.FC = () => {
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
  const [bassins, setBassins] = useState<AgroInstallation[]>([])
  const [cycles, setCycles] = useState<AgroPiscicultureCycle[]>([])
  const [mesuresEau, setMesuresEau] = useState<AgroPiscicultureEau[]>([])
  const [echantillons, setEchantillons] = useState<AgroPiscicultureEchantillonnage[]>([])
  const [peches, setPeches] = useState<AgroPisciculturePeche[]>([])
  const [commercialisables, setCommercialisables] = useState<AgroStockCommercialisable[]>([])

  const [showCycleModal, setShowCycleModal] = useState(false)
  const [cycleForm, setCycleForm] = useState({
    exploitation_id: '',
    atelier_id: '',
    installation_id: '',
    espece: 'Tilapia',
    origine_alevins: '',
    date_empoissonnement: today(),
    quantite_alevins: 1000,
    poids_initial_moyen_g: 5,
    cout_alevins: 0,
    seuil_temp_min: 24,
    seuil_temp_max: 32,
    seuil_ph_min: 6.5,
    seuil_ph_max: 8.5,
    seuil_oxygene_min: 4.0,
    responsable_nom: user?.full_name || '',
  })

  const [eauCycle, setEauCycle] = useState<AgroPiscicultureCycle | null>(null)
  const [eauForm, setEauForm] = useState({
    temperature_c: 27,
    ph: 7.2,
    oxygene_mg_l: 5.5,
    transparence_cm: 35,
    action_corrective: '',
  })

  const [echCycle, setEchCycle] = useState<AgroPiscicultureCycle | null>(null)
  const [echForm, setEchForm] = useState({
    date_echantillonnage: today(),
    nb_poissons_peses: 30,
    poids_moyen_g: 150,
    mortalites_periode: 0,
    echappees_periode: 0,
    aliment_periode_kg: 0,
    granulometrie: '3mm',
  })

  const [pecheCycle, setPecheCycle] = useState<AgroPiscicultureCycle | null>(null)
  const [pecheForm, setPecheForm] = useState({
    type_peche: 'PARTIELLE' as 'PARTIELLE' | 'FINALE',
    date_peche: today(),
    quantite_tetes: 0,
    poids_total_peche_kg: 0,
    poids_vendable_kg: 0,
    pertes_kg: 0,
    qualite: 'Frais',
    frais_peche_glace_transport: 0,
  })

  const loadAll = useCallback(async () => {
    if (!companyId) return
    setLoading(true)
    try {
      const [expL, atlL, instL, cycL, eauL, echL, pecL, comL] = await Promise.all([
        fetchExploitations(companyId),
        fetchAteliers(companyId),
        fetchInstallations(companyId),
        fetchCyclesPiscicoles(companyId),
        fetchMesuresEau(companyId),
        fetchEchantillonnagesPiscicoles(companyId),
        fetchPechesPiscicoles(companyId),
        fetchStockCommercialisable(companyId),
      ])
      setExploitations(expL)
      setAteliers(atlL)
      setBassins(instL.filter((i) => i.type_installation === 'BASSIN' || i.type_installation === 'ETANG'))
      setCycles(cycL)
      setMesuresEau(eauL)
      setEchantillons(echL)
      setPeches(pecL)
      setCommercialisables(comL)
    } catch (err: any) {
      toast.error('Erreur chargement pisciculture', err.message)
    } finally {
      setLoading(false)
    }
  }, [companyId, toast])

  useEffect(() => {
    loadAll()
  }, [loadAll])

  const bassinMap = useMemo(() => new Map(bassins.map((b) => [b.id, b.nom])), [bassins])
  const eauAlerts = useMemo(() => mesuresEau.filter((m) => m.alerte_hors_seuil), [mesuresEau])

  const handleSaveCycle = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!companyId || !cycleForm.exploitation_id || !cycleForm.atelier_id || !cycleForm.installation_id) {
      toast.error('Champs requis', 'Exploitation, atelier et bassin/étang obligatoires.')
      return
    }
    try {
      await creerCyclePiscicole(
        companyId,
        {
          ...cycleForm,
          statut: 'ACTIF',
        },
        actor
      )
      toast.success('Cycle piscicole créé', `${cycleForm.quantite_alevins} ${cycleForm.espece} empoissonnés.`)
      setShowCycleModal(false)
      loadAll()
    } catch (err: any) {
      toast.error('Erreur', err.message)
    }
  }

  const handleSaveEau = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!companyId || !eauCycle) return
    try {
      const m = await enregistrerMesureEau(companyId, eauCycle, {
        cycle_id: eauCycle.id,
        installation_id: eauCycle.installation_id,
        date_mesure: new Date().toISOString(),
        ...eauForm,
        agent_nom: actor.userName,
      })
      if (m.alerte_hors_seuil) {
        toast.warning('Paramètre d’eau hors seuil', 'Alerte enregistrée : vérifiez le bassin et appliquez l’action corrective.')
      } else {
        toast.success('Mesure d’eau enregistrée', 'Paramètres conformes aux seuils configurés.')
      }
      setEauCycle(null)
      loadAll()
    } catch (err: any) {
      toast.error('Erreur', err.message)
    }
  }

  const handleSaveEch = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!companyId || !echCycle) return
    try {
      await enregistrerEchantillonnagePiscicole(companyId, echCycle, {
        cycle_id: echCycle.id,
        ...echForm,
        responsable_nom: actor.userName,
      })
      toast.success('Échantillonnage enregistré', 'Biomasse vivante estimée recalculée (non assimilée au stock pêché).')
      setEchCycle(null)
      loadAll()
    } catch (err: any) {
      toast.error('Erreur', err.message)
    }
  }

  const handleSavePeche = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!companyId || !pecheCycle || pecheForm.poids_total_peche_kg <= 0) return
    try {
      await enregistrerPechePiscicole(
        companyId,
        pecheCycle,
        {
          exploitation_id: pecheCycle.exploitation_id,
          atelier_id: pecheCycle.atelier_id,
          cycle_id: pecheCycle.id,
          ...pecheForm,
          responsable_nom: actor.userName,
        },
        actor
      )
      toast.success('Pêche enregistrée', `${pecheForm.poids_vendable_kg} kg entrés dans le Stock de Production (prêts à être libérés).`)
      setPecheCycle(null)
      loadAll()
    } catch (err: any) {
      toast.error('Erreur pêche', err.message)
    }
  }

  return (
    <div className="space-y-6 pb-10">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-2xl bg-cyan-100 dark:bg-cyan-950/60 text-cyan-700 flex items-center justify-center">
            <Fish className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-black text-slate-900 dark:text-white">
              Pisciculture — Bassins, Qualité d’Eau, Biomasse & Pêches
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Cycles séparés par bassin et espèce — Biomasse vivante estimée strictement distincte du stock pêché vendable
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button onClick={loadAll} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold">
            <RefreshCw className={clsx('w-3.5 h-3.5', loading && 'animate-spin')} /> Actualiser
          </button>
          <button
            onClick={() => {
              if (bassins.length === 0) {
                toast.warning('Bassin requis', 'Créez d’abord un bassin ou étang dans Exploitations & Installations.')
                return
              }
              const b0 = bassins[0]
              const a0 = ateliers.find((a) => a.exploitation_id === b0.exploitation_id && a.type_atelier === 'PISCICULTURE') || ateliers.find((a) => a.exploitation_id === b0.exploitation_id)
              setCycleForm({
                ...cycleForm,
                exploitation_id: b0.exploitation_id,
                atelier_id: a0?.id || '',
                installation_id: b0.id,
              })
              setShowCycleModal(true)
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold"
          >
            <Plus className="w-4 h-4" /> Nouvel Empoissonnement
          </button>
        </div>
      </div>

      {eauAlerts.length > 0 && (
        <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-2xl p-4 flex items-center gap-3 text-xs text-amber-800">
          <AlertTriangle className="w-5 h-5 flex-shrink-0" />
          <span><strong>{eauAlerts.length}</strong> relevé(s) d’eau hors seuil(s) configuré(s) nécessitant attention.</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {cycles.length === 0 ? (
          <div className="lg:col-span-2 bg-white dark:bg-slate-900 border border-dashed rounded-2xl p-10 text-center text-xs text-slate-400">
            Aucun cycle piscicole actif. Créez un bassin/étang puis enregistrez un empoissonnement.
          </div>
        ) : (
          cycles.map((c) => {
            const ind = computeCyclePiscicoleIndicators(c, peches, commercialisables)
            return (
              <div key={c.id} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4 shadow-sm">
                <div className="flex items-start justify-between">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[11px] font-bold bg-cyan-100 text-cyan-800 px-2 py-0.5 rounded">{c.code_cycle}</span>
                      <span className="text-xs font-bold text-slate-600">{bassinMap.get(c.installation_id) || 'Bassin'}</span>
                    </div>
                    <h3 className="text-base font-black text-slate-900 dark:text-white mt-1">
                      {c.espece} — {c.quantite_alevins} alevins
                    </h3>
                    <p className="text-[11px] text-slate-400">Empoissonné le {c.date_empoissonnement} • Statut : {c.statut}</p>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 bg-slate-50 dark:bg-slate-800/60 rounded-xl p-3 text-xs">
                  <div>
                    <span className="text-[10px] text-slate-400 block">Biomasse vivante estimée</span>
                    <strong className="font-mono text-cyan-700">{ind.biomasseVivanteEstimeeKg} kg</strong>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 block">Pêché (Prod.)</span>
                    <strong className="font-mono text-indigo-700">{ind.totalPecheKg} kg</strong>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 block">Stock libéré dispo</span>
                    <strong className="font-mono text-emerald-700">{ind.stockPecheDisponibleKg} kg</strong>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 block">Coût / kg</span>
                    <strong className="font-mono">{fmtMoney(ind.coutRevientParKg)}</strong>
                  </div>
                </div>

                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span>Vivants estimés : <strong>{ind.effectifVivantEstime}</strong> • Poids moy : <strong>{c.poids_moyen_actuel_g} g</strong></span>
                  <span>Mortalité : <strong className="text-rose-600">{ind.tauxMortalitePct}%</strong></span>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    onClick={() => {
                      setEauCycle(c)
                      setEauForm({ temperature_c: 27, ph: 7.2, oxygene_mg_l: 5.5, transparence_cm: 35, action_corrective: '' })
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border text-[11px] font-bold"
                  >
                    <Droplets className="w-3.5 h-3.5 text-cyan-600" /> + Mesure Eau
                  </button>
                  <button
                    onClick={() => {
                      setEchCycle(c)
                      setEchForm({ date_echantillonnage: today(), nb_poissons_peses: 30, poids_moyen_g: c.poids_moyen_actuel_g || 100, mortalites_periode: 0, echappees_periode: 0, aliment_periode_kg: 0, granulometrie: '3mm' })
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border text-[11px] font-bold"
                  >
                    <Scale className="w-3.5 h-3.5" /> + Échantillonnage
                  </button>
                  <button
                    onClick={() => {
                      setPecheCycle(c)
                      setPecheForm({ type_peche: 'PARTIELLE', date_peche: today(), quantite_tetes: 0, poids_total_peche_kg: 0, poids_vendable_kg: 0, pertes_kg: 0, qualite: 'Frais', frais_peche_glace_transport: 0 })
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-[11px] font-bold ml-auto"
                  >
                    <PackageCheck className="w-3.5 h-3.5" /> Pêche → Stock
                  </button>
                </div>
              </div>
            )
          })
        )}
      </div>

      {/* Historique mesures d'eau & échantillonnages */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white dark:bg-slate-900 border rounded-2xl overflow-hidden text-xs">
          <div className="p-4 border-b font-bold uppercase text-slate-500">Relevés d’Eau ({mesuresEau.length})</div>
          <div className="divide-y max-h-72 overflow-y-auto">
            {mesuresEau.map((m) => (
              <div key={m.id} className="p-3 flex items-center justify-between">
                <div>
                  <span className="font-bold">{bassinMap.get(m.installation_id) || 'Bassin'}</span> • {String(m.date_mesure).slice(0, 10)}
                  <div>T°: {m.temperature_c ?? '—'}°C | pH: {m.ph ?? '—'} | O₂: {m.oxygene_mg_l ?? '—'} mg/L</div>
                  {m.action_corrective && <div className="text-indigo-600">Action : {m.action_corrective}</div>}
                </div>
                {m.alerte_hors_seuil && <span className="px-2 py-0.5 rounded bg-rose-100 text-rose-700 font-bold">HORS SEUIL</span>}
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border rounded-2xl overflow-hidden text-xs">
          <div className="p-4 border-b font-bold uppercase text-slate-500">Échantillonnages & Croissance ({echantillons.length})</div>
          <div className="divide-y max-h-72 overflow-y-auto">
            {echantillons.map((e) => (
              <div key={e.id} className="p-3 flex items-center justify-between">
                <div>
                  <span className="font-bold">{e.date_echantillonnage}</span> • Poids moy : {e.poids_moyen_g} g
                  <div className="text-slate-400">Aliment période : {e.aliment_periode_kg} kg ({e.granulometrie})</div>
                </div>
                <strong className="font-mono text-cyan-700">{e.biomasse_estimee_kg} kg est.</strong>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Modales */}
      {showCycleModal && (
        <ModalPortal isOpen={showCycleModal} onClose={() => setShowCycleModal(false)}>
          <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
            <form onSubmit={handleSaveCycle} className="bg-white dark:bg-slate-900 rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-2xl border max-h-[90vh] overflow-y-auto">
              <div className="flex items-center justify-between">
                <h3 className="font-black text-base">Nouvel Empoissonnement</h3>
                <button type="button" onClick={() => setShowCycleModal(false)}><X className="w-5 h-5" /></button>
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="font-bold block mb-1">Bassin / Étang *</label>
                  <select required value={cycleForm.installation_id} onChange={(e) => {
                    const b = bassins.find((x) => x.id === e.target.value)
                    const a = ateliers.find((x) => x.exploitation_id === b?.exploitation_id && x.type_atelier === 'PISCICULTURE') || ateliers.find((x) => x.exploitation_id === b?.exploitation_id)
                    setCycleForm({ ...cycleForm, installation_id: e.target.value, exploitation_id: b?.exploitation_id || '', atelier_id: a?.id || '' })
                  }} className="w-full px-3 py-2 rounded-xl border bg-white dark:bg-slate-800">
                    {bassins.map((b) => <option key={b.id} value={b.id}>{b.nom}</option>)}
                  </select>
                </div>
                <div>
                  <label className="font-bold block mb-1">Atelier *</label>
                  <select required value={cycleForm.atelier_id} onChange={(e) => setCycleForm({ ...cycleForm, atelier_id: e.target.value })} className="w-full px-3 py-2 rounded-xl border bg-white dark:bg-slate-800">
                    <option value="">— Choisir —</option>
                    {ateliers.filter((a) => a.exploitation_id === cycleForm.exploitation_id).map((a) => <option key={a.id} value={a.id}>{a.nom}</option>)}
                  </select>
                </div>
                <div>
                  <label className="font-bold block mb-1">Espèce *</label>
                  <input required list="agro-fish-species" value={cycleForm.espece} onChange={(e) => setCycleForm({ ...cycleForm, espece: e.target.value })} className="w-full px-3 py-2 rounded-xl border bg-transparent" />
                  <datalist id="agro-fish-species">
                    <option value="Tilapia" />
                    <option value="Silure (Clarias)" />
                    <option value="Carpe" />
                  </datalist>
                </div>
                <div>
                  <label className="font-bold block mb-1">Quantité d’alevins *</label>
                  <input required type="number" min="1" value={cycleForm.quantite_alevins} onChange={(e) => setCycleForm({ ...cycleForm, quantite_alevins: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border bg-transparent" />
                </div>
                <div>
                  <label className="font-bold block mb-1">Poids initial moy (g)</label>
                  <input type="number" step="0.1" value={cycleForm.poids_initial_moyen_g} onChange={(e) => setCycleForm({ ...cycleForm, poids_initial_moyen_g: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border bg-transparent" />
                </div>
                <div>
                  <label className="font-bold block mb-1">Coût total alevins</label>
                  <input type="number" value={cycleForm.cout_alevins} onChange={(e) => setCycleForm({ ...cycleForm, cout_alevins: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border bg-transparent" />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setShowCycleModal(false)} className="px-4 py-2 rounded-xl border text-xs font-bold">Annuler</button>
                <button type="submit" className="px-5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold">Créer Cycle</button>
              </div>
            </form>
          </div>
        </ModalPortal>
      )}

      {eauCycle && (
        <ModalPortal isOpen={Boolean(eauCycle)} onClose={() => setEauCycle(null)}>
          <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
            <form onSubmit={handleSaveEau} className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl border">
              <div className="flex items-center justify-between">
                <h3 className="font-black text-base">Mesure Eau — {eauCycle.espece}</h3>
                <button type="button" onClick={() => setEauCycle(null)}><X className="w-5 h-5" /></button>
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div><label className="font-bold block mb-1">Température (°C)</label><input type="number" step="0.1" value={eauForm.temperature_c} onChange={(e) => setEauForm({ ...eauForm, temperature_c: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border bg-transparent" /></div>
                <div><label className="font-bold block mb-1">pH</label><input type="number" step="0.1" value={eauForm.ph} onChange={(e) => setEauForm({ ...eauForm, ph: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border bg-transparent" /></div>
                <div><label className="font-bold block mb-1">Oxygène (mg/L)</label><input type="number" step="0.1" value={eauForm.oxygene_mg_l} onChange={(e) => setEauForm({ ...eauForm, oxygene_mg_l: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border bg-transparent" /></div>
                <div><label className="font-bold block mb-1">Transparence (cm)</label><input type="number" value={eauForm.transparence_cm} onChange={(e) => setEauForm({ ...eauForm, transparence_cm: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border bg-transparent" /></div>
                <div className="col-span-2"><label className="font-bold block mb-1">Action corrective (si hors seuil)</label><input value={eauForm.action_corrective} onChange={(e) => setEauForm({ ...eauForm, action_corrective: e.target.value })} className="w-full px-3 py-2 rounded-xl border bg-transparent" /></div>
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setEauCycle(null)} className="px-4 py-2 rounded-xl border text-xs font-bold">Annuler</button>
                <button type="submit" className="px-5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold">Enregistrer</button>
              </div>
            </form>
          </div>
        </ModalPortal>
      )}

      {echCycle && (
        <ModalPortal isOpen={Boolean(echCycle)} onClose={() => setEchCycle(null)}>
          <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
            <form onSubmit={handleSaveEch} className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl border">
              <div className="flex items-center justify-between">
                <h3 className="font-black text-base">Échantillonnage — {echCycle.espece}</h3>
                <button type="button" onClick={() => setEchCycle(null)}><X className="w-5 h-5" /></button>
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div><label className="font-bold block mb-1">Poids moyen observé (g) *</label><input required type="number" step="0.1" value={echForm.poids_moyen_g} onChange={(e) => setEchForm({ ...echForm, poids_moyen_g: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border bg-transparent" /></div>
                <div><label className="font-bold block mb-1">Nb poissons pesés</label><input type="number" value={echForm.nb_poissons_peses} onChange={(e) => setEchForm({ ...echForm, nb_poissons_peses: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border bg-transparent" /></div>
                <div><label className="font-bold block mb-1">Mortalités période</label><input type="number" min="0" value={echForm.mortalites_periode} onChange={(e) => setEchForm({ ...echForm, mortalites_periode: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border bg-transparent" /></div>
                <div><label className="font-bold block mb-1">Aliment période (kg)</label><input type="number" step="0.1" value={echForm.aliment_periode_kg} onChange={(e) => setEchForm({ ...echForm, aliment_periode_kg: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border bg-transparent" /></div>
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setEchCycle(null)} className="px-4 py-2 rounded-xl border text-xs font-bold">Annuler</button>
                <button type="submit" className="px-5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold">Calculer Biomasse</button>
              </div>
            </form>
          </div>
        </ModalPortal>
      )}

      {pecheCycle && (
        <ModalPortal isOpen={Boolean(pecheCycle)} onClose={() => setPecheCycle(null)}>
          <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
            <form onSubmit={handleSavePeche} className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl border">
              <div className="flex items-center justify-between">
                <h3 className="font-black text-base">Pêche — {pecheCycle.espece}</h3>
                <button type="button" onClick={() => setPecheCycle(null)}><X className="w-5 h-5" /></button>
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="font-bold block mb-1">Type pêche</label>
                  <select value={pecheForm.type_peche} onChange={(e) => setPecheForm({ ...pecheForm, type_peche: e.target.value as any })} className="w-full px-3 py-2 rounded-xl border bg-white dark:bg-slate-800">
                    <option value="PARTIELLE">Pêche partielle</option>
                    <option value="FINALE">Pêche finale (clôture)</option>
                  </select>
                </div>
                <div><label className="font-bold block mb-1">Quantité (têtes)</label><input type="number" min="0" value={pecheForm.quantite_tetes} onChange={(e) => setPecheForm({ ...pecheForm, quantite_tetes: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border bg-transparent" /></div>
                <div><label className="font-bold block mb-1">Poids total pêché (kg) *</label><input required type="number" step="0.1" min="0.1" value={pecheForm.poids_total_peche_kg} onChange={(e) => setPecheForm({ ...pecheForm, poids_total_peche_kg: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border bg-transparent" /></div>
                <div><label className="font-bold block mb-1">Poids vendable (kg) *</label><input required type="number" step="0.1" min="0" value={pecheForm.poids_vendable_kg} onChange={(e) => setPecheForm({ ...pecheForm, poids_vendable_kg: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border bg-transparent" /></div>
                <div><label className="font-bold block mb-1">Pertes (kg)</label><input type="number" step="0.1" value={pecheForm.pertes_kg} onChange={(e) => setPecheForm({ ...pecheForm, pertes_kg: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border bg-transparent" /></div>
                <div><label className="font-bold block mb-1">Frais pêche / glace</label><input type="number" value={pecheForm.frais_peche_glace_transport} onChange={(e) => setPecheForm({ ...pecheForm, frais_peche_glace_transport: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border bg-transparent" /></div>
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setPecheCycle(null)} className="px-4 py-2 rounded-xl border text-xs font-bold">Annuler</button>
                <button type="submit" className="px-5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold">Enregistrer Pêche</button>
              </div>
            </form>
          </div>
        </ModalPortal>
      )}
    </div>
  )
}

export default AgroPisciculturePage
