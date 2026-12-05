// =============================================================================
// GESTIO 229 SaaS — Élevage Porcin & Autres Espèces Extensibles (Étape 4)
// Porcs : identification, généalogie mère/père, saillies, mises bas, sevrage
// Autres espèces : Bovins, Ovins/Caprins, Lapins, Canards/Dindons + Config libre
// =============================================================================

import React, { useState, useEffect, useCallback, useMemo } from 'react'
import { Plus, RefreshCw, GitBranch, HeartHandshake, X, Layers } from 'lucide-react'
import { useAuthStore } from '../../../store/authStore'
import { useUIStore } from '../../../store/uiStore'
import { useTenant } from '../../../hooks/useTenant'
import { ModalPortal } from '../../../components/modals'
import {
  AgroExploitation,
  AgroAtelier,
  fetchExploitations,
  fetchAteliers,
} from '../../../services/agrobusiness/agroCoreService'
import {
  AgroPorcinAnimal,
  AgroPorcinReproduction,
  AgroEspeceConfig,
  AgroAutreElevageSuivi,
  CategoriePorcin,
  GroupeEspeceExtensible,
  fetchPorcinsAnimaux,
  fetchPorcinsReproductions,
  creerPorcinAnimal,
  enregistrerSailliePorcine,
  enregistrerMiseBasEtSevrage,
  fetchAndEnsureEspecesConfigs,
  creerEspeceConfig,
  fetchAutresElevagesSuivis,
  enregistrerAutreElevageSuivi,
} from '../../../services/agrobusiness/agroElevageService'
import clsx from 'clsx'

const today = () => new Date().toISOString().slice(0, 10)

export const AgroPorcsEtEspecesPage: React.FC = () => {
  const { user } = useAuthStore()
  const { toast } = useUIStore()
  const { companyId } = useTenant()

  const actor = useMemo(() => ({
    userId: user?.id || null,
    userName: user?.full_name || 'Utilisateur',
    userRole: user?.role || 'utilisateur',
  }), [user])

  const [tab, setTab] = useState<'PORCS_TROUPEAU' | 'PORCS_REPRO' | 'AUTRES_ESPECES'>('PORCS_TROUPEAU')
  const [loading, setLoading] = useState(true)

  const [exploitations, setExploitations] = useState<AgroExploitation[]>([])
  const [ateliers, setAteliers] = useState<AgroAtelier[]>([])
  const [porcs, setPorcs] = useState<AgroPorcinAnimal[]>([])
  const [repros, setRepros] = useState<AgroPorcinReproduction[]>([])
  const [especes, setEspeces] = useState<AgroEspeceConfig[]>([])
  const [autresSuivis, setAutresSuivis] = useState<AgroAutreElevageSuivi[]>([])
  const [selectedEspeceCode, setSelectedEspeceCode] = useState<string>('BOVINS')

  const [showPorcModal, setShowPorcModal] = useState(false)
  const [porcForm, setPorcForm] = useState({
    exploitation_id: '',
    atelier_id: '',
    identifiant_unique: '',
    nom_ou_boucle: '',
    sexe: 'FEMELLE' as AgroPorcinAnimal['sexe'],
    race: 'Large White',
    categorie: 'TRUIE' as CategoriePorcin,
    date_naissance_ou_entree: today(),
    mere_code: '',
    pere_code: '',
    poids_actuel_kg: 120,
  })

  const [showSaillieModal, setShowSaillieModal] = useState(false)
  const [saillieForm, setSaillieForm] = useState({
    truie_id: '',
    verrat_id: '',
    type_saillie: 'SAILLIE_NATURELLE' as AgroPorcinReproduction['type_saillie'],
    date_saillie: today(),
    duree_gestation_jours: 114,
  })

  const [miseBasRepro, setMiseBasRepro] = useState<AgroPorcinReproduction | null>(null)
  const [mbForm, setMbForm] = useState({
    date_mise_bas_reelle: today(),
    nes_vivants: 10,
    mort_nes: 0,
    pertes_maternite: 0,
    date_sevrage: '',
    nb_sevres: 0,
    poids_moyen_sevrage_kg: 7,
  })

  const [showSuiviEspeceModal, setShowSuiviEspeceModal] = useState(false)
  const [suiviEspeceForm, setSuiviEspeceForm] = useState({
    exploitation_id: '',
    atelier_id: '',
    date_evenement: today(),
    type_evenement: 'SUIVI_QUOTIDIEN',
    effectif_concerne: 1,
    poids_moyen_kg: 0,
    production_lait_litres: 0,
    production_oeufs_unites: 0,
    paturage_zone: '',
    cage_clapier: '',
    observations: '',
  })

  const [showNewEspeceModal, setShowNewEspeceModal] = useState(false)
  const [newEspeceForm, setNewEspeceForm] = useState({
    code_espece: '',
    nom_espece: '',
    groupe_type: 'AUTRE' as GroupeEspeceExtensible,
    unite_principale: 'tête',
    champsText: 'effectif, poids',
  })

  const loadAll = useCallback(async () => {
    if (!companyId) return
    setLoading(true)
    try {
      const [expL, atlL, pL, rL, espL, autL] = await Promise.all([
        fetchExploitations(companyId),
        fetchAteliers(companyId),
        fetchPorcinsAnimaux(companyId),
        fetchPorcinsReproductions(companyId),
        fetchAndEnsureEspecesConfigs(companyId),
        fetchAutresElevagesSuivis(companyId),
      ])
      setExploitations(expL)
      setAteliers(atlL)
      setPorcs(pL)
      setRepros(rL)
      setEspeces(espL)
      setAutresSuivis(autL)
    } catch (err: any) {
      toast.error('Erreur chargement élevages', err.message)
    } finally {
      setLoading(false)
    }
  }, [companyId, toast])

  useEffect(() => {
    loadAll()
  }, [loadAll])

  const truies = useMemo(() => porcs.filter((p) => p.sexe === 'FEMELLE' || p.categorie === 'TRUIE'), [porcs])
  const verrats = useMemo(() => porcs.filter((p) => p.sexe === 'MALE' || p.categorie === 'VERRAT'), [porcs])
  const selectedEspece = useMemo(
    () => especes.find((e) => e.code_espece === selectedEspeceCode) || especes[0],
    [especes, selectedEspeceCode]
  )

  const handleSavePorc = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!companyId || !porcForm.exploitation_id || !porcForm.atelier_id) {
      toast.error('Champs requis', 'Exploitation et atelier porcin obligatoires.')
      return
    }
    try {
      await creerPorcinAnimal(companyId, {
        ...porcForm,
        statut: 'ACTIF',
      })
      toast.success('Porcin enregistré', 'Animal ajouté au troupeau avec traçabilité généalogique.')
      setShowPorcModal(false)
      loadAll()
    } catch (err: any) {
      toast.error('Erreur', err.message)
    }
  }

  const handleSaveSaillie = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!companyId || !saillieForm.truie_id) return
    const truie = porcs.find((p) => p.id === saillieForm.truie_id)
    const verrat = porcs.find((p) => p.id === saillieForm.verrat_id)
    if (!truie) return
    try {
      await enregistrerSailliePorcine(companyId, {
        exploitation_id: truie.exploitation_id,
        atelier_id: truie.atelier_id,
        truie_id: truie.id,
        truie_code: truie.identifiant_unique,
        verrat_id: verrat?.id || null,
        verrat_code: verrat?.identifiant_unique || '',
        type_saillie: saillieForm.type_saillie,
        date_saillie: saillieForm.date_saillie,
        duree_gestation_jours: saillieForm.duree_gestation_jours,
        resultat_gestation: 'EN_ATTENTE',
        nes_vivants: 0,
        mort_nes: 0,
        pertes_maternite: 0,
        nb_sevres: 0,
        intervenant_nom: actor.userName,
      })
      toast.success('Saillie enregistrée', 'Date prévisionnelle de mise bas calculée (+114j configurables).')
      setShowSaillieModal(false)
      loadAll()
    } catch (err: any) {
      toast.error('Erreur', err.message)
    }
  }

  const handleSaveMiseBas = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!companyId || !miseBasRepro) return
    try {
      await enregistrerMiseBasEtSevrage(companyId, miseBasRepro, mbForm, actor)
      toast.success(
        'Maternité mise à jour',
        mbForm.date_sevrage && mbForm.nb_sevres > 0
          ? `${mbForm.nb_sevres} porcelet(s) sevré(s) et rattaché(s) avec généalogie mère/père.`
          : 'Mise bas enregistrée.'
      )
      setMiseBasRepro(null)
      loadAll()
    } catch (err: any) {
      toast.error('Erreur', err.message)
    }
  }

  const handleSaveSuiviEspece = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!companyId || !selectedEspece || !suiviEspeceForm.exploitation_id || !suiviEspeceForm.atelier_id) {
      toast.error('Champs requis', 'Exploitation et atelier obligatoires.')
      return
    }
    try {
      await enregistrerAutreElevageSuivi(companyId, {
        exploitation_id: suiviEspeceForm.exploitation_id,
        atelier_id: suiviEspeceForm.atelier_id,
        espece_config_id: selectedEspece.id,
        espece_nom: selectedEspece.nom_espece,
        date_evenement: suiviEspeceForm.date_evenement,
        type_evenement: suiviEspeceForm.type_evenement,
        effectif_concerne: Number(suiviEspeceForm.effectif_concerne),
        poids_moyen_kg: selectedEspece.champs_actifs.includes('poids') ? Number(suiviEspeceForm.poids_moyen_kg) : null,
        production_lait_litres: selectedEspece.champs_actifs.includes('lait') ? Number(suiviEspeceForm.production_lait_litres) : null,
        production_oeufs_unites: selectedEspece.champs_actifs.includes('oeufs') ? Number(suiviEspeceForm.production_oeufs_unites) : null,
        donnees_specifiques: {
          paturage_zone: suiviEspeceForm.paturage_zone || undefined,
          cage_clapier: suiviEspeceForm.cage_clapier || undefined,
        },
        observations: suiviEspeceForm.observations,
        responsable_nom: actor.userName,
      })
      toast.success('Suivi enregistré', `${selectedEspece.nom_espece} mis à jour.`)
      setShowSuiviEspeceModal(false)
      loadAll()
    } catch (err: any) {
      toast.error('Erreur', err.message)
    }
  }

  return (
    <div className="space-y-6 pb-10">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
        <div>
          <h1 className="text-xl font-black text-slate-900 dark:text-white">
            Porcins & Autres Élevages Extensibles
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Généalogie & maternité porcine + fiches adaptatives par espèce (Bovins, Ovins/Caprins, Lapins, Canards/Dindons)
          </p>
        </div>

        <button onClick={loadAll} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold">
          <RefreshCw className={clsx('w-3.5 h-3.5', loading && 'animate-spin')} /> Actualiser
        </button>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
        <button onClick={() => setTab('PORCS_TROUPEAU')} className={clsx('px-4 py-2 rounded-xl text-xs font-bold', tab === 'PORCS_TROUPEAU' ? 'bg-emerald-600 text-white' : 'bg-white dark:bg-slate-900 border')}>
          Porcins — Troupeau & Généalogie ({porcs.length})
        </button>
        <button onClick={() => setTab('PORCS_REPRO')} className={clsx('px-4 py-2 rounded-xl text-xs font-bold', tab === 'PORCS_REPRO' ? 'bg-emerald-600 text-white' : 'bg-white dark:bg-slate-900 border')}>
          Reproduction & Maternité ({repros.length})
        </button>
        <button onClick={() => setTab('AUTRES_ESPECES')} className={clsx('px-4 py-2 rounded-xl text-xs font-bold', tab === 'AUTRES_ESPECES' ? 'bg-emerald-600 text-white' : 'bg-white dark:bg-slate-900 border')}>
          Autres Espèces Extensibles ({especes.length})
        </button>
      </div>

      {tab === 'PORCS_TROUPEAU' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              onClick={() => {
                if (exploitations.length === 0) {
                  toast.warning('Exploitation requise', 'Créez d’abord une exploitation.')
                  return
                }
                const e0 = exploitations[0].id
                const a0 = ateliers.find((a) => a.exploitation_id === e0 && a.type_atelier === 'PORCINS') || ateliers.find((a) => a.exploitation_id === e0)
                setPorcForm({
                  exploitation_id: e0,
                  atelier_id: a0?.id || '',
                  identifiant_unique: '',
                  nom_ou_boucle: '',
                  sexe: 'FEMELLE',
                  race: 'Large White',
                  categorie: 'TRUIE',
                  date_naissance_ou_entree: today(),
                  mere_code: '',
                  pere_code: '',
                  poids_actuel_kg: 120,
                })
                setShowPorcModal(true)
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold"
            >
              <Plus className="w-4 h-4" /> Ajouter Porc / Lot
            </button>
          </div>
          <div className="bg-white dark:bg-slate-900 border rounded-2xl overflow-hidden text-xs">
            <table className="w-full text-left">
              <thead className="bg-slate-50 dark:bg-slate-800 text-slate-500 uppercase font-bold">
                <tr>
                  <th className="p-3">ID / Boucle</th>
                  <th className="p-3">Catégorie & Sexe</th>
                  <th className="p-3">Généalogie (Mère / Père)</th>
                  <th className="p-3 text-right">Poids (kg)</th>
                  <th className="p-3">Statut</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {porcs.length === 0 ? (
                  <tr><td colSpan={5} className="p-8 text-center text-slate-400">Aucun porcin enregistré.</td></tr>
                ) : (
                  porcs.map((p) => (
                    <tr key={p.id}>
                      <td className="p-3"><div className="font-mono font-bold text-emerald-700">{p.identifiant_unique}</div><div>{p.nom_ou_boucle || p.race}</div></td>
                      <td className="p-3 font-semibold">{p.categorie} • {p.sexe}</td>
                      <td className="p-3"><span className="inline-flex items-center gap-1 text-slate-600"><GitBranch className="w-3 h-3" /> M: {p.mere_code || '—'} / P: {p.pere_code || '—'}</span></td>
                      <td className="p-3 text-right font-mono font-bold">{p.poids_actuel_kg} kg</td>
                      <td className="p-3"><span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold">{p.statut}</span></td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'PORCS_REPRO' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              onClick={() => {
                if (truies.length === 0) {
                  toast.warning('Truie requise', 'Enregistrez d’abord au moins une truie dans le troupeau.')
                  return
                }
                setSaillieForm({ truie_id: truies[0].id, verrat_id: verrats[0]?.id || '', type_saillie: 'SAILLIE_NATURELLE', date_saillie: today(), duree_gestation_jours: 114 })
                setShowSaillieModal(true)
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold"
            >
              <HeartHandshake className="w-4 h-4" /> Enregistrer Saillie / Insémination
            </button>
          </div>

          <div className="bg-white dark:bg-slate-900 border rounded-2xl overflow-hidden text-xs">
            <table className="w-full text-left">
              <thead className="bg-slate-50 dark:bg-slate-800 text-slate-500 uppercase font-bold">
                <tr>
                  <th className="p-3">Truie / Verrat</th>
                  <th className="p-3">Saillie / Mise bas prévue</th>
                  <th className="p-3">Portée (Nés / Sevrés)</th>
                  <th className="p-3">Statut</th>
                  <th className="p-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {repros.length === 0 ? (
                  <tr><td colSpan={5} className="p-8 text-center text-slate-400">Aucune saillie ou portée enregistrée.</td></tr>
                ) : (
                  repros.map((r) => (
                    <tr key={r.id}>
                      <td className="p-3 font-bold">Truie {r.truie_code} {r.verrat_code ? `× Verrat ${r.verrat_code}` : ''}</td>
                      <td className="p-3"><div>Saillie : {r.date_saillie}</div><div className="text-indigo-600">Prévue : {r.date_mise_bas_prevue}</div></td>
                      <td className="p-3">{r.date_mise_bas_reelle ? `Nés: ${r.nes_vivants} (Mort-nés: ${r.mort_nes}) • Sevrés: ${r.nb_sevres}` : 'En gestation'}</td>
                      <td className="p-3"><span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold">{r.resultat_gestation}</span></td>
                      <td className="p-3 text-right">
                        {r.resultat_gestation !== 'MISE_BAS_EFFECTUEE' || !r.date_sevrage ? (
                          <button
                            onClick={() => {
                              setMiseBasRepro(r)
                              setMbForm({
                                date_mise_bas_reelle: r.date_mise_bas_reelle || today(),
                                nes_vivants: r.nes_vivants || 10,
                                mort_nes: r.mort_nes || 0,
                                pertes_maternite: r.pertes_maternite || 0,
                                date_sevrage: r.date_sevrage || '',
                                nb_sevres: r.nb_sevres || 0,
                                poids_moyen_sevrage_kg: r.poids_moyen_sevrage_kg || 7,
                              })
                            }}
                            className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-[11px] font-bold"
                          >
                            Mise bas / Sevrage
                          </button>
                        ) : null}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'AUTRES_ESPECES' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-2">
              {especes.map((esp) => (
                <button
                  key={esp.id}
                  onClick={() => setSelectedEspeceCode(esp.code_espece)}
                  className={clsx(
                    'px-3 py-1.5 rounded-xl text-xs font-bold border',
                    selectedEspece?.code_espece === esp.code_espece ? 'bg-slate-900 text-white' : 'bg-white dark:bg-slate-900'
                  )}
                >
                  {esp.nom_espece}
                </button>
              ))}
            </div>
            <div className="flex gap-2">
              <button onClick={() => setShowNewEspeceModal(true)} className="px-3 py-2 rounded-xl border text-xs font-bold">
                + Configurer Espèce
              </button>
              <button
                onClick={() => {
                  if (exploitations.length === 0) {
                    toast.warning('Exploitation requise', 'Créez d’abord une exploitation.')
                    return
                  }
                  const e0 = exploitations[0].id
                  const a0 = ateliers.find((a) => a.exploitation_id === e0)?.id || ''
                  setSuiviEspeceForm({ ...suiviEspeceForm, exploitation_id: e0, atelier_id: a0 })
                  setShowSuiviEspeceModal(true)
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold"
              >
                <Plus className="w-4 h-4" /> Saisir Suivi ({selectedEspece?.nom_espece})
              </button>
            </div>
          </div>

          {selectedEspece && (
            <div className="bg-emerald-50/70 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-900 rounded-2xl p-4 text-xs">
              <strong>{selectedEspece.nom_espece}</strong> — Étapes : {selectedEspece.etapes_production.join(' → ')} | Champs actifs : {selectedEspece.champs_actifs.join(', ')}
            </div>
          )}

          <div className="bg-white dark:bg-slate-900 border rounded-2xl overflow-hidden text-xs">
            <table className="w-full text-left">
              <thead className="bg-slate-50 dark:bg-slate-800 text-slate-500 uppercase font-bold">
                <tr>
                  <th className="p-3">Date / Espèce</th>
                  <th className="p-3">Événement</th>
                  <th className="p-3 text-right">Effectif</th>
                  <th className="p-3">Données adaptées</th>
                  <th className="p-3">Responsable</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {autresSuivis.filter((s) => !selectedEspece || s.espece_nom === selectedEspece.nom_espece).length === 0 ? (
                  <tr><td colSpan={5} className="p-8 text-center text-slate-400">Aucun suivi enregistré pour cette espèce.</td></tr>
                ) : (
                  autresSuivis
                    .filter((s) => !selectedEspece || s.espece_nom === selectedEspece.nom_espece)
                    .map((s) => (
                      <tr key={s.id}>
                        <td className="p-3"><div className="font-bold">{s.espece_nom}</div><div className="text-slate-400">{s.date_evenement}</div></td>
                        <td className="p-3 font-semibold">{s.type_evenement}</td>
                        <td className="p-3 text-right font-mono">{s.effectif_concerne}</td>
                        <td className="p-3">
                          {s.poids_moyen_kg != null && `Poids: ${s.poids_moyen_kg} kg `}
                          {s.production_lait_litres != null && `Lait: ${s.production_lait_litres} L `}
                          {s.production_oeufs_unites != null && `Œufs: ${s.production_oeufs_unites} `}
                          {s.donnees_specifiques?.paturage_zone && `Pâturage: ${s.donnees_specifiques.paturage_zone} `}
                          {s.donnees_specifiques?.cage_clapier && `Clapier: ${s.donnees_specifiques.cage_clapier}`}
                        </td>
                        <td className="p-3">{s.responsable_nom}</td>
                      </tr>
                    ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modales */}
      {showPorcModal && (
        <ModalPortal isOpen={showPorcModal} onClose={() => setShowPorcModal(false)}>
          <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
            <form onSubmit={handleSavePorc} className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl border">
              <div className="flex items-center justify-between"><h3 className="font-black text-base">Ajouter un Porc / Lot Porcin</h3><button type="button" onClick={() => setShowPorcModal(false)}><X className="w-5 h-5" /></button></div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div><label className="font-bold block mb-1">Exploitation *</label><select required value={porcForm.exploitation_id} onChange={(e) => setPorcForm({ ...porcForm, exploitation_id: e.target.value })} className="w-full px-3 py-2 rounded-xl border bg-white dark:bg-slate-800">{exploitations.map((x) => <option key={x.id} value={x.id}>{x.nom}</option>)}</select></div>
                <div><label className="font-bold block mb-1">Atelier *</label><select required value={porcForm.atelier_id} onChange={(e) => setPorcForm({ ...porcForm, atelier_id: e.target.value })} className="w-full px-3 py-2 rounded-xl border bg-white dark:bg-slate-800">{ateliers.filter((a) => a.exploitation_id === porcForm.exploitation_id).map((a) => <option key={a.id} value={a.id}>{a.nom}</option>)}</select></div>
                <div><label className="font-bold block mb-1">Identifiant / Boucle</label><input value={porcForm.identifiant_unique} onChange={(e) => setPorcForm({ ...porcForm, identifiant_unique: e.target.value })} placeholder="Auto si vide" className="w-full px-3 py-2 rounded-xl border bg-transparent" /></div>
                <div><label className="font-bold block mb-1">Catégorie</label><select value={porcForm.categorie} onChange={(e) => setPorcForm({ ...porcForm, categorie: e.target.value as CategoriePorcin })} className="w-full px-3 py-2 rounded-xl border bg-white dark:bg-slate-800"><option value="TRUIE">Truie</option><option value="VERRAT">Verrat</option><option value="PORCELET">Porcelet</option><option value="CROISSANCE">Croissance</option><option value="ENGRAISSEMENT">Engraissement</option></select></div>
                <div><label className="font-bold block mb-1">Sexe</label><select value={porcForm.sexe} onChange={(e) => setPorcForm({ ...porcForm, sexe: e.target.value as any })} className="w-full px-3 py-2 rounded-xl border bg-white dark:bg-slate-800"><option value="FEMELLE">Femelle</option><option value="MALE">Mâle</option><option value="INDETERMINE">Lot mixte</option></select></div>
                <div><label className="font-bold block mb-1">Poids actuel (kg)</label><input type="number" step="0.1" value={porcForm.poids_actuel_kg} onChange={(e) => setPorcForm({ ...porcForm, poids_actuel_kg: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border bg-transparent" /></div>
                <div><label className="font-bold block mb-1">Code Mère</label><input value={porcForm.mere_code} onChange={(e) => setPorcForm({ ...porcForm, mere_code: e.target.value })} className="w-full px-3 py-2 rounded-xl border bg-transparent" /></div>
                <div><label className="font-bold block mb-1">Code Père</label><input value={porcForm.pere_code} onChange={(e) => setPorcForm({ ...porcForm, pere_code: e.target.value })} className="w-full px-3 py-2 rounded-xl border bg-transparent" /></div>
              </div>
              <div className="flex justify-end gap-2"><button type="button" onClick={() => setShowPorcModal(false)} className="px-4 py-2 rounded-xl border text-xs font-bold">Annuler</button><button type="submit" className="px-5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold">Enregistrer</button></div>
            </form>
          </div>
        </ModalPortal>
      )}

      {showSaillieModal && (
        <ModalPortal isOpen={showSaillieModal} onClose={() => setShowSaillieModal(false)}>
          <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
            <form onSubmit={handleSaveSaillie} className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl border">
              <div className="flex items-center justify-between"><h3 className="font-black text-base">Saillie / Insémination Porcine</h3><button type="button" onClick={() => setShowSaillieModal(false)}><X className="w-5 h-5" /></button></div>
              <div className="space-y-3 text-xs">
                <div><label className="font-bold block mb-1">Truie *</label><select required value={saillieForm.truie_id} onChange={(e) => setSaillieForm({ ...saillieForm, truie_id: e.target.value })} className="w-full px-3 py-2 rounded-xl border bg-white dark:bg-slate-800">{truies.map((t) => <option key={t.id} value={t.id}>{t.identifiant_unique} ({t.race})</option>)}</select></div>
                <div><label className="font-bold block mb-1">Verrat</label><select value={saillieForm.verrat_id} onChange={(e) => setSaillieForm({ ...saillieForm, verrat_id: e.target.value })} className="w-full px-3 py-2 rounded-xl border bg-white dark:bg-slate-800"><option value="">— Insémination / Externe —</option>{verrats.map((v) => <option key={v.id} value={v.id}>{v.identifiant_unique} ({v.race})</option>)}</select></div>
                <div className="grid grid-cols-2 gap-3">
                  <div><label className="font-bold block mb-1">Date saillie *</label><input required type="date" value={saillieForm.date_saillie} onChange={(e) => setSaillieForm({ ...saillieForm, date_saillie: e.target.value })} className="w-full px-3 py-2 rounded-xl border bg-transparent" /></div>
                  <div><label className="font-bold block mb-1">Durée gestation (j)</label><input type="number" value={saillieForm.duree_gestation_jours} onChange={(e) => setSaillieForm({ ...saillieForm, duree_gestation_jours: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border bg-transparent" /></div>
                </div>
              </div>
              <div className="flex justify-end gap-2"><button type="button" onClick={() => setShowSaillieModal(false)} className="px-4 py-2 rounded-xl border text-xs font-bold">Annuler</button><button type="submit" className="px-5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold">Enregistrer</button></div>
            </form>
          </div>
        </ModalPortal>
      )}

      {miseBasRepro && (
        <ModalPortal isOpen={Boolean(miseBasRepro)} onClose={() => setMiseBasRepro(null)}>
          <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
            <form onSubmit={handleSaveMiseBas} className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl border">
              <div className="flex items-center justify-between"><h3 className="font-black text-base">Mise Bas & Sevrage — Truie {miseBasRepro.truie_code}</h3><button type="button" onClick={() => setMiseBasRepro(null)}><X className="w-5 h-5" /></button></div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div><label className="font-bold block mb-1">Date mise bas *</label><input required type="date" value={mbForm.date_mise_bas_reelle} onChange={(e) => setMbForm({ ...mbForm, date_mise_bas_reelle: e.target.value })} className="w-full px-3 py-2 rounded-xl border bg-transparent" /></div>
                <div><label className="font-bold block mb-1">Nés vivants *</label><input required type="number" min="0" value={mbForm.nes_vivants} onChange={(e) => setMbForm({ ...mbForm, nes_vivants: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border bg-transparent" /></div>
                <div><label className="font-bold block mb-1">Mort-nés</label><input type="number" min="0" value={mbForm.mort_nes} onChange={(e) => setMbForm({ ...mbForm, mort_nes: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border bg-transparent" /></div>
                <div><label className="font-bold block mb-1">Pertes maternité</label><input type="number" min="0" value={mbForm.pertes_maternite} onChange={(e) => setMbForm({ ...mbForm, pertes_maternite: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border bg-transparent" /></div>
                <div><label className="font-bold block mb-1">Date sevrage (optionnel)</label><input type="date" value={mbForm.date_sevrage} onChange={(e) => setMbForm({ ...mbForm, date_sevrage: e.target.value })} className="w-full px-3 py-2 rounded-xl border bg-transparent" /></div>
                <div><label className="font-bold block mb-1">Porcelets sevrés</label><input type="number" min="0" value={mbForm.nb_sevres} onChange={(e) => setMbForm({ ...mbForm, nb_sevres: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border bg-transparent" /></div>
              </div>
              <div className="flex justify-end gap-2"><button type="button" onClick={() => setMiseBasRepro(null)} className="px-4 py-2 rounded-xl border text-xs font-bold">Annuler</button><button type="submit" className="px-5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold">Enregistrer</button></div>
            </form>
          </div>
        </ModalPortal>
      )}

      {showSuiviEspeceModal && selectedEspece && (
        <ModalPortal isOpen={showSuiviEspeceModal} onClose={() => setShowSuiviEspeceModal(false)}>
          <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
            <form onSubmit={handleSaveSuiviEspece} className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl border">
              <div className="flex items-center justify-between"><h3 className="font-black text-base">Suivi — {selectedEspece.nom_espece}</h3><button type="button" onClick={() => setShowSuiviEspeceModal(false)}><X className="w-5 h-5" /></button></div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div><label className="font-bold block mb-1">Exploitation *</label><select required value={suiviEspeceForm.exploitation_id} onChange={(e) => setSuiviEspeceForm({ ...suiviEspeceForm, exploitation_id: e.target.value })} className="w-full px-3 py-2 rounded-xl border bg-white dark:bg-slate-800">{exploitations.map((x) => <option key={x.id} value={x.id}>{x.nom}</option>)}</select></div>
                <div><label className="font-bold block mb-1">Atelier *</label><select required value={suiviEspeceForm.atelier_id} onChange={(e) => setSuiviEspeceForm({ ...suiviEspeceForm, atelier_id: e.target.value })} className="w-full px-3 py-2 rounded-xl border bg-white dark:bg-slate-800">{ateliers.filter((a) => a.exploitation_id === suiviEspeceForm.exploitation_id).map((a) => <option key={a.id} value={a.id}>{a.nom}</option>)}</select></div>
                <div><label className="font-bold block mb-1">Événement</label><input value={suiviEspeceForm.type_evenement} onChange={(e) => setSuiviEspeceForm({ ...suiviEspeceForm, type_evenement: e.target.value })} className="w-full px-3 py-2 rounded-xl border bg-transparent" /></div>
                <div><label className="font-bold block mb-1">Effectif concerné</label><input type="number" value={suiviEspeceForm.effectif_concerne} onChange={(e) => setSuiviEspeceForm({ ...suiviEspeceForm, effectif_concerne: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border bg-transparent" /></div>
                {selectedEspece.champs_actifs.includes('poids') && (
                  <div><label className="font-bold block mb-1">Poids moyen (kg)</label><input type="number" step="0.1" value={suiviEspeceForm.poids_moyen_kg} onChange={(e) => setSuiviEspeceForm({ ...suiviEspeceForm, poids_moyen_kg: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border bg-transparent" /></div>
                )}
                {selectedEspece.champs_actifs.includes('lait') && (
                  <div><label className="font-bold block mb-1">Lait collecté (L)</label><input type="number" step="0.1" value={suiviEspeceForm.production_lait_litres} onChange={(e) => setSuiviEspeceForm({ ...suiviEspeceForm, production_lait_litres: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border bg-transparent" /></div>
                )}
                {selectedEspece.champs_actifs.includes('oeufs') && (
                  <div><label className="font-bold block mb-1">Œufs collectés</label><input type="number" value={suiviEspeceForm.production_oeufs_unites} onChange={(e) => setSuiviEspeceForm({ ...suiviEspeceForm, production_oeufs_unites: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border bg-transparent" /></div>
                )}
                {selectedEspece.champs_actifs.includes('paturage') && (
                  <div><label className="font-bold block mb-1">Zone pâturage</label><input value={suiviEspeceForm.paturage_zone} onChange={(e) => setSuiviEspeceForm({ ...suiviEspeceForm, paturage_zone: e.target.value })} className="w-full px-3 py-2 rounded-xl border bg-transparent" /></div>
                )}
                {selectedEspece.champs_actifs.includes('cage_clapier') && (
                  <div><label className="font-bold block mb-1">Cage / Clapier</label><input value={suiviEspeceForm.cage_clapier} onChange={(e) => setSuiviEspeceForm({ ...suiviEspeceForm, cage_clapier: e.target.value })} className="w-full px-3 py-2 rounded-xl border bg-transparent" /></div>
                )}
                <div className="col-span-2"><label className="font-bold block mb-1">Observations</label><input value={suiviEspeceForm.observations} onChange={(e) => setSuiviEspeceForm({ ...suiviEspeceForm, observations: e.target.value })} className="w-full px-3 py-2 rounded-xl border bg-transparent" /></div>
              </div>
              <div className="flex justify-end gap-2"><button type="button" onClick={() => setShowSuiviEspeceModal(false)} className="px-4 py-2 rounded-xl border text-xs font-bold">Annuler</button><button type="submit" className="px-5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold">Enregistrer</button></div>
            </form>
          </div>
        </ModalPortal>
      )}

      {showNewEspeceModal && (
        <ModalPortal isOpen={showNewEspeceModal} onClose={() => setShowNewEspeceModal(false)}>
          <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
            <form
              onSubmit={async (e) => {
                e.preventDefault()
                if (!companyId || !newEspeceForm.nom_espece.trim()) return
                await creerEspeceConfig(companyId, {
                  code_espece: (newEspeceForm.code_espece || newEspeceForm.nom_espece).toUpperCase().replace(/\s+/g, '_'),
                  nom_espece: newEspeceForm.nom_espece.trim(),
                  groupe_type: newEspeceForm.groupe_type,
                  unite_principale: newEspeceForm.unite_principale,
                  etapes_production: ['Démarrage', 'Croissance', 'Production / Vente'],
                  champs_actifs: newEspeceForm.champsText.split(',').map((s) => s.trim()).filter(Boolean),
                  indicateurs_actifs: ['effectif', 'mortalite'],
                  is_active: true,
                })
                setShowNewEspeceModal(false)
                loadAll()
              }}
              className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl border"
            >
              <div className="flex items-center justify-between"><h3 className="font-black text-base">Configurer une Espèce</h3><button type="button" onClick={() => setShowNewEspeceModal(false)}><X className="w-5 h-5" /></button></div>
              <div className="space-y-3 text-xs">
                <div><label className="font-bold block mb-1">Nom de l’espèce *</label><input required value={newEspeceForm.nom_espece} onChange={(e) => setNewEspeceForm({ ...newEspeceForm, nom_espece: e.target.value })} placeholder="Pintades, Aulacodes, Escargots..." className="w-full px-3 py-2 rounded-xl border bg-transparent" /></div>
                <div><label className="font-bold block mb-1">Champs actifs (virgule)</label><input value={newEspeceForm.champsText} onChange={(e) => setNewEspeceForm({ ...newEspeceForm, champsText: e.target.value })} placeholder="effectif, poids, lait, paturage, cage_clapier, oeufs" className="w-full px-3 py-2 rounded-xl border bg-transparent" /></div>
              </div>
              <div className="flex justify-end gap-2"><button type="button" onClick={() => setShowNewEspeceModal(false)} className="px-4 py-2 rounded-xl border text-xs font-bold">Annuler</button><button type="submit" className="px-5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold">Ajouter Espèce</button></div>
            </form>
          </div>
        </ModalPortal>
      )}
    </div>
  )
}

export default AgroPorcsEtEspecesPage
