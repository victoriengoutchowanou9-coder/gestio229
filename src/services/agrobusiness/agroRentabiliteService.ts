// =============================================================================
// GESTIO 229 SaaS — Agro-Business & Élevage : Étape 6
// Rentabilité détaillée par Atelier, Lot, Bande, Campagne & Consolidation
// Anti-double comptabilisation garanti entre achats magasin, sorties et caisse
// =============================================================================

import { supabase } from '../../lib/supabase'
import { AGRO_SECTOR_SLUG, AgroAtelier, AgroCoreActor, AgroExploitation, AgroLot, generateAgroRef } from './agroCoreService'
import {
  AgroIntrantMouvement,
  AgroStockCommercialisable,
  AgroStockProduction,
  computeCommercialisableAvailable,
} from './agroStocksService'
import {
  AgroCampagneCulture,
  AgroInterventionCulturale,
  AgroPiscicultureCycle,
  AgroPisciculturePeche,
  AgroRecolte,
} from './agroCulturesPiscicultureService'
import {
  AgroAvicultureBande,
  AgroAviculturePesee,
  AgroPondeusesCollecte,
  AgroSanitaireEvenement,
  computeTauxPontePct,
} from './agroElevageService'
import {
  AgroImputationFinanciere,
  AgroMaterielJournal,
  AgroPointageMainOeuvre,
} from './agroOperationsFinancesService'

export type ModeRepartitionFraisCommuns =
  | 'AUCUNE_REPARTITION'
  | 'PRORATA_CA'
  | 'PRORATA_CHARGES'
  | 'PARTS_EGALES'

export interface AtelierRentabiliteLine {
  atelier_id: string
  atelier_nom: string
  type_atelier: string
  exploitation_id: string
  exploitation_nom: string
  is_active: boolean
  charges_cheptel_semences: number
  charges_aliments_intrants: number
  charges_main_oeuvre: number
  charges_sante: number
  charges_materiel_transfo_divers: number
  charges_directes_total: number
  quote_part_frais_communs: number
  charges_totales: number
  recettes_totales: number
  resultat_net: number
  taux_marge_pct: number
  roi_pct: number
  nb_lots_actifs: number
}

export interface LotRentabiliteLine {
  id: string
  code_ou_ref: string
  libelle: string
  type_unite_metier: 'CULTURE' | 'AVICULTURE_CHAIR' | 'AVICULTURE_PONTE' | 'PISCICULTURE' | 'ELEVAGE_LOT'
  exploitation_id: string
  atelier_id: string
  atelier_nom: string
  charges_totales: number
  recettes_totales: number
  resultat_net: number
  taux_marge_pct: number
  volume_produit_label: string
  cout_revient_unitaire_label: string
  indicateur_metier_label: string
}

export interface ExploitationConsolidationLine {
  exploitation_id: string
  exploitation_nom: string
  nb_ateliers: number
  charges_directes: number
  frais_communs_non_affectes: number
  charges_totales: number
  recettes_totales: number
  resultat_net: number
  taux_marge_pct: number
}

export interface AgroRentabiliteReport {
  periode_debut: string
  periode_fin: string
  mode_repartition_communs: ModeRepartitionFraisCommuns
  total_recettes: number
  total_charges_directes: number
  total_charges_communes: number
  total_charges_nettes: number
  resultat_net_consolide: number
  taux_marge_consolide_pct: number
  valeur_stock_commercialisable_invendu_vente: number
  valeur_stock_commercialisable_invendu_cout: number
  valeur_stock_production_restant_cout: number
  nb_ecritures_exclues_antidoublon: number
  montant_exclu_antidoublon: number
  exploitations: ExploitationConsolidationLine[]
  ateliers: AtelierRentabiliteLine[]
  lots: LotRentabiliteLine[]
  frais_communs_details: AgroImputationFinanciere[]
  ecritures_exclues_details: AgroImputationFinanciere[]
}

export interface AgroRentabiliteCloture {
  id: string
  company_id: string
  sector_slug: string
  reference: string
  exploitation_id?: string | null
  exploitation_nom?: string
  periode_debut: string
  periode_fin: string
  mode_repartition_communs: ModeRepartitionFraisCommuns
  total_recettes: number
  total_charges_directes: number
  total_charges_communes: number
  total_charges_nettes: number
  resultat_net_consolide: number
  taux_marge_pct: number
  valeur_stock_restant_indicative: number
  nb_ecritures_exclues_antidoublon: number
  details_ateliers_json: AtelierRentabiliteLine[]
  details_lots_json: LotRentabiliteLine[]
  notes?: string
  cloture_par_nom?: string
  created_by?: string | null
  created_at?: string
}

export interface AgroRentabiliteInputs {
  exploitations: AgroExploitation[]
  ateliers: AgroAtelier[]
  lots: AgroLot[]
  imputations: AgroImputationFinanciere[]
  intrantMouvements: AgroIntrantMouvement[]
  bandesAvicoles: AgroAvicultureBande[]
  peseesAvicoles: AgroAviculturePesee[]
  collectesOeufs: AgroPondeusesCollecte[]
  cyclesPiscicoles: AgroPiscicultureCycle[]
  pechesPiscicoles: AgroPisciculturePeche[]
  campagnesCultures: AgroCampagneCulture[]
  interventionsCulturales: AgroInterventionCulturale[]
  recoltesCultures: AgroRecolte[]
  sanitaireEvenements: AgroSanitaireEvenement[]
  pointagesMO: AgroPointageMainOeuvre[]
  materielsJournaux: AgroMaterielJournal[]
  commercialisables: AgroStockCommercialisable[]
  productions: AgroStockProduction[]
  exploitationId?: string | null
  dateDebut?: string
  dateFin?: string
  modeRepartitionFraisCommuns?: ModeRepartitionFraisCommuns
}

const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0)

function inDateRange(dateStr?: string | null, start?: string, end?: string): boolean {
  if (!dateStr) return true
  const d = String(dateStr).slice(0, 10)
  if (start && d < start) return false
  if (end && d > end) return false
  return true
}

function distributeTotalExact(total: number, weights: number[]): number[] {
  const n = weights.length
  if (n === 0 || total <= 0) return weights.map(() => 0)
  const sumW = weights.reduce((s, w) => s + Math.max(0, w), 0)
  const shares: number[] = []
  let allocated = 0
  for (let i = 0; i < n; i++) {
    if (i === n - 1) {
      shares.push(Math.max(0, Math.round(total - allocated)))
    } else {
      const part =
        sumW > 0
          ? Math.round((total * Math.max(0, weights[i])) / sumW)
          : Math.round(total / n)
      shares.push(part)
      allocated += part
    }
  }
  return shares
}

/**
 * Moteur de calcul pur de rentabilité par atelier, lot/bande/campagne et consolidation exploitation.
 * Règle anti-double comptabilisation :
 * 1. Toute imputation avec est_double_comptabilise_exclu === true est exclue du P&L.
 * 2. Les sources opérationnelles déjà enregistrées dans agro_imputations_financieres (via source_id)
 *    ne sont JAMAIS additionnées une deuxième fois.
 */
export function computeAgroRentabiliteReport(input: AgroRentabiliteInputs): AgroRentabiliteReport {
  const expFilter = input.exploitationId || null
  const start = input.dateDebut || ''
  const end = input.dateFin || ''
  const mode = input.modeRepartitionFraisCommuns || 'PRORATA_CHARGES'

  const exps = input.exploitations.filter((e) => !expFilter || e.id === expFilter)
  const expMap = new Map(input.exploitations.map((e) => [e.id, e]))

  const atls = input.ateliers.filter((a) => !expFilter || a.exploitation_id === expFilter)
  const atlMap = new Map(input.ateliers.map((a) => [a.id, a]))

  // Clés des opérations déjà présentes dans le grand registre analytique (anti-doublon strict)
  const validImps = input.imputations.filter(
    (i) =>
      i.statut === 'VALIDE' &&
      (!expFilter || i.exploitation_id === expFilter) &&
      inDateRange(i.date_operation, start, end)
  )
  const exclues = validImps.filter((i) => i.est_double_comptabilise_exclu)
  const actives = validImps.filter((i) => !i.est_double_comptabilise_exclu)

  const seenSourceIds = new Set<string>(actives.map((i) => String(i.source_id)))
  const seenCommonIds = new Set<string>(actives.filter((i) => i.common_record_id).map((i) => String(i.common_record_id)))

  type Acc = {
    cheptel: number
    aliments: number
    mo: number
    sante: number
    divers: number
    recettes: number
  }
  const blankAcc = (): Acc => ({ cheptel: 0, aliments: 0, mo: 0, sante: 0, divers: 0, recettes: 0 })

  const atelierAcc = new Map<string, Acc>()
  const lotChargesAcc = new Map<string, number>()
  const lotRecettesAcc = new Map<string, number>()
  const fraisCommunsParExp = new Map<string, number>()
  const fraisCommunsDetails: AgroImputationFinanciere[] = []

  const getAtlAcc = (id: string) => {
    if (!atelierAcc.has(id)) atelierAcc.set(id, blankAcc())
    return atelierAcc.get(id)!
  }
  const addLotCharge = (lotId: string | null | undefined, amt: number) => {
    if (!lotId || amt <= 0) return
    lotChargesAcc.set(lotId, (lotChargesAcc.get(lotId) || 0) + amt)
  }
  const addLotRecette = (lotId: string | null | undefined, amt: number) => {
    if (!lotId || amt <= 0) return
    lotRecettesAcc.set(lotId, (lotRecettesAcc.get(lotId) || 0) + amt)
  }

  for (const a of atls) getAtlAcc(a.id)

  // 1. Imputations analytiques validées (Ventes, Dépenses directes, MO payée/pointée, Matériel, Transfo)
  for (const imp of actives) {
    const m = num(imp.montant)
    if (m <= 0) continue

    if (imp.sens === 'RECETTE') {
      if (imp.atelier_id && atelierAcc.has(imp.atelier_id)) {
        getAtlAcc(imp.atelier_id).recettes += m
      }
      addLotRecette(imp.lot_id, m)
      continue
    }

    if (!imp.atelier_id) {
      fraisCommunsParExp.set(imp.exploitation_id, (fraisCommunsParExp.get(imp.exploitation_id) || 0) + m)
      fraisCommunsDetails.push(imp)
      continue
    }

    const acc = getAtlAcc(imp.atelier_id)
    if (imp.categorie_analytique === 'ACHAT_CHEPTEL') acc.cheptel += m
    else if (imp.categorie_analytique === 'SORTIE_INTRANT_CONSO') acc.aliments += m
    else if (imp.categorie_analytique === 'MAIN_OEUVRE') acc.mo += m
    else if (imp.categorie_analytique === 'SANTE') acc.sante += m
    else acc.divers += m
    addLotCharge(imp.lot_id, m)
  }

  // 2. Sorties réelles d'aliments/intrants magasin vers ateliers (hors achats déjà exclus)
  for (const mvt of input.intrantMouvements) {
    if (mvt.statut_validation !== 'VALIDE' || mvt.sens !== 'SORTIE') continue
    if (!['SORTIE_ATELIER', 'PERTE_PEREMPTION'].includes(mvt.type_mouvement)) continue
    if (expFilter && mvt.exploitation_id !== expFilter) continue
    if (!inDateRange(mvt.date_mouvement, start, end)) continue
    if (seenSourceIds.has(mvt.id)) continue
    // Ne pas compter en charge directe la consommation de matières transformées en aliment fabriqué
    if (String(mvt.motif || '').startsWith('Fabrication aliment ')) continue

    const val = num(mvt.valeur_totale)
    if (val <= 0) continue
    if (mvt.atelier_destination_id) {
      getAtlAcc(mvt.atelier_destination_id).aliments += val
    } else {
      fraisCommunsParExp.set(mvt.exploitation_id, (fraisCommunsParExp.get(mvt.exploitation_id) || 0) + val)
    }
    addLotCharge(mvt.lot_destination_id, val)
  }

  // 3. Pointages main-d'œuvre (seulement si pas déjà dans agro_imputations_financieres)
  for (const pt of input.pointagesMO) {
    if (expFilter && pt.exploitation_id !== expFilter) continue
    if (!inDateRange(pt.date_pointage, start, end)) continue
    if (seenSourceIds.has(pt.id) || (pt.depense_id && seenCommonIds.has(pt.depense_id))) continue
    const val = num(pt.montant_calcule)
    if (val <= 0) continue
    if (pt.atelier_id) getAtlAcc(pt.atelier_id).mo += val
    else fraisCommunsParExp.set(pt.exploitation_id, (fraisCommunsParExp.get(pt.exploitation_id) || 0) + val)
    addLotCharge(pt.lot_id, val)
  }

  // 4. Journaux matériel/carburant/maintenance (seulement si non dédupliqués)
  for (const jrn of input.materielsJournaux) {
    if (!jrn.est_imputee_atelier) continue
    if (expFilter && jrn.exploitation_id !== expFilter) continue
    if (!inDateRange(jrn.date_evenement, start, end)) continue
    if (seenSourceIds.has(jrn.id) || (jrn.depense_id && seenCommonIds.has(jrn.depense_id))) continue
    const val = num(jrn.cout_carburant) + num(jrn.cout_maintenance)
    if (val <= 0) continue
    if (jrn.atelier_id) getAtlAcc(jrn.atelier_id).divers += val
    else fraisCommunsParExp.set(jrn.exploitation_id, (fraisCommunsParExp.get(jrn.exploitation_id) || 0) + val)
  }

  // 5. Événements sanitaires (coûts saisis directement via Dépenses/Imputations SANTE ou champ optionnel)
  for (const san of input.sanitaireEvenements) {
    if (expFilter && san.exploitation_id !== expFilter) continue
    if (!inDateRange(san.date_evenement, start, end)) continue
    if (seenSourceIds.has(san.id)) continue
    const val = num((san as any).cout_soin)
    if (val <= 0) continue
    if (san.atelier_id) getAtlAcc(san.atelier_id).sante += val
    addLotCharge(san.lot_id, val)
  }

  // 6. Mises en place avicoles & piscicoles & coûts culturaux opérationnels (dédupliqués)
  for (const b of input.bandesAvicoles) {
    if (expFilter && b.exploitation_id !== expFilter) continue
    if (!inDateRange(b.date_arrivee, start, end)) continue
    if (seenSourceIds.has(b.id)) continue
    const coutMiseEnPlace = num(b.effectif_initial) * num(b.prix_unitaire_sujet) + num(b.cout_transport) + num(b.autres_charges_mise_en_place)
    if (coutMiseEnPlace > 0) {
      getAtlAcc(b.atelier_id).cheptel += coutMiseEnPlace
      addLotCharge(b.lot_id || b.id, coutMiseEnPlace)
    }
  }

  for (const cy of input.cyclesPiscicoles) {
    if (expFilter && cy.exploitation_id !== expFilter) continue
    if (!inDateRange(cy.date_empoissonnement, start, end)) continue
    if (seenSourceIds.has(cy.id)) continue
    const coutAlevins = num(cy.cout_alevins)
    if (coutAlevins > 0) {
      getAtlAcc(cy.atelier_id).cheptel += coutAlevins
      addLotCharge(cy.lot_id || cy.id, coutAlevins)
    }
    const coutAlimentCy = num(cy.cout_aliment_cumule)
    if (coutAlimentCy > 0) {
      // Seulement si aucune sortie d'intrant n'a déjà été tracée vers ce lot
      const hasIntrantMvtForLot = input.intrantMouvements.some(
        (m) => m.statut_validation === 'VALIDE' && m.sens === 'SORTIE' && m.lot_destination_id === cy.lot_id
      )
      if (!hasIntrantMvtForLot) {
        getAtlAcc(cy.atelier_id).aliments += coutAlimentCy
        addLotCharge(cy.lot_id || cy.id, coutAlimentCy)
      }
    }
  }

  for (const peche of input.pechesPiscicoles) {
    if (expFilter && peche.exploitation_id !== expFilter) continue
    if (!inDateRange(peche.date_peche, start, end)) continue
    if (seenSourceIds.has(peche.id)) continue
    const frais = num(peche.frais_peche_glace_transport)
    if (frais > 0) {
      getAtlAcc(peche.atelier_id).divers += frais
      const cy = input.cyclesPiscicoles.find((c) => c.id === peche.cycle_id)
      addLotCharge(cy?.lot_id || peche.cycle_id, frais)
    }
  }

  const campMap = new Map(input.campagnesCultures.map((c) => [c.id, c]))
  for (const inter of input.interventionsCulturales) {
    if (expFilter && inter.exploitation_id !== expFilter) continue
    if (!inDateRange(inter.date_intervention, start, end)) continue
    if (seenSourceIds.has(inter.id)) continue
    const atlId = campMap.get(inter.campagne_id)?.atelier_id
    const coutMo = num(inter.cout_main_oeuvre)
    const coutInt = num(inter.cout_intrant_estime)
    if (coutMo > 0) {
      if (atlId) getAtlAcc(atlId).mo += coutMo
      addLotCharge(inter.campagne_id, coutMo)
    }
    if (coutInt > 0) {
      const hasIntrantSortieCamp = input.intrantMouvements.some(
        (m) => m.statut_validation === 'VALIDE' && m.sens === 'SORTIE' && m.atelier_destination_id === atlId && inDateRange(m.date_mouvement, start, end)
      )
      if (!hasIntrantSortieCamp) {
        if (atlId) getAtlAcc(atlId).aliments += coutInt
        addLotCharge(inter.campagne_id, coutInt)
      }
    }
  }

  for (const rec of input.recoltesCultures) {
    if (expFilter && rec.exploitation_id !== expFilter) continue
    if (!inDateRange(rec.date_recolte, start, end)) continue
    if (seenSourceIds.has(rec.id)) continue
    const coutRec = num(rec.cout_recolte)
    if (coutRec > 0) {
      getAtlAcc(rec.atelier_id).mo += coutRec
      addLotCharge(rec.campagne_id, coutRec)
    }
  }

  // 7. Consolidation par atelier + Répartition optionnelle des frais communs par exploitation
  const rawAtelierLines: AtelierRentabiliteLine[] = Array.from(atelierAcc.entries()).map(([atlId, acc]) => {
    const atl = atlMap.get(atlId)
    const expId = atl?.exploitation_id || expFilter || ''
    const exp = expMap.get(expId)
    const chargesDirectes = acc.cheptel + acc.aliments + acc.mo + acc.sante + acc.divers
    const nbLots = input.lots.filter((l) => l.atelier_id === atlId && (l.statut === 'ACTIF' || l.statut === 'EN_PRODUCTION')).length
    return {
      atelier_id: atlId,
      atelier_nom: atl?.nom || 'Atelier non classé',
      type_atelier: atl?.type_atelier || 'AUTRE',
      exploitation_id: expId,
      exploitation_nom: exp?.nom || 'Exploitation',
      is_active: atl ? atl.is_active : true,
      charges_cheptel_semences: Math.round(acc.cheptel),
      charges_aliments_intrants: Math.round(acc.aliments),
      charges_main_oeuvre: Math.round(acc.mo),
      charges_sante: Math.round(acc.sante),
      charges_materiel_transfo_divers: Math.round(acc.divers),
      charges_directes_total: Math.round(chargesDirectes),
      quote_part_frais_communs: 0,
      charges_totales: Math.round(chargesDirectes),
      recettes_totales: Math.round(acc.recettes),
      resultat_net: Math.round(acc.recettes - chargesDirectes),
      taux_marge_pct: 0,
      roi_pct: 0,
      nb_lots_actifs: nbLots,
    }
  })

  if (mode !== 'AUCUNE_REPARTITION') {
    for (const [expId, totalCommun] of fraisCommunsParExp.entries()) {
      const expAtls = rawAtelierLines.filter((a) => a.exploitation_id === expId)
      if (expAtls.length === 0 || totalCommun <= 0) continue
      const weights = expAtls.map((a) => {
        if (mode === 'PRORATA_CA') return a.recettes_totales
        if (mode === 'PRORATA_CHARGES') return a.charges_directes_total
        return 1
      })
      const shares = distributeTotalExact(totalCommun, weights)
      expAtls.forEach((a, idx) => {
        a.quote_part_frais_communs = shares[idx]
      })
    }
  }

  for (const a of rawAtelierLines) {
    a.charges_totales = a.charges_directes_total + a.quote_part_frais_communs
    a.resultat_net = a.recettes_totales - a.charges_totales
    a.taux_marge_pct = a.recettes_totales > 0 ? Number(((a.resultat_net / a.recettes_totales) * 100).toFixed(2)) : 0
    a.roi_pct = a.charges_totales > 0 ? Number(((a.resultat_net / a.charges_totales) * 100).toFixed(2)) : 0
  }

  // 8. Consolidation par exploitation
  const exploitationLines: ExploitationConsolidationLine[] = exps.map((e) => {
    const expAtls = rawAtelierLines.filter((a) => a.exploitation_id === e.id)
    const chDir = expAtls.reduce((s, a) => s + a.charges_directes_total, 0)
    const communs = Math.round(fraisCommunsParExp.get(e.id) || 0)
    const chTot = chDir + communs
    const rec = expAtls.reduce((s, a) => s + a.recettes_totales, 0)
    const res = rec - chTot
    return {
      exploitation_id: e.id,
      exploitation_nom: e.nom,
      nb_ateliers: expAtls.length,
      charges_directes: chDir,
      frais_communs_non_affectes: communs,
      charges_totales: chTot,
      recettes_totales: rec,
      resultat_net: res,
      taux_marge_pct: rec > 0 ? Number(((res / rec) * 100).toFixed(2)) : 0,
    }
  })

  // 9. Rentabilité granulaire par Lot / Bande / Campagne / Cycle
  const lotLines: LotRentabiliteLine[] = []
  const handledLotIds = new Set<string>()

  for (const c of input.campagnesCultures) {
    if (expFilter && c.exploitation_id !== expFilter) continue
    const ch = Math.round(lotChargesAcc.get(c.id) || 0)
    const rec = Math.round(lotRecettesAcc.get(c.id) || 0)
    const recsCamp = input.recoltesCultures.filter((r) => r.campagne_id === c.id)
    const brut = recsCamp.reduce((s, r) => s + num(r.quantite_brute), 0)
    const vendable = recsCamp.reduce((s, r) => s + num(r.quantite_commercialisable), 0)
    const pertes = recsCamp.reduce((s, r) => s + num(r.quantite_pertes), 0)
    const rdtHa = num(c.superficie_ha) > 0 ? Number((brut / num(c.superficie_ha)).toFixed(1)) : 0
    const pertePct = brut > 0 ? Number(((pertes / brut) * 100).toFixed(1)) : 0
    const cu = vendable > 0 ? Math.round(ch / vendable) : 0
    lotLines.push({
      id: c.id,
      code_ou_ref: c.code_campagne,
      libelle: `${c.culture}${c.variete ? ` (${c.variete})` : ''} — ${c.superficie_ha} ha`,
      type_unite_metier: 'CULTURE',
      exploitation_id: c.exploitation_id,
      atelier_id: c.atelier_id,
      atelier_nom: atlMap.get(c.atelier_id)?.nom || 'Cultures',
      charges_totales: ch,
      recettes_totales: rec,
      resultat_net: rec - ch,
      taux_marge_pct: rec > 0 ? Number((((rec - ch) / rec) * 100).toFixed(2)) : 0,
      volume_produit_label: `${vendable.toLocaleString('fr-FR')} kg vendables`,
      cout_revient_unitaire_label: cu > 0 ? `${cu.toLocaleString('fr-FR')} FCFA/kg` : '—',
      indicateur_metier_label: `Rdt ${rdtHa} kg/ha · Pertes ${pertePct}%`,
    })
  }

  for (const b of input.bandesAvicoles) {
    if (expFilter && b.exploitation_id !== expFilter) continue
    const refId = b.lot_id || b.id
    handledLotIds.add(refId)
    const ch = Math.round(lotChargesAcc.get(refId) || 0)
    const rec = Math.round(lotRecettesAcc.get(refId) || 0)
    const bCols = input.collectesOeufs.filter((c) => c.bande_id === b.id)
    const bPes = [...input.peseesAvicoles.filter((p) => p.bande_id === b.id)].sort((x, y) =>
      String(y.date_pesee).localeCompare(String(x.date_pesee))
    )
    if (b.type_aviculture === 'PONDEUSES') {
      const oeufs = bCols.reduce((s, c) => s + num(c.oeufs_commercialisables), 0)
      const plateaux = Number((oeufs / 30).toFixed(1))
      const tauxPonte =
        bCols.length > 0
          ? Number((bCols.reduce((s, c) => s + computeTauxPontePct(c.oeufs_total_collectes, c.effectif_poules_presentes), 0) / bCols.length).toFixed(1))
          : 0
      const coutPlateau = plateaux > 0 ? Math.round(ch / plateaux) : 0
      lotLines.push({
        id: b.id,
        code_ou_ref: b.code_bande,
        libelle: `${b.souche} (Pondeuses — ${b.effectif_initial} sujets)`,
        type_unite_metier: 'AVICULTURE_PONTE',
        exploitation_id: b.exploitation_id,
        atelier_id: b.atelier_id,
        atelier_nom: atlMap.get(b.atelier_id)?.nom || 'Pondeuses',
        charges_totales: ch,
        recettes_totales: rec,
        resultat_net: rec - ch,
        taux_marge_pct: rec > 0 ? Number((((rec - ch) / rec) * 100).toFixed(2)) : 0,
        volume_produit_label: `${oeufs.toLocaleString('fr-FR')} œufs (${plateaux} plateaux)`,
        cout_revient_unitaire_label: coutPlateau > 0 ? `${coutPlateau.toLocaleString('fr-FR')} FCFA/plateau` : '—',
        indicateur_metier_label: `Taux de ponte moyen ${tauxPonte}%`,
      })
    } else {
      const dernierPoidsG = bPes[0] ? num(bPes[0].poids_moyen_g) : 0
      const cuSujet = b.effectif_initial > 0 ? Math.round(ch / b.effectif_initial) : 0
      lotLines.push({
        id: b.id,
        code_ou_ref: b.code_bande,
        libelle: `${b.souche} (Chair — ${b.effectif_initial} poussins)`,
        type_unite_metier: 'AVICULTURE_CHAIR',
        exploitation_id: b.exploitation_id,
        atelier_id: b.atelier_id,
        atelier_nom: atlMap.get(b.atelier_id)?.nom || 'Poulets de chair',
        charges_totales: ch,
        recettes_totales: rec,
        resultat_net: rec - ch,
        taux_marge_pct: rec > 0 ? Number((((rec - ch) / rec) * 100).toFixed(2)) : 0,
        volume_produit_label: `${b.effectif_initial} sujets initiaux`,
        cout_revient_unitaire_label: `${cuSujet.toLocaleString('fr-FR')} FCFA/sujet`,
        indicateur_metier_label: dernierPoidsG > 0 ? `Poids moyen ${dernierPoidsG} g` : `Objectif ${b.objectif_duree_jours} j`,
      })
    }
  }

  for (const cy of input.cyclesPiscicoles) {
    if (expFilter && cy.exploitation_id !== expFilter) continue
    const refId = cy.lot_id || cy.id
    handledLotIds.add(refId)
    const ch = Math.round(lotChargesAcc.get(refId) || 0)
    const rec = Math.round(lotRecettesAcc.get(refId) || 0)
    const peches = input.pechesPiscicoles.filter((p) => p.cycle_id === cy.id)
    const vendableKg = peches.reduce((s, p) => s + num(p.poids_vendable_kg), 0)
    const cuKg = vendableKg > 0 ? Math.round(ch / vendableKg) : 0
    lotLines.push({
      id: cy.id,
      code_ou_ref: cy.code_cycle,
      libelle: `${cy.espece} (${cy.quantite_alevins} alevins)`,
      type_unite_metier: 'PISCICULTURE',
      exploitation_id: cy.exploitation_id,
      atelier_id: cy.atelier_id,
      atelier_nom: atlMap.get(cy.atelier_id)?.nom || 'Pisciculture',
      charges_totales: ch,
      recettes_totales: rec,
      resultat_net: rec - ch,
      taux_marge_pct: rec > 0 ? Number((((rec - ch) / rec) * 100).toFixed(2)) : 0,
      volume_produit_label: `${vendableKg.toLocaleString('fr-FR')} kg pêchés vendables`,
      cout_revient_unitaire_label: cuKg > 0 ? `${cuKg.toLocaleString('fr-FR')} FCFA/kg` : '—',
      indicateur_metier_label: `Poids moyen ${cy.poids_moyen_actuel_g} g · Mort. ${cy.mortalites_cumulees}`,
    })
  }

  for (const l of input.lots) {
    if (expFilter && l.exploitation_id !== expFilter) continue
    if (handledLotIds.has(l.id)) continue
    const ch = Math.round(lotChargesAcc.get(l.id) || 0)
    const rec = Math.round(lotRecettesAcc.get(l.id) || 0)
    if (ch === 0 && rec === 0 && l.statut !== 'ACTIF' && l.statut !== 'EN_PRODUCTION') continue
    lotLines.push({
      id: l.id,
      code_ou_ref: l.code_lot,
      libelle: `${l.libelle} (${l.espece_ou_culture})`,
      type_unite_metier: 'ELEVAGE_LOT',
      exploitation_id: l.exploitation_id,
      atelier_id: l.atelier_id,
      atelier_nom: atlMap.get(l.atelier_id)?.nom || 'Atelier',
      charges_totales: ch,
      recettes_totales: rec,
      resultat_net: rec - ch,
      taux_marge_pct: rec > 0 ? Number((((rec - ch) / rec) * 100).toFixed(2)) : 0,
      volume_produit_label: `${l.quantite_initiale} ${l.unite}`,
      cout_revient_unitaire_label: l.quantite_initiale > 0 ? `${Math.round(ch / l.quantite_initiale).toLocaleString('fr-FR')} FCFA/${l.unite}` : '—',
      indicateur_metier_label: l.statut,
    })
  }

  // 10. Totaux consolidés & valorisation indicative du stock restant (hors résultat réalisé)
  const totalRecettes = rawAtelierLines.reduce((s, a) => s + a.recettes_totales, 0)
  const totalChargesDirectes = rawAtelierLines.reduce((s, a) => s + a.charges_directes_total, 0)
  const totalChargesCommunes = Array.from(fraisCommunsParExp.values()).reduce((s, v) => s + Math.round(v), 0)
  const totalChargesNettes = totalChargesDirectes + totalChargesCommunes
  const resultatNetConsolide = totalRecettes - totalChargesNettes
  const tauxMargeConsolide = totalRecettes > 0 ? Number(((resultatNetConsolide / totalRecettes) * 100).toFixed(2)) : 0

  const commRestants = input.commercialisables.filter((c) => !expFilter || c.exploitation_id === expFilter)
  const valCommVente = Math.round(
    commRestants.reduce((s, c) => s + computeCommercialisableAvailable(c) * num(c.prix_unitaire_conseille), 0)
  )
  const valCommCout = Math.round(
    commRestants.reduce((s, c) => s + computeCommercialisableAvailable(c) * num(c.cout_revient_unitaire), 0)
  )
  const valProdCout = Math.round(
    input.productions
      .filter((p) => !expFilter || p.exploitation_id === expFilter)
      .reduce((s, p) => {
        const rest = Math.max(0, num(p.quantite_commercialisable_triee) - num(p.quantite_deja_liberee) - num(p.quantite_transformee))
        return s + rest * num(p.cout_revient_unitaire)
      }, 0)
  )

  return {
    periode_debut: start || 'Début',
    periode_fin: end || new Date().toISOString().slice(0, 10),
    mode_repartition_communs: mode,
    total_recettes: totalRecettes,
    total_charges_directes: totalChargesDirectes,
    total_charges_communes: totalChargesCommunes,
    total_charges_nettes: totalChargesNettes,
    resultat_net_consolide: resultatNetConsolide,
    taux_marge_consolide_pct: tauxMargeConsolide,
    valeur_stock_commercialisable_invendu_vente: valCommVente,
    valeur_stock_commercialisable_invendu_cout: valCommCout,
    valeur_stock_production_restant_cout: valProdCout,
    nb_ecritures_exclues_antidoublon: exclues.length,
    montant_exclu_antidoublon: Math.round(exclues.reduce((s, i) => s + num(i.montant), 0)),
    exploitations: exploitationLines,
    ateliers: rawAtelierLines.sort((a, b) => b.resultat_net - a.resultat_net),
    lots: lotLines.sort((a, b) => b.resultat_net - a.resultat_net),
    frais_communs_details: fraisCommunsDetails,
    ecritures_exclues_details: exclues,
  }
}

// ─── PERSISTANCE DES CLÔTURES DE RENTABILITÉ ─────────────────────────────────

function isMissingErr(err: any): boolean {
  const m = String(err?.message || '').toLowerCase()
  const c = String(err?.code || '')
  return c === '42P01' || c === 'PGRST205' || m.includes('does not exist') || m.includes('schema cache')
}

export async function fetchCloturesRentabilite(companyId: string): Promise<AgroRentabiliteCloture[]> {
  if (!companyId) return []
  const key = `gestio229_agro_rentabilite_clotures_${companyId}`
  try {
    const { data, error } = await supabase
      .from('agro_rentabilite_clotures')
      .select('*')
      .eq('company_id', companyId)
      .eq('sector_slug', AGRO_SECTOR_SLUG)
      .order('created_at', { ascending: false })
    if (error) {
      const raw = localStorage.getItem(key)
      return raw ? JSON.parse(raw) : []
    }
    const rows = (data || []) as AgroRentabiliteCloture[]
    try { localStorage.setItem(key, JSON.stringify(rows)) } catch {}
    return rows
  } catch {
    try {
      const raw = localStorage.getItem(key)
      return raw ? JSON.parse(raw) : []
    } catch {
      return []
    }
  }
}

export async function saveSnapshotClotureRentabilite(
  companyId: string,
  report: AgroRentabiliteReport,
  params: { exploitation_id?: string | null; exploitation_nom?: string; notes?: string },
  actor: AgroCoreActor
): Promise<AgroRentabiliteCloture> {
  const row: AgroRentabiliteCloture = {
    id:
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `${Date.now()}`,
    company_id: companyId,
    sector_slug: AGRO_SECTOR_SLUG,
    reference: generateAgroRef('CLOT-RNT'),
    exploitation_id: params.exploitation_id || null,
    exploitation_nom: params.exploitation_nom || 'Toutes exploitations',
    periode_debut: report.periode_debut === 'Début' ? '2020-01-01' : report.periode_debut,
    periode_fin: report.periode_fin,
    mode_repartition_communs: report.mode_repartition_communs,
    total_recettes: report.total_recettes,
    total_charges_directes: report.total_charges_directes,
    total_charges_communes: report.total_charges_communes,
    total_charges_nettes: report.total_charges_nettes,
    resultat_net_consolide: report.resultat_net_consolide,
    taux_marge_pct: report.taux_marge_consolide_pct,
    valeur_stock_restant_indicative: report.valeur_stock_commercialisable_invendu_vente + report.valeur_stock_production_restant_cout,
    nb_ecritures_exclues_antidoublon: report.nb_ecritures_exclues_antidoublon,
    details_ateliers_json: report.ateliers,
    details_lots_json: report.lots,
    notes: params.notes || '',
    cloture_par_nom: actor.userName,
    created_by: actor.userId || null,
    created_at: new Date().toISOString(),
  }

  const key = `gestio229_agro_rentabilite_clotures_${companyId}`
  try {
    const { data, error } = await supabase.from('agro_rentabilite_clotures').insert(row).select().single()
    if (error) {
      if (isMissingErr(error)) {
        const cur = JSON.parse(localStorage.getItem(key) || '[]')
        localStorage.setItem(key, JSON.stringify([row, ...cur]))
        return row
      }
      throw new Error(error.message)
    }
    return data as AgroRentabiliteCloture
  } catch (err: any) {
    if (isMissingErr(err)) {
      const cur = JSON.parse(localStorage.getItem(key) || '[]')
      localStorage.setItem(key, JSON.stringify([row, ...cur]))
      return row
    }
    throw err
  }
}
