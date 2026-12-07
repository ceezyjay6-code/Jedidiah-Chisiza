import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import type { AvailabilityStatus, Product } from '../types';

export type SupportedLanguage = 'en' | 'ny' | 'de' | 'fr' | 'it' | 'tum';

export interface LanguageMeta {
  code: SupportedLanguage;
  nativeLabel: string;
  englishLabel: string;
  shortCode: string;
}

export const SUPPORTED_LANGUAGES: LanguageMeta[] = [
  { code: 'en', nativeLabel: 'English', englishLabel: 'English', shortCode: 'EN' },
  { code: 'ny', nativeLabel: 'Chichewa', englishLabel: 'Chichewa', shortCode: 'NY' },
  { code: 'de', nativeLabel: 'Deutsch', englishLabel: 'German', shortCode: 'DE' },
  { code: 'fr', nativeLabel: 'Français', englishLabel: 'French', shortCode: 'FR' },
  { code: 'it', nativeLabel: 'Italiano', englishLabel: 'Italian', shortCode: 'IT' },
  { code: 'tum', nativeLabel: 'Chitumbuka', englishLabel: 'Chitumbuka', shortCode: 'TUM' },
];

// Extensible regional fallback registry for future Swiss/regional variants
export const EXTENSIBLE_LOCALE_REGISTRY: Record<string, SupportedLanguage> = {
  'de-ch': 'de',
  'fr-ch': 'fr',
  'it-ch': 'it',
  rm: 'it',
};

const LANG_STORAGE_KEY = 'triplef_language_v1';
const PROMPT_SEEN_KEY = 'triplef_language_prompt_seen_v1';
const missingTranslationLog = new Map<string, Set<SupportedLanguage>>();

function recordMissingTranslation(lang: SupportedLanguage, key: string): void {
  if (lang === 'en') return;
  const set = missingTranslationLog.get(key) || new Set<SupportedLanguage>();
  set.add(lang);
  missingTranslationLog.set(key, set);
}

export function getMissingTranslationsAudit(): { key: string; missingLanguages: SupportedLanguage[] }[] {
  return Array.from(missingTranslationLog.entries()).map(([key, langs]) => ({
    key,
    missingLanguages: Array.from(langs),
  }));
}

export interface ProductTranslation {
  name: string;
  description?: string;
  unit?: string;
  keywords?: string[];
}

export const PRODUCT_LOCALIZATIONS: Record<
  string,
  Partial<Record<SupportedLanguage, ProductTranslation>>
> = {
  'prod-carrots': {
    ny: { name: 'Kaloti Watsopano', unit: 'Pa kg', keywords: ['kaloti', 'carrot', 'ndiwo'] },
    de: {
      name: 'Frische Bio-Karotten',
      description: 'Knackige, frisch geerntete Karotten aus unseren Kompostbeeten am Airwing.',
      unit: 'Pro kg',
      keywords: ['karotten', 'möhren', 'rüebli', 'gemüse'],
    },
    fr: { name: 'Carottes fraîches du jardin', unit: 'Le kg', keywords: ['carotte', 'légume'] },
    it: { name: 'Carote fresche dell’orto', unit: 'Al kg', keywords: ['carote', 'verdura'] },
    tum: { name: 'Kaloti Zasono', unit: 'Pa kg', keywords: ['kaloti'] },
  },
  'prod-kohlrabi': {
    ny: { name: 'Kholirabi Watsopano', unit: 'Pa kg', keywords: ['kohlrabi', 'kabichi'] },
    de: {
      name: 'Frischer Kohlrabi',
      description: 'Zarte, mild-süße Kohlrabiknollen direkt aus unserem Gemüsebau in Lilongwe.',
      unit: 'Pro kg',
      keywords: ['kohlrabi', 'knolle', 'gemüse'],
    },
    fr: { name: 'Chou-rave frais', unit: 'Le kg', keywords: ['chou-rave', 'légume'] },
    it: { name: 'Cavolo rapa fresco', unit: 'Al kg', keywords: ['cavolo rapa'] },
    tum: { name: 'Kholirabi', unit: 'Pa kg', keywords: ['kohlrabi'] },
  },
  'prod-eggplants': {
    ny: { name: 'Birinjani / Mabiringanya', unit: 'Pa kg', keywords: ['mabiringanya', 'nzimbe', 'eggplant'] },
    de: {
      name: 'Frische Auberginen',
      description: 'Glänzende Auberginen aus sonnengereiftem Permakultur-Anbau.',
      unit: 'Pro kg',
      keywords: ['aubergine', 'melanzani', 'gemüse'],
    },
    fr: { name: 'Aubergines fraîches', unit: 'Le kg', keywords: ['aubergine'] },
    it: { name: 'Melanzane fresche', unit: 'Al kg', keywords: ['melanzane'] },
    tum: { name: 'Mabilinjani', unit: 'Pa kg', keywords: ['mabiringanya', 'aubergine'] },
  },
  'prod-parsley': {
    ny: { name: 'Pasili Watsopano', unit: 'Pa mtolo', keywords: ['pasili', 'masamba', 'herbs'] },
    de: {
      name: 'Frische Garten-Petersilie',
      description: 'Aromatische Petersilienbünde, am Erntetag morgens geschnitten.',
      unit: 'Pro Bund',
      keywords: ['petersilie', 'kräuter'],
    },
    fr: { name: 'Persil frais du jardin', unit: 'La botte', keywords: ['persil', 'herbes'] },
    it: { name: 'Prezzemolo fresco', unit: 'Al mazzo', keywords: ['prezzemolo', 'erbe'] },
    tum: { name: 'Pasili', unit: 'Pa mtolo', keywords: ['pasili'] },
  },
  'prod-herbs': {
    ny: { name: 'Kotimila ndi Masamba Onunkhira', unit: 'Pa mtolo', keywords: ['coriander', 'dhania', 'masamba'] },
    de: {
      name: 'Frische Koriander- & Kräuterbünde',
      description: 'Tagesfrischer Koriander (Dhania) und saisonale Küchenkräuter.',
      unit: 'Pro Bund',
      keywords: ['koriander', 'kräuter', 'basilikum', 'dhania'],
    },
    fr: { name: 'Coriandre et herbes fraîches', unit: 'La botte', keywords: ['coriandre', 'herbes'] },
    it: { name: 'Coriandolo ed erbe fresche', unit: 'Al mazzo', keywords: ['coriandolo', 'erbe'] },
    tum: { name: 'Kotimila na Vinyo', unit: 'Pa mtolo', keywords: ['coriander', 'dhania'] },
  },
  'prod-tree-tomato-jam': {
    ny: { name: 'Jamu ya Tree Tomato (Tamarillo)', unit: 'Botolo la 250 ml', keywords: ['jamu', 'jam', 'tamarillo'] },
    de: {
      name: 'Hausgemachte Baumtomaten-Konfitüre',
      description: 'In kleinen Chargen auf dem Hof aus sonnengereiften Tamarillos eingekocht.',
      unit: '250 ml Glas',
      keywords: ['marmelade', 'konfitüre', 'baumtomate', 'tamarillo'],
    },
    fr: { name: 'Confiture de tomate en arbre (Tamarillo)', unit: 'Pot 250 ml', keywords: ['confiture', 'tamarillo'] },
    it: { name: 'Confettura di tamarillo (Tree Tomato)', unit: 'Vasetto 250 ml', keywords: ['confettura', 'marmellata'] },
    tum: { name: 'Jamu ya Tree Tomato', unit: 'Botolo 250 ml', keywords: ['jamu', 'jam'] },
  },
  'prod-physalis': {
    ny: { name: 'Jambe / Physalis (Cape Gooseberry)', unit: 'Phukusi la 150 g', keywords: ['physalis', 'jambe', 'zipatso'] },
    de: {
      name: 'Frische Physalis (Andenbeere)',
      description: 'Goldgelbe, fruchtig-säuerliche Beeren aus unserem Obstgarten.',
      unit: '150 g Schale',
      keywords: ['physalis', 'andenbeere', 'obst'],
    },
    fr: { name: 'Physalis fraîches (Alkékenge)', unit: 'Barquette 150 g', keywords: ['physalis', 'fruit'] },
    it: { name: 'Alchechengi freschi (Physalis)', unit: 'Vaschetta 150 g', keywords: ['physalis', 'frutta'] },
    tum: { name: 'Physalis (Vipaso)', unit: 'Phukusi 150 g', keywords: ['physalis'] },
  },
  'prod-orchard-basket': {
    ny: { name: 'Zipatso Zosakaniza za M’munda', unit: 'Kusankha kwa 1 kg', keywords: ['zipatso', 'fruits', 'mango', 'lemon'] },
    de: {
      name: 'Saisonale Obstgarten-Auswahl',
      description: 'Wöchentlich wechselnde Mischung aus Papaya, Guave, Zitrusfrüchten und Obstgarten-Ernte.',
      unit: '1 kg Auswahl',
      keywords: ['obst', 'früchte', 'mix', 'korb'],
    },
    fr: { name: 'Sélection de fruits du verger', unit: 'Panier 1 kg', keywords: ['fruits', 'verger'] },
    it: { name: 'Selezione di frutta del frutteto', unit: 'Cestino 1 kg', keywords: ['frutta', 'frutteto'] },
    tum: { name: 'Vipaso Vyakusazga', unit: '1 kg', keywords: ['vipaso', 'fruit'] },
  },
  'prod-lemon-seedling': {
    ny: { name: 'Mbeu ya Ndimu (Citrus)', unit: 'Mbeu mu mphika', keywords: ['ndimu', 'lemon', 'mbeu', 'mitengo'] },
    de: {
      name: 'Zitronen-Setzling (veredelt/abgehärtet)',
      description: 'Kräftiger Zitrusbäumchen-Setzling aus unserer eigenen Baumschule für den Garten.',
      unit: 'Im Pflanztopf',
      keywords: ['zitrone', 'setzling', 'baumschule', 'pflanze'],
    },
    fr: { name: 'Plant de citronnier', unit: 'Plant en pot', keywords: ['citronnier', 'plant', 'pépinière'] },
    it: { name: 'Piantina di limone', unit: 'Pianta in vaso', keywords: ['limone', 'piantina', 'vivaio'] },
    tum: { name: 'Mbeu ya Ndimu', unit: 'Mu mphika', keywords: ['ndimu', 'mbeu'] },
  },
  'prod-mango-seedling': {
    ny: { name: 'Mbeu ya Mango (Yolumikizidwa)', unit: 'Mbeu mu mphika', keywords: ['mango', 'mbeu', 'mtengo'] },
    de: {
      name: 'Mango-Setzling (veredelte Sorte)',
      description: 'Gesunder, kräftiger Mango-Jungbaum für Hausgärten und Höfe.',
      unit: 'Im Pflanztopf',
      keywords: ['mango', 'setzling', 'baum'],
    },
    fr: { name: 'Plant de manguier greffé', unit: 'Plant en pot', keywords: ['manguier', 'mango', 'plant'] },
    it: { name: 'Piantina di mango innestata', unit: 'Pianta in vaso', keywords: ['mango', 'piantina'] },
    tum: { name: 'Mbeu ya Mango', unit: 'Mu mphika', keywords: ['mango', 'mbeu'] },
  },
  'prod-papaya-seedling': {
    ny: { name: 'Mbeu ya Papaya (Mpatsatsi)', unit: 'Mbeu mu mphika', keywords: ['papaya', 'pawpaw', 'mbeu'] },
    de: {
      name: 'Papaya-Setzlinge',
      description: 'Schnellwachsende Papaya-Jungpflanzen aus unserer Permakultur-Baumschule.',
      unit: 'Im Pflanztopf',
      keywords: ['papaya', 'setzling', 'pflanze'],
    },
    fr: { name: 'Plant de papayer', unit: 'Plant en pot', keywords: ['papayer', 'papaye', 'plant'] },
    it: { name: 'Piantina di papaya', unit: 'Pianta in vaso', keywords: ['papaya', 'piantina'] },
    tum: { name: 'Mbeu ya Papaya', unit: 'Mu mphika', keywords: ['papaya', 'mbeu'] },
  },
  'prod-citrus-trifoliata': {
    ny: { name: 'Mbeu ya Citrus Trifoliata (Mzere wa Minga)', unit: 'Mbeu mu mphika', keywords: ['citrus', 'minga', 'mpanda', 'hedge'] },
    de: {
      name: 'Citrus Trifoliata (Dreiblättrige Bitterorange)',
      description: 'Robuste Unterlage & lebendige Schutzhecke für Permakultur-Grundstücke.',
      unit: 'Im Pflanztopf',
      keywords: ['citrus', 'trifoliata', 'hecke', 'unterlage'],
    },
    fr: { name: 'Plant de Citrus Trifoliata', unit: 'Plant en pot', keywords: ['citrus', 'haie', 'plant'] },
    it: { name: 'Piantina di Citrus Trifoliata', unit: 'Pianta in vaso', keywords: ['citrus', 'siepe'] },
    tum: { name: 'Mbeu ya Citrus Trifoliata', unit: 'Mu mphika', keywords: ['citrus', 'mbeu'] },
  },
  'prod-acacia-seedling': {
    ny: { name: 'Mbeu ya Mtengo wa Acacia', unit: 'Mbeu mu mphika', keywords: ['acacia', 'mtengo', 'mitengo', 'nitrogen'] },
    de: {
      name: 'Akazien-Setzling (Stickstoffbinder)',
      description: 'Trockenheitsresistenter Agroforst-Baum zur Bodenverbesserung und Schattenspende.',
      unit: 'Im Pflanztopf',
      keywords: ['akazie', 'acacia', 'agroforst', 'baum'],
    },
    fr: { name: 'Plant d’Acacia agroforestier', unit: 'Plant en pot', keywords: ['acacia', 'arbre'] },
    it: { name: 'Piantina di Acacia', unit: 'Pianta in vaso', keywords: ['acacia', 'albero'] },
    tum: { name: 'Mbeu ya Khuni la Acacia', unit: 'Mu mphika', keywords: ['acacia', 'khuni'] },
  },
  'prod-eggs-tray': {
    ny: { name: 'Mazira a Nkhuku Zakumunda (Tray 30)', unit: 'Tray ya mazira 30', keywords: ['mazira', 'eggs', 'nkhuku'] },
    de: {
      name: 'Frische Freiland-Eier (30er-Steige)',
      description: 'Tagesfrische Eier von unseren freilaufenden Hühnern am Hof.',
      unit: '30er-Steige',
      keywords: ['eier', 'freiland', 'hühner'],
    },
    fr: { name: 'Œufs fermiers en plein air (Plateau de 30)', unit: 'Plateau de 30 œufs', keywords: ['œufs', 'oeufs', 'fermier'] },
    it: { name: 'Uova fresche all’aperto (Confezione da 30)', unit: 'Vassoio da 30 uova', keywords: ['uova', 'fattoria'] },
    tum: { name: 'Masumbi gha Nkhuku (Tray 30)', unit: 'Tray ya masumbi 30', keywords: ['masumbi', 'eggs'] },
  },
  'prod-local-chicken': {
    ny: { name: 'Nkhuku Yachimwemwe (Yoweta Pamunda)', unit: 'Nkhuku yonse', keywords: ['nkhuku', 'chicken', 'nyama'] },
    de: {
      name: 'Freiland-Landhuhn (ganzes Huhn)',
      description: 'Auf natürlicher Weide gehaltenes, auf Bestellung frisch geschlachtetes Hofhuhn.',
      unit: 'Ganzes Huhn',
      keywords: ['huhn', 'geflügel', 'freiland', 'fleisch'],
    },
    fr: { name: 'Poulet fermier élevé en plein air', unit: 'Volaille entière', keywords: ['poulet', 'volaille'] },
    it: { name: 'Pollo ruspante allevato all’aperto', unit: 'Pollo intero', keywords: ['pollo', 'pollame'] },
    tum: { name: 'Nkhuku ya Pamunda', unit: 'Nkhuku yose', keywords: ['nkhuku', 'chicken'] },
  },
  'prod-turkey': {
    ny: { name: 'Kukuku / Nkhuku ya Kalikiliki (Turkey)', unit: 'Pa kg (yokonzedwa)', keywords: ['turkey', 'kalikiliki', 'nyama'] },
    de: {
      name: 'Hof-Truthahn / Pute (auf Bestellung)',
      description: 'Stückweise oder pro kg Schlachtgewicht direkt aus unserer Weidehaltung.',
      unit: 'Pro kg (geschlachtet)',
      keywords: ['truthahn', 'pute', 'geflügel', 'fest'],
    },
    fr: { name: 'Dinde fermière (sur commande)', unit: 'Le kg (préparée)', keywords: ['dinde', 'volaille'] },
    it: { name: 'Tacchino allevato all’aperto (su ordinazione)', unit: 'Al kg (macellato)', keywords: ['tacchino', 'pollame'] },
    tum: { name: 'Nkhuku ya Kalikiliki (Turkey)', unit: 'Pa kg', keywords: ['turkey', 'kalikiliki'] },
  },
};

export type CategoryBucket =
  | 'all'
  | 'fresh_produce'
  | 'plants_seedlings'
  | 'animal_products'
  | 'preserves_farm';

export function mapProductToBucket(
  p: Pick<Product, 'productKind' | 'categoryId' | 'name' | 'unit'> & { id?: string }
): Exclude<CategoryBucket, 'all'> {
  if (p.productKind === 'seedling' || p.categoryId === 'cat-seedlings') return 'plants_seedlings';
  if (p.productKind === 'egg' || p.productKind === 'poultry' || p.categoryId === 'cat-poultry') {
    return 'animal_products';
  }
  if (p.productKind === 'preserve' || p.id === 'prod-tree-tomato-jam' || p.unit.toLowerCase().includes('jar')) {
    return 'preserves_farm';
  }
  return 'fresh_produce';
}

const TRANSLATIONS = {
  en: {
    'nav.home': 'Home',
    'nav.shop': 'Shop',
    'nav.orders': 'My Orders',
    'nav.basket': 'Basket',
    'nav.farmBox': 'Farm Box',
    'nav.contact': 'Delivery & Contact',
    'lang.promptTitle': 'Choose your language',
    'lang.promptDismiss': 'Keep English',
    'lang.switchLabel': 'Language',
    'hero.badge': 'Airwing Old Airport · Lilongwe · Free Wednesday Delivery',
    'hero.titleFallback': 'Fresh From Our Lilongwe Farm to Your Kitchen',
    'hero.subtitleFallback': 'Hand-harvested organic vegetables, heritage tree seedlings, free-range eggs & poultry, and small-batch preserves — delivered free across Lilongwe every Wednesday.',
    'hero.shopNow': 'Shop Today’s Harvest',
    'hero.trackOrder': 'Track My Order',
    'hero.deliveryStrip': 'FREE Lilongwe Wednesday Delivery (MWK 0 · No minimum spend) or Farm Pickup at Airwing',
    'cat.all': 'All Farm Goods',
    'cat.fresh_produce': 'Fresh Produce',
    'cat.plants_seedlings': 'Plants & Seedlings',
    'cat.animal_products': 'Animal Products',
    'cat.preserves_farm': 'Preserves & Other Farm Products',
    'cat.availableOnly': 'Available only',
    'search.placeholder': 'Search produce, seedlings, eggs, or Chichewa (e.g. mazira, kaloti, ndimu)...',
    'search.assistantBtn': 'Need help choosing?',
    'assistant.title': 'Quick Farm Basket Guide',
    'assistant.subtitle': 'Tell us what you are looking for today and jump straight to ready farm stock.',
    'assistant.goalFresh': 'Fresh weekly kitchen produce',
    'assistant.goalFamily': 'Eggs & poultry for the household',
    'assistant.goalGarden': 'Fruit trees & nursery seedlings',
    'assistant.goalPantry': 'Jams & farm pantry extras',
    'assistant.close': 'Close guide',
    'assistant.noStock': 'No items match this filter right now — try browsing all produce or submit an enquiry.',
    'status.inStock': 'IN STOCK',
    'status.lowStock': 'LIMITED STOCK',
    'status.madeToOrder': 'MADE TO ORDER',
    'status.unavailable': 'TEMPORARILY UNAVAILABLE',
    'status.requestOnly': 'REQUEST ONLY',
    'status.hidden': 'HIDDEN',
    'card.add': 'Add',
    'card.adding': 'Added',
    'card.details': 'Details',
    'card.requestItem': 'Request Availability',
    'card.freeDelivery': 'Free Wednesday Delivery',
    'checkout.title': 'Your Farm Basket',
    'checkout.detailsTitle': 'Delivery & Confirmation',
    'checkout.handoffTitle': 'Send Your Order via WhatsApp',
    'checkout.smartRevalidate': 'Verify live stock & prices before ordering',
    'checkout.priceChangedNotice': 'Farm prices or stock updated while your basket was open. Please review before sending:',
    'checkout.prepareOrder': 'Prepare Order & Open WhatsApp',
    'checkout.openWhatsapp': 'Open WhatsApp with Order Summary',
    'checkout.markSent': 'I Sent My WhatsApp Order',
    'checkout.sentRecorded': 'Sent reported — our farm team will confirm your order shortly.',
    'checkout.openedNotSent': 'WhatsApp opened — after tapping Send in WhatsApp, tap "I Sent My WhatsApp Order" below or wait for our team reply.',
    'checkout.placeDirect': 'Submit Order Request Directly',
    'checkout.copySummary': 'Copy Order Text',
    'checkout.copied': 'Order text copied',
    'checkout.empty': 'Your farm basket is currently empty.',
    'checkout.browse': 'Browse Today’s Harvest',
    'checkout.freeDelivery': 'FREE (MWK 0)',
    'checkout.continueToDetails': 'Proceed to Delivery Details',
    'checkout.step1': '1. Basket',
    'checkout.step2': '2. Details',
    'checkout.step3': '3. WhatsApp',
    'enquiry.titleRequest': 'Request Farm Produce',
    'enquiry.qtyLabel': 'Requested Quantity (e.g. 5 kg, 2 trays)',
    'enquiry.timeframeLabel': 'Preferred Timeframe (e.g. This Wednesday, Next week)',
    'footer.management': 'Management / Team Access',
    // Admin & German-first operational portal labels
    'admin.portalTitle': 'Management Portal',
    'admin.returnStore': 'Return to Storefront',
    'admin.signOut': 'Sign Out',
    'admin.refresh': 'Refresh',
    'admin.liveRecords': 'Live Records',
    'admin.demoRecords': 'Sample Demo Dataset',
    'admin.ws.dashboard': 'Dashboard',
    'admin.ws.orders': 'Orders',
    'admin.ws.operations': 'Farm Operations',
    'admin.ws.customers': 'Customers',
    'admin.ws.delivery': 'Delivery',
    'admin.ws.insights': 'Business Insights',
    'admin.ws.owner_settings': 'Owner Settings',
    'admin.tab.orders': 'Orders Ledger',
    'admin.tab.enquiries': 'Requests & Sourcing',
    'admin.tab.products': 'Catalogue & CSV',
    'admin.tab.inventory': 'Inventory & Stock',
    'admin.tab.inbox': 'Farm Inbox',
    'admin.tab.grower': 'Grower Supply & Waitlist',
    'admin.tab.copy': 'Storefront Copy',
    'admin.tab.deliveries': 'Zones & Dispatch Windows',
    'admin.tab.driver': 'Driver Route Stop Sheet',
    'admin.tab.intelligence': 'Intelligence & Pulse',
    'admin.tab.sales': 'Sales Performance',
    'admin.tab.marketing': 'Marketing & Finance',
    'admin.tab.audit': 'Activity Ledger',
    'admin.briefing.title': 'Daily Farm Briefing',
    'admin.briefing.subtitle': 'Calm summary of orders awaiting review, stock needing attention, recurring customer requests, and platform health.',
    'admin.briefing.ordersAction': 'Orders awaiting review / confirmation',
    'admin.briefing.stockAction': 'Low, zero-stock, or unverified items',
    'admin.briefing.requestsAction': 'Open customer requests',
    'admin.briefing.revenueConfirmed': 'Confirmed Sales Revenue',
    'admin.briefing.whatsappHandoffs': 'WhatsApp Order Handoffs',
    'admin.csv.title': 'CSV Catalogue Import & Export',
    'admin.csv.exportBtn': 'Export Master CSV',
    'admin.csv.previewBtn': 'Preview & Validate CSV',
    'admin.csv.commitBtn': 'Apply Validated Import',
    'admin.sourcing.title': 'Internal Sourcing & Production Planning',
  },
  ny: {
    'nav.home': 'Poyambira',
    'nav.shop': 'Gulani',
    'nav.orders': 'Oda Zanga',
    'nav.basket': 'Dengu',
    'nav.farmBox': 'Bokosi la Munda',
    'nav.contact': 'Kutumiza & Lumikizani',
    'lang.promptTitle': 'Sankhani chilankhulo chanu',
    'lang.promptDismiss': 'Pitirizani ndi Chichewa / English',
    'lang.switchLabel': 'Chilankhulo',
    'hero.badge': 'Airwing Old Airport · Lilongwe · Kutumiza kwaulere Lachitatu',
    'hero.titleFallback': 'Zokolola Zatsopano Kuchokera Kumunda Wathu',
    'hero.subtitleFallback': 'Masamba ndi zipatso za chilengedwe, mbeu za mitengo, mazira a nkhuku zakumunda ndi jamu — timabweretsa kwaulere ku Lilongwe Lachitatu lililonse.',
    'hero.shopNow': 'Onani Zokolola za Lero',
    'hero.trackOrder': 'Tsatirani Oda Yanga',
    'hero.deliveryStrip': 'Kutumiza KWAULERE mu Lilongwe Lachitatu (MWK 0 · Palibe malire) kapena kudzatenga pa Airwing',
    'cat.all': 'Zinthu Zonse za Munda',
    'cat.fresh_produce': 'Zokolola Zatsopano',
    'cat.plants_seedlings': 'Mbeu & Mitengo',
    'cat.animal_products': 'Zoweta (Mazira & Nkhuku)',
    'cat.preserves_farm': 'Jamu & Zina za Munda',
    'cat.availableOnly': 'Zopezeka zokha',
    'search.placeholder': 'Fufuzani kaloti, mazira, ndimu, nkhuku kapena mbeu...',
    'search.assistantBtn': 'Mukufuna chithandizo?',
    'assistant.title': 'Wothandizira Kusankha Zogula',
    'assistant.subtitle': 'Sankhani zomwe mukufuna lero kuti muwone zomwe zilipo mwachangu.',
    'assistant.goalFresh': 'Masamba ndi zipatso za sabata',
    'assistant.goalFamily': 'Mazira ndi nkhuku zapakhomo',
    'assistant.goalGarden': 'Mbeu za mitengo ya zipatso',
    'assistant.goalPantry': 'Jamu ndi zina zakukhitchini',
    'assistant.close': 'Tsekani',
    'assistant.noStock': 'Palibe zopezeka pakadali pano — yesani kusintha kapena tumizani pempho.',
    'status.inStock': 'ZILIPO',
    'status.lowStock': 'ZATSALA PANG’ONO',
    'status.madeToOrder': 'ZOKONZEDWA PA ODA',
    'status.unavailable': 'ZATHA PAKADALI PANO',
    'status.requestOnly': 'KUPEMPHA KOKHA',
    'status.hidden': 'ZOBISIKA',
    'card.add': 'Ikani',
    'card.adding': 'Zayikidwa',
    'card.details': 'Zambiri',
    'card.requestItem': 'Pemphani Zikadzapezeka',
    'card.freeDelivery': 'Kutumiza kwaulere Lachitatu',
    'checkout.title': 'Dengu Lanu la Zogula',
    'checkout.detailsTitle': 'Kutumiza & Chitsimikizo',
    'checkout.handoffTitle': 'Tumizani Oda pa WhatsApp',
    'checkout.smartRevalidate': 'Onani mitengo ndi zotsala asanatumize',
    'checkout.priceChangedNotice': 'Mitengo kapena zotsala zinasintha. Chonde onaninso:',
    'checkout.prepareOrder': 'Konzani Oda & Tsegulani WhatsApp',
    'checkout.openWhatsapp': 'Tsegulani WhatsApp ndi Oda Yanu',
    'checkout.markSent': 'Ndatumiza Kale pa WhatsApp',
    'checkout.sentRecorded': 'Zolembedwa — gulu lathu la pa munda lidzatsimikiza posachedwa.',
    'checkout.openedNotSent': 'WhatsApp yatsegulidwa — mukangotumiza uthenga, dinani "Ndatumiza Kale pa WhatsApp" pansipa.',
    'checkout.placeDirect': 'Tumizani Pempho la Oda Apa',
    'checkout.copySummary': 'Koperani Uthenga wa Oda',
    'checkout.copied': 'Uthenga wakopedwa',
    'checkout.empty': 'Dengu lanu lilibe kanthu pakadali pano.',
    'checkout.browse': 'Onani Zokolola za Lero',
    'checkout.freeDelivery': 'KWAULERE (MWK 0)',
    'checkout.continueToDetails': 'Pitirizani ku Adilesi ya Kutumiza',
    'checkout.step1': '1. Dengu',
    'checkout.step2': '2. Adilesi',
    'checkout.step3': '3. WhatsApp',
    'enquiry.titleRequest': 'Pemphani Zokolola za Munda',
    'enquiry.qtyLabel': 'Kuchuluka komwe mukufuna (mwachitsanzo 5 kg)',
    'enquiry.timeframeLabel': 'Nthawi yomwe mukufuna (mwachitsanzo Lachitatu lino)',
    'footer.management': 'Oyang’anira / Gulu la Ntchito',
    'admin.portalTitle': 'Ulamuliro wa Munda',
    'admin.returnStore': 'Bwererani ku Sitolo',
    'admin.signOut': 'Tulukani',
    'admin.refresh': 'Tsitsimutsa',
    'admin.liveRecords': 'Zolemba Zenizeni',
    'admin.demoRecords': 'Chitsanzo (Demo)',
    'admin.ws.dashboard': 'Chidule',
    'admin.ws.orders': 'Maoda',
    'admin.ws.operations': 'Ntchito za Munda',
    'admin.ws.customers': 'Makasitomala',
    'admin.ws.delivery': 'Kutumiza',
    'admin.ws.insights': 'Malipoti a Bizinesi',
    'admin.ws.owner_settings': 'Zochita za Mwini',
    'admin.briefing.title': 'Lipoti la Tsiku ndi Tsiku',
    'admin.briefing.subtitle': 'Maoda oyembekezera kuvomerezedwa, zotsala pang’ono ndi pempho la makasitomala.',
    'admin.briefing.ordersAction': 'Maoda oyembekezera chitsimikizo',
    'admin.briefing.stockAction': 'Zinthu zochepa kapena zomwe zatha',
    'admin.briefing.requestsAction': 'Mapempho a makasitomala',
    'admin.briefing.revenueConfirmed': 'Ndalama Zotsimikizidwa',
    'admin.briefing.whatsappHandoffs': 'Maoda a pa WhatsApp',
  },
  de: {
    'nav.home': 'Startseite',
    'nav.shop': 'Hof-Shop',
    'nav.orders': 'Meine Bestellungen',
    'nav.basket': 'Warenkorb',
    'nav.farmBox': 'Hof-Kiste',
    'nav.contact': 'Lieferung & Kontakt',
    'lang.promptTitle': 'Sprache wählen',
    'lang.promptDismiss': 'Weiter auf Deutsch',
    'lang.switchLabel': 'Sprache',
    'hero.badge': 'Airwing Old Airport · Lilongwe · Kostenlose Mittwochs-Lieferung',
    'hero.titleFallback': 'Frisch von unserem Hof in Lilongwe auf Ihren Tisch',
    'hero.subtitleFallback': 'Handgeerntetes Permakultur-Gemüse, kräftige Obstbaum-Setzlinge, Freiland-Eier & Geflügel sowie hausgemachte Konfitüre — jeden Mittwoch kostenlos in Lilongwe geliefert.',
    'hero.shopNow': 'Heutige Ernte entdecken',
    'hero.trackOrder': 'Bestellung verfolgen',
    'hero.deliveryStrip': 'KOSTENLOSE Lieferung in Lilongwe jeden Mittwoch (MWK 0 · Kein Mindestbestellwert) oder Abholung am Hof',
    'cat.all': 'Alle Hofprodukte',
    'cat.fresh_produce': 'Frische Ernte (Gemüse & Obst)',
    'cat.plants_seedlings': 'Pflanzen & Setzlinge',
    'cat.animal_products': 'Tierische Hofprodukte',
    'cat.preserves_farm': 'Konfitüren & Weitere Hofprodukte',
    'cat.availableOnly': 'Nur vorrätig',
    'search.placeholder': 'Suchen Sie Gemüse, Eier, Setzlinge oder Chichewa (z. B. Karotten, mazira)...',
    'search.assistantBtn': 'Einkaufshilfe',
    'assistant.title': 'Schneller Hof-Ratgeber',
    'assistant.subtitle': 'Wählen Sie Ihren Bedarf für heute, um direkt zu vorrätigen Hofprodukten zu springen.',
    'assistant.goalFresh': 'Frisches Gemüse & Kräuter für die Woche',
    'assistant.goalFamily': 'Eier & Geflügel für den Haushalt',
    'assistant.goalGarden': 'Obstbäume & Baumschul-Setzlinge',
    'assistant.goalPantry': 'Konfitüren & Vorratsgläser',
    'assistant.close': 'Schließen',
    'assistant.noStock': 'Aktuell keine passenden Artikel vorrätig — stellen Sie gern eine Produktanfrage.',
    'status.inStock': 'VORRÄTIG',
    'status.lowStock': 'WENIGE VERFÜGBAR',
    'status.madeToOrder': 'AUF BESTELLUNG',
    'status.unavailable': 'DERZEIT NICHT VERFÜGBAR',
    'status.requestOnly': 'NUR AUF ANFRAGE',
    'status.hidden': 'VERBORGEN',
    'card.add': 'In den Korb',
    'card.adding': 'Hinzugefügt',
    'card.details': 'Details',
    'card.requestItem': 'Verfügbarkeit anfragen',
    'card.freeDelivery': 'Kostenlose Mittwochs-Lieferung',
    'checkout.title': 'Ihr Hof-Warenkorb',
    'checkout.detailsTitle': 'Lieferung & Kontaktdaten',
    'checkout.handoffTitle': 'Bestellung per WhatsApp absenden',
    'checkout.smartRevalidate': 'Preise & Bestand werden live geprüft',
    'checkout.priceChangedNotice': 'Bestand oder Preis hat sich gerade aktualisiert. Bitte vor dem Absenden kurz prüfen:',
    'checkout.prepareOrder': 'Bestellung vorbereiten & WhatsApp öffnen',
    'checkout.openWhatsapp': 'WhatsApp mit Bestelltext öffnen',
    'checkout.markSent': 'Ich habe meine WhatsApp-Nachricht gesendet',
    'checkout.sentRecorded': 'Versand gemeldet — unser Hofteam prüft und bestätigt Ihre Bestellung in Kürze.',
    'checkout.openedNotSent': 'WhatsApp wurde geöffnet — klicken Sie nach dem Senden in WhatsApp auf „Ich habe meine WhatsApp-Nachricht gesendet“.',
    'checkout.placeDirect': 'Bestellung direkt absenden',
    'checkout.copySummary': 'Bestelltext kopieren',
    'checkout.copied': 'Text kopiert',
    'checkout.empty': 'Ihr Warenkorb ist derzeit leer.',
    'checkout.browse': 'Ernte entdecken',
    'checkout.freeDelivery': 'KOSTENLOS (MWK 0)',
    'checkout.continueToDetails': 'Weiter zu Lieferdaten',
    'checkout.step1': '1. Warenkorb',
    'checkout.step2': '2. Angaben',
    'checkout.step3': '3. WhatsApp',
    'enquiry.titleRequest': 'Produkt- oder Ernteanfrage senden',
    'enquiry.qtyLabel': 'Gewünschte Menge (z. B. 5 kg, 2 Steigen)',
    'enquiry.timeframeLabel': 'Gewünschter Zeitraum (z. B. diesen Mittwoch)',
    'footer.management': 'Verwaltung / Team-Zugang',
    'admin.portalTitle': 'Verwaltungsportal',
    'admin.returnStore': 'Zurück zum Hof-Shop',
    'admin.signOut': 'Abmelden',
    'admin.refresh': 'Aktualisieren',
    'admin.liveRecords': 'Live-Daten',
    'admin.demoRecords': 'Demo-Datensatz',
    'admin.ws.dashboard': 'Übersicht',
    'admin.ws.orders': 'Bestellungen',
    'admin.ws.operations': 'Hofbetrieb',
    'admin.ws.customers': 'Kunden',
    'admin.ws.delivery': 'Lieferung',
    'admin.ws.insights': 'Geschäftsberichte',
    'admin.ws.owner_settings': 'Inhaber-Einstellungen',
    'admin.tab.orders': 'Bestellübersicht',
    'admin.tab.enquiries': 'Anfragen & Beschaffung',
    'admin.tab.products': 'Sortiment & CSV',
    'admin.tab.inventory': 'Lager & Bestand',
    'admin.tab.inbox': 'Dokumenten-Eingang',
    'admin.tab.grower': 'Erzeuger & Warteliste',
    'admin.tab.copy': 'Shop-Texte',
    'admin.tab.deliveries': 'Liefergebiete & Zeiten',
    'admin.tab.driver': 'Fahrer-Tourenplan',
    'admin.tab.intelligence': 'Analysen & Impulse',
    'admin.tab.sales': 'Umsatzentwicklung',
    'admin.tab.marketing': 'Kampagnen & Finanzen',
    'admin.tab.audit': 'Aktivitätsprotokoll',
    'admin.briefing.title': 'Tagesbericht (Daily Briefing)',
    'admin.briefing.subtitle': 'Ruhige Tagesübersicht über offene Bestellungen, knappe Bestände, Kundenanfragen und Systemstatus.',
    'admin.briefing.ordersAction': 'Bestellungen warten auf Prüfung / Bestätigung',
    'admin.briefing.stockAction': 'Artikel mit niedrigem oder leerem Bestand',
    'admin.briefing.requestsAction': 'Offene Kundenanfragen',
    'admin.briefing.revenueConfirmed': 'Bestätigter Umsatz',
    'admin.briefing.whatsappHandoffs': 'WhatsApp-Bestellübergaben',
    'admin.csv.title': 'CSV-Katalog Import & Export',
    'admin.csv.exportBtn': 'Master-CSV exportieren',
    'admin.csv.previewBtn': 'CSV prüfen & Vorschau laden',
    'admin.csv.commitBtn': 'Geprüften Import übernehmen',
    'admin.sourcing.title': 'Interne Beschaffung & Produktionsplanung',
  },
  fr: {
    'nav.home': 'Accueil',
    'nav.shop': 'Boutique',
    'nav.orders': 'Mes commandes',
    'nav.basket': 'Panier',
    'nav.farmBox': 'Panier fermier',
    'nav.contact': 'Livraison & Contact',
    'lang.promptTitle': 'Choisissez votre langue',
    'lang.promptDismiss': 'Continuer en français',
    'lang.switchLabel': 'Langue',
    'hero.badge': 'Airwing Old Airport · Lilongwe · Livraison gratuite le mercredi',
    'hero.titleFallback': 'Frais de notre ferme à Lilongwe jusqu’à votre cuisine',
    'hero.subtitleFallback': 'Légumes biologiques récoltés à la main, plants d’arbres fruitiers, œufs fermiers, volailles et confitures artisanales — livrés gratuitement à Lilongwe chaque mercredi.',
    'hero.shopNow': 'Découvrir la récolte du jour',
    'hero.trackOrder': 'Suivre ma commande',
    'hero.deliveryStrip': 'Livraison GRATUITE le mercredi à Lilongwe (MWK 0 · Sans minimum) ou retrait à la ferme',
    'cat.all': 'Tous les produits',
    'cat.fresh_produce': 'Produits frais',
    'cat.plants_seedlings': 'Plantes & Pépinière',
    'cat.animal_products': 'Produits animaux',
    'cat.preserves_farm': 'Confitures & Produits de la ferme',
    'cat.availableOnly': 'En stock uniquement',
    'search.placeholder': 'Rechercher légumes, œufs, plants ou Chichewa...',
    'search.assistantBtn': 'Besoin d’aide ?',
    'assistant.title': 'Guide rapide du panier',
    'assistant.subtitle': 'Choisissez ce que vous recherchez aujourd’hui pour voir les produits disponibles.',
    'assistant.goalFresh': 'Légumes & herbes de la semaine',
    'assistant.goalFamily': 'Œufs & volailles de ferme',
    'assistant.goalGarden': 'Arbres fruitiers & pépinière',
    'assistant.goalPantry': 'Confitures & bocaux',
    'assistant.close': 'Fermer',
    'assistant.noStock': 'Aucun produit disponible selon ce critère — essayez une demande personnalisée.',
    'status.inStock': 'EN STOCK',
    'status.lowStock': 'STOCK LIMITÉ',
    'status.madeToOrder': 'SUR COMMANDE',
    'status.unavailable': 'TEMPORAIREMENT INDISPONIBLE',
    'status.requestOnly': 'SUR DEMANDE',
    'status.hidden': 'MASQUÉ',
    'card.add': 'Ajouter',
    'card.adding': 'Ajouté',
    'card.details': 'Détails',
    'card.requestItem': 'Demander disponibilité',
    'card.freeDelivery': 'Livraison gratuite le mercredi',
    'checkout.title': 'Votre panier fermier',
    'checkout.detailsTitle': 'Livraison & Confirmation',
    'checkout.handoffTitle': 'Envoyer via WhatsApp',
    'checkout.smartRevalidate': 'Vérification en direct des prix et du stock',
    'checkout.priceChangedNotice': 'Un prix ou un stock a changé. Veuillez vérifier avant d’envoyer :',
    'checkout.prepareOrder': 'Préparer & Ouvrir WhatsApp',
    'checkout.openWhatsapp': 'Ouvrir WhatsApp avec ma commande',
    'checkout.markSent': 'J’ai envoyé mon message WhatsApp',
    'checkout.sentRecorded': 'Envoi signalé — notre équipe de la ferme confirmera bientôt.',
    'checkout.openedNotSent': 'WhatsApp ouvert — après envoi, appuyez sur « J’ai envoyé mon message WhatsApp ».',
    'checkout.placeDirect': 'Envoyer directement',
    'checkout.copySummary': 'Copier le résumé',
    'checkout.copied': 'Résumé copié',
    'checkout.empty': 'Votre panier est vide pour le moment.',
    'checkout.browse': 'Parcourir la récolte',
    'checkout.freeDelivery': 'GRATUIT (MWK 0)',
    'checkout.continueToDetails': 'Continuer vers la livraison',
    'checkout.step1': '1. Panier',
    'checkout.step2': '2. Livraison',
    'checkout.step3': '3. WhatsApp',
    'enquiry.titleRequest': 'Demander un produit de la ferme',
    'enquiry.qtyLabel': 'Quantité souhaitée (ex. 5 kg)',
    'enquiry.timeframeLabel': 'Délai souhaité (ex. ce mercredi)',
    'footer.management': 'Gestion / Accès Équipe',
    'admin.portalTitle': 'Portail de gestion',
    'admin.returnStore': 'Retour à la boutique',
    'admin.signOut': 'Déconnexion',
    'admin.refresh': 'Actualiser',
    'admin.ws.dashboard': 'Tableau de bord',
    'admin.ws.orders': 'Commandes',
    'admin.ws.operations': 'Opérations',
    'admin.ws.customers': 'Clients',
    'admin.ws.delivery': 'Livraison',
    'admin.ws.insights': 'Analyses',
    'admin.ws.owner_settings': 'Paramètres Propriétaire',
  },
  it: {
    'nav.home': 'Home',
    'nav.shop': 'Negozio',
    'nav.orders': 'I miei ordini',
    'nav.basket': 'Cestino',
    'nav.farmBox': 'Cassetta',
    'nav.contact': 'Consegna & Contatti',
    'lang.promptTitle': 'Scegli la lingua',
    'lang.promptDismiss': 'Continua in italiano',
    'lang.switchLabel': 'Lingua',
    'hero.badge': 'Airwing Old Airport · Lilongwe · Consegna gratuita il mercoledì',
    'hero.titleFallback': 'Fresco dalla nostra fattoria di Lilongwe alla tua cucina',
    'hero.subtitleFallback': 'Verdure biologiche raccolte a mano, piantine da frutto, uova all’aperto, pollame e confetture — consegna gratuita a Lilongwe ogni mercoledì.',
    'hero.shopNow': 'Scopri il raccolto di oggi',
    'hero.trackOrder': 'Segui il mio ordine',
    'hero.deliveryStrip': 'Consegna GRATUITA il mercoledì a Lilongwe (MWK 0 · Nessun minimo) o ritiro in fattoria',
    'cat.all': 'Tutti i prodotti',
    'cat.fresh_produce': 'Prodotti freschi',
    'cat.plants_seedlings': 'Piante & Vivaio',
    'cat.animal_products': 'Prodotti animali',
    'cat.preserves_farm': 'Confetture & Altri prodotti',
    'cat.availableOnly': 'Solo disponibili',
    'search.placeholder': 'Cerca verdure, uova, piantine o Chichewa...',
    'search.assistantBtn': 'Serve aiuto?',
    'assistant.title': 'Guida rapida al cestino',
    'assistant.subtitle': 'Seleziona cosa cerchi oggi per vedere i prodotti subito pronti.',
    'assistant.goalFresh': 'Verdure ed erbe per la settimana',
    'assistant.goalFamily': 'Uova e pollame ruspante',
    'assistant.goalGarden': 'Alberi da frutto e piantine',
    'assistant.goalPantry': 'Confetture e dispensa',
    'assistant.close': 'Chiudi',
    'assistant.noStock': 'Nessun articolo disponibile al momento — invia una richiesta di disponibilità.',
    'status.inStock': 'DISPONIBILE',
    'status.lowStock': 'SCORTE LIMITATE',
    'status.madeToOrder': 'SU ORDINAZIONE',
    'status.unavailable': 'TEMPORANEAMENTE NON DISPONIBILE',
    'status.requestOnly': 'SOLO SU RICHIESTA',
    'status.hidden': 'NASCOSTO',
    'card.add': 'Aggiungi',
    'card.adding': 'Aggiunto',
    'card.details': 'Dettagli',
    'card.requestItem': 'Richiedi disponibilità',
    'card.freeDelivery': 'Consegna gratuita il mercoledì',
    'checkout.title': 'Il tuo cestino',
    'checkout.detailsTitle': 'Consegna & Conferma',
    'checkout.handoffTitle': 'Invia tramite WhatsApp',
    'checkout.smartRevalidate': 'Verifica prezzi e disponibilità in tempo reale',
    'checkout.priceChangedNotice': 'Alcuni prezzi o scorte sono cambiati. Controlla prima di inviare:',
    'checkout.prepareOrder': 'Prepara & Apri WhatsApp',
    'checkout.openWhatsapp': 'Apri WhatsApp con il riepilogo',
    'checkout.markSent': 'Ho inviato il messaggio WhatsApp',
    'checkout.sentRecorded': 'Invio segnalato — il nostro team confermerà a breve.',
    'checkout.openedNotSent': 'WhatsApp aperto — dopo l’invio tocca "Ho inviato il messaggio WhatsApp".',
    'checkout.placeDirect': 'Invia richiesta diretta',
    'checkout.copySummary': 'Copia riepilogo',
    'checkout.copied': 'Copiato negli appunti',
    'checkout.empty': 'Il tuo cestino è vuoto.',
    'checkout.browse': 'Sfoglia il raccolto',
    'checkout.freeDelivery': 'GRATUITA (MWK 0)',
    'checkout.continueToDetails': 'Continua alla consegna',
    'checkout.step1': '1. Cestino',
    'checkout.step2': '2. Consegna',
    'checkout.step3': '3. WhatsApp',
    'enquiry.titleRequest': 'Richiedi disponibilità prodotto',
    'enquiry.qtyLabel': 'Quantità richiesta (es. 5 kg)',
    'enquiry.timeframeLabel': 'Periodo preferito (es. questo mercoledì)',
    'footer.management': 'Gestione / Accesso Team',
    'admin.portalTitle': 'Portale di gestione',
    'admin.returnStore': 'Torna al negozio',
    'admin.signOut': 'Esci',
    'admin.refresh': 'Aggiorna',
    'admin.ws.dashboard': 'Panoramica',
    'admin.ws.orders': 'Ordini',
    'admin.ws.operations': 'Operazioni',
    'admin.ws.customers': 'Clienti',
    'admin.ws.delivery': 'Consegne',
    'admin.ws.insights': 'Analisi',
    'admin.ws.owner_settings': 'Impostazioni Proprietario',
  },
  tum: {
    'nav.home': 'Ku Nyumba',
    'nav.shop': 'Gulani',
    'nav.orders': 'Maoda Ghane',
    'nav.basket': 'Chiselo',
    'nav.farmBox': 'Bokosi la Munda',
    'nav.contact': 'Kutumizga & Lumikizana',
    'lang.promptTitle': 'Sankhani chiyowoyero chinu',
    'lang.promptDismiss': 'Pitirizani',
    'lang.switchLabel': 'Chiyowoyero',
    'hero.badge': 'Airwing Old Airport · Lilongwe · Kutumizga kwawanangwa Lachitatu',
    'hero.titleFallback': 'Vyochokera ku Munda Withu pa Lilongwe',
    'hero.subtitleFallback': 'Mphepo, makuni ghakuvina, masumbi gha nkhuku, na jamu — vikufika kwawanangwa ku Lilongwe Lachitatu lililose.',
    'hero.shopNow': 'Wonani Vya Lero',
    'hero.trackOrder': 'Londezgani Oda Yane',
    'hero.deliveryStrip': 'Kutumizga KWAWANANGWA mu Lilongwe Lachitatu (MWK 0) panji kutolera pa Airwing',
    'cat.all': 'VinThu Vyose vya Munda',
    'cat.fresh_produce': 'Vya Munda Vyasono',
    'cat.plants_seedlings': 'Mbeu & Makuni',
    'cat.animal_products': 'Vya Viweto (Masumbi & Nkhuku)',
    'cat.preserves_farm': 'Jamu & Vinyakhe',
    'cat.availableOnly': 'Vyakupezeka pera',
    'search.placeholder': 'Penjani kaloti, masumbi, ndimu, nkhuku panji mbeu...',
    'search.assistantBtn': 'Mukhumbiranga wovwiri?',
    'assistant.title': 'Wakovwira Kusankha Vyakugula',
    'assistant.subtitle': 'Sankhani ivyo mukhumbiranga lero kuti muwone mwaluŵiro.',
    'assistant.goalFresh': 'Masamba na vipaso vya sabata',
    'assistant.goalFamily': 'Masumbi na nkhuku za pa nyumba',
    'assistant.goalGarden': 'Mbeu za makuni gha vipaso',
    'assistant.goalPantry': 'Jamu na vinyakhe vya m’nyumba',
    'assistant.close': 'Jala',
    'assistant.noStock': 'Palije vyakupezeka sono — tumizgani pempho linu.',
    'status.inStock': 'VIKUPEZEKA',
    'status.lowStock': 'VYAKHALAKO VICHOKO',
    'status.madeToOrder': 'VIKUNOZGEKA PA ODA',
    'status.unavailable': 'VYAMARA SONO',
    'status.requestOnly': 'KUPEMPHA PERA',
    'status.hidden': 'VYABISIKA',
    'card.add': 'Ikani',
    'card.adding': 'Vyayikika',
    'card.details': 'Vinandi',
    'card.requestItem': 'Pemphani Para Vyasangika',
    'card.freeDelivery': 'Kutumizga kwawanangwa Lachitatu',
    'checkout.title': 'Chiselo Chinu cha Vyakugula',
    'checkout.detailsTitle': 'Kutumizga & Kusimikizga',
    'checkout.handoffTitle': 'Tumizgani pa WhatsApp',
    'checkout.smartRevalidate': 'Kuwona mitengo na ivyo vyakhalako',
    'checkout.priceChangedNotice': 'Mitengo panji unandi wasintha. Wonaniso pambere mundatumizge:',
    'checkout.prepareOrder': 'Nozgani Oda & Julani WhatsApp',
    'checkout.openWhatsapp': 'Julani WhatsApp na Oda Yinu',
    'checkout.markSent': 'Natumizga Kale pa WhatsApp',
    'checkout.sentRecorded': 'Vyalembeka — gulu lithu lisimikizgenge mwaluŵiro.',
    'checkout.openedNotSent': 'WhatsApp yajulika — para mwatumizga uthenga, tinjani "Natumizga Kale pa WhatsApp".',
    'checkout.placeDirect': 'Tumizgani Pempho Papa',
    'checkout.copySummary': 'Koperani Uthenga wa Oda',
    'checkout.copied': 'Uthenga wakopeka',
    'checkout.empty': 'Chiselo chinu chilibe kanthu sono.',
    'checkout.browse': 'Wonani Vya Munda',
    'checkout.freeDelivery': 'KWAWANANGWA (MWK 0)',
    'checkout.continueToDetails': 'Lutani ku Adilesi',
    'checkout.step1': '1. Chiselo',
    'checkout.step2': '2. Adilesi',
    'checkout.step3': '3. WhatsApp',
    'enquiry.titleRequest': 'Pemphani Vyakulima vya Munda',
    'enquiry.qtyLabel': 'Unandi uwo mukhumbira (nga 5 kg)',
    'enquiry.timeframeLabel': 'Nyengo iyo mukhumbira (nga Lachitatu lino)',
    'footer.management': 'Olongozgi / Gulu la Ntchito',
    'admin.portalTitle': 'Ulamuliro wa Munda',
    'admin.returnStore': 'Welerani ku Sitolo',
    'admin.signOut': 'Fumaniko',
    'admin.refresh': 'Nozganiso',
    'admin.ws.dashboard': 'Chidule',
    'admin.ws.orders': 'Maoda',
    'admin.ws.operations': 'Ntchito za Munda',
    'admin.ws.customers': 'Oguza',
    'admin.ws.delivery': 'Kutumizga',
    'admin.ws.insights': 'Malipoti',
    'admin.ws.owner_settings': 'Zochita za Mwini',
  },
} as const satisfies Record<SupportedLanguage, Record<string, string>>;

export type TranslationKey = keyof (typeof TRANSLATIONS)['en'];

interface I18nContextValue {
  lang: SupportedLanguage;
  setLang: (next: SupportedLanguage) => void;
  showFirstVisitSelector: boolean;
  dismissFirstVisitSelector: () => void;
  t: (key: TranslationKey | string, fallback?: string) => string;
  localizeProduct: (product: Product) => {
    name: string;
    description: string;
    unit: string;
    keywords: string[];
  };
  localizeAvailability: (product: Pick<Product, 'availability' | 'stockQuantity' | 'onDemand' | 'published'>) => {
    label: string;
    code: 'in_stock' | 'low_stock' | 'made_to_order' | 'unavailable' | 'request_only' | 'hidden';
  };
  localizeBucket: (bucket: CategoryBucket) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

function resolveInitialLanguage(): SupportedLanguage {
  if (typeof window === 'undefined') return 'en';
  try {
    const saved = localStorage.getItem(LANG_STORAGE_KEY)?.toLowerCase() || '';
    if (saved in TRANSLATIONS) return saved as SupportedLanguage;
    if (saved in EXTENSIBLE_LOCALE_REGISTRY) return EXTENSIBLE_LOCALE_REGISTRY[saved];
  } catch {
    // ignore storage failures
  }
  return 'en';
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<SupportedLanguage>(resolveInitialLanguage);
  const [showFirstVisitSelector, setShowFirstVisitSelector] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return !localStorage.getItem(PROMPT_SEEN_KEY) && !localStorage.getItem(LANG_STORAGE_KEY);
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = lang;
    }
  }, [lang]);

  const setLang = useCallback((next: SupportedLanguage) => {
    setLangState(next);
    setShowFirstVisitSelector(false);
    try {
      localStorage.setItem(LANG_STORAGE_KEY, next);
      localStorage.setItem(PROMPT_SEEN_KEY, '1');
    } catch {
      // ignore storage failures
    }
  }, []);

  const dismissFirstVisitSelector = useCallback(() => {
    setShowFirstVisitSelector(false);
    try {
      localStorage.setItem(PROMPT_SEEN_KEY, '1');
    } catch {
      // ignore storage failures
    }
  }, []);

  const t = useCallback(
    (key: TranslationKey | string, fallback?: string): string => {
      const dict = TRANSLATIONS[lang] as Record<string, string>;
      if (dict && typeof dict[key] === 'string') {
        return dict[key];
      }
      recordMissingTranslation(lang, key);
      const enDict = TRANSLATIONS.en as Record<string, string>;
      return enDict[key] || fallback || key;
    },
    [lang]
  );

  const localizeProduct = useCallback(
    (product: Product) => {
      const localized = PRODUCT_LOCALIZATIONS[product.id]?.[lang];
      const allKeywords = Object.values(PRODUCT_LOCALIZATIONS[product.id] || {}).flatMap(
        (entry) => [entry?.name || '', ...(entry?.keywords || [])]
      );
      return {
        name: localized?.name || product.name,
        description: localized?.description || product.description,
        unit: localized?.unit || product.unit,
        keywords: Array.from(new Set([...(product.aliases || []), ...allKeywords])).filter(Boolean),
      };
    },
    [lang]
  );

  const localizeAvailability = useCallback(
    (product: Pick<Product, 'availability' | 'stockQuantity' | 'onDemand' | 'published'>) => {
      if (!product.published) {
        return { label: t('status.hidden', 'HIDDEN'), code: 'hidden' as const };
      }
      if (product.stockQuantity === 0 || product.availability === 'out_of_stock') {
        return { label: t('status.unavailable', 'TEMPORARILY UNAVAILABLE'), code: 'unavailable' as const };
      }
      if (product.availability === 'seasonal') {
        return { label: t('status.requestOnly', 'REQUEST ONLY'), code: 'request_only' as const };
      }
      if (product.onDemand) {
        return { label: t('status.madeToOrder', 'MADE TO ORDER'), code: 'made_to_order' as const };
      }
      if (product.availability === 'low_stock') {
        return { label: t('status.lowStock', 'LIMITED STOCK'), code: 'low_stock' as const };
      }
      return { label: t('status.inStock', 'IN STOCK'), code: 'in_stock' as const };
    },
    [t]
  );

  const localizeBucket = useCallback(
    (bucket: CategoryBucket) => {
      const map: Record<CategoryBucket, TranslationKey> = {
        all: 'cat.all',
        fresh_produce: 'cat.fresh_produce',
        plants_seedlings: 'cat.plants_seedlings',
        animal_products: 'cat.animal_products',
        preserves_farm: 'cat.preserves_farm',
      };
      return t(map[bucket]);
    },
    [t]
  );

  const value = useMemo<I18nContextValue>(
    () => ({
      lang,
      setLang,
      showFirstVisitSelector,
      dismissFirstVisitSelector,
      t,
      localizeProduct,
      localizeAvailability,
      localizeBucket,
    }),
    [lang, setLang, showFirstVisitSelector, dismissFirstVisitSelector, t, localizeProduct, localizeAvailability, localizeBucket]
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    throw new Error('useI18n must be used within <I18nProvider>');
  }
  return ctx;
}

export function availabilityCodeFromStatus(
  status: AvailabilityStatus,
  stockQuantity: number | null,
  onDemand?: boolean,
  published = true
): 'in_stock' | 'low_stock' | 'made_to_order' | 'unavailable' | 'request_only' | 'hidden' {
  if (!published) return 'hidden';
  if (stockQuantity === 0 || status === 'out_of_stock') return 'unavailable';
  if (status === 'seasonal') return 'request_only';
  if (onDemand) return 'made_to_order';
  if (status === 'low_stock') return 'low_stock';
  return 'in_stock';
}
