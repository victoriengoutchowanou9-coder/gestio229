// =============================================================================
// GESTIO 229 SaaS - Module Registry
// Registre central des modules et moteur de chargement dynamique
// =============================================================================

export interface SectorModuleConfig {
  id: string
  label: string
  icon: string
  path: string           // chemin relatif de navigation (ex: 'ventes', 'stock')
  isCommon: boolean      // true = disponible pour tous les secteurs
  defaultEnabled?: boolean
  sectorSlugs?: string[] // si !isCommon : liste des secteurs qui ont ce module
  group?: string         // groupe dans la nav : 'commercial' | 'gestion' | 'finance' | 'admin'
}

export interface NavItem {
  id: string
  label: string
  icon: string
  href: string
  badge?: string | number
  group?: string
  subItems?: NavItem[]
}

// =============================================================================
// REGISTRE CENTRAL DES MODULES
// =============================================================================

export const MODULE_REGISTRY: Record<string, SectorModuleConfig> = {

  // ══════════════════════════════════════════════════════════════════════
  // MODULES COMMUNS (activables dans tout secteur)
  // ══════════════════════════════════════════════════════════════════════

  'dashboard': {
    id: 'dashboard',
    label: 'Tableau de bord',
    icon: 'LayoutDashboard',
    path: 'tableau-bord',
    isCommon: true,
    defaultEnabled: true,
    group: 'apercu',
  },

  'ventes': {
    id: 'ventes',
    label: 'Vente & POS',
    icon: 'ShoppingCart',
    path: 'vente-pos',
    isCommon: true,
    defaultEnabled: true,
    group: 'commercial',
  },

  'vendeur': {
    id: 'vendeur',
    label: 'Module Vendeur (Prise de commande)',
    icon: 'ClipboardList',
    path: 'vendeur',
    isCommon: true,
    defaultEnabled: false,
    group: 'commercial',
  },

  'stock': {
    id: 'stock',
    label: 'Stocks',
    icon: 'Package',
    path: 'stocks',
    isCommon: true,
    defaultEnabled: true,
    group: 'commercial',
  },

  'caisse': {
    id: 'caisse',
    label: 'Caisse',
    icon: 'Wallet',
    path: 'caisse',
    isCommon: true,
    defaultEnabled: true,
    group: 'commercial',
  },

  'finances': {
    id: 'finances',
    label: 'Trésorerie',
    icon: 'Landmark',
    path: 'tresorerie',
    isCommon: true,
    defaultEnabled: true,
    group: 'finance',
  },

  'clients': {
    id: 'clients',
    label: 'Clients & Créances',
    icon: 'Users',
    path: 'clients',
    isCommon: true,
    defaultEnabled: true,
    group: 'finance',
  },

  'fournisseurs': {
    id: 'fournisseurs',
    label: 'Fournisseurs & Achats',
    icon: 'Truck',
    path: 'fournisseurs',
    isCommon: true,
    defaultEnabled: true,
    group: 'gestion',
  },

  'rh': {
    id: 'rh',
    label: 'RH & Personnel',
    icon: 'UserCheck',
    path: 'rh',
    isCommon: true,
    defaultEnabled: false,
    group: 'admin',
  },

  'depenses': {
    id: 'depenses',
    label: 'Dépenses',
    icon: 'Receipt',
    path: 'depenses',
    isCommon: true,
    defaultEnabled: true,
    group: 'finance',
  },

  'rapports': {
    id: 'rapports',
    label: 'Rapports & Analyses',
    icon: 'BarChart3',
    path: 'rapports',
    isCommon: true,
    defaultEnabled: true,
    group: 'admin',
  },

  'audit': {
    id: 'audit',
    label: "Journal d'Audit",
    icon: 'ClipboardList',
    path: 'audit',
    isCommon: true,
    defaultEnabled: true,
    group: 'admin',
  },

  'equipe': {
    id: 'equipe',
    label: 'Équipe & Accès',
    icon: 'Shield',
    path: 'utilisateurs',
    isCommon: true,
    defaultEnabled: true,
    group: 'admin',
  },

  'utilisateurs': {
    id: 'utilisateurs',
    label: 'Gestion Utilisateurs',
    icon: 'Users',
    path: 'utilisateurs',
    isCommon: true,
    defaultEnabled: true,
    group: 'admin',
  },

  'syscohada': {
    id: 'syscohada',
    label: 'Comptabilité SYSCOHADA',
    icon: 'BookOpen',
    path: 'syscohada',
    isCommon: true,
    defaultEnabled: true,
    group: 'finance',
  },

  'configuration': {
    id: 'configuration',
    label: 'Configuration',
    icon: 'Settings',
    path: 'configuration',
    isCommon: true,
    defaultEnabled: true,
    group: 'admin',
  },

  'abonnement': {
    id: 'abonnement',
    label: 'Mon Abonnement',
    icon: 'CreditCard',
    path: 'abonnement',
    isCommon: true,
    defaultEnabled: true,
    group: 'admin',
  },

  // ══════════════════════════════════════════════════════════════════════
  // MODULES SPÉCIFIQUES — STATION-SERVICE
  // ══════════════════════════════════════════════════════════════════════

  'vente_distributeur': {
    id: 'vente_distributeur',
    label: 'Vente Distributeur (Carburants)',
    icon: 'Fuel',
    path: 'vente-distributeur',
    isCommon: false,
    sectorSlugs: ['station-service'],
    group: 'commercial',
  },

  'pompes_cuves': {
    id: 'pompes_cuves',
    label: 'Pompes & Cuves',
    icon: 'Fuel',
    path: 'pompes',
    isCommon: false,
    sectorSlugs: ['station-service'],
    group: 'gestion',
  },

  'postes_pompiste': {
    id: 'postes_pompiste',
    label: 'Postes Pompistes',
    icon: 'UserCog',
    path: 'postes',
    isCommon: false,
    sectorSlugs: ['station-service'],
    group: 'gestion',
  },

  'lubrifiants': {
    id: 'lubrifiants',
    label: 'Lubrifiants & Produits',
    icon: 'Droplets',
    path: 'lubrifiants',
    isCommon: false,
    sectorSlugs: ['station-service'],
    group: 'gestion',
  },

  // ══════════════════════════════════════════════════════════════════════
  // MODULES SPÉCIFIQUES — PHARMACIE
  // ══════════════════════════════════════════════════════════════════════

  'ordonnances': {
    id: 'ordonnances',
    label: 'Ordonnances',
    icon: 'FileText',
    path: 'ordonnances',
    isCommon: false,
    sectorSlugs: ['pharmacie'],
    group: 'commercial',
  },

  'lots_peremption': {
    id: 'lots_peremption',
    label: 'Lots & Péremption (FEFO)',
    icon: 'Layers',
    path: 'lots',
    isCommon: false,
    sectorSlugs: ['pharmacie'],
    group: 'gestion',
  },
  'catalogue_pharmacie': {
    id: 'catalogue_pharmacie',
    label: 'Catalogue & DCI',
    icon: 'Pill',
    path: 'catalogue',
    isCommon: false,
    sectorSlugs: ['pharmacie'],
    group: 'gestion',
  },
  'inventaires_pharmacie': {
    id: 'inventaires_pharmacie',
    label: 'Multi-Dépôts & Inventaires',
    icon: 'ClipboardList',
    path: 'inventaires',
    isCommon: false,
    sectorSlugs: ['pharmacie'],
    group: 'gestion',
  },
  'vigilance_pharmacie': {
    id: 'vigilance_pharmacie',
    label: 'Rappels & Pharmacovigilance',
    icon: 'ShieldAlert',
    path: 'vigilance',
    isCommon: false,
    sectorSlugs: ['pharmacie'],
    group: 'gestion',
  },

  // ══════════════════════════════════════════════════════════════════════
  // MODULES SPÉCIFIQUES — ÉCOLE
  // ══════════════════════════════════════════════════════════════════════

  'eleves': {
    id: 'eleves',
    label: 'Élèves & Inscriptions',
    icon: 'GraduationCap',
    path: 'eleves',
    isCommon: false,
    sectorSlugs: ['ecole'],
    group: 'gestion',
  },

  'pedagogie': {
    id: 'pedagogie',
    label: 'Pédagogie & Planning',
    icon: 'Calendar',
    path: 'pedagogie',
    isCommon: false,
    sectorSlugs: ['ecole'],
    group: 'gestion',
  },

  'notes_resultats': {
    id: 'notes_resultats',
    label: 'Notes & Bulletins',
    icon: 'BookOpen',
    path: 'notes',
    isCommon: false,
    sectorSlugs: ['ecole'],
    group: 'gestion',
  },

  'absences': {
    id: 'absences',
    label: 'Absences & Discipline',
    icon: 'CalendarX',
    path: 'absences',
    isCommon: false,
    sectorSlugs: ['ecole'],
    group: 'gestion',
  },

  'frais_scolaires': {
    id: 'frais_scolaires',
    label: 'Frais & Scolarité',
    icon: 'DollarSign',
    path: 'frais',
    isCommon: false,
    sectorSlugs: ['ecole'],
    group: 'finance',
  },

  'formations_pro': {
    id: 'formations_pro',
    label: 'Formations Pro & Certificats',
    icon: 'Award',
    path: 'formations-pro',
    isCommon: false,
    sectorSlugs: ['ecole'],
    group: 'gestion',
  },

  'bibliotheque': {
    id: 'bibliotheque',
    label: 'Bibliothèque & Supports',
    icon: 'Library',
    path: 'bibliotheque',
    isCommon: false,
    sectorSlugs: ['ecole'],
    group: 'gestion',
  },

  // ══════════════════════════════════════════════════════════════════════
  // MODULES SPÉCIFIQUES — GESTION LOCATIVE
  // ══════════════════════════════════════════════════════════════════════

  'biens_locations': {
    id: 'biens_locations',
    label: 'Biens & Logements',
    icon: 'Home',
    path: 'biens',
    isCommon: false,
    sectorSlugs: ['location', 'immobilier'],
    group: 'gestion',
  },

  'proprietaires_mandats': {
    id: 'proprietaires_mandats',
    label: 'Propriétaires & Mandats',
    icon: 'Users',
    path: 'proprietaires',
    isCommon: false,
    sectorSlugs: ['location', 'immobilier'],
    group: 'gestion',
  },

  'contrats_loyers': {
    id: 'contrats_loyers',
    label: 'Contrats & Loyers',
    icon: 'FileSignature',
    path: 'contrats',
    isCommon: false,
    sectorSlugs: ['location', 'immobilier'],
    group: 'commercial',
  },

  'etats_lieux': {
    id: 'etats_lieux',
    label: 'États des Lieux',
    icon: 'ClipboardList',
    path: 'etats-lieux',
    isCommon: false,
    sectorSlugs: ['location', 'immobilier'],
    group: 'gestion',
  },

  'cautions_depots': {
    id: 'cautions_depots',
    label: 'Cautions & Dépôts',
    icon: 'Shield',
    path: 'cautions',
    isCommon: false,
    sectorSlugs: ['location', 'immobilier'],
    group: 'finance',
  },

  'quittances': {
    id: 'quittances',
    label: 'Quittances',
    icon: 'FileCheck',
    path: 'quittances',
    isCommon: false,
    sectorSlugs: ['location', 'immobilier'],
    group: 'finance',
  },

  'maintenances_travaux': {
    id: 'maintenances_travaux',
    label: 'Maintenance & Travaux',
    icon: 'Wrench',
    path: 'maintenances',
    isCommon: false,
    sectorSlugs: ['location', 'immobilier'],
    group: 'gestion',
  },

  'alertes_immo': {
    id: 'alertes_immo',
    label: 'Alertes & Relances',
    icon: 'AlertTriangle',
    path: 'alertes',
    isCommon: false,
    sectorSlugs: ['location', 'immobilier'],
    group: 'apercu',
  },

  'modeles_documents': {
    id: 'modeles_documents',
    label: 'Modèles Documents',
    icon: 'FileText',
    path: 'modeles-documents',
    isCommon: false,
    sectorSlugs: ['location', 'immobilier'],
    group: 'admin',
  },

  // ══════════════════════════════════════════════════════════════════════
  // MODULES SPÉCIFIQUES — GARAGE
  // ══════════════════════════════════════════════════════════════════════

  'vehicules_reparations': {
    id: 'vehicules_reparations',
    label: 'Véhicules & Fiches',
    icon: 'Car',
    path: 'vehicules',
    isCommon: false,
    sectorSlugs: ['garage', 'pieces-detachees'],
    group: 'commercial',
  },

  'reception_diagnostic': {
    id: 'reception_diagnostic',
    label: 'Réception & Diagnostic',
    icon: 'ClipboardCheck',
    path: 'reception',
    isCommon: false,
    sectorSlugs: ['garage'],
    group: 'commercial',
  },

  'ordres_reparation': {
    id: 'ordres_reparation',
    label: 'Ordres de Réparation',
    icon: 'Wrench',
    path: 'reparations',
    isCommon: false,
    sectorSlugs: ['garage'],
    group: 'commercial',
  },

  'planning_atelier': {
    id: 'planning_atelier',
    label: 'Planning & Mécaniciens',
    icon: 'Calendar',
    path: 'planning-atelier',
    isCommon: false,
    sectorSlugs: ['garage'],
    group: 'commercial',
  },

  'assurances_sinistres': {
    id: 'assurances_sinistres',
    label: 'Assurances & Sinistres',
    icon: 'ShieldAlert',
    path: 'assurances-sinistres',
    isCommon: false,
    sectorSlugs: ['garage'],
    group: 'commercial',
  },

  // ── Modules Spécifiques BTP Multisite ──
  'btp_materiel': {
    id: 'btp_materiel',
    label: 'Parc Matériel & Engins',
    icon: 'Truck',
    path: 'parc-materiel',
    isCommon: false,
    sectorSlugs: ['garage'],
    group: 'commercial',
  },

  'btp_chantiers': {
    id: 'btp_chantiers',
    label: 'Chantiers & Affectations',
    icon: 'HardHat',
    path: 'chantiers-affectations',
    isCommon: false,
    sectorSlugs: ['garage'],
    group: 'commercial',
  },

  'btp_sites': {
    id: 'btp_sites',
    label: 'Organisation Multisite',
    icon: 'Building2',
    path: 'organisation-multisite',
    isCommon: false,
    sectorSlugs: ['garage'],
    group: 'commercial',
  },

  'btp_chauffeurs': {
    id: 'btp_chauffeurs',
    label: 'Chauffeurs & CACES',
    icon: 'UserCheck',
    path: 'chauffeurs-operateurs',
    isCommon: false,
    sectorSlugs: ['garage'],
    group: 'commercial',
  },

  'btp_maintenance': {
    id: 'btp_maintenance',
    label: 'Maintenance Préventive',
    icon: 'Wrench',
    path: 'maintenance-preventive',
    isCommon: false,
    sectorSlugs: ['garage'],
    group: 'gestion',
  },

  'btp_carburant': {
    id: 'btp_carburant',
    label: 'Cuves & Carburant',
    icon: 'Fuel',
    path: 'carburant-lubrifiants',
    isCommon: false,
    sectorSlugs: ['garage'],
    group: 'gestion',
  },

  'btp_couts': {
    id: 'btp_couts',
    label: 'Coûts de Revient & TCO',
    icon: 'DollarSign',
    path: 'couts-revient',
    isCommon: false,
    sectorSlugs: ['garage'],
    group: 'finance',
  },

  'btp_logistique': {
    id: 'btp_logistique',
    label: 'Gestion Logistique Parc',
    icon: 'Layers',
    path: 'logistique-parc',
    isCommon: false,
    sectorSlugs: ['garage'],
    group: 'apercu',
  },

  'btp_transferts': {
    id: 'btp_transferts',
    label: 'Mouvements & Transferts',
    icon: 'Repeat',
    path: 'transferts-intersites',
    isCommon: false,
    sectorSlugs: ['garage'],
    group: 'commercial',
  },

  'btp_mecaniciens': {
    id: 'btp_mecaniciens',
    label: 'Affectation des Mécaniciens',
    icon: 'Users',
    path: 'affectation-mecaniciens',
    isCommon: false,
    sectorSlugs: ['garage'],
    group: 'gestion',
  },

  // ══════════════════════════════════════════════════════════════════════
  // MODULES SPÉCIFIQUES — HÔTEL
  // ══════════════════════════════════════════════════════════════════════

  'reception_sejours': {
    id: 'reception_sejours',
    label: 'Réception & Séjours',
    icon: 'ConciergeBell',
    path: 'reception',
    isCommon: false,
    sectorSlugs: ['hotel'],
    group: 'commercial',
  },

  'chambres_reservations': {
    id: 'chambres_reservations',
    label: 'Chambres & Réservations',
    icon: 'BedDouble',
    path: 'chambres',
    isCommon: false,
    sectorSlugs: ['hotel'],
    group: 'commercial',
  },

  'services_consommations': {
    id: 'services_consommations',
    label: 'Services & Consommations',
    icon: 'Coffee',
    path: 'services-consommations',
    isCommon: false,
    sectorSlugs: ['hotel'],
    group: 'gestion',
  },

  'maintenance_hotel': {
    id: 'maintenance_hotel',
    label: 'Maintenance & Équipements',
    icon: 'Wrench',
    path: 'maintenance',
    isCommon: false,
    sectorSlugs: ['hotel'],
    group: 'gestion',
  },

  'housekeeping': {
    id: 'housekeeping',
    label: 'Housekeeping',
    icon: 'Sparkles',
    path: 'housekeeping',
    isCommon: false,
    sectorSlugs: ['hotel'],
    group: 'gestion',
  },

  // ══════════════════════════════════════════════════════════════════════
  // MODULES SPÉCIFIQUES — TRANSPORT & LOGISTIQUE
  // ══════════════════════════════════════════════════════════════════════

  'lignes_arrets': {
    id: 'lignes_arrets',
    label: 'Lignes & Arrêts',
    icon: 'Compass',
    path: 'lignes-arrets',
    isCommon: false,
    sectorSlugs: ['transport'],
    group: 'commercial',
  },

  'departs_rotations': {
    id: 'departs_rotations',
    label: 'Horaires & Départs',
    icon: 'Calendar',
    path: 'departs-rotations',
    isCommon: false,
    sectorSlugs: ['transport'],
    group: 'commercial',
  },

  'billetterie_bus': {
    id: 'billetterie_bus',
    label: 'Billetterie Bus',
    icon: 'Ticket',
    path: 'billetterie-bus',
    isCommon: false,
    sectorSlugs: ['transport'],
    group: 'commercial',
  },

  'controle_tickets': {
    id: 'controle_tickets',
    label: 'Contrôle des Billets',
    icon: 'ShieldCheck',
    path: 'controle-tickets',
    isCommon: false,
    sectorSlugs: ['transport'],
    group: 'commercial',
  },

  'flotte_bus': {
    id: 'flotte_bus',
    label: 'Parc de Bus',
    icon: 'Bus',
    path: 'flotte-bus',
    isCommon: false,
    sectorSlugs: ['transport'],
    group: 'commercial',
  },

  'chauffeurs_equipage': {
    id: 'chauffeurs_equipage',
    label: 'Chauffeurs & Équipages',
    icon: 'Users',
    path: 'chauffeurs-equipage',
    isCommon: false,
    sectorSlugs: ['transport'],
    group: 'commercial',
  },

  'colis_expeditions': {
    id: 'colis_expeditions',
    label: 'Colis & Expéditions',
    icon: 'Package',
    path: 'colis-expeditions',
    isCommon: false,
    sectorSlugs: ['transport'],
    group: 'gestion',
  },

  'chargement_colis': {
    id: 'chargement_colis',
    label: 'Chargement & Remise Colis',
    icon: 'PackageCheck',
    path: 'chargement-colis',
    isCommon: false,
    sectorSlugs: ['transport'],
    group: 'gestion',
  },

  'missions_transport': {
    id: 'missions_transport',
    label: 'Missions de Fret',
    icon: 'Truck',
    path: 'missions-transport',
    isCommon: false,
    sectorSlugs: ['transport'],
    group: 'gestion',
  },

  'carburant_maintenance': {
    id: 'carburant_maintenance',
    label: 'Carburant & Maintenance',
    icon: 'Fuel',
    path: 'carburant-maintenance',
    isCommon: false,
    sectorSlugs: ['transport'],
    group: 'gestion',
  },

  // ══════════════════════════════════════════════════════════════════════
  // MODULES SPÉCIFIQUES — MICROFINANCE / TONTINE
  // ══════════════════════════════════════════════════════════════════════

  'membres_epargne': {
    id: 'membres_epargne',
    label: 'Membres & Épargne',
    icon: 'PiggyBank',
    path: 'membres',
    isCommon: false,
    sectorSlugs: ['microfinance', 'tontine'],
    group: 'commercial',
  },

  'credits': {
    id: 'credits',
    label: 'Crédits & Remboursements',
    icon: 'CreditCard',
    path: 'credits',
    isCommon: false,
    sectorSlugs: ['microfinance'],
    group: 'finance',
  },

  'agents_collecteurs': {
    id: 'agents_collecteurs',
    label: 'Agents & Commissions',
    icon: 'UserCheck',
    path: 'agents',
    isCommon: false,
    sectorSlugs: ['microfinance', 'tontine'],
    group: 'admin',
  },

  'tontine_cycles': {
    id: 'tontine_cycles',
    label: 'Cycles Tontine',
    icon: 'RefreshCw',
    path: 'cycles',
    isCommon: false,
    sectorSlugs: ['tontine', 'microfinance'],
    group: 'gestion',
  },

  // ══════════════════════════════════════════════════════════════════════
  // MODULES SPÉCIFIQUES — IMPRESSION
  // ══════════════════════════════════════════════════════════════════════

  'devis_production': {
    id: 'devis_production',
    label: 'Devis & Production',
    icon: 'Printer',
    path: 'devis',
    isCommon: false,
    sectorSlugs: ['impression', 'imprimerie'],
    group: 'commercial',
  },

  'sous_traitance': {
    id: 'sous_traitance',
    label: 'Sous-traitance',
    icon: 'GitFork',
    path: 'sous-traitance',
    isCommon: false,
    sectorSlugs: ['impression', 'imprimerie'],
    group: 'gestion',
  },

  'matieres': {
    id: 'matieres',
    label: 'Matières Premières et Consommables',
    icon: 'Package',
    path: 'matieres',
    isCommon: false,
    sectorSlugs: ['impression', 'imprimerie'],
    group: 'gestion',
  },

  // ══════════════════════════════════════════════════════════════════════
  // ══════════════════════════════════════════════════════════════════════
  // MODULES SPÉCIFIQUES — POISSONNERIE & SURGELÉS
  // ══════════════════════════════════════════════════════════════════════

  'chambres_froides': {
    id: 'chambres_froides',
    label: 'Chambres Froides & T°',
    icon: 'Snowflake',
    path: 'chambres-froides',
    isCommon: false,
    sectorSlugs: ['poissonnerie'],
    group: 'gestion',
  },

  'pesee_cartons': {
    id: 'pesee_cartons',
    label: 'Pesée Kg & Cartons',
    icon: 'Scale',
    path: 'pesee',
    isCommon: false,
    sectorSlugs: ['poissonnerie'],
    group: 'commercial',
  },

  'avaries_peremption': {
    id: 'avaries_peremption',
    label: 'Avaries Frigorifiques',
    icon: 'AlertOctagon',
    path: 'avaries',
    isCommon: false,
    sectorSlugs: ['poissonnerie'],
    group: 'gestion',
  },

  // ══════════════════════════════════════════════════════════════════════
  // MODULES SPÉCIFIQUES — QUINCAILLERIE & MATÉRIAUX BTP
  // ══════════════════════════════════════════════════════════════════════

  'materiaux_btp': {
    id: 'materiaux_btp',
    label: 'Ciment & Fers à Béton',
    icon: 'Layers',
    path: 'materiaux',
    isCommon: false,
    sectorSlugs: ['quincaillerie'],
    group: 'commercial',
  },

  'conversions_unites': {
    id: 'conversions_unites',
    label: 'Unités & Tonnes',
    icon: 'Calculator',
    path: 'conversions',
    isCommon: false,
    sectorSlugs: ['quincaillerie'],
    group: 'gestion',
  },

  'suivi_chantiers': {
    id: 'suivi_chantiers',
    label: 'Chantiers & Camions',
    icon: 'Truck',
    path: 'chantiers',
    isCommon: false,
    sectorSlugs: ['quincaillerie'],
    group: 'commercial',
  },

  // ══════════════════════════════════════════════════════════════════════
  // MODULES SPÉCIFIQUES — ÉVÉNEMENTIEL
  // ══════════════════════════════════════════════════════════════════════

  'reservations_dates': {
    id: 'reservations_dates',
    label: 'Planning Dates & Salles',
    icon: 'Calendar',
    path: 'planning-evenements',
    isCommon: false,
    sectorSlugs: ['evenementiel'],
    group: 'commercial',
  },

  'location_materiel': {
    id: 'location_materiel',
    label: 'Bâches, Chaises & Sono',
    icon: 'Package',
    path: 'materiel',
    isCommon: false,
    sectorSlugs: ['evenementiel'],
    group: 'gestion',
  },

  'traiteur_prestations': {
    id: 'traiteur_prestations',
    label: 'Prestations Traiteur',
    icon: 'Utensils',
    path: 'traiteur',
    isCommon: false,
    sectorSlugs: ['evenementiel'],
    group: 'commercial',
  },

  // ══════════════════════════════════════════════════════════════════════
  // MODULES SPÉCIFIQUES — SUPERMARCHÉ
  // ══════════════════════════════════════════════════════════════════════

  'rayons_gondoles': {
    id: 'rayons_gondoles',
    label: 'Rayons & Gondoles',
    icon: 'Grid',
    path: 'rayons',
    isCommon: false,
    sectorSlugs: ['supermarche'],
    group: 'gestion',
  },

  'promos_dlc_courtes': {
    id: 'promos_dlc_courtes',
    label: 'Promos & DLC Courtes',
    icon: 'Tag',
    path: 'promos-dlc',
    isCommon: false,
    sectorSlugs: ['supermarche'],
    group: 'commercial',
  },

  'inventaire_supermarche': {
    id: 'inventaire_supermarche',
    label: 'Inventaire & Écarts',
    icon: 'ClipboardCheck',
    path: 'inventaire',
    isCommon: false,
    sectorSlugs: ['supermarche'],
    group: 'gestion',
  },

  'reappro_intelligent': {
    id: 'reappro_intelligent',
    label: 'Réappro Intelligent',
    icon: 'TrendingUp',
    path: 'reapprovisionnement',
    isCommon: false,
    sectorSlugs: ['supermarche'],
    group: 'gestion',
  },

  'etiquettes_prix': {
    id: 'etiquettes_prix',
    label: 'Étiquettes & Codes-Barres',
    icon: 'Barcode',
    path: 'etiquettes',
    isCommon: false,
    sectorSlugs: ['supermarche'],
    group: 'commercial',
  },

  'fidelite_clients': {
    id: 'fidelite_clients',
    label: 'Fidélité Clients',
    icon: 'Award',
    path: 'fidelite',
    isCommon: false,
    sectorSlugs: ['supermarche'],
    group: 'commercial',
  },

  'alertes_pilotage': {
    id: 'alertes_pilotage',
    label: 'Pilotage Gérant & Alertes',
    icon: 'ShieldAlert',
    path: 'pilotage-alertes',
    isCommon: false,
    sectorSlugs: ['supermarche'],
    group: 'apercu',
  },

  'comparaison_fournisseurs': {
    id: 'comparaison_fournisseurs',
    label: 'Comparatif Fournisseurs',
    icon: 'Scale',
    path: 'comparatif-fournisseurs',
    isCommon: false,
    sectorSlugs: ['supermarche'],
    group: 'gestion',
  },

  'performance_caissiers': {
    id: 'performance_caissiers',
    label: 'Performance Caissiers',
    icon: 'UserCheck',
    path: 'performance-caissiers',
    isCommon: false,
    sectorSlugs: ['supermarche'],
    group: 'admin',
  },

  // ══════════════════════════════════════════════════════════════════════
  // MODULES SPÉCIFIQUES — BRASSERIE & DÉPÔT BOISSONS
  // ══════════════════════════════════════════════════════════════════════

  'consignation': {
    id: 'consignation',
    label: 'Consignation & Casiers',
    icon: 'Package2',
    path: 'consignation',
    isCommon: false,
    sectorSlugs: ['brasserie'],
    group: 'commercial',
  },

  'grilles_tarifaires': {
    id: 'grilles_tarifaires',
    label: 'Grilles Gros & Maquis',
    icon: 'Tag',
    path: 'grilles',
    isCommon: false,
    sectorSlugs: ['brasserie'],
    group: 'commercial',
  },

  // ══════════════════════════════════════════════════════════════════════
  // MODULES SPÉCIFIQUES — 20ᵉ ACTIVITÉ : GÉOLOCALISATION & FLOTTE
  // ══════════════════════════════════════════════════════════════════════

  'flotte_carte': {
    id: 'flotte_carte',
    label: 'Carte GPS en Direct',
    icon: 'MapPin',
    path: 'carte',
    isCommon: false,
    sectorSlugs: ['flotte-geolocalisation', 'flotte', 'geolocalisation'],
    group: 'apercu',
  },

  'flotte_vehicules': {
    id: 'flotte_vehicules',
    label: 'Parc Véhicules',
    icon: 'Truck',
    path: 'vehicules',
    isCommon: false,
    sectorSlugs: ['flotte-geolocalisation', 'flotte', 'geolocalisation'],
    group: 'commercial',
  },

  'flotte_conducteurs': {
    id: 'flotte_conducteurs',
    label: 'Conducteurs & Permis',
    icon: 'UserCheck',
    path: 'conducteurs',
    isCommon: false,
    sectorSlugs: ['flotte-geolocalisation', 'flotte', 'geolocalisation'],
    group: 'commercial',
  },

  'flotte_missions': {
    id: 'flotte_missions',
    label: 'Missions & Itinéraires',
    icon: 'Route',
    path: 'missions',
    isCommon: false,
    sectorSlugs: ['flotte-geolocalisation', 'flotte', 'geolocalisation'],
    group: 'commercial',
  },

  'flotte_carburant': {
    id: 'flotte_carburant',
    label: 'Carburant & Consommation',
    icon: 'Fuel',
    path: 'carburant',
    isCommon: false,
    sectorSlugs: ['flotte-geolocalisation', 'flotte', 'geolocalisation'],
    group: 'gestion',
  },

  'flotte_maintenance': {
    id: 'flotte_maintenance',
    label: 'Entretien & Maintenance',
    icon: 'Wrench',
    path: 'maintenance',
    isCommon: false,
    sectorSlugs: ['flotte-geolocalisation', 'flotte', 'geolocalisation'],
    group: 'gestion',
  },

  'flotte_geofences': {
    id: 'flotte_geofences',
    label: 'Zones Géographiques (Geofences)',
    icon: 'Shield',
    path: 'geofences',
    isCommon: false,
    sectorSlugs: ['flotte-geolocalisation', 'flotte', 'geolocalisation'],
    group: 'gestion',
  },

  'flotte_alertes': {
    id: 'flotte_alertes',
    label: 'Alertes & Incidents GPS',
    icon: 'AlertTriangle',
    path: 'alertes',
    isCommon: false,
    sectorSlugs: ['flotte-geolocalisation', 'flotte', 'geolocalisation'],
    group: 'admin',
  },

  'flotte_capteurs': {
    id: 'flotte_capteurs',
    label: 'Capteurs & Chaîne du Froid',
    icon: 'Thermometer',
    path: 'capteurs',
    isCommon: false,
    sectorSlugs: ['flotte-geolocalisation', 'flotte', 'geolocalisation'],
    group: 'gestion',
  },

  'flotte_documents': {
    id: 'flotte_documents',
    label: 'Assurances & Documents',
    icon: 'FileText',
    path: 'documents',
    isCommon: false,
    sectorSlugs: ['flotte-geolocalisation', 'flotte', 'geolocalisation'],
    group: 'gestion',
  },

  'flotte_reservations': {
    id: 'flotte_reservations',
    label: 'Autopartage & Réservations',
    icon: 'Calendar',
    path: 'reservations',
    isCommon: false,
    sectorSlugs: ['flotte-geolocalisation', 'flotte', 'geolocalisation'],
    group: 'commercial',
  },

  'flotte_inspections': {
    id: 'flotte_inspections',
    label: 'Inspections & Contrôles',
    icon: 'ClipboardCheck',
    path: 'inspections',
    isCommon: false,
    sectorSlugs: ['flotte-geolocalisation', 'flotte', 'geolocalisation'],
    group: 'commercial',
  },

  'flotte_rapports': {
    id: 'flotte_rapports',
    label: 'Rapports & Télématique',
    icon: 'BarChart3',
    path: 'rapports-flotte',
    isCommon: false,
    sectorSlugs: ['flotte-geolocalisation', 'flotte', 'geolocalisation'],
    group: 'admin',
  },

  'flotte_integrations': {
    id: 'flotte_integrations',
    label: 'Traceurs & Ingestion GPS',
    icon: 'Radio',
    path: 'integrations-gps',
    isCommon: false,
    sectorSlugs: ['flotte-geolocalisation', 'flotte', 'geolocalisation'],
    group: 'admin',
  },

  'flotte_parametres': {
    id: 'flotte_parametres',
    label: 'Paramètres Géolocalisation',
    icon: 'Settings',
    path: 'parametres-gps',
    isCommon: false,
    sectorSlugs: ['flotte-geolocalisation', 'flotte', 'geolocalisation'],
    group: 'admin',
  },

  // ══════════════════════════════════════════════════════════════════════
  // MODULES SPÉCIFIQUES — AGRO-BUSINESS & ÉLEVAGE (ERP AGRICOLE)
  // ══════════════════════════════════════════════════════════════════════

  'agro_exploitations': {
    id: 'agro_exploitations',
    label: 'Exploitations & Installations',
    icon: 'Sprout',
    path: 'exploitations',
    isCommon: false,
    sectorSlugs: ['agrobusiness'],
    group: 'commercial',
  },

  'agro_calendrier': {
    id: 'agro_calendrier',
    label: 'Calendrier & Tâches',
    icon: 'Calendar',
    path: 'calendrier-taches',
    isCommon: false,
    sectorSlugs: ['agrobusiness'],
    group: 'gestion',
  },

  'agro_agriculture': {
    id: 'agro_agriculture',
    label: 'Agriculture & Parcelles',
    icon: 'Sprout',
    path: 'agriculture',
    isCommon: false,
    sectorSlugs: ['agrobusiness'],
    group: 'commercial',
  },

  'agro_aviculture': {
    id: 'agro_aviculture',
    label: 'Aviculture (Chair & Ponte)',
    icon: 'Layers',
    path: 'aviculture',
    isCommon: false,
    sectorSlugs: ['agrobusiness'],
    group: 'commercial',
  },

  'agro_pisciculture': {
    id: 'agro_pisciculture',
    label: 'Pisciculture & Bassins',
    icon: 'Fish',
    path: 'pisciculture',
    isCommon: false,
    sectorSlugs: ['agrobusiness'],
    group: 'commercial',
  },

  'agro_elevages': {
    id: 'agro_elevages',
    label: 'Porcs, Santé & Espèces',
    icon: 'ClipboardList',
    path: 'elevages',
    isCommon: false,
    sectorSlugs: ['agrobusiness'],
    group: 'commercial',
  },

  'agro_operations': {
    id: 'agro_operations',
    label: 'Aliments, Transfo, Matériel & RH',
    icon: 'Wrench',
    path: 'operations',
    isCommon: false,
    sectorSlugs: ['agrobusiness'],
    group: 'gestion',
  },

  'agro_liaisons': {
    id: 'agro_liaisons',
    label: 'Ventes & Charges Agro',
    icon: 'Wallet',
    path: 'liaisons-financieres',
    isCommon: false,
    sectorSlugs: ['agrobusiness'],
    group: 'finance',
  },

  'agro_rentabilite': {
    id: 'agro_rentabilite',
    label: 'Rentabilité & Consolidation',
    icon: 'Scale',
    path: 'rentabilite',
    isCommon: false,
    sectorSlugs: ['agrobusiness'],
    group: 'finance',
  },
}



// =============================================================================
// MOTEUR DE RÉSOLUTION DES MODULES
// =============================================================================

/**
 * Résout les modules actifs pour un secteur donné.
 * Combine modules communs (depuis sectors.modules) et spécifiques (depuis sectors.specific_modules).
 *
 * @param sectorSlug - Slug du secteur (ex: 'pharmacie')
 * @param enabledModules - Liste des IDs de modules communs (depuis BDD)
 * @param specificModules - Liste des IDs de modules spécifiques (depuis BDD)
 * @returns Liste ordonnée des modules à afficher dans la nav
 */
// RÈGLE FONDAMENTALE DE LA RESTRUCTURATION (Partie 4) :
// Les 19 sous-logiciels disposent initialement de l'intégralité des modules actuels de GESTIO 229.
export const ALL_COMMON_MODULE_IDS: string[] = [
  'dashboard',
  'ventes',
  'stock',
  'caisse',
  'finances',
  'clients',
  'fournisseurs',
  'depenses',
  'rapports',
  'syscohada',
  'configuration',
  'utilisateurs',
  'audit',
  'abonnement',
]

export function resolveModulesForSector(
  sectorSlug: string,
  enabledModules: string[] = [],
  specificModules: string[] = [],
): SectorModuleConfig[] {
  const result: SectorModuleConfig[] = []
  const addedIds = new Set<string>()

  // Fusionner les modules configurés avec la base complète des 14 modules actuels
  const baseModules = enabledModules && enabledModules.length > 0 ? enabledModules : ALL_COMMON_MODULE_IDS
  const combinedCommonIds = Array.from(new Set([...baseModules, ...ALL_COMMON_MODULE_IDS]))

  // 1. Modules communs dans l'ordre défini
  for (const moduleId of combinedCommonIds) {
    const mod = MODULE_REGISTRY[moduleId]
    if (mod && mod.isCommon && !addedIds.has(moduleId)) {
      result.push(mod)
      addedIds.add(moduleId)
    }
  }

  // 2. Modules spécifiques du secteur (Phase 2 & Secteurs Spécialisés)
  const candidateSpecific = (specificModules && specificModules.length > 0)
    ? specificModules
    : Object.keys(MODULE_REGISTRY).filter((id) => {
        const m = MODULE_REGISTRY[id]
        return m && !m.isCommon && (m.sectorSlugs?.includes(sectorSlug) ?? false)
      })

  for (const moduleId of candidateSpecific) {
    const mod = MODULE_REGISTRY[moduleId]
    if (
      mod &&
      !mod.isCommon &&
      !addedIds.has(moduleId) &&
      (mod.sectorSlugs?.includes(sectorSlug) ?? false)
    ) {
      result.push(mod)
      addedIds.add(moduleId)
    }
  }

  return result
}

/**
 * Source de référence canonique pour le catalogue exhaustif des modules d'un secteur.
 * Règle fondamentale : Tous les utilisateurs d'un même secteur disposent du même catalogue.
 */
export function getSectorCanonicalModules(sectorSlug: string): SectorModuleConfig[] {
  const clean = sectorSlug ? sectorSlug.toLowerCase().trim().replace(/^sec-/, '') : ''
  return resolveModulesForSector(clean)
}

export function getSectorCanonicalModuleIds(sectorSlug: string): string[] {
  return getSectorCanonicalModules(sectorSlug).map((m) => m.id)
}

/**
 * Convertit une liste de SectorModuleConfig en NavItems avec le href complet.
 */
export function modulesToNavItems(
  sectorSlug: string,
  modules: SectorModuleConfig[],
): NavItem[] {
  return modules.map((mod) => ({
    id: mod.id,
    label: mod.label,
    icon: mod.icon,
    href: `/${sectorSlug}/${mod.path}`,
    group: mod.group,
  }))
}

/**
 * Groupe les NavItems par group pour l'affichage dans la sidebar.
 */
export function groupNavItems(
  items: NavItem[],
): Record<string, NavItem[]> {
  const groups: Record<string, NavItem[]> = {}
  for (const item of items) {
    const g = item.group || 'other'
    if (!groups[g]) groups[g] = []
    groups[g].push(item)
  }
  return groups
}

// Ordre d'affichage des groupes dans la sidebar
export const GROUP_ORDER = ['apercu', 'commercial', 'finance', 'gestion', 'admin']

export const GROUP_LABELS: Record<string, string> = {
  apercu: "Vue d'Ensemble",
  commercial: 'Activités & Ventes',
  finance: 'Trésorerie & Finance',
  gestion: 'Approvisionnements & Rapports',
  admin: 'Administration',
}

// Catalogue exhaustif des 15+ Secteurs d'activité de GESTIO 229
export interface SectorDefinition {
  code: string
  slug: string
  name: string
  label?: string
  category: string
  emoji: string
  icon: string
  color: string
  badge: string
  description: string
}

export const ALL_SECTORS_CATALOG: SectorDefinition[] = [
  { code: 'QUINCAILLERIE', slug: 'quincaillerie', name: 'Quincaillerie & Matériaux', label: 'Quincaillerie & Matériaux', category: 'BTP & Construction', emoji: '🔨', icon: 'Hammer', color: '#f59e0b', badge: 'Matériaux BTP', description: 'Ciment, fer à béton, outillage, plomberie, électricité, vente gros/détail et suivi chantiers.' },
  { code: 'POISSONNERIE', slug: 'poissonnerie', name: 'Poissonnerie & Produits Frais', label: 'Poissonnerie & Produits Frais', category: 'Alimentation & Frais', emoji: '🐟', icon: 'Fish', color: '#06b6d4', badge: 'Surgelés & Frais', description: 'Poissons congelés, viandes, volailles, gestion des cartons, pesées et chambres froides.' },
  { code: 'RESTAURANT', slug: 'restaurant', name: 'Bar, Restaurant, Maquis & Fast Food', label: 'Bar, Restaurant, Maquis & Fast Food', category: 'Restauration', emoji: '🍽️', icon: 'UtensilsCrossed', color: '#ef4444', badge: 'CHR & Fast Food', description: 'Gestion des tables, commandes cuisine, menus du jour, livraisons et boissons.' },
  { code: 'SUPERMARCHE', slug: 'supermarche', name: 'Supermarché & Supérette', label: 'Supermarché & Supérette', category: 'Grande Distribution', emoji: '🛒', icon: 'ShoppingBasket', color: '#10b981', badge: 'Grande Distribution', description: 'Multiples rayons, douchette code-barres rapide, gestion des DLC et promotions.' },
  { code: 'PHARMACIE', slug: 'pharmacie', name: 'Pharmacie & Dépôt Médical', label: 'Pharmacie & Dépôt Médical', category: 'Santé', emoji: '💊', icon: 'Pill', color: '#8b5cf6', badge: 'Santé & Médicaments', description: 'Gestion des ordonnances, numéros de lot, dates de péremption et alertes santé.' },
  { code: 'STATION', slug: 'station-service', name: 'Station-Service & Hydrocarbures', label: 'Station-Service & Hydrocarbures', category: 'Énergie & Carburants', emoji: '⛽', icon: 'Fuel', color: '#f97316', badge: 'Hydrocarbures', description: 'Index pompes, cuves, clôtures de postes pompistes, fûts et lubrifiants.' },
  { code: 'HOTEL', slug: 'hotel', name: 'Hôtel, Résidence & Auberge', label: 'Hôtel, Résidence & Auberge', category: 'Hôtellerie', emoji: '🏨', icon: 'BedDouble', color: '#6366f1', badge: 'Hébergement', description: 'Planning des chambres, réservations, check-in/out, room-service et nuitées.' },
  { code: 'ECOLE', slug: 'ecole', name: 'École & Centre de Formation', label: 'École & Centre de Formation', category: 'Éducation', emoji: '🎓', icon: 'GraduationCap', color: '#84cc16', badge: 'Éducation', description: 'Frais de scolarité, effectifs élèves, tranches de paiement et reçus officiels.' },
  { code: 'IMMOBILIER', slug: 'immobilier', name: 'Gestion Locative & Immobilier', label: 'Gestion Locative & Immobilier', category: 'Immobilier', emoji: '🏠', icon: 'Home', color: '#a855f7', badge: 'Immobilier & Baux', description: 'Contrats de bail, suivi des loyers mensuels, quittances et relances impayés.' },
  { code: 'GARAGE', slug: 'garage', name: 'Atelier, Garage & Mécanique', label: 'Atelier, Garage & Mécanique', category: 'Automobile', emoji: '🚗', icon: 'Car', color: '#64748b', badge: 'Mécanique Auto', description: 'Ordres de réparation, pièces détachées, devis mécanique et main d’œuvre.' },
  { code: 'IMPRIMERIE', slug: 'imprimerie', name: 'Imprimerie & Sérigraphie', label: 'Imprimerie & Sérigraphie', category: 'Industrie Graphique', emoji: '🖨️', icon: 'Printer', color: '#ec4899', badge: 'Imprimerie & BAT', description: 'Devis sur mesure, suivi des BAT, tirages offset/numérique et sous-traitance.' },
  { code: 'BRASSERIE', slug: 'brasserie', name: 'Brasserie & Dépôt de Boissons', label: 'Brasserie & Dépôt de Boissons', category: 'Boissons', emoji: '🍾', icon: 'Wine', color: '#eab308', badge: 'Dépôt Boissons', description: 'Gestion des casiers consignés, bouteilles pleines/vides et grossistes.' },
  { code: 'MICROFINANCE', slug: 'microfinance', name: 'Microfinance & Tontine', label: 'Microfinance & Tontine', category: 'Services Financiers', emoji: '🏦', icon: 'Banknote', color: '#14b8a6', badge: 'Finance & Tontine', description: 'Cotisations journalières, carnets de tontine, crédits et épargne solidaire.' },
  { code: 'AGROBUSINESS', slug: 'agrobusiness', name: 'Agro-Business & Élevage', label: 'Agro-Business & Élevage', category: 'Agriculture & Élevage', emoji: '🌱', icon: 'Sprout', color: '#22c55e', badge: 'Agro-Business', description: 'Production agricole, intrants, provendes, cheptel, récoltes et ventes en gros.' },
  { code: 'COSMETIQUES', slug: 'cosmetiques', name: 'Cosmétiques & Salons de Beauté', label: 'Cosmétiques & Salons de Beauté', category: 'Beauté & Bien-être', emoji: '✨', icon: 'Sparkles', color: '#f43f5e', badge: 'Beauté & Soins', description: 'Prestations de soins, produits de beauté, coiffure et forfaits esthétiques.' },
  { code: 'MERCERIE', slug: 'mercerie', name: 'Mercerie & Couture', label: 'Mercerie & Couture', category: 'Mode & Couture', emoji: '✂️', icon: 'Scissors', color: '#db2777', badge: 'Mercerie & Couture', description: 'Tissus au mètre, boutons, fermetures, commandes sur-mesure et retouches.' },
  { code: 'BOUTIQUE', slug: 'boutique', name: 'Boutique & Magasin', label: 'Boutique & Magasin', category: 'Commerce Détail', emoji: '🏪', icon: 'Store', color: '#3b82f6', badge: 'Commerce & Détail', description: 'Vente au détail, prêt-à-porter, alimentation générale, bazar et accessoires.' },
  { code: 'BOULANGERIE', slug: 'boulangerie', name: 'Boulangerie & Pâtisserie', label: 'Boulangerie & Pâtisserie', category: 'Artisanat Alimentaire', emoji: '🥐', icon: 'Croissant', color: '#d97706', badge: 'Boulangerie & Pâtisserie', description: 'Pains, viennoiseries, pâtisseries, gestion des fournées et invendus.' },
  { code: 'TRANSPORT', slug: 'transport', name: 'Transport & Logistique', label: 'Transport & Logistique', category: 'Transport & Logistique', emoji: '🚚', icon: 'Truck', color: '#2563eb', badge: 'Transport & Fret', description: 'Flotte de véhicules, suivi des trajets, bordereaux de livraison et fret.' },
  { code: 'FLOTTE', slug: 'flotte-geolocalisation', name: 'GÉOLOCALISATION ET FLOTTE', label: 'Géolocalisation & Flotte', category: 'Transport & Télématique', emoji: '🛰️', icon: 'Navigation', color: '#0284c7', badge: 'GPS & Flotte IoT', description: 'Gestion de flotte en temps réel, géolocalisation GPS, suivi des trajets, carburant, maintenance et alertes IoT.' },
]


