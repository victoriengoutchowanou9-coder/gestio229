// =============================================================================
// GESTIO 229 SaaS — Agro-Business & Élevage : Étape 7
// Centre d'Alertes Décisionnel Unifié, KPIs Tableau de Bord & Exports PDF / Excel
// =============================================================================
// Aucune prescription agronomique ni diagnostic vétérinaire automatisé :
// les alertes demandent exclusivement une vérification humaine / professionnelle.
// =============================================================================

import jsPDF from 'jspdf'
import autoTable from 'jspdf-autotable'
import { AgroAtelier, AgroExploitation, AgroLot, AgroTache } from './agroCoreService'
import {
  AgroIntrantLot,
  AgroStockCommercialisable,
  AgroStockProduction,
  computeAgroStocksAlerts,
  computeCommercialisableAvailable,
} from './agroStocksService'
import {
  AgroCampagneCulture,
  AgroInterventionCulturale,
  AgroPiscicultureCycle,
  AgroPiscicultureEau,
  computePhytoSafetyAlerts,
} from './agroCulturesPiscicultureService'
import {
  AgroAvicultureBande,
  AgroAvicultureSuiviQuotidien,
  AgroSanitaireEvenement,
} from './agroElevageService'
import { AgroMateriel, AgroPointageMainOeuvre } from './agroOperationsFinancesService'
import { AgroRentabiliteReport } from './agroRentabiliteService'

export type AgroAlertSeverity = 'CRITIQUE' | 'ATTENTION' | 'INFO'
export type AgroAlertCategory = 'TACHES' | 'STOCKS' | 'SANITAIRE' | 'ELEVAGE_EAU' | 'MATERIEL' | 'CULTURES'

export interface AgroUnifiedAlert {
  id: string
  severity: AgroAlertSeverity
  category: AgroAlertCategory
  title: string
  detail: string
  dateRef: string
  targetRoute: string
  requiresHumanCheck: boolean
}

export interface AgroAlertsInput {
  taches: AgroTache[]
  intrants: AgroIntrantLot[]
  commercialisables: AgroStockCommercialisable[]
  interventions: AgroInterventionCulturale[]
  sanitaires: AgroSanitaireEvenement[]
  suivisAvicoles: AgroAvicultureSuiviQuotidien[]
  bandes: AgroAvicultureBande[]
  mesuresEau: AgroPiscicultureEau[]
  cyclesPisc: AgroPiscicultureCycle[]
  materiels: AgroMateriel[]
  exploitationId?: string | null
  refDate?: string
}

const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0)

/**
 * Agrège toutes les alertes opérationnelles, sanitaires et de stocks sans poser de diagnostic médical/agronomique.
 */
export function computeAgroUnifiedAlerts(input: AgroAlertsInput): AgroUnifiedAlert[] {
  const today = input.refDate || new Date().toISOString().slice(0, 10)
  const expFilter = input.exploitationId || null
  const alerts: AgroUnifiedAlert[] = []

  // 1. Tâches en retard ou imminentes (<= 48h)
  const plus2Days = new Date(today)
  plus2Days.setDate(plus2Days.getDate() + 2)
  const plus2Iso = plus2Days.toISOString().slice(0, 10)

  for (const t of input.taches) {
    if (expFilter && t.exploitation_id && t.exploitation_id !== expFilter) continue
    if (t.statut === 'TERMINEE' || t.statut === 'ANNULEE') continue
    if (t.date_echeance && t.date_echeance < today) {
      alerts.push({
        id: `tache-retard-${t.id}`,
        severity: 'CRITIQUE',
        category: 'TACHES',
        title: `Tâche en retard : ${t.titre}`,
        detail: `Échéance dépassée (${t.date_echeance}) — Assignée à ${t.assigne_a_nom || 'Non assigné'}.`,
        dateRef: t.date_echeance || today,
        targetRoute: 'calendrier-taches',
        requiresHumanCheck: true,
      })
    } else if (t.date_echeance && t.date_echeance <= plus2Iso) {
      alerts.push({
        id: `tache-imminente-${t.id}`,
        severity: 'ATTENTION',
        category: 'TACHES',
        title: `Tâche proche (${t.date_echeance}) : ${t.titre}`,
        detail: `Intervention programmée pour ${t.assigne_a_nom || 'l’équipe'}.`,
        dateRef: t.date_echeance,
        targetRoute: 'calendrier-taches',
        requiresHumanCheck: false,
      })
    }
  }

  // 2. Stocks critiques, péremptions et blocages commerciaux
  const filteredIntrants = input.intrants.filter((i) => !expFilter || i.exploitation_id === expFilter)
  const filteredComm = input.commercialisables.filter((c) => !expFilter || c.exploitation_id === expFilter)
  const stockAlerts = computeAgroStocksAlerts(filteredIntrants, filteredComm)

  for (const lot of stockAlerts.intrantsCritiques) {
    alerts.push({
      id: `stock-crit-${lot.id}`,
      severity: lot.quantite_disponible <= 0 ? 'CRITIQUE' : 'ATTENTION',
      category: 'STOCKS',
      title: `Stock intrant ${lot.quantite_disponible <= 0 ? 'épuisé' : 'critique'} : ${lot.designation}`,
      detail: `Disponible : ${lot.quantite_disponible} ${lot.unite} (seuil : ${lot.seuil_alerte} ${lot.unite}).`,
      dateRef: today,
      targetRoute: 'stocks',
      requiresHumanCheck: true,
    })
  }
  for (const lot of stockAlerts.intrantsPeremptionProche) {
    alerts.push({
      id: `stock-exp-${lot.id}`,
      severity: lot.date_peremption && lot.date_peremption < today ? 'CRITIQUE' : 'ATTENTION',
      category: 'STOCKS',
      title: `Péremption intrant : ${lot.designation}`,
      detail: `Lot ${lot.numero_lot} — Date limite : ${lot.date_peremption}. Vérifier avant utilisation.`,
      dateRef: lot.date_peremption || today,
      targetRoute: 'stocks',
      requiresHumanCheck: true,
    })
  }
  for (const c of stockAlerts.lotsBloquesSanitaire) {
    alerts.push({
      id: `comm-san-${c.id}`,
      severity: 'ATTENTION',
      category: 'SANITAIRE',
      title: `Lot bloqué pour délai d’attente : ${c.designation}`,
      detail: `Vente bloquée jusqu’au ${c.delai_attente_jusqu_au}. Vérification sanitaire humaine requise.`,
      dateRef: c.delai_attente_jusqu_au || today,
      targetRoute: 'stocks',
      requiresHumanCheck: true,
    })
  }

  // 3. Délais de sécurité phytosanitaires actifs
  const filteredInterv = input.interventions.filter((i) => !expFilter || i.exploitation_id === expFilter)
  for (const phy of computePhytoSafetyAlerts(filteredInterv, today)) {
    alerts.push({
      id: `phyto-${phy.id}`,
      severity: 'ATTENTION',
      category: 'CULTURES',
      title: `Délai de sécurité phyto actif : ${phy.intrant_nom || 'Traitement'}`,
      detail: `Appliqué le ${phy.date_intervention} (${phy.delai_securite_jours} j de délai avant récolte). Vérifier avant cueillette.`,
      dateRef: phy.date_intervention,
      targetRoute: 'agriculture',
      requiresHumanCheck: true,
    })
  }

  // 4. Délais d'attente vétérinaires actifs
  for (const s of input.sanitaires) {
    if (expFilter && s.exploitation_id !== expFilter) continue
    if (s.statut === 'ANNULE') continue
    if (s.fin_delai_attente && s.fin_delai_attente >= today) {
      alerts.push({
        id: `san-delai-${s.id}`,
        severity: 'CRITIQUE',
        category: 'SANITAIRE',
        title: `Délai d’attente sanitaire actif : ${s.cible_label}`,
        detail: `${s.produit_utilise || s.type_evenement} jusqu’au ${s.fin_delai_attente}. Ne pas commercialiser sans contrôle humain.`,
        dateRef: s.fin_delai_attente,
        targetRoute: 'elevages',
        requiresHumanCheck: true,
      })
    }
  }

  // 5. Variations inhabituelles avicoles (vérification humaine sans diagnostic)
  const bandeMap = new Map(input.bandes.map((b) => [b.id, b]))
  for (const sv of input.suivisAvicoles) {
    const bande = bandeMap.get(sv.bande_id)
    if (expFilter && bande && bande.exploitation_id !== expFilter) continue
    if (!sv.alerte_variation) continue
    alerts.push({
      id: `avi-var-${sv.id}`,
      severity: 'CRITIQUE',
      category: 'ELEVAGE_EAU',
      title: `Variation inhabituelle signalée — Bande ${bande?.code_bande || sv.bande_id}`,
      detail: `${sv.date_suivi} : ${sv.observations || 'Variation mortalité/consommation/température'}. Vérification humaine et avis vétérinaire si nécessaire.`,
      dateRef: sv.date_suivi,
      targetRoute: 'aviculture',
      requiresHumanCheck: true,
    })
  }

  // 6. Paramètres d'eau piscicole hors seuil (vérification humaine)
  const cycleMap = new Map(input.cyclesPisc.map((c) => [c.id, c]))
  for (const eau of input.mesuresEau) {
    const cy = cycleMap.get(eau.cycle_id)
    if (expFilter && cy && cy.exploitation_id !== expFilter) continue
    if (!eau.alerte_hors_seuil) continue
    alerts.push({
      id: `eau-seuil-${eau.id}`,
      severity: 'CRITIQUE',
      category: 'ELEVAGE_EAU',
      title: `Qualité d’eau hors seuil — Cycle ${cy?.code_cycle || eau.cycle_id}`,
      detail: `${eau.date_mesure} : ${eau.action_corrective || 'Température / pH / Oxygène hors seuil'}. Vérification physique du bassin requise.`,
      dateRef: eau.date_mesure,
      targetRoute: 'pisciculture',
      requiresHumanCheck: true,
    })
  }

  // 7. Matériel en panne / maintenance échue
  for (const mat of input.materiels) {
    if (expFilter && mat.exploitation_id !== expFilter) continue
    if (mat.etat === 'EN_PANNE' || mat.etat === 'A_REPARER') {
      alerts.push({
        id: `mat-panne-${mat.id}`,
        severity: mat.etat === 'EN_PANNE' ? 'CRITIQUE' : 'ATTENTION',
        category: 'MATERIEL',
        title: `Matériel ${mat.etat === 'EN_PANNE' ? 'en panne' : 'à réparer'} : ${mat.nom}`,
        detail: `Code ${mat.code} (${mat.categorie}) — Intervention technique requise.`,
        dateRef: today,
        targetRoute: 'operations',
        requiresHumanCheck: true,
      })
    } else if (mat.prochaine_maintenance_date && mat.prochaine_maintenance_date <= today) {
      alerts.push({
        id: `mat-maint-${mat.id}`,
        severity: 'ATTENTION',
        category: 'MATERIEL',
        title: `Maintenance échue : ${mat.nom}`,
        detail: `Date prévue dépassée (${mat.prochaine_maintenance_date}).`,
        dateRef: mat.prochaine_maintenance_date,
        targetRoute: 'operations',
        requiresHumanCheck: false,
      })
    }
  }

  const order: Record<AgroAlertSeverity, number> = { CRITIQUE: 0, ATTENTION: 1, INFO: 2 }
  return alerts.sort((a, b) => order[a.severity] - order[b.severity] || b.dateRef.localeCompare(a.dateRef))
}

export function computeAgroExecutiveSummary(params: {
  exploitations: AgroExploitation[]
  ateliers: AgroAtelier[]
  lots: AgroLot[]
  campagnes: AgroCampagneCulture[]
  bandes: AgroAvicultureBande[]
  cyclesPisc: AgroPiscicultureCycle[]
  commercialisables: AgroStockCommercialisable[]
  productions: AgroStockProduction[]
  pointagesMO: AgroPointageMainOeuvre[]
  exploitationId?: string | null
}) {
  const expFilter = params.exploitationId || null
  const exps = params.exploitations.filter((e) => !expFilter || e.id === expFilter)
  const atls = params.ateliers.filter((a) => (!expFilter || a.exploitation_id === expFilter) && a.is_active)
  const campagnesActives = params.campagnes.filter((c) => (!expFilter || c.exploitation_id === expFilter) && c.statut === 'EN_COURS')
  const surfaceActiveHa = Number(campagnesActives.reduce((s, c) => s + num(c.superficie_ha), 0).toFixed(2))
  const bandesActives = params.bandes.filter((b) => (!expFilter || b.exploitation_id === expFilter) && ['ACTIVE', 'EN_PONTE', 'PRETE_VENTE'].includes(b.statut))
  const cyclesActifs = params.cyclesPisc.filter((c) => (!expFilter || c.exploitation_id === expFilter) && ['ACTIF', 'EN_PECHE'].includes(c.statut))

  const lotsVivantsActifs = params.lots.filter(
    (l) => (!expFilter || l.exploitation_id === expFilter) && (l.statut === 'ACTIF' || l.statut === 'EN_PRODUCTION')
  )
  const cheptelVivantEstime = lotsVivantsActifs.reduce((s, l) => s + num(l.quantite_actuelle), 0)

  const stockProductionRestant = params.productions
    .filter((p) => !expFilter || p.exploitation_id === expFilter)
    .reduce(
      (s, p) => s + Math.max(0, num(p.quantite_commercialisable_triee) - num(p.quantite_deja_liberee) - num(p.quantite_transformee)),
      0
    )

  const stockCommercialisableDispo = params.commercialisables
    .filter((c) => !expFilter || c.exploitation_id === expFilter)
    .reduce((s, c) => s + computeCommercialisableAvailable(c), 0)

  const moAPayer = params.pointagesMO
    .filter((p) => (!expFilter || p.exploitation_id === expFilter) && p.statut_paiement === 'A_PAYER')
    .reduce((s, p) => s + num(p.montant_calcule), 0)

  return {
    nbExploitations: exps.length,
    nbAteliersActifs: atls.length,
    nbCampagnesActives: campagnesActives.length,
    surfaceActiveHa,
    nbBandesActives: bandesActives.length,
    nbCyclesPiscActifs: cyclesActifs.length,
    cheptelVivantEstime,
    stockProductionRestant,
    stockCommercialisableDispo,
    moAPayer,
  }
}

// ─── EXPORTS PDF & EXCEL / CSV MULTI-ATELIERS ────────────────────────────────

const fmtNum = (n: number) => Math.round(Number(n) || 0).toLocaleString('fr-FR')

export function exportAgroRentabilitePdf(
  report: AgroRentabiliteReport,
  alerts: AgroUnifiedAlert[],
  meta: { companyName?: string; exploitationNom?: string }
): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' })
  const title = `GESTIO 229 — Rapport Consolidé Agro-Business & Élevage`
  const sub = `${meta.companyName || 'Exploitation'} · Périmètre : ${meta.exploitationNom || 'Toutes exploitations'} · Période : ${report.periode_debut} au ${report.periode_fin}`

  doc.setFontSize(14)
  doc.text(title, 14, 15)
  doc.setFontSize(9)
  doc.text(sub, 14, 21)
  doc.text(
    `CA Réalisé : ${fmtNum(report.total_recettes)} FCFA | Charges Nettes : ${fmtNum(report.total_charges_nettes)} FCFA | Résultat Net Consolidé : ${fmtNum(report.resultat_net_consolide)} FCFA (${report.taux_marge_consolide_pct}%)`,
    14,
    27
  )
  doc.text(
    `Stock invendu indicatif (hors résultat réalisé) : ${fmtNum(report.valeur_stock_commercialisable_invendu_vente)} FCFA | Écritures anti-doublon exclues : ${report.nb_ecritures_exclues_antidoublon}`,
    14,
    32
  )

  autoTable(doc, {
    startY: 37,
    head: [['Atelier', 'Exploitation', 'Cheptel/Sem.', 'Aliments/Int.', 'Main-d’œuvre', 'Santé', 'Matériel/Div.', 'Frais Comm.', 'Total Charges', 'Recettes', 'Résultat Net']],
    body: report.ateliers.map((a) => [
      a.atelier_nom,
      a.exploitation_nom,
      fmtNum(a.charges_cheptel_semences),
      fmtNum(a.charges_aliments_intrants),
      fmtNum(a.charges_main_oeuvre),
      fmtNum(a.charges_sante),
      fmtNum(a.charges_materiel_transfo_divers),
      fmtNum(a.quote_part_frais_communs),
      fmtNum(a.charges_totales),
      fmtNum(a.recettes_totales),
      `${fmtNum(a.resultat_net)} (${a.taux_marge_pct}%)`,
    ]),
    styles: { fontSize: 7.5 },
    headStyles: { fillColor: [5, 150, 105] },
  })

  if (report.lots.length > 0) {
    const afterAteliersY = ((doc as any).lastAutoTable?.finalY || 90) + 8
    autoTable(doc, {
      startY: afterAteliersY,
      head: [['Code', 'Bande / Lot / Campagne', 'Atelier', 'Volume produit', 'Coût unitaire', 'Charges', 'Recettes', 'Résultat Net']],
      body: report.lots.map((l) => [
        l.code_ou_ref,
        l.libelle,
        l.atelier_nom,
        l.volume_produit_label,
        l.cout_revient_unitaire_label,
        fmtNum(l.charges_totales),
        fmtNum(l.recettes_totales),
        fmtNum(l.resultat_net),
      ]),
      styles: { fontSize: 7.5 },
      headStyles: { fillColor: [30, 64, 175] },
    })
  }

  if (alerts.length > 0) {
    const afterLotsY = ((doc as any).lastAutoTable?.finalY || 130) + 8
    autoTable(doc, {
      startY: afterLotsY,
      head: [['Gravité', 'Catégorie', 'Alerte (vérification humaine requise)', 'Détail']],
      body: alerts.slice(0, 15).map((al) => [al.severity, al.category, al.title, al.detail]),
      styles: { fontSize: 7 },
      headStyles: { fillColor: [180, 83, 9] },
    })
  }

  const fileDate = new Date().toISOString().slice(0, 10)
  doc.save(`GESTIO229_Agro_Rapport_${fileDate}.pdf`)
}

function escapeCsvCell(v: unknown): string {
  const s = String(v ?? '').replace(/"/g, '""')
  return `"${s}"`
}

export function buildAgroRentabiliteCsvContent(
  report: AgroRentabiliteReport,
  meta: { companyName?: string; exploitationNom?: string }
): string {
  const lines: string[] = []
  const pushRow = (cols: unknown[]) => lines.push(cols.map(escapeCsvCell).join(';'))

  pushRow(['GESTIO 229 — EXPORT RENTABILITE AGRO-BUSINESS'])
  pushRow(['Entreprise', meta.companyName || 'Exploitation', 'Périmètre', meta.exploitationNom || 'Toutes exploitations'])
  pushRow(['Période', `${report.periode_debut} au ${report.periode_fin}`, 'Mode frais communs', report.mode_repartition_communs])
  pushRow(['Recettes Totales (FCFA)', report.total_recettes, 'Charges Nettes (FCFA)', report.total_charges_nettes, 'Résultat Net Consolidé (FCFA)', report.resultat_net_consolide, 'Marge %', report.taux_marge_consolide_pct])
  pushRow(['Stock invendu indicatif (hors résultat)', report.valeur_stock_commercialisable_invendu_vente, 'Écritures anti-doublon exclues', report.nb_ecritures_exclues_antidoublon])
  lines.push('')

  pushRow(['SECTION 1 : RENTABILITE PAR ATELIER'])
  pushRow(['Atelier', 'Type', 'Exploitation', 'Cheptel/Semences', 'Aliments/Intrants', 'Main-d’œuvre', 'Santé', 'Matériel/Transfo/Divers', 'Quote-part Frais Communs', 'Total Charges', 'Recettes', 'Résultat Net', 'Marge %', 'ROI %'])
  for (const a of report.ateliers) {
    pushRow([
      a.atelier_nom, a.type_atelier, a.exploitation_nom,
      a.charges_cheptel_semences, a.charges_aliments_intrants, a.charges_main_oeuvre,
      a.charges_sante, a.charges_materiel_transfo_divers, a.quote_part_frais_communs,
      a.charges_totales, a.recettes_totales, a.resultat_net, a.taux_marge_pct, a.roi_pct,
    ])
  }
  lines.push('')

  pushRow(['SECTION 2 : DETAIL PAR LOT / BANDE / CAMPAGNE / CYCLE'])
  pushRow(['Code', 'Libellé', 'Filière', 'Atelier', 'Volume', 'Coût Unitaire', 'Indicateur', 'Charges', 'Recettes', 'Résultat Net'])
  for (const l of report.lots) {
    pushRow([
      l.code_ou_ref, l.libelle, l.type_unite_metier, l.atelier_nom,
      l.volume_produit_label, l.cout_revient_unitaire_label, l.indicateur_metier_label,
      l.charges_totales, l.recettes_totales, l.resultat_net,
    ])
  }

  return '\uFEFF' + lines.join('\r\n')
}

export function downloadCsvExcelFile(csvContent: string, filename: string): void {
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}

export function exportAgroRentabiliteExcelCsv(
  report: AgroRentabiliteReport,
  meta: { companyName?: string; exploitationNom?: string }
): void {
  const csv = buildAgroRentabiliteCsvContent(report, meta)
  const fileDate = new Date().toISOString().slice(0, 10)
  downloadCsvExcelFile(csv, `GESTIO229_Agro_Rentabilite_${fileDate}.csv`)
}
