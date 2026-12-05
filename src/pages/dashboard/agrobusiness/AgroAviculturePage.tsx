// =============================================================================
// GESTIO 229 SaaS — Aviculture : Poulets de Chair, Pondeuses & Sanitaire (Étape 4)
// =============================================================================

import React, { useState, useEffect, useCallback, useMemo } from 'react'
import {
  Plus, RefreshCw, AlertTriangle, Scale, Egg, ShieldCheck, X, CheckCircle2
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
  canPerformAgroAction,
} from '../../../services/agrobusiness/agroCoreService'
import {
  fetchVivantMouvements,
  fetchStockCommercialisable,
  fetchIntrantsMouvements,
  fetchAgroInventaires,
  libererCheptelPourVente,
  AgroStockVivantMouvement,
  AgroStockCommercialisable,
  AgroIntrantMouvement,
  AgroInventaire,
} from '../../../services/agrobusiness/agroStocksService'
import {
  AgroAvicultureBande,
  AgroAvicultureSuiviQuotidien,
  AgroAviculturePesee,
  AgroPondeusesCollecte,
  AgroSanitaireEvenement,
  computeBandeAvicoleIndicators,
  fetchBandesAviculture,
  fetchSuivisAvicoles,
  fetchPeseesAvicoles,
  fetchCollectesOeufs,
  fetchSanitaireEvenements,
  creerBandeAviculture,
  enregistrerSuiviQuotidienAvicole,
  enregistrerPeseeAvicole,
  enregistrerCollecteOeufs,
  enregistrerEvenementSanitaire,
} from '../../../services/agrobusiness/agroElevageService'
import clsx from 'clsx'

const today = () => new Date().toISOString().slice(0, 10)
const fmtMoney = (n: number) => `${new Intl.NumberFormat('fr-FR').format(Math.round(n || 0))} FCFA`

export const AgroAviculturePage: React.FC = () => {
  const { user } = useAuthStore()
  const { toast } = useUIStore()
  const { companyId } = useTenant()

  const actor = useMemo(() => ({
    userId: user?.id || null,
    userName: user?.full_name || 'Utilisateur',
    userRole: user?.role || 'utilisateur',
  }), [user])

  const canLiberer = canPerformAgroAction(user, 'validate_transfert')

  const [tab, setTab] = useState<'CHAIR' | 'PONDEUSES' | 'SANITAIRE'>('CHAIR')
  const [loading, setLoading] = useState(true)

  const [exploitations, setExploitations] = useState<AgroExploitation[]>([])
  const [ateliers, setAteliers] = useState<AgroAtelier[]>([])
  const [lots, setLots] = useState<AgroLot[]>([])
  const [vivantMvts, setVivantMvts] = useState<AgroStockVivantMouvement[]>([])
  const [commercialisables, setCommercialisables] = useState<AgroStockCommercialisable[]>([])
  const [intrantMvts, setIntrantMvts] = useState<AgroIntrantMouvement[]>([])
  const [inventaires, setInventaires] = useState<AgroInventaire[]>([])

  const [bandes, setBandes] = useState<AgroAvicultureBande[]>([])
  const [suivis, setSuivis] = useState<AgroAvicultureSuiviQuotidien[]>([])
  const [pesees, setPesees] = useState<AgroAviculturePesee[]>([])
  const [collectes, setCollectes] = useState<AgroPondeusesCollecte[]>([])
  const [sanitaires, setSanitaires] = useState<AgroSanitaireEvenement[]>([])

  const [showBandeModal, setShowBandeModal] = useState(false)
  const [bandeForm, setBandeForm] = useState({
    exploitation_id: '',
    atelier_id: '',
    type_aviculture: 'CHAIR' as 'CHAIR' | 'PONDEUSES',
    nom_bande: '',
    souche: 'Cobb 500',
    fournisseur_couvoir: '',
    document_provenance_ref: '',
    date_arrivee: today(),
    age_initial_jours: 1,
    effectif_initial: 500,
    prix_unitaire_sujet: 550,
    cout_transport: 0,
    autres_charges_mise_en_place: 0,
    objectif_duree_jours: 45,
    objectif_poids_final_g: 2200,
    objectif_taux_ponte_pct: 82,
    seuil_alerte_mortalite_jour_pct: 1.5,
    responsable_nom: user?.full_name || '',
  })

  const [suiviBande, setSuiviBande] = useState<AgroAvicultureBande | null>(null)
  const [suiviForm, setSuiviForm] = useState({
    date_suivi: today(),
    effectif_observe: 0,
    mortalites: 0,
    reformes: 0,
    disparitions: 0,
    phase_aliment: 'DEMARRAGE' as AgroAvicultureSuiviQuotidien['phase_aliment'],
    aliment_reference: 'Provende Démarrage',
    aliment_lot: '',
    aliment_distribue_kg: 0,
    eau_consommee_litres: 0,
    temperature_saisie_c: 30,
    observations: '',
  })

  const [peseeBande, setPeseeBande] = useState<AgroAvicultureBande | null>(null)
  const [peseeForm, setPeseeForm] = useState({
    date_pesee: today(),
    age_jours: 14,
    taille_echantillon: 20,
    poids_moyen_g: 450,
    homogeneite_pct: 85,
    objectif_eleveur_g: 480,
  })

  const [collecteBande, setCollecteBande] = useState<AgroAvicultureBande | null>(null)
  const [collecteForm, setCollecteForm] = useState({
    date_collecte: today(),
    tournee: 'Matin',
    effectif_poules_presentes: 0,
    oeufs_total_collectes: 0,
    oeufs_commercialisables: 0,
    oeufs_casses: 0,
    oeufs_feles: 0,
    oeufs_sales: 0,
    oeufs_declasses: 0,
    oeufs_autoconsommes: 0,
    oeufs_perdus: 0,
    calibre: 'Moyen',
  })

  const [libererBande, setLibererBande] = useState<AgroAvicultureBande | null>(null)
  const [libererQte, setLibererQte] = useState(50)
  const [libererPrix, setLibererPrix] = useState(3000)

  const [showSanitaireModal, setShowSanitaireModal] = useState(false)
  const [sanForm, setSanForm] = useState({
    exploitation_id: '',
    cible_label: '',
    type_evenement: 'VACCINATION' as AgroSanitaireEvenement['type_evenement'],
    date_evenement: today(),
    produit_utilise: '',
    lot_produit: '',
    dose_prescrite: '',
    delai_attente_jours: 0,
    prescripteur_vet: '',
    resultat_observe: '',
  })

  const loadAll = useCallback(async () => {
    if (!companyId) return
    setLoading(true)
    try {
      const [expL, atlL, lotL, vivL, comL, intMvtL, invL, bL, sL, pL, colL, sanL] = await Promise.all([
        fetchExploitations(companyId),
        fetchAteliers(companyId),
        fetchAgroLots(companyId),
        fetchVivantMouvements(companyId),
        fetchStockCommercialisable(companyId),
        fetchIntrantsMouvements(companyId),
        fetchAgroInventaires(companyId),
        fetchBandesAviculture(companyId),
        fetchSuivisAvicoles(companyId),
        fetchPeseesAvicoles(companyId),
        fetchCollectesOeufs(companyId),
        fetchSanitaireEvenements(companyId),
      ])
      setExploitations(expL)
      setAteliers(atlL)
      setLots(lotL)
      setVivantMvts(vivL)
      setCommercialisables(comL)
      setIntrantMvts(intMvtL)
      setInventaires(invL)
      setBandes(bL)
      setSuivis(sL)
      setPesees(pL)
      setCollectes(colL)
      setSanitaires(sanL)
    } catch (err: any) {
      toast.error('Erreur chargement aviculture', err.message)
    } finally {
      setLoading(false)
    }
  }, [companyId, toast])

  useEffect(() => {
    loadAll()
  }, [loadAll])

  const bandesChair = useMemo(() => bandes.filter((b) => b.type_aviculture === 'CHAIR'), [bandes])
  const bandesPondeuses = useMemo(() => bandes.filter((b) => b.type_aviculture === 'PONDEUSES'), [bandes])

  const handleSaveBande = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!companyId || !bandeForm.exploitation_id || !bandeForm.atelier_id || !bandeForm.nom_bande.trim()) {
      toast.error('Champs requis', 'Exploitation, atelier et nom de bande obligatoires.')
      return
    }
    try {
      await creerBandeAviculture(
        companyId,
        {
          ...bandeForm,
          phase_actuelle: bandeForm.type_aviculture === 'CHAIR' ? 'DEMARRAGE' : 'PONTE',
          statut: bandeForm.type_aviculture === 'PONDEUSES' ? 'EN_PONTE' : 'ACTIVE',
        },
        actor
      )
      toast.success('Bande créée', `${bandeForm.nom_bande} (${bandeForm.effectif_initial} sujets) initialisée dans le cheptel vivant.`)
      setShowBandeModal(false)
      loadAll()
    } catch (err: any) {
      toast.error('Erreur', err.message)
    }
  }

  const handleSaveSuivi = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!companyId || !suiviBande) return
    try {
      const created = await enregistrerSuiviQuotidienAvicole(
        companyId,
        suiviBande,
        {
          bande_id: suiviBande.id,
          ...suiviForm,
          agent_nom: actor.userName,
        },
        actor
      )
      if (created.alerte_variation) {
        toast.warning('Alerte vérification humaine', 'Mortalité du jour supérieure au seuil configuré : vérification terrain recommandée (aucun diagnostic automatique).')
      } else {
        toast.success('Suivi enregistré', 'Effectif et consommation mis à jour.')
      }
      setSuiviBande(null)
      loadAll()
    } catch (err: any) {
      toast.error('Erreur', err.message)
    }
  }

  const handleSavePesee = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!companyId || !peseeBande) return
    try {
      await enregistrerPeseeAvicole(companyId, {
        bande_id: peseeBande.id,
        ...peseeForm,
        responsable_nom: actor.userName,
      })
      toast.success('Pesée enregistrée', `Poids moyen : ${peseeForm.poids_moyen_g} g`)
      setPeseeBande(null)
      loadAll()
    } catch (err: any) {
      toast.error('Erreur', err.message)
    }
  }

  const handleSaveCollecte = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!companyId || !collecteBande) return
    try {
      await enregistrerCollecteOeufs(
        companyId,
        collecteBande,
        {
          exploitation_id: collecteBande.exploitation_id,
          atelier_id: collecteBande.atelier_id,
          bande_id: collecteBande.id,
          ...collecteForm,
          oeufs_transformes: 0,
          agent_nom: actor.userName,
        },
        actor
      )
      toast.success('Collecte œufs enregistrée', 'Les œufs vendables ont alimenté le Stock de Production (sans modifier l’effectif de poules).')
      setCollecteBande(null)
      loadAll()
    } catch (err: any) {
      toast.error('Erreur collecte', err.message)
    }
  }

  const handleLibererChair = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!companyId || !libererBande) return
    const ind = computeBandeAvicoleIndicators(libererBande, lots, vivantMvts, commercialisables, inventaires, suivis, pesees, collectes, intrantMvts)
    const lot = lots.find((l) => l.id === libererBande.lot_id)
    if (!lot) {
      toast.error('Lot introuvable', 'Impossible de retrouver le lot vivant associé.')
      return
    }
    try {
      await libererCheptelPourVente(
        companyId,
        {
          lot,
          summary: ind.stockSummary,
          quantite: Number(libererQte),
          poidsMoyenKg: ind.dernierPoidsG > 0 ? Number((ind.dernierPoidsG / 1000).toFixed(2)) : undefined,
          prixUnitaireConseille: Number(libererPrix),
          coutRevientUnitaire: ind.coutParSujet,
          designation: `Poulets prêts — ${libererBande.nom_bande}`,
        },
        actor,
        user
      )
      toast.success('Poulets libérés à la vente', `${libererQte} têtes disponibles dans le stock commercialisable.`)
      setLibererBande(null)
      loadAll()
    } catch (err: any) {
      toast.error('Libération refusée', err.message)
    }
  }

  const handleSaveSanitaire = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!companyId || !sanForm.exploitation_id || !sanForm.cible_label.trim()) return
    try {
      await enregistrerEvenementSanitaire(
        companyId,
        {
          ...sanForm,
          intervenant_nom: actor.userName,
          statut: 'REALISE',
        },
        actor
      )
      toast.success('Acte sanitaire enregistré', 'Traçabilité et délai d’attente mis à jour.')
      setShowSanitaireModal(false)
      loadAll()
    } catch (err: any) {
      toast.error('Erreur', err.message)
    }
  }

  const shownBandes = tab === 'CHAIR' ? bandesChair : bandesPondeuses

  return (
    <div className="space-y-6 pb-10">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
        <div>
          <h1 className="text-xl font-black text-slate-900 dark:text-white">
            Aviculture — Poulets de Chair & Poules Pondeuses
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Suivi quotidien, pesées, collecte œufs, taux de ponte, coûts par bande et calendrier sanitaire configurable
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button onClick={loadAll} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold">
            <RefreshCw className={clsx('w-3.5 h-3.5', loading && 'animate-spin')} /> Actualiser
          </button>
          <button
            onClick={() => {
              if (exploitations.length === 0) {
                toast.warning('Exploitation requise', 'Créez d’abord une exploitation.')
                return
              }
              const exp0 = exploitations[0].id
              const atl0 = ateliers.find((a) => a.exploitation_id === exp0)?.id || ''
              setBandeForm({
                ...bandeForm,
                exploitation_id: exp0,
                atelier_id: atl0,
                type_aviculture: tab === 'PONDEUSES' ? 'PONDEUSES' : 'CHAIR',
                souche: tab === 'PONDEUSES' ? 'ISA Brown' : 'Cobb 500',
              })
              setShowBandeModal(true)
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold"
          >
            <Plus className="w-4 h-4" /> Nouvelle Bande / Lot
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
        <button onClick={() => setTab('CHAIR')} className={clsx('px-4 py-2 rounded-xl text-xs font-bold', tab === 'CHAIR' ? 'bg-emerald-600 text-white' : 'bg-white dark:bg-slate-900 border')}>
          Poulets de Chair ({bandesChair.length})
        </button>
        <button onClick={() => setTab('PONDEUSES')} className={clsx('px-4 py-2 rounded-xl text-xs font-bold', tab === 'PONDEUSES' ? 'bg-emerald-600 text-white' : 'bg-white dark:bg-slate-900 border')}>
          Poules Pondeuses ({bandesPondeuses.length})
        </button>
        <button onClick={() => setTab('SANITAIRE')} className={clsx('px-4 py-2 rounded-xl text-xs font-bold', tab === 'SANITAIRE' ? 'bg-emerald-600 text-white' : 'bg-white dark:bg-slate-900 border')}>
          Registre Sanitaire & Prophylaxie ({sanitaires.length})
        </button>
      </div>

      {tab !== 'SANITAIRE' ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {shownBandes.length === 0 ? (
            <div className="lg:col-span-2 bg-white dark:bg-slate-900 border border-dashed rounded-2xl p-10 text-center text-xs text-slate-400">
              Aucune bande enregistrée pour cet onglet.
            </div>
          ) : (
            shownBandes.map((b) => {
              const ind = computeBandeAvicoleIndicators(b, lots, vivantMvts, commercialisables, inventaires, suivis, pesees, collectes, intrantMvts)
              return (
                <div key={b.id} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4 shadow-sm">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[11px] font-bold bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded">{b.code_bande}</span>
                        <span className="text-[11px] text-slate-500">{b.souche} • {b.fournisseur_couvoir || 'Couvoir'}</span>
                      </div>
                      <h3 className="text-base font-black text-slate-900 dark:text-white mt-1">{b.nom_bande}</h3>
                      <p className="text-[11px] text-slate-400">Arrivée : {b.date_arrivee} • Resp. : {b.responsable_nom}</p>
                    </div>
                    {ind.alertesSuivi > 0 && (
                      <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-100 text-amber-800 text-[10px] font-bold">
                        <AlertTriangle className="w-3 h-3" /> {ind.alertesSuivi} alerte(s) vérif.
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 bg-slate-50 dark:bg-slate-800/60 rounded-xl p-3 text-xs">
                    <div>
                      <span className="text-[10px] text-slate-400 block">Initial / Présent</span>
                      <strong className="font-mono">{ind.stockSummary.effectifInitial} / {ind.stockSummary.effectifTheorique}</strong>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-400 block">Mortalité</span>
                      <strong className="font-mono text-rose-600">{ind.stockSummary.mortalites} ({ind.stockSummary.tauxMortalitePct}%)</strong>
                    </div>
                    {b.type_aviculture === 'CHAIR' ? (
                      <>
                        <div>
                          <span className="text-[10px] text-slate-400 block">Poids moyen</span>
                          <strong className="font-mono">{ind.dernierPoidsG} g</strong>
                        </div>
                        <div>
                          <span className="text-[10px] text-slate-400 block">Libéré / Dispo</span>
                          <strong className="font-mono text-emerald-700">{ind.stockSummary.quantiteLiberee} / {ind.stockSummary.quantiteDisponibleVente}</strong>
                        </div>
                      </>
                    ) : (
                      <>
                        <div>
                          <span className="text-[10px] text-slate-400 block">Taux ponte moy.</span>
                          <strong className="font-mono text-emerald-700">{ind.tauxPonteMoyenPct}%</strong>
                        </div>
                        <div>
                          <span className="text-[10px] text-slate-400 block">Plateaux (Casse)</span>
                          <strong className="font-mono">{ind.totalPlateaux} ({ind.tauxCassePct}%)</strong>
                        </div>
                      </>
                    )}
                  </div>

                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span>Aliment suivi : <strong>{ind.alimentDistribueKg} kg</strong></span>
                    <span>Coût bande : <strong>{fmtMoney(ind.coutTotalBande)}</strong> ({b.type_aviculture === 'CHAIR' ? `${fmtMoney(ind.coutParSujet)}/sujet` : `${ind.coutParPlateau} F/plateau`})</span>
                  </div>

                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      onClick={() => {
                        setSuiviBande(b)
                        setSuiviForm({
                          date_suivi: today(),
                          effectif_observe: ind.stockSummary.effectifTheorique,
                          mortalites: 0,
                          reformes: 0,
                          disparitions: 0,
                          phase_aliment: b.type_aviculture === 'PONDEUSES' ? 'PONTE' : 'DEMARRAGE',
                          aliment_reference: 'Provende',
                          aliment_lot: '',
                          aliment_distribue_kg: 0,
                          eau_consommee_litres: 0,
                          temperature_saisie_c: 30,
                          observations: '',
                        })
                      }}
                      className="px-3 py-1.5 rounded-lg border text-[11px] font-bold"
                    >
                      + Suivi Quotidien
                    </button>
                    <button
                      onClick={() => {
                        setPeseeBande(b)
                        setPeseeForm({ date_pesee: today(), age_jours: 14, taille_echantillon: 20, poids_moyen_g: 450, homogeneite_pct: 85, objectif_eleveur_g: b.objectif_poids_final_g })
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border text-[11px] font-bold"
                    >
                      <Scale className="w-3 h-3" /> + Pesée
                    </button>
                    {b.type_aviculture === 'PONDEUSES' ? (
                      <button
                        onClick={() => {
                          setCollecteBande(b)
                          setCollecteForm({
                            date_collecte: today(),
                            tournee: 'Matin',
                            effectif_poules_presentes: ind.stockSummary.effectifTheorique,
                            oeufs_total_collectes: 0,
                            oeufs_commercialisables: 0,
                            oeufs_casses: 0,
                            oeufs_feles: 0,
                            oeufs_sales: 0,
                            oeufs_declasses: 0,
                            oeufs_autoconsommes: 0,
                            oeufs_perdus: 0,
                            calibre: 'Moyen',
                          })
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-[11px] font-bold ml-auto"
                      >
                        <Egg className="w-3.5 h-3.5" /> Collecte Œufs
                      </button>
                    ) : (
                      canLiberer && (
                        <button
                          onClick={() => {
                            setLibererBande(b)
                            setLibererQte(Math.min(50, ind.stockSummary.effectifTheorique || 1))
                            setLibererPrix(3000)
                          }}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-[11px] font-bold ml-auto"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" /> Libérer à la vente
                        </button>
                      )
                    )}
                  </div>
                </div>
              )
            })
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              onClick={() => {
                setSanForm({
                  exploitation_id: exploitations[0]?.id || '',
                  cible_label: bandes[0]?.nom_bande || '',
                  type_evenement: 'VACCINATION',
                  date_evenement: today(),
                  produit_utilise: '',
                  lot_produit: '',
                  dose_prescrite: '',
                  delai_attente_jours: 0,
                  prescripteur_vet: '',
                  resultat_observe: '',
                })
                setShowSanitaireModal(true)
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold"
            >
              <Plus className="w-4 h-4" /> Enregistrer Acte Sanitaire
            </button>
          </div>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden text-xs">
            <table className="w-full text-left">
              <thead className="bg-slate-50 dark:bg-slate-800 text-slate-500 uppercase font-bold">
                <tr>
                  <th className="p-3">Date / Type</th>
                  <th className="p-3">Cible</th>
                  <th className="p-3">Produit / Lot / Dose</th>
                  <th className="p-3">Prescripteur</th>
                  <th className="p-3">Délai d’attente</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {sanitaires.length === 0 ? (
                  <tr><td colSpan={5} className="p-6 text-center text-slate-400">Aucun événement sanitaire enregistré.</td></tr>
                ) : (
                  sanitaires.map((s) => (
                    <tr key={s.id}>
                      <td className="p-3"><div className="font-bold">{s.type_evenement}</div><div className="text-slate-400">{s.date_evenement}</div></td>
                      <td className="p-3 font-semibold">{s.cible_label}</td>
                      <td className="p-3">{s.produit_utilise || '—'} {s.lot_produit ? `(Lot ${s.lot_produit})` : ''} • {s.dose_prescrite}</td>
                      <td className="p-3">{s.prescripteur_vet || s.intervenant_nom}</td>
                      <td className="p-3">{s.fin_delai_attente ? <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 font-bold">Jusqu’au {s.fin_delai_attente}</span> : 'Aucun'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modales */}
      {showBandeModal && (
        <ModalPortal isOpen={showBandeModal} onClose={() => setShowBandeModal(false)}>
          <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
            <form onSubmit={handleSaveBande} className="bg-white dark:bg-slate-900 rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-2xl border border-slate-200 dark:border-slate-800 max-h-[90vh] overflow-y-auto">
              <div className="flex items-center justify-between">
                <h3 className="font-black text-base">Mise en place Bande Avicole</h3>
                <button type="button" onClick={() => setShowBandeModal(false)}><X className="w-5 h-5" /></button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="font-bold block mb-1">Exploitation *</label>
                  <select required value={bandeForm.exploitation_id} onChange={(e) => setBandeForm({ ...bandeForm, exploitation_id: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800">
                    {exploitations.map((exp) => <option key={exp.id} value={exp.id}>{exp.nom}</option>)}
                  </select>
                </div>
                <div>
                  <label className="font-bold block mb-1">Atelier *</label>
                  <select required value={bandeForm.atelier_id} onChange={(e) => setBandeForm({ ...bandeForm, atelier_id: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800">
                    <option value="">— Choisir —</option>
                    {ateliers.filter((a) => a.exploitation_id === bandeForm.exploitation_id).map((a) => (
                      <option key={a.id} value={a.id}>{a.nom}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="font-bold block mb-1">Filière</label>
                  <select value={bandeForm.type_aviculture} onChange={(e) => setBandeForm({ ...bandeForm, type_aviculture: e.target.value as any })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800">
                    <option value="CHAIR">Poulets de chair</option>
                    <option value="PONDEUSES">Poules pondeuses</option>
                  </select>
                </div>
                <div>
                  <label className="font-bold block mb-1">Nom de la bande *</label>
                  <input required value={bandeForm.nom_bande} onChange={(e) => setBandeForm({ ...bandeForm, nom_bande: e.target.value })} placeholder="Bande Décembre 500" className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent" />
                </div>
                <div>
                  <label className="font-bold block mb-1">Souche *</label>
                  <input required value={bandeForm.souche} onChange={(e) => setBandeForm({ ...bandeForm, souche: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent" />
                </div>
                <div>
                  <label className="font-bold block mb-1">Couvoir / Fournisseur</label>
                  <input value={bandeForm.fournisseur_couvoir} onChange={(e) => setBandeForm({ ...bandeForm, fournisseur_couvoir: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent" />
                </div>
                <div>
                  <label className="font-bold block mb-1">Effectif initial *</label>
                  <input required type="number" min="1" value={bandeForm.effectif_initial} onChange={(e) => setBandeForm({ ...bandeForm, effectif_initial: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent" />
                </div>
                <div>
                  <label className="font-bold block mb-1">Prix unitaire poussin</label>
                  <input type="number" value={bandeForm.prix_unitaire_sujet} onChange={(e) => setBandeForm({ ...bandeForm, prix_unitaire_sujet: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent" />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setShowBandeModal(false)} className="px-4 py-2 rounded-xl border text-xs font-bold">Annuler</button>
                <button type="submit" className="px-5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold">Créer Bande</button>
              </div>
            </form>
          </div>
        </ModalPortal>
      )}

      {suiviBande && (
        <ModalPortal isOpen={Boolean(suiviBande)} onClose={() => setSuiviBande(null)}>
          <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
            <form onSubmit={handleSaveSuivi} className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl border border-slate-200 dark:border-slate-800">
              <div className="flex items-center justify-between">
                <h3 className="font-black text-base">Suivi Quotidien — {suiviBande.nom_bande}</h3>
                <button type="button" onClick={() => setSuiviBande(null)}><X className="w-5 h-5" /></button>
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="font-bold block mb-1">Date</label>
                  <input type="date" value={suiviForm.date_suivi} onChange={(e) => setSuiviForm({ ...suiviForm, date_suivi: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent" />
                </div>
                <div>
                  <label className="font-bold block mb-1">Effectif observé</label>
                  <input type="number" value={suiviForm.effectif_observe} onChange={(e) => setSuiviForm({ ...suiviForm, effectif_observe: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent" />
                </div>
                <div>
                  <label className="font-bold block mb-1">Mortalités</label>
                  <input type="number" min="0" value={suiviForm.mortalites} onChange={(e) => setSuiviForm({ ...suiviForm, mortalites: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent" />
                </div>
                <div>
                  <label className="font-bold block mb-1">Réformes / Disparitions</label>
                  <input type="number" min="0" value={suiviForm.reformes} onChange={(e) => setSuiviForm({ ...suiviForm, reformes: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent" />
                </div>
                <div>
                  <label className="font-bold block mb-1">Aliment distribué (kg)</label>
                  <input type="number" step="0.1" value={suiviForm.aliment_distribue_kg} onChange={(e) => setSuiviForm({ ...suiviForm, aliment_distribue_kg: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent" />
                </div>
                <div>
                  <label className="font-bold block mb-1">Température (°C)</label>
                  <input type="number" step="0.1" value={suiviForm.temperature_saisie_c} onChange={(e) => setSuiviForm({ ...suiviForm, temperature_saisie_c: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent" />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setSuiviBande(null)} className="px-4 py-2 rounded-xl border text-xs font-bold">Annuler</button>
                <button type="submit" className="px-5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold">Enregistrer</button>
              </div>
            </form>
          </div>
        </ModalPortal>
      )}

      {peseeBande && (
        <ModalPortal isOpen={Boolean(peseeBande)} onClose={() => setPeseeBande(null)}>
          <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
            <form onSubmit={handleSavePesee} className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl border border-slate-200 dark:border-slate-800">
              <div className="flex items-center justify-between">
                <h3 className="font-black text-base">Pesée Échantillon — {peseeBande.nom_bande}</h3>
                <button type="button" onClick={() => setPeseeBande(null)}><X className="w-5 h-5" /></button>
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="font-bold block mb-1">Âge (jours)</label>
                  <input type="number" value={peseeForm.age_jours} onChange={(e) => setPeseeForm({ ...peseeForm, age_jours: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent" />
                </div>
                <div>
                  <label className="font-bold block mb-1">Poids moyen (g) *</label>
                  <input required type="number" value={peseeForm.poids_moyen_g} onChange={(e) => setPeseeForm({ ...peseeForm, poids_moyen_g: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent" />
                </div>
                <div>
                  <label className="font-bold block mb-1">Taille échantillon</label>
                  <input type="number" value={peseeForm.taille_echantillon} onChange={(e) => setPeseeForm({ ...peseeForm, taille_echantillon: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent" />
                </div>
                <div>
                  <label className="font-bold block mb-1">Homogénéité (%)</label>
                  <input type="number" value={peseeForm.homogeneite_pct} onChange={(e) => setPeseeForm({ ...peseeForm, homogeneite_pct: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent" />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setPeseeBande(null)} className="px-4 py-2 rounded-xl border text-xs font-bold">Annuler</button>
                <button type="submit" className="px-5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold">Enregistrer</button>
              </div>
            </form>
          </div>
        </ModalPortal>
      )}

      {collecteBande && (
        <ModalPortal isOpen={Boolean(collecteBande)} onClose={() => setCollecteBande(null)}>
          <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
            <form onSubmit={handleSaveCollecte} className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl border border-slate-200 dark:border-slate-800">
              <div className="flex items-center justify-between">
                <h3 className="font-black text-base">Collecte d’Œufs — {collecteBande.nom_bande}</h3>
                <button type="button" onClick={() => setCollecteBande(null)}><X className="w-5 h-5" /></button>
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="font-bold block mb-1">Poules présentes</label>
                  <input type="number" value={collecteForm.effectif_poules_presentes} onChange={(e) => setCollecteForm({ ...collecteForm, effectif_poules_presentes: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent" />
                </div>
                <div>
                  <label className="font-bold block mb-1">Total œufs collectés *</label>
                  <input required type="number" min="0" value={collecteForm.oeufs_total_collectes} onChange={(e) => setCollecteForm({ ...collecteForm, oeufs_total_collectes: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent" />
                </div>
                <div>
                  <label className="font-bold block mb-1">Œufs commercialisables *</label>
                  <input required type="number" min="0" value={collecteForm.oeufs_commercialisables} onChange={(e) => setCollecteForm({ ...collecteForm, oeufs_commercialisables: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent" />
                </div>
                <div>
                  <label className="font-bold block mb-1">Œufs cassés / fêlés</label>
                  <input type="number" min="0" value={collecteForm.oeufs_casses} onChange={(e) => setCollecteForm({ ...collecteForm, oeufs_casses: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent" />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setCollecteBande(null)} className="px-4 py-2 rounded-xl border text-xs font-bold">Annuler</button>
                <button type="submit" className="px-5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold">Enregistrer Collecte</button>
              </div>
            </form>
          </div>
        </ModalPortal>
      )}

      {libererBande && (
        <ModalPortal isOpen={Boolean(libererBande)} onClose={() => setLibererBande(null)}>
          <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
            <form onSubmit={handleLibererChair} className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl border border-slate-200 dark:border-slate-800">
              <div className="flex items-center justify-between">
                <h3 className="font-black text-base">Libérer à la Vente — {libererBande.nom_bande}</h3>
                <button type="button" onClick={() => setLibererBande(null)}><X className="w-5 h-5" /></button>
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="font-bold block mb-1">Quantité (têtes) *</label>
                  <input required type="number" min="1" value={libererQte} onChange={(e) => setLibererQte(Number(e.target.value))} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent" />
                </div>
                <div>
                  <label className="font-bold block mb-1">Prix unitaire conseillé</label>
                  <input type="number" value={libererPrix} onChange={(e) => setLibererPrix(Number(e.target.value))} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent" />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setLibererBande(null)} className="px-4 py-2 rounded-xl border text-xs font-bold">Annuler</button>
                <button type="submit" className="px-5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold">Libérer</button>
              </div>
            </form>
          </div>
        </ModalPortal>
      )}

      {showSanitaireModal && (
        <ModalPortal isOpen={showSanitaireModal} onClose={() => setShowSanitaireModal(false)}>
          <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
            <form onSubmit={handleSaveSanitaire} className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl border border-slate-200 dark:border-slate-800">
              <div className="flex items-center justify-between">
                <h3 className="font-black text-base">Acte Sanitaire & Biosécurité</h3>
                <button type="button" onClick={() => setShowSanitaireModal(false)}><X className="w-5 h-5" /></button>
              </div>
              <div className="space-y-3 text-xs">
                <div>
                  <label className="font-bold block mb-1">Cible (Bande / Bâtiment) *</label>
                  <input required value={sanForm.cible_label} onChange={(e) => setSanForm({ ...sanForm, cible_label: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent" />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="font-bold block mb-1">Type</label>
                    <select value={sanForm.type_evenement} onChange={(e) => setSanForm({ ...sanForm, type_evenement: e.target.value as any })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800">
                      <option value="VACCINATION">Vaccination</option>
                      <option value="PROPHYLAXIE">Prophylaxie</option>
                      <option value="TRAITEMENT_PRESCRIT">Traitement prescrit</option>
                      <option value="CONSULTATION_VET">Consultation vétérinaire</option>
                    </select>
                  </div>
                  <div>
                    <label className="font-bold block mb-1">Délai d’attente (jours)</label>
                    <input type="number" min="0" value={sanForm.delai_attente_jours} onChange={(e) => setSanForm({ ...sanForm, delai_attente_jours: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent" />
                  </div>
                </div>
                <div>
                  <label className="font-bold block mb-1">Produit & Lot</label>
                  <input value={sanForm.produit_utilise} onChange={(e) => setSanForm({ ...sanForm, produit_utilise: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent" />
                </div>
                <div>
                  <label className="font-bold block mb-1">Vétérinaire / Prescripteur</label>
                  <input value={sanForm.prescripteur_vet} onChange={(e) => setSanForm({ ...sanForm, prescripteur_vet: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent" />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setShowSanitaireModal(false)} className="px-4 py-2 rounded-xl border text-xs font-bold">Annuler</button>
                <button type="submit" className="px-5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold">Enregistrer</button>
              </div>
            </form>
          </div>
        </ModalPortal>
      )}
    </div>
  )
}

export default AgroAviculturePage
