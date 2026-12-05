// =============================================================================
// GESTIO 229 SaaS — Agro-Business : Opérations Ferme (Étape 5)
// 1. Formulation & Fabrication interne d'aliments
// 2. Transformation agroalimentaire (rendement, pertes, coût revient)
// 3. Matériel, engins, carburant & maintenance
// 4. Main-d'œuvre terrain & pointages par atelier/parcelle/lot
// =============================================================================

import React, { useState, useEffect, useCallback, useMemo } from 'react'
import {
  Wrench, Wheat, Factory, Users, Plus, RefreshCw, AlertTriangle, CheckCircle2,
  Fuel, ClipboardCheck, X, DollarSign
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
  AgroIntrantLot,
  AgroStockProduction,
  fetchIntrantsLots,
  fetchStockProduction,
} from '../../../services/agrobusiness/agroStocksService'
import {
  AgroAlimentFormule,
  AgroAlimentFabrication,
  AgroTransformation,
  AgroMateriel,
  AgroMaterielCategorie,
  AgroMaterielJournal,
  AgroTravailleur,
  AgroPointageMainOeuvre,
  computeBatchFormulaPlan,
  computeTransformationMetrics,
  fetchFormulesAliments,
  creerFormuleAliment,
  fetchFabricationsAliments,
  executerFabricationAliment,
  fetchTransformations,
  enregistrerTransformation,
  fetchMateriels,
  creerMateriel,
  fetchMaterielsJournaux,
  enregistrerJournalMateriel,
  fetchTravailleurs,
  creerTravailleur,
  fetchPointagesMainOeuvre,
  enregistrerPointageMainOeuvre,
  payerPointageMainOeuvre,
} from '../../../services/agrobusiness/agroOperationsFinancesService'

type TabOp = 'ALIMENTS' | 'TRANSFORMATION' | 'MATERIEL' | 'MAIN_OEUVRE'

const fmt = (n: number) => `${Math.round(Number(n) || 0).toLocaleString('fr-FR')} FCFA`
const clsx = (...c: Array<string | false | null | undefined>) => c.filter(Boolean).join(' ')

export default function AgroOperationsPage() {
  const { user } = useAuthStore()
  const { toast } = useUIStore()
  const { companyId } = useTenant()
  const actor = useMemo(
    () => ({ userId: user?.id, userName: user?.full_name || user?.email || 'Agent', userRole: user?.role || 'gerant' }),
    [user]
  )

  const [tab, setTab] = useState<TabOp>('ALIMENTS')
  const [loading, setLoading] = useState(true)
  const [exploitations, setExploitations] = useState<AgroExploitation[]>([])
  const [ateliers, setAteliers] = useState<AgroAtelier[]>([])
  const [lots, setLots] = useState<AgroLot[]>([])
  const [intrants, setIntrants] = useState<AgroIntrantLot[]>([])
  const [productions, setProductions] = useState<AgroStockProduction[]>([])

  const [formules, setFormules] = useState<AgroAlimentFormule[]>([])
  const [fabrications, setFabrications] = useState<AgroAlimentFabrication[]>([])
  const [transformations, setTransformations] = useState<AgroTransformation[]>([])
  const [materiels, setMateriels] = useState<AgroMateriel[]>([])
  const [journauxMat, setJournauxMat] = useState<AgroMaterielJournal[]>([])
  const [travailleurs, setTravailleurs] = useState<AgroTravailleur[]>([])
  const [pointages, setPointages] = useState<AgroPointageMainOeuvre[]>([])

  const [showFormuleModal, setShowFormuleModal] = useState(false)
  const [showFabModal, setShowFabModal] = useState(false)
  const [showTransfoModal, setShowTransfoModal] = useState(false)
  const [showMatModal, setShowMatModal] = useState(false)
  const [journalMat, setJournalMat] = useState<AgroMateriel | null>(null)
  const [showTravModal, setShowTravModal] = useState(false)
  const [showPointageModal, setShowPointageModal] = useState(false)

  const [formuleForm, setFormuleForm] = useState({
    code: '',
    nom: '',
    espece_cible: 'Poulet de chair',
    phase_cible: 'Démarrage',
    rendement_kg_batch: 100,
    ing1_nom: 'Maïs grain concassé',
    ing1_pct: 60,
    ing1_cout: 220,
    ing2_nom: 'Tourteau de soja',
    ing2_pct: 25,
    ing2_cout: 420,
    ing3_nom: 'Concentré / Prémix minéral',
    ing3_pct: 15,
    ing3_cout: 650,
    notes_nutritionniste: '',
  })

  const [fabForm, setFabForm] = useState({
    exploitation_id: '',
    atelier_id: '',
    formule_id: '',
    nom_aliment_fabrique: '',
    date_fabrication: new Date().toISOString().slice(0, 10),
    quantite_fabriquee_kg: 100,
    frais_broyage_melange_energie: 2500,
    intrant1_id: '',
    intrant1_qte: 60,
    intrant2_id: '',
    intrant2_qte: 40,
    observations: '',
  })

  const [transfoForm, setTransfoForm] = useState({
    exploitation_id: '',
    atelier_id: '',
    date_transformation: new Date().toISOString().slice(0, 10),
    source_type: 'STOCK_PRODUCTION' as 'STOCK_PRODUCTION' | 'CHEPTEL_VIVANT',
    stock_production_source_id: '',
    lot_source_id: '',
    produit_source_nom: '',
    quantite_entree: 100,
    unite_entree: 'kg',
    cout_matiere_source: 0,
    produit_fini_nom: '',
    quantite_sortie: 70,
    unite_sortie: 'kg',
    frais_transformation: 5000,
    libere_vente_directe: false,
    prix_unitaire_vente_conseille: 1500,
    notes: '',
  })

  const [matForm, setMatForm] = useState({
    code: '',
    nom: '',
    categorie: 'MOTOPOMPE' as AgroMaterielCategorie,
    exploitation_id: '',
    atelier_id: '',
    date_acquisition: new Date().toISOString().slice(0, 10),
    valeur_acquisition: 0,
    compteur_unite: 'heures' as 'heures' | 'km' | 'cycles',
    compteur_actuel: 0,
    prochaine_maintenance_date: '',
    responsable_nom: '',
  })

  const [journalForm, setJournalForm] = useState({
    type_evenement: 'CARBURANT_ENERGIE' as AgroMaterielJournal['type_evenement'],
    date_evenement: new Date().toISOString().slice(0, 10),
    atelier_id: '',
    compteur_releve: 0,
    quantite_carburant_l: 0,
    cout_carburant: 0,
    cout_maintenance: 0,
    description: '',
    imputerCaisseDepense: true,
    mode_paiement: 'espece' as 'espece' | 'mtn_momo' | 'moov' | 'banque',
  })

  const [travForm, setTravForm] = useState({
    code: '',
    nom_complet: '',
    telephone: '',
    type_contrat: 'JOURNALIER' as AgroTravailleur['type_contrat'],
    specialite: 'Manœuvre / Sarclage / Élevage',
    exploitation_id: '',
    atelier_defaut_id: '',
    taux_journalier: 2500,
    taux_horaire: 400,
    mode_remuneration: 'JOUR' as AgroTravailleur['mode_remuneration'],
  })

  const [pointageForm, setPointageForm] = useState({
    travailleur_id: '',
    exploitation_id: '',
    atelier_id: '',
    lot_id: '',
    date_pointage: new Date().toISOString().slice(0, 10),
    tache_realisee: '',
    jours_travailles: 1,
    heures_travaillees: 0,
    montant_force: 0,
    payer_immediatement: false,
    mode_paiement: 'espece' as 'espece' | 'mtn_momo' | 'moov' | 'banque',
    observations: '',
  })

  const loadAll = useCallback(async () => {
    if (!companyId) return
    setLoading(true)
    try {
      const [exp, atl, lts, ints, prods, frms, fabs, trs, mats, jrn, trvs, pts] = await Promise.all([
        fetchExploitations(companyId),
        fetchAteliers(companyId),
        fetchAgroLots(companyId),
        fetchIntrantsLots(companyId),
        fetchStockProduction(companyId),
        fetchFormulesAliments(companyId),
        fetchFabricationsAliments(companyId),
        fetchTransformations(companyId),
        fetchMateriels(companyId),
        fetchMaterielsJournaux(companyId),
        fetchTravailleurs(companyId),
        fetchPointagesMainOeuvre(companyId),
      ])
      setExploitations(exp)
      setAteliers(atl)
      setLots(lts)
      setIntrants(ints)
      setProductions(prods)
      setFormules(frms)
      setFabrications(fabs)
      setTransformations(trs)
      setMateriels(mats)
      setJournauxMat(jrn)
      setTravailleurs(trvs)
      setPointages(pts)
      if (exp[0]?.id) {
        setFabForm((f) => ({ ...f, exploitation_id: f.exploitation_id || exp[0].id }))
        setTransfoForm((f) => ({ ...f, exploitation_id: f.exploitation_id || exp[0].id }))
        setMatForm((f) => ({ ...f, exploitation_id: f.exploitation_id || exp[0].id }))
        setTravForm((f) => ({ ...f, exploitation_id: f.exploitation_id || exp[0].id }))
        setPointageForm((f) => ({ ...f, exploitation_id: f.exploitation_id || exp[0].id }))
      }
    } catch (err: any) {
      toast.error('Erreur chargement opérations', err.message)
    } finally {
      setLoading(false)
    }
  }, [companyId, toast])

  useEffect(() => {
    loadAll()
  }, [loadAll])

  const selectedFormule = formules.find((f) => f.id === fabForm.formule_id)
  const batchPlanPreview = useMemo(() => {
    if (!selectedFormule) return null
    return computeBatchFormulaPlan(selectedFormule, fabForm.quantite_fabriquee_kg, fabForm.frais_broyage_melange_energie)
  }, [selectedFormule, fabForm.quantite_fabriquee_kg, fabForm.frais_broyage_melange_energie])

  const transfoPreview = useMemo(
    () =>
      computeTransformationMetrics({
        quantite_entree: transfoForm.quantite_entree,
        quantite_sortie: transfoForm.quantite_sortie,
        cout_matiere_source: transfoForm.cout_matiere_source,
        frais_transformation: transfoForm.frais_transformation,
      }),
    [transfoForm.quantite_entree, transfoForm.quantite_sortie, transfoForm.cout_matiere_source, transfoForm.frais_transformation]
  )

  const handleSaveFormule = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!companyId || !formuleForm.nom.trim()) return
    const ingredients = [
      { ingredient_nom: formuleForm.ing1_nom, proportion_pct: Number(formuleForm.ing1_pct), quantite_pour_batch: Number(formuleForm.ing1_pct), unite: 'kg', cout_unitaire: Number(formuleForm.ing1_cout) },
      { ingredient_nom: formuleForm.ing2_nom, proportion_pct: Number(formuleForm.ing2_pct), quantite_pour_batch: Number(formuleForm.ing2_pct), unite: 'kg', cout_unitaire: Number(formuleForm.ing2_cout) },
      { ingredient_nom: formuleForm.ing3_nom, proportion_pct: Number(formuleForm.ing3_pct), quantite_pour_batch: Number(formuleForm.ing3_pct), unite: 'kg', cout_unitaire: Number(formuleForm.ing3_cout) },
    ].filter((i) => i.ingredient_nom.trim() && i.proportion_pct > 0)

    try {
      await creerFormuleAliment(
        companyId,
        {
          code: formuleForm.code,
          nom: formuleForm.nom,
          espece_cible: formuleForm.espece_cible,
          phase_cible: formuleForm.phase_cible,
          unite_sortie: 'kg',
          rendement_kg_batch: Number(formuleForm.rendement_kg_batch) || 100,
          ingredients_json: ingredients,
          notes_nutritionniste: formuleForm.notes_nutritionniste,
          is_active: true,
        },
        actor
      )
      toast.success('Formule créée', 'La recette de provende est prête.')
      setShowFormuleModal(false)
      loadAll()
    } catch (err: any) {
      toast.error('Erreur', err.message)
    }
  }

  const handleSaveFabrication = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!companyId || !fabForm.exploitation_id) return
    const composants: Array<{ intrantLot: AgroIntrantLot; quantite: number }> = []
    const l1 = intrants.find((i) => i.id === fabForm.intrant1_id)
    const l2 = intrants.find((i) => i.id === fabForm.intrant2_id)
    if (l1 && fabForm.intrant1_qte > 0) composants.push({ intrantLot: l1, quantite: Number(fabForm.intrant1_qte) })
    if (l2 && fabForm.intrant2_qte > 0) composants.push({ intrantLot: l2, quantite: Number(fabForm.intrant2_qte) })
    if (composants.length === 0) {
      toast.warning('Composants requis', 'Sélectionnez au moins un lot de matière première disponible en magasin.')
      return
    }
    try {
      const { fabrication } = await executerFabricationAliment(
        companyId,
        {
          exploitation_id: fabForm.exploitation_id,
          atelier_id: fabForm.atelier_id || null,
          formule: selectedFormule || null,
          nom_aliment_fabrique: fabForm.nom_aliment_fabrique || selectedFormule?.nom || 'Aliment composé ferme',
          date_fabrication: fabForm.date_fabrication,
          quantite_fabriquee_kg: Number(fabForm.quantite_fabriquee_kg),
          frais_broyage_melange_energie: Number(fabForm.frais_broyage_melange_energie),
          composants,
          observations: fabForm.observations,
        },
        actor,
        user
      )
      toast.success('Fabrication validée', `${fabrication.quantite_fabriquee_kg} kg stockés à ${fmt(fabrication.cout_unitaire_kg)}/kg.`)
      setShowFabModal(false)
      loadAll()
    } catch (err: any) {
      toast.error('Fabrication refusée', err.message)
    }
  }

  const handleSaveTransformation = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!companyId || !transfoForm.exploitation_id || !transfoForm.atelier_id) {
      toast.warning('Champs requis', 'Choisissez une exploitation et un atelier.')
      return
    }
    const srcProd =
      transfoForm.source_type === 'STOCK_PRODUCTION'
        ? productions.find((p) => p.id === transfoForm.stock_production_source_id) || null
        : null
    try {
      const trf = await enregistrerTransformation(
        companyId,
        {
          exploitation_id: transfoForm.exploitation_id,
          atelier_id: transfoForm.atelier_id,
          date_transformation: transfoForm.date_transformation,
          sourceProduction: srcProd,
          lotVivantSourceId: transfoForm.source_type === 'CHEPTEL_VIVANT' ? transfoForm.lot_source_id : null,
          produit_source_nom: srcProd?.designation || transfoForm.produit_source_nom || 'Matière brute',
          quantite_entree: Number(transfoForm.quantite_entree),
          unite_entree: srcProd?.unite || transfoForm.unite_entree,
          cout_matiere_source: Number(transfoForm.cout_matiere_source),
          produit_fini_nom: transfoForm.produit_fini_nom,
          quantite_sortie: Number(transfoForm.quantite_sortie),
          unite_sortie: transfoForm.unite_sortie,
          frais_transformation: Number(transfoForm.frais_transformation),
          libere_vente_directe: transfoForm.libere_vente_directe,
          prix_unitaire_vente_conseille: Number(transfoForm.prix_unitaire_vente_conseille),
          notes: transfoForm.notes,
        },
        actor
      )
      toast.success('Transformation enregistrée', `${trf.produit_fini_nom} : rendement ${trf.taux_rendement_pct}%.`)
      setShowTransfoModal(false)
      loadAll()
    } catch (err: any) {
      toast.error('Erreur transformation', err.message)
    }
  }

  const handleSaveMateriel = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!companyId || !matForm.exploitation_id || !matForm.nom.trim()) return
    try {
      await creerMateriel(
        companyId,
        {
          ...matForm,
          atelier_id: matForm.atelier_id || null,
          valeur_acquisition: Number(matForm.valeur_acquisition),
          compteur_actuel: Number(matForm.compteur_actuel),
          etat: 'FONCTIONNEL',
          prochaine_maintenance_date: matForm.prochaine_maintenance_date || null,
        },
        actor
      )
      toast.success('Matériel enregistré', matForm.nom)
      setShowMatModal(false)
      loadAll()
    } catch (err: any) {
      toast.error('Erreur', err.message)
    }
  }

  const handleSaveJournalMat = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!companyId || !journalMat) return
    try {
      await enregistrerJournalMateriel(
        companyId,
        journalMat,
        {
          ...journalForm,
          atelier_id: journalForm.atelier_id || null,
          compteur_releve: Number(journalForm.compteur_releve),
          quantite_carburant_l: Number(journalForm.quantite_carburant_l),
          cout_carburant: Number(journalForm.cout_carburant),
          cout_maintenance: Number(journalForm.cout_maintenance),
        },
        actor
      )
      toast.success('Journal matériel enregistré', journalMat.nom)
      setJournalMat(null)
      loadAll()
    } catch (err: any) {
      toast.error('Erreur', err.message)
    }
  }

  const handleSaveTravailleur = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!companyId || !travForm.nom_complet.trim()) return
    try {
      await creerTravailleur(companyId, {
        ...travForm,
        exploitation_id: travForm.exploitation_id || null,
        atelier_defaut_id: travForm.atelier_defaut_id || null,
        taux_journalier: Number(travForm.taux_journalier),
        taux_horaire: Number(travForm.taux_horaire),
        is_active: true,
      })
      toast.success('Agent terrain ajouté', travForm.nom_complet)
      setShowTravModal(false)
      loadAll()
    } catch (err: any) {
      toast.error('Erreur', err.message)
    }
  }

  const handleSavePointage = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!companyId || !pointageForm.travailleur_id || !pointageForm.exploitation_id) return
    const trav = travailleurs.find((t) => t.id === pointageForm.travailleur_id)
    if (!trav) return
    try {
      await enregistrerPointageMainOeuvre(
        companyId,
        trav,
        {
          ...pointageForm,
          atelier_id: pointageForm.atelier_id || null,
          lot_id: pointageForm.lot_id || null,
          jours_travailles: Number(pointageForm.jours_travailles),
          heures_travaillees: Number(pointageForm.heures_travaillees),
          montant_force: Number(pointageForm.montant_force),
        },
        actor
      )
      toast.success('Pointage imputé', `${trav.nom_complet} — ${pointageForm.tache_realisee}`)
      setShowPointageModal(false)
      loadAll()
    } catch (err: any) {
      toast.error('Erreur', err.message)
    }
  }

  const handlePayerPointage = async (pt: AgroPointageMainOeuvre) => {
    if (!companyId) return
    try {
      await payerPointageMainOeuvre(companyId, pt, pt.mode_paiement || 'espece', actor)
      toast.success('Main-d’œuvre payée', `${pt.travailleur_nom} réglé (${fmt(pt.montant_calcule)}) en Caisse sans doublon.`)
      loadAll()
    } catch (err: any) {
      toast.error('Erreur paiement', err.message)
    }
  }

  const totalPannes = materiels.filter((m) => m.etat === 'EN_PANNE' || m.etat === 'A_REPARER').length
  const totalMoAPayer = pointages.filter((p) => p.statut_paiement === 'A_PAYER').reduce((s, p) => s + Number(p.montant_calcule || 0), 0)

  return (
    <div className="p-4 sm:p-6 max-w-7xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-slate-900 dark:text-white flex items-center gap-2.5">
            <Wrench className="w-7 h-7 text-emerald-600" />
            Aliments, Transformation, Matériel & Main-d’Œuvre
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Formulation provende, transformation agricole/élevage, parc matériel & pointages terrain imputés par atelier
          </p>
        </div>
        <button
          onClick={loadAll}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold hover:bg-slate-50 dark:hover:bg-slate-800"
        >
          <RefreshCw className={clsx('w-4 h-4', loading && 'animate-spin')} /> Actualiser
        </button>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
          <div className="text-xs font-bold text-slate-500">Aliments fabriqués</div>
          <div className="text-2xl font-black mt-1 text-emerald-600">
            {fabrications.reduce((s, f) => s + Number(f.quantite_fabriquee_kg || 0), 0).toLocaleString('fr-FR')} kg
          </div>
          <div className="text-[11px] text-slate-400">{formules.length} formules actives</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
          <div className="text-xs font-bold text-slate-500">Transformations</div>
          <div className="text-2xl font-black mt-1 text-blue-600">{transformations.length} lots</div>
          <div className="text-[11px] text-slate-400">Stock fini & pertes suivis</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
          <div className="text-xs font-bold text-slate-500">Parc matériel</div>
          <div className="text-2xl font-black mt-1">{materiels.length} engins</div>
          <div className={clsx('text-[11px] font-bold', totalPannes > 0 ? 'text-rose-600' : 'text-emerald-600')}>
            {totalPannes > 0 ? `${totalPannes} en panne / à réparer` : 'Parc opérationnel'}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
          <div className="text-xs font-bold text-slate-500">Main-d’œuvre à régler</div>
          <div className="text-2xl font-black mt-1 text-amber-600">{fmt(totalMoAPayer)}</div>
          <div className="text-[11px] text-slate-400">{travailleurs.length} agents terrain</div>
        </div>
      </div>

      {/* Onglets */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: 'ALIMENTS', label: 'Aliments & Formulation', icon: Wheat },
          { id: 'TRANSFORMATION', label: 'Transformation Agro', icon: Factory },
          { id: 'MATERIEL', label: 'Matériel & Carburant', icon: Fuel },
          { id: 'MAIN_OEUVRE', label: 'Main-d’œuvre Terrain', icon: Users },
        ].map((t) => {
          const Icon = t.icon
          return (
            <button
              key={t.id}
              onClick={() => setTab(t.id as TabOp)}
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

      {/* ONGLET 1 : ALIMENTS */}
      {tab === 'ALIMENTS' && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2 justify-end">
            <button onClick={() => setShowFormuleModal(true)} className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold inline-flex items-center gap-1.5">
              <Plus className="w-4 h-4" /> Nouvelle Formule
            </button>
            <button onClick={() => setShowFabModal(true)} className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold inline-flex items-center gap-1.5">
              <Plus className="w-4 h-4" /> Fabriquer Lot d’Aliment
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3">
              <h2 className="font-black text-sm">Formules & Rations ({formules.length})</h2>
              {formules.length === 0 ? (
                <p className="text-xs text-slate-400">Aucune formule enregistrée. Créez vos rations démarrage, croissance, ponte ou poisson.</p>
              ) : (
                formules.map((f) => (
                  <div key={f.id} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 space-y-1">
                    <div className="flex justify-between text-xs font-bold">
                      <span>{f.nom} ({f.code})</span>
                      <span className="text-emerald-600">{f.espece_cible} · {f.phase_cible}</span>
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {(f.ingredients_json || []).map((i) => `${i.ingredient_nom} ${i.proportion_pct}%`).join(' + ')}
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3">
              <h2 className="font-black text-sm">Fabrications Internes Réalisées ({fabrications.length})</h2>
              {fabrications.length === 0 ? (
                <p className="text-xs text-slate-400">Aucune fabrication interne encore exécutée.</p>
              ) : (
                fabrications.map((fab) => (
                  <div key={fab.id} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 flex justify-between items-center text-xs">
                    <div>
                      <div className="font-bold">{fab.reference} — {fab.quantite_fabriquee_kg} kg</div>
                      <div className="text-[11px] text-slate-500">
                        {fab.date_fabrication} · Matières {fmt(fab.cout_matieres_premieres)} + Broyage {fmt(fab.frais_broyage_melange_energie)}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="font-black text-emerald-600">{fmt(fab.cout_unitaire_kg)}/kg</div>
                      <div className="text-[10px] text-slate-400">Stocké magasin</div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* ONGLET 2 : TRANSFORMATION */}
      {tab === 'TRANSFORMATION' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button onClick={() => setShowTransfoModal(true)} className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold inline-flex items-center gap-1.5">
              <Plus className="w-4 h-4" /> Nouvelle Transformation
            </button>
          </div>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 uppercase text-[11px]">
                <tr>
                  <th className="p-3 text-left">Référence / Date</th>
                  <th className="p-3 text-left">Matière source</th>
                  <th className="p-3 text-left">Produit fini</th>
                  <th className="p-3 text-right">Rendement</th>
                  <th className="p-3 text-right">Coût revient unit.</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {transformations.length === 0 ? (
                  <tr><td colSpan={5} className="p-6 text-center text-slate-400">Aucune transformation agroalimentaire enregistrée.</td></tr>
                ) : (
                  transformations.map((t) => (
                    <tr key={t.id}>
                      <td className="p-3"><div className="font-bold">{t.reference}</div><div className="text-slate-400">{t.date_transformation}</div></td>
                      <td className="p-3">{t.produit_source_nom} ({t.quantite_entree} {t.unite_entree})</td>
                      <td className="p-3 font-bold">{t.produit_fini_nom} ({t.quantite_sortie} {t.unite_sortie})</td>
                      <td className="p-3 text-right"><span className="font-bold text-blue-600">{t.taux_rendement_pct}%</span><div className="text-[10px] text-slate-400">Pertes: {t.quantite_pertes}</div></td>
                      <td className="p-3 text-right font-black text-emerald-600">{fmt(t.cout_unitaire_fini)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ONGLET 3 : MATÉRIEL & CARBURANT */}
      {tab === 'MATERIEL' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button onClick={() => setShowMatModal(true)} className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold inline-flex items-center gap-1.5">
              <Plus className="w-4 h-4" /> Ajouter Équipement / Engin
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {materiels.map((m) => (
              <div key={m.id} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-2">
                <div className="flex items-start justify-between">
                  <div>
                    <div className="font-black text-sm">{m.nom}</div>
                    <div className="text-[11px] text-slate-500">{m.code} · {m.categorie}</div>
                  </div>
                  <span className={clsx('px-2 py-0.5 rounded-full text-[10px] font-bold', m.etat === 'FONCTIONNEL' ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700')}>
                    {m.etat}
                  </span>
                </div>
                <div className="text-xs text-slate-500">
                  Compteur : <strong>{m.compteur_actuel} {m.compteur_unite}</strong>
                  {m.prochaine_maintenance_date && ` · Entretien: ${m.prochaine_maintenance_date}`}
                </div>
                <button
                  onClick={() => {
                    setJournalMat(m)
                    setJournalForm((j) => ({ ...j, atelier_id: m.atelier_id || '', compteur_releve: m.compteur_actuel }))
                  }}
                  className="w-full py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-bold hover:bg-emerald-50 dark:hover:bg-emerald-950/30"
                >
                  + Carburant / Panne / Maintenance
                </button>
              </div>
            ))}
          </div>

          {journauxMat.length > 0 && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-2">
              <h3 className="font-black text-xs uppercase text-slate-500">Derniers journaux matériel</h3>
              {journauxMat.slice(0, 8).map((j) => (
                <div key={j.id} className="flex justify-between text-xs py-1.5 border-b border-slate-100 dark:border-slate-800 last:border-0">
                  <span><strong>{j.date_evenement}</strong> · {j.type_evenement} — {j.description}</span>
                  <span className="font-bold text-rose-600">{fmt(Number(j.cout_carburant) + Number(j.cout_maintenance))}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ONGLET 4 : MAIN-D'ŒUVRE TERRAIN */}
      {tab === 'MAIN_OEUVRE' && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2 justify-end">
            <button onClick={() => setShowTravModal(true)} className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold inline-flex items-center gap-1.5">
              <Plus className="w-4 h-4" /> Nouvel Agent / Journalier
            </button>
            <button onClick={() => setShowPointageModal(true)} className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold inline-flex items-center gap-1.5">
              <ClipboardCheck className="w-4 h-4" /> Enregistrer Pointage
            </button>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 uppercase text-[11px]">
                <tr>
                  <th className="p-3 text-left">Date</th>
                  <th className="p-3 text-left">Travailleur</th>
                  <th className="p-3 text-left">Tâche / Atelier</th>
                  <th className="p-3 text-right">Volume</th>
                  <th className="p-3 text-right">Montant</th>
                  <th className="p-3 text-right">Statut</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {pointages.length === 0 ? (
                  <tr><td colSpan={6} className="p-6 text-center text-slate-400">Aucun pointage de main-d’œuvre saisi.</td></tr>
                ) : (
                  pointages.map((p) => (
                    <tr key={p.id}>
                      <td className="p-3">{p.date_pointage}</td>
                      <td className="p-3 font-bold">{p.travailleur_nom}</td>
                      <td className="p-3">{p.tache_realisee}</td>
                      <td className="p-3 text-right">{p.jours_travailles > 0 ? `${p.jours_travailles} j` : `${p.heures_travaillees} h`}</td>
                      <td className="p-3 text-right font-bold">{fmt(p.montant_calcule)}</td>
                      <td className="p-3 text-right">
                        {p.statut_paiement === 'PAYE' ? (
                          <span className="inline-flex items-center gap-1 text-emerald-600 font-bold"><CheckCircle2 className="w-3.5 h-3.5" /> Payé</span>
                        ) : (
                          <button onClick={() => handlePayerPointage(p)} className="px-2.5 py-1 rounded-lg bg-amber-600 text-white font-bold text-[11px] inline-flex items-center gap-1">
                            <DollarSign className="w-3 h-3" /> Payer Caisse
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* MODALE FORMULE */}
      {showFormuleModal && (
        <ModalPortal isOpen={showFormuleModal} onClose={() => setShowFormuleModal(false)}>
          <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
            <form onSubmit={handleSaveFormule} className="bg-white dark:bg-slate-900 rounded-2xl max-w-lg w-full p-6 space-y-4 border border-slate-200 dark:border-slate-800 max-h-[90vh] overflow-y-auto">
              <div className="flex justify-between items-center"><h3 className="font-black text-base">Nouvelle Formule d’Aliment</h3><button type="button" onClick={() => setShowFormuleModal(false)}><X className="w-5 h-5" /></button></div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="col-span-2"><label className="font-bold block mb-1">Nom formule *</label><input required value={formuleForm.nom} onChange={(e) => setFormuleForm({ ...formuleForm, nom: e.target.value })} placeholder="Ex: Provende Démarrage Chair 100kg" className="w-full px-3 py-2 rounded-xl border dark:bg-slate-800" /></div>
                <div><label className="font-bold block mb-1">Espèce cible</label><input value={formuleForm.espece_cible} onChange={(e) => setFormuleForm({ ...formuleForm, espece_cible: e.target.value })} className="w-full px-3 py-2 rounded-xl border dark:bg-slate-800" /></div>
                <div><label className="font-bold block mb-1">Phase</label><input value={formuleForm.phase_cible} onChange={(e) => setFormuleForm({ ...formuleForm, phase_cible: e.target.value })} className="w-full px-3 py-2 rounded-xl border dark:bg-slate-800" /></div>
                <div className="col-span-2 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 space-y-2">
                  <div className="font-bold">Ingrédients (base 100%)</div>
                  <div className="grid grid-cols-3 gap-2">
                    <input value={formuleForm.ing1_nom} onChange={(e) => setFormuleForm({ ...formuleForm, ing1_nom: e.target.value })} className="px-2 py-1.5 rounded-lg border dark:bg-slate-800" />
                    <input type="number" value={formuleForm.ing1_pct} onChange={(e) => setFormuleForm({ ...formuleForm, ing1_pct: Number(e.target.value) })} placeholder="%" className="px-2 py-1.5 rounded-lg border dark:bg-slate-800" />
                    <input type="number" value={formuleForm.ing1_cout} onChange={(e) => setFormuleForm({ ...formuleForm, ing1_cout: Number(e.target.value) })} placeholder="Coût/kg" className="px-2 py-1.5 rounded-lg border dark:bg-slate-800" />
                    <input value={formuleForm.ing2_nom} onChange={(e) => setFormuleForm({ ...formuleForm, ing2_nom: e.target.value })} className="px-2 py-1.5 rounded-lg border dark:bg-slate-800" />
                    <input type="number" value={formuleForm.ing2_pct} onChange={(e) => setFormuleForm({ ...formuleForm, ing2_pct: Number(e.target.value) })} className="px-2 py-1.5 rounded-lg border dark:bg-slate-800" />
                    <input type="number" value={formuleForm.ing2_cout} onChange={(e) => setFormuleForm({ ...formuleForm, ing2_cout: Number(e.target.value) })} className="px-2 py-1.5 rounded-lg border dark:bg-slate-800" />
                    <input value={formuleForm.ing3_nom} onChange={(e) => setFormuleForm({ ...formuleForm, ing3_nom: e.target.value })} className="px-2 py-1.5 rounded-lg border dark:bg-slate-800" />
                    <input type="number" value={formuleForm.ing3_pct} onChange={(e) => setFormuleForm({ ...formuleForm, ing3_pct: Number(e.target.value) })} className="px-2 py-1.5 rounded-lg border dark:bg-slate-800" />
                    <input type="number" value={formuleForm.ing3_cout} onChange={(e) => setFormuleForm({ ...formuleForm, ing3_cout: Number(e.target.value) })} className="px-2 py-1.5 rounded-lg border dark:bg-slate-800" />
                  </div>
                </div>
              </div>
              <div className="flex justify-end gap-2"><button type="button" onClick={() => setShowFormuleModal(false)} className="px-4 py-2 rounded-xl border text-xs font-bold">Annuler</button><button type="submit" className="px-5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold">Enregistrer</button></div>
            </form>
          </div>
        </ModalPortal>
      )}

      {/* MODALE FABRICATION */}
      {showFabModal && (
        <ModalPortal isOpen={showFabModal} onClose={() => setShowFabModal(false)}>
          <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
            <form onSubmit={handleSaveFabrication} className="bg-white dark:bg-slate-900 rounded-2xl max-w-lg w-full p-6 space-y-4 border border-slate-200 dark:border-slate-800 max-h-[90vh] overflow-y-auto">
              <div className="flex justify-between items-center"><h3 className="font-black text-base">Fabriquer un Lot d’Aliment (Magasin)</h3><button type="button" onClick={() => setShowFabModal(false)}><X className="w-5 h-5" /></button></div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div><label className="font-bold block mb-1">Exploitation *</label><select required value={fabForm.exploitation_id} onChange={(e) => setFabForm({ ...fabForm, exploitation_id: e.target.value })} className="w-full px-3 py-2 rounded-xl border dark:bg-slate-800"><option value="">-- Choisir --</option>{exploitations.map((x) => <option key={x.id} value={x.id}>{x.nom}</option>)}</select></div>
                <div><label className="font-bold block mb-1">Formule (optionnelle)</label><select value={fabForm.formule_id} onChange={(e) => setFabForm({ ...fabForm, formule_id: e.target.value })} className="w-full px-3 py-2 rounded-xl border dark:bg-slate-800"><option value="">-- Libre --</option>{formules.map((f) => <option key={f.id} value={f.id}>{f.nom}</option>)}</select></div>
                <div className="col-span-2"><label className="font-bold block mb-1">Nom aliment fabriqué *</label><input required value={fabForm.nom_aliment_fabrique} onChange={(e) => setFabForm({ ...fabForm, nom_aliment_fabrique: e.target.value })} placeholder="Ex: Aliment Démarrage Lot F1" className="w-full px-3 py-2 rounded-xl border dark:bg-slate-800" /></div>
                <div><label className="font-bold block mb-1">Quantité produite (kg)</label><input type="number" step="0.1" value={fabForm.quantite_fabriquee_kg} onChange={(e) => setFabForm({ ...fabForm, quantite_fabriquee_kg: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border dark:bg-slate-800" /></div>
                <div><label className="font-bold block mb-1">Frais broyage/énergie</label><input type="number" value={fabForm.frais_broyage_melange_energie} onChange={(e) => setFabForm({ ...fabForm, frais_broyage_melange_energie: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border dark:bg-slate-800" /></div>
                <div><label className="font-bold block mb-1">Matière première 1 *</label><select value={fabForm.intrant1_id} onChange={(e) => setFabForm({ ...fabForm, intrant1_id: e.target.value })} className="w-full px-3 py-2 rounded-xl border dark:bg-slate-800"><option value="">-- Lot magasin --</option>{intrants.filter((i) => i.quantite_disponible > 0).map((i) => <option key={i.id} value={i.id}>{i.designation} ({i.quantite_disponible} {i.unite})</option>)}</select></div>
                <div><label className="font-bold block mb-1">Qté consommée 1</label><input type="number" step="0.1" value={fabForm.intrant1_qte} onChange={(e) => setFabForm({ ...fabForm, intrant1_qte: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border dark:bg-slate-800" /></div>
                <div><label className="font-bold block mb-1">Matière première 2</label><select value={fabForm.intrant2_id} onChange={(e) => setFabForm({ ...fabForm, intrant2_id: e.target.value })} className="w-full px-3 py-2 rounded-xl border dark:bg-slate-800"><option value="">-- Aucune --</option>{intrants.filter((i) => i.quantite_disponible > 0).map((i) => <option key={i.id} value={i.id}>{i.designation} ({i.quantite_disponible} {i.unite})</option>)}</select></div>
                <div><label className="font-bold block mb-1">Qté consommée 2</label><input type="number" step="0.1" value={fabForm.intrant2_qte} onChange={(e) => setFabForm({ ...fabForm, intrant2_qte: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border dark:bg-slate-800" /></div>
              </div>
              {batchPlanPreview && (
                <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 text-xs text-emerald-700">
                  Estimation formule : coût total {fmt(batchPlanPreview.coutTotal)} ({fmt(batchPlanPreview.coutUnitaireKg)}/kg)
                </div>
              )}
              <div className="flex justify-end gap-2"><button type="button" onClick={() => setShowFabModal(false)} className="px-4 py-2 rounded-xl border text-xs font-bold">Annuler</button><button type="submit" className="px-5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold">Valider Fabrication</button></div>
            </form>
          </div>
        </ModalPortal>
      )}

      {/* MODALE TRANSFORMATION */}
      {showTransfoModal && (
        <ModalPortal isOpen={showTransfoModal} onClose={() => setShowTransfoModal(false)}>
          <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
            <form onSubmit={handleSaveTransformation} className="bg-white dark:bg-slate-900 rounded-2xl max-w-lg w-full p-6 space-y-4 border border-slate-200 dark:border-slate-800 max-h-[90vh] overflow-y-auto">
              <div className="flex justify-between items-center"><h3 className="font-black text-base">Transformation Agroalimentaire</h3><button type="button" onClick={() => setShowTransfoModal(false)}><X className="w-5 h-5" /></button></div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div><label className="font-bold block mb-1">Exploitation *</label><select required value={transfoForm.exploitation_id} onChange={(e) => setTransfoForm({ ...transfoForm, exploitation_id: e.target.value })} className="w-full px-3 py-2 rounded-xl border dark:bg-slate-800"><option value="">-- Choisir --</option>{exploitations.map((x) => <option key={x.id} value={x.id}>{x.nom}</option>)}</select></div>
                <div><label className="font-bold block mb-1">Atelier *</label><select required value={transfoForm.atelier_id} onChange={(e) => setTransfoForm({ ...transfoForm, atelier_id: e.target.value })} className="w-full px-3 py-2 rounded-xl border dark:bg-slate-800"><option value="">-- Choisir --</option>{ateliers.map((a) => <option key={a.id} value={a.id}>{a.nom}</option>)}</select></div>
                <div><label className="font-bold block mb-1">Origine</label><select value={transfoForm.source_type} onChange={(e) => setTransfoForm({ ...transfoForm, source_type: e.target.value as any })} className="w-full px-3 py-2 rounded-xl border dark:bg-slate-800"><option value="STOCK_PRODUCTION">Stock Production (Récolte/Pêche)</option><option value="CHEPTEL_VIVANT">Cheptel Vivant (Abattage)</option></select></div>
                {transfoForm.source_type === 'STOCK_PRODUCTION' ? (
                  <div><label className="font-bold block mb-1">Lot production source</label><select value={transfoForm.stock_production_source_id} onChange={(e) => { const p = productions.find((x) => x.id === e.target.value); setTransfoForm({ ...transfoForm, stock_production_source_id: e.target.value, produit_source_nom: p?.designation || '', unite_entree: p?.unite || 'kg', cout_matiere_source: p ? Number(p.cout_revient_unitaire) * transfoForm.quantite_entree : 0 }) }} className="w-full px-3 py-2 rounded-xl border dark:bg-slate-800"><option value="">-- Choisir --</option>{productions.map((p) => <option key={p.id} value={p.id}>{p.designation} ({p.quantite_commercialisable_triee} {p.unite})</option>)}</select></div>
                ) : (
                  <div><label className="font-bold block mb-1">Lot cheptel source</label><select value={transfoForm.lot_source_id} onChange={(e) => setTransfoForm({ ...transfoForm, lot_source_id: e.target.value })} className="w-full px-3 py-2 rounded-xl border dark:bg-slate-800"><option value="">-- Choisir --</option>{lots.map((l) => <option key={l.id} value={l.id}>{l.libelle}</option>)}</select></div>
                )}
                <div><label className="font-bold block mb-1">Nom produit source</label><input value={transfoForm.produit_source_nom} onChange={(e) => setTransfoForm({ ...transfoForm, produit_source_nom: e.target.value })} placeholder="Ex: Manioc frais / Poulets" className="w-full px-3 py-2 rounded-xl border dark:bg-slate-800" /></div>
                <div><label className="font-bold block mb-1">Qté entrée ({transfoForm.unite_entree})</label><input type="number" step="0.1" value={transfoForm.quantite_entree} onChange={(e) => setTransfoForm({ ...transfoForm, quantite_entree: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border dark:bg-slate-800" /></div>
                <div><label className="font-bold block mb-1">Produit fini obtenu *</label><input required value={transfoForm.produit_fini_nom} onChange={(e) => setTransfoForm({ ...transfoForm, produit_fini_nom: e.target.value })} placeholder="Ex: Gari / Poulet prêt à cuire" className="w-full px-3 py-2 rounded-xl border dark:bg-slate-800" /></div>
                <div><label className="font-bold block mb-1">Qté sortie ({transfoForm.unite_sortie})</label><input type="number" step="0.1" value={transfoForm.quantite_sortie} onChange={(e) => setTransfoForm({ ...transfoForm, quantite_sortie: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border dark:bg-slate-800" /></div>
                <div><label className="font-bold block mb-1">Coût matière source</label><input type="number" value={transfoForm.cout_matiere_source} onChange={(e) => setTransfoForm({ ...transfoForm, cout_matiere_source: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border dark:bg-slate-800" /></div>
                <div><label className="font-bold block mb-1">Frais transfo/emballage</label><input type="number" value={transfoForm.frais_transformation} onChange={(e) => setTransfoForm({ ...transfoForm, frais_transformation: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border dark:bg-slate-800" /></div>
                <label className="col-span-2 flex items-center gap-2 font-bold"><input type="checkbox" checked={transfoForm.libere_vente_directe} onChange={(e) => setTransfoForm({ ...transfoForm, libere_vente_directe: e.target.checked })} /> Libérer directement vers le Stock Commercialisable</label>
                {transfoForm.libere_vente_directe && (
                  <div className="col-span-2"><label className="font-bold block mb-1">Prix de vente conseillé</label><input type="number" value={transfoForm.prix_unitaire_vente_conseille} onChange={(e) => setTransfoForm({ ...transfoForm, prix_unitaire_vente_conseille: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border dark:bg-slate-800" /></div>
                )}
              </div>
              <div className="p-3 rounded-xl bg-blue-50 dark:bg-blue-950/30 text-xs text-blue-700">
                Rendement : <strong>{transfoPreview.tauxRendementPct}%</strong> · Pertes : <strong>{transfoPreview.pertes}</strong> · Coût revient : <strong>{fmt(transfoPreview.coutUnitaireFini)}/{transfoForm.unite_sortie}</strong>
              </div>
              <div className="flex justify-end gap-2"><button type="button" onClick={() => setShowTransfoModal(false)} className="px-4 py-2 rounded-xl border text-xs font-bold">Annuler</button><button type="submit" className="px-5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold">Valider Transformation</button></div>
            </form>
          </div>
        </ModalPortal>
      )}

      {/* MODALE MATÉRIEL */}
      {showMatModal && (
        <ModalPortal isOpen={showMatModal} onClose={() => setShowMatModal(false)}>
          <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
            <form onSubmit={handleSaveMateriel} className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full p-6 space-y-4 border border-slate-200 dark:border-slate-800">
              <div className="flex justify-between items-center"><h3 className="font-black text-base">Nouvel Équipement / Engin</h3><button type="button" onClick={() => setShowMatModal(false)}><X className="w-5 h-5" /></button></div>
              <div className="space-y-3 text-xs">
                <div><label className="font-bold block mb-1">Nom *</label><input required value={matForm.nom} onChange={(e) => setMatForm({ ...matForm, nom: e.target.value })} placeholder="Ex: Motopompe Bassins Nord" className="w-full px-3 py-2 rounded-xl border dark:bg-slate-800" /></div>
                <div className="grid grid-cols-2 gap-2">
                  <div><label className="font-bold block mb-1">Catégorie</label><select value={matForm.categorie} onChange={(e) => setMatForm({ ...matForm, categorie: e.target.value as any })} className="w-full px-3 py-2 rounded-xl border dark:bg-slate-800"><option value="TRACTEUR">Tracteur</option><option value="MOTOPOMPE">Motopompe</option><option value="BROYEUR">Broyeur</option><option value="COUVEUSE">Couveuse</option><option value="GROUPE_ELECTROGENE">Groupe électrogène</option><option value="VEHICULE">Véhicule</option><option value="AUTRE">Autre</option></select></div>
                  <div><label className="font-bold block mb-1">Exploitation *</label><select required value={matForm.exploitation_id} onChange={(e) => setMatForm({ ...matForm, exploitation_id: e.target.value })} className="w-full px-3 py-2 rounded-xl border dark:bg-slate-800"><option value="">-- Choisir --</option>{exploitations.map((x) => <option key={x.id} value={x.id}>{x.nom}</option>)}</select></div>
                </div>
              </div>
              <div className="flex justify-end gap-2"><button type="button" onClick={() => setShowMatModal(false)} className="px-4 py-2 rounded-xl border text-xs font-bold">Annuler</button><button type="submit" className="px-5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold">Ajouter</button></div>
            </form>
          </div>
        </ModalPortal>
      )}

      {/* MODALE JOURNAL MATÉRIEL */}
      {journalMat && (
        <ModalPortal isOpen={Boolean(journalMat)} onClose={() => setJournalMat(null)}>
          <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
            <form onSubmit={handleSaveJournalMat} className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full p-6 space-y-4 border border-slate-200 dark:border-slate-800">
              <div className="flex justify-between items-center"><h3 className="font-black text-base">Journal — {journalMat.nom}</h3><button type="button" onClick={() => setJournalMat(null)}><X className="w-5 h-5" /></button></div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div><label className="font-bold block mb-1">Type événement</label><select value={journalForm.type_evenement} onChange={(e) => setJournalForm({ ...journalForm, type_evenement: e.target.value as any })} className="w-full px-3 py-2 rounded-xl border dark:bg-slate-800"><option value="CARBURANT_ENERGIE">Carburant / Énergie</option><option value="MAINTENANCE">Maintenance / Réparation</option><option value="PANNE">Signalement Panne</option><option value="UTILISATION">Relevé Compteur</option></select></div>
                <div><label className="font-bold block mb-1">Atelier imputé</label><select value={journalForm.atelier_id} onChange={(e) => setJournalForm({ ...journalForm, atelier_id: e.target.value })} className="w-full px-3 py-2 rounded-xl border dark:bg-slate-800"><option value="">-- Global --</option>{ateliers.map((a) => <option key={a.id} value={a.id}>{a.nom}</option>)}</select></div>
                <div><label className="font-bold block mb-1">Coût carburant</label><input type="number" value={journalForm.cout_carburant} onChange={(e) => setJournalForm({ ...journalForm, cout_carburant: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border dark:bg-slate-800" /></div>
                <div><label className="font-bold block mb-1">Coût maintenance</label><input type="number" value={journalForm.cout_maintenance} onChange={(e) => setJournalForm({ ...journalForm, cout_maintenance: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border dark:bg-slate-800" /></div>
                <div className="col-span-2"><label className="font-bold block mb-1">Description *</label><input required value={journalForm.description} onChange={(e) => setJournalForm({ ...journalForm, description: e.target.value })} className="w-full px-3 py-2 rounded-xl border dark:bg-slate-800" /></div>
                <label className="col-span-2 flex items-center gap-2 font-bold"><input type="checkbox" checked={journalForm.imputerCaisseDepense} onChange={(e) => setJournalForm({ ...journalForm, imputerCaisseDepense: e.target.checked })} /> Décaisser en Caisse / Dépenses automatiquement</label>
              </div>
              <div className="flex justify-end gap-2"><button type="button" onClick={() => setJournalMat(null)} className="px-4 py-2 rounded-xl border text-xs font-bold">Annuler</button><button type="submit" className="px-5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold">Enregistrer</button></div>
            </form>
          </div>
        </ModalPortal>
      )}

      {/* MODALE TRAVAILLEUR */}
      {showTravModal && (
        <ModalPortal isOpen={showTravModal} onClose={() => setShowTravModal(false)}>
          <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
            <form onSubmit={handleSaveTravailleur} className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full p-6 space-y-4 border border-slate-200 dark:border-slate-800">
              <div className="flex justify-between items-center"><h3 className="font-black text-base">Nouvel Agent / Journalier Terrain</h3><button type="button" onClick={() => setShowTravModal(false)}><X className="w-5 h-5" /></button></div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="col-span-2"><label className="font-bold block mb-1">Nom complet *</label><input required value={travForm.nom_complet} onChange={(e) => setTravForm({ ...travForm, nom_complet: e.target.value })} className="w-full px-3 py-2 rounded-xl border dark:bg-slate-800" /></div>
                <div><label className="font-bold block mb-1">Contrat</label><select value={travForm.type_contrat} onChange={(e) => setTravForm({ ...travForm, type_contrat: e.target.value as any })} className="w-full px-3 py-2 rounded-xl border dark:bg-slate-800"><option value="JOURNALIER">Journalier</option><option value="TACHERON">Tâcheron</option><option value="SAISONNIER">Saisonnier</option><option value="PERMANENT">Permanent</option></select></div>
                <div><label className="font-bold block mb-1">Taux journalier (FCFA)</label><input type="number" value={travForm.taux_journalier} onChange={(e) => setTravForm({ ...travForm, taux_journalier: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border dark:bg-slate-800" /></div>
              </div>
              <div className="flex justify-end gap-2"><button type="button" onClick={() => setShowTravModal(false)} className="px-4 py-2 rounded-xl border text-xs font-bold">Annuler</button><button type="submit" className="px-5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold">Ajouter</button></div>
            </form>
          </div>
        </ModalPortal>
      )}

      {/* MODALE POINTAGE */}
      {showPointageModal && (
        <ModalPortal isOpen={showPointageModal} onClose={() => setShowPointageModal(false)}>
          <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
            <form onSubmit={handleSavePointage} className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full p-6 space-y-4 border border-slate-200 dark:border-slate-800">
              <div className="flex justify-between items-center"><h3 className="font-black text-base">Pointage Main-d’Œuvre par Atelier</h3><button type="button" onClick={() => setShowPointageModal(false)}><X className="w-5 h-5" /></button></div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="col-span-2"><label className="font-bold block mb-1">Travailleur *</label><select required value={pointageForm.travailleur_id} onChange={(e) => setPointageForm({ ...pointageForm, travailleur_id: e.target.value })} className="w-full px-3 py-2 rounded-xl border dark:bg-slate-800"><option value="">-- Choisir --</option>{travailleurs.map((t) => <option key={t.id} value={t.id}>{t.nom_complet} ({fmt(t.taux_journalier)}/j)</option>)}</select></div>
                <div><label className="font-bold block mb-1">Exploitation *</label><select required value={pointageForm.exploitation_id} onChange={(e) => setPointageForm({ ...pointageForm, exploitation_id: e.target.value })} className="w-full px-3 py-2 rounded-xl border dark:bg-slate-800"><option value="">-- Choisir --</option>{exploitations.map((x) => <option key={x.id} value={x.id}>{x.nom}</option>)}</select></div>
                <div><label className="font-bold block mb-1">Atelier</label><select value={pointageForm.atelier_id} onChange={(e) => setPointageForm({ ...pointageForm, atelier_id: e.target.value })} className="w-full px-3 py-2 rounded-xl border dark:bg-slate-800"><option value="">-- Global --</option>{ateliers.map((a) => <option key={a.id} value={a.id}>{a.nom}</option>)}</select></div>
                <div className="col-span-2"><label className="font-bold block mb-1">Tâche réalisée *</label><input required value={pointageForm.tache_realisee} onChange={(e) => setPointageForm({ ...pointageForm, tache_realisee: e.target.value })} placeholder="Ex: Sarclage parcelle P1 / Nettoyage poulailler" className="w-full px-3 py-2 rounded-xl border dark:bg-slate-800" /></div>
                <div><label className="font-bold block mb-1">Jours travaillés</label><input type="number" step="0.5" value={pointageForm.jours_travailles} onChange={(e) => setPointageForm({ ...pointageForm, jours_travailles: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border dark:bg-slate-800" /></div>
                <div><label className="font-bold block mb-1">Montant forcé (0 = auto)</label><input type="number" value={pointageForm.montant_force} onChange={(e) => setPointageForm({ ...pointageForm, montant_force: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border dark:bg-slate-800" /></div>
                <label className="col-span-2 flex items-center gap-2 font-bold"><input type="checkbox" checked={pointageForm.payer_immediatement} onChange={(e) => setPointageForm({ ...pointageForm, payer_immediatement: e.target.checked })} /> Payer immédiatement via Caisse</label>
              </div>
              <div className="flex justify-end gap-2"><button type="button" onClick={() => setShowPointageModal(false)} className="px-4 py-2 rounded-xl border text-xs font-bold">Annuler</button><button type="submit" className="px-5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold">Enregistrer</button></div>
            </form>
          </div>
        </ModalPortal>
      )}
    </div>
  )
}
