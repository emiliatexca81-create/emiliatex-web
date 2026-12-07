import { 
  collection, 
  doc, 
  getDocs, 
  getDoc, 
  setDoc, 
  deleteDoc, 
  updateDoc, 
  onSnapshot,
  query,
  limit,
  Query
} from 'firebase/firestore';
import { db, auth, handleFirestoreError, OperationType } from './firebase';
import { Product, TournamentMatch, Player, Academy, OrderQuotation, AppSettings, OrderStatus, QuinielaEntry, MatchPredictionScore, TournamentCategory, ClientWorkItem, TOURNAMENT_CATEGORIES, TournamentPhoto } from '../types';
import { 
  initialProducts, 
  initialMatches, 
  initialPlayers, 
  initialAcademies, 
  initialOrders, 
  initialSettings,
  initialClientWorks,
  initialTournamentPhotos
} from '../data/initialData';

export const initialQuinielas: QuinielaEntry[] = [];

const KEYS = {
  PRODUCTS: 'emiliatex_products_v1',
  MATCHES: 'emiliatex_matches_v1',
  PLAYERS: 'emiliatex_players_v1',
  ACADEMIES: 'emiliatex_academies_v1',
  ORDERS: 'emiliatex_orders_v1',
  SETTINGS: 'emiliatex_settings_v1',
  QUINIELAS: 'emiliatex_quinielas_v1',
  USER_QUINIELA: 'emiliatex_user_quiniela_v1',
  CLIENT_WORKS: 'emiliatex_client_works_v1',
  TOURNAMENT_PHOTOS: 'emiliatex_tournament_photos_v1',
  INITIALIZED_MATCHES: 'emiliatex_matches_initialized_v1',
  INITIALIZED_PRODUCTS: 'emiliatex_products_initialized_v1',
  INITIALIZED_PLAYERS: 'emiliatex_players_initialized_v1',
  INITIALIZED_ACADEMIES: 'emiliatex_academies_initialized_v1',
  INITIALIZED_CLIENT_WORKS: 'emiliatex_client_works_initialized_v1',
  INITIALIZED_TOURNAMENT_PHOTOS: 'emiliatex_tournament_photos_initialized_v1',
  DELETED_MATCH_IDS: 'emiliatex_deleted_match_ids_v1',
  INITIALIZED_QUINIELAS: 'emiliatex_quinielas_initialized_v1',
  DELETED_QUINIELA_IDS: 'emiliatex_deleted_quiniela_ids_v1',
  DELETED_CLIENT_WORK_IDS: 'emiliatex_deleted_client_works_ids_v1',
  DELETED_TOURNAMENT_PHOTO_IDS: 'emiliatex_deleted_tournament_photo_ids_v1',
  LIKED_TOURNAMENT_PHOTO_IDS: 'emiliatex_liked_tournament_photo_ids_v1',
};

// In-memory primary cache so app state never breaks if localStorage reaches its 5MB quota
const memoryCache = new Map<string, unknown>();

const HEAVY_CACHE_KEYS: string[] = [
  KEYS.TOURNAMENT_PHOTOS,
  KEYS.CLIENT_WORKS,
  KEYS.PLAYERS,
  KEYS.MATCHES,
  KEYS.PRODUCTS,
  KEYS.ORDERS,
  KEYS.QUINIELAS,
  KEYS.ACADEMIES,
];

// Strip large inline base64 data:image blobs (> 4KB) ONLY from the localStorage backup copy
// (full objects remain intact in memoryCache and Firestore).
function stripHeavyDataUrlsForCache(value: unknown, state?: { stripped: boolean }): unknown {
  if (typeof value === 'string') {
    if (value.startsWith('data:') && value.length > 4096) {
      if (state) state.stripped = true;
      return '';
    }
    return value;
  }
  if (Array.isArray(value)) {
    return value.map(item => stripHeavyDataUrlsForCache(item, state));
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = stripHeavyDataUrlsForCache(v, state);
    }
    return out;
  }
  return value;
}

const CACHE_TS_KEY = 'emiliatex_cache_ts_v1';
const CACHE_TTL_MS: Record<string, number> = {
  [KEYS.PRODUCTS]: 15 * 60 * 1000,
  [KEYS.ACADEMIES]: 15 * 60 * 1000,
  [KEYS.PLAYERS]: 15 * 60 * 1000,
  [KEYS.CLIENT_WORKS]: 15 * 60 * 1000,
  [KEYS.TOURNAMENT_PHOTOS]: 5 * 60 * 1000,
  [KEYS.QUINIELAS]: 5 * 60 * 1000,
};

interface CacheMetaEntry {
  ts: number;
  stripped?: boolean;
}

const memoryCacheMeta = new Map<string, CacheMetaEntry>();
const collectionSubscribers = new Map<string, Set<(data: any) => void>>();
const inFlightFetches = new Map<string, Promise<any>>();
const activeSnapshots = new Map<string, { unsub: () => void; refCount: number }>();

function readPersistedCacheMeta(): Record<string, CacheMetaEntry> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(CACHE_TS_KEY);
    return raw ? (JSON.parse(raw) as Record<string, CacheMetaEntry>) : {};
  } catch {
    return {};
  }
}

function markCacheFresh(key: string, stripped: boolean = false): void {
  const entry: CacheMetaEntry = { ts: Date.now(), stripped };
  memoryCacheMeta.set(key, entry);
  if (typeof window === 'undefined') return;
  try {
    const all = readPersistedCacheMeta();
    all[key] = entry;
    localStorage.setItem(CACHE_TS_KEY, JSON.stringify(all));
  } catch {
    // Non-fatal
  }
}

function isCacheFresh(key: string, ttlMs: number): boolean {
  const memMeta = memoryCacheMeta.get(key);
  if (memMeta && memoryCache.has(key)) {
    return Date.now() - memMeta.ts < ttlMs;
  }
  if (typeof window === 'undefined') return false;
  try {
    const persisted = readPersistedCacheMeta()[key];
    if (!persisted || persisted.stripped) return false;
    if (localStorage.getItem(key) === null) return false;
    return Date.now() - persisted.ts < ttlMs;
  } catch {
    return false;
  }
}

function notifyCollectionSubscribers<T>(key: string, data: T): void {
  const subs = collectionSubscribers.get(key);
  if (!subs || subs.size === 0) return;
  subs.forEach(cb => {
    try {
      cb(data);
    } catch (err) {
      console.warn(`Subscriber callback notice for ${key}:`, err);
    }
  });
}

function registerCollectionSubscriber<T>(key: string, callback: (data: T) => void): () => void {
  let subs = collectionSubscribers.get(key);
  if (!subs) {
    subs = new Set();
    collectionSubscribers.set(key, subs);
  }
  subs.add(callback);
  return () => {
    const currentSubs = collectionSubscribers.get(key);
    if (currentSubs) {
      currentSubs.delete(callback);
      if (currentSubs.size === 0) {
        collectionSubscribers.delete(key);
      }
    }
  };
}

function evictHeavyCaches(exceptKey?: string): void {
  if (typeof window === 'undefined') return;
  for (const cacheKey of HEAVY_CACHE_KEYS) {
    if (cacheKey !== exceptKey) {
      try {
        localStorage.removeItem(cacheKey);
      } catch {
        // ignore
      }
    }
  }
}

function setRawFlag(key: string, value: string): void {
  if (typeof window === 'undefined') return;
  try {
    if (localStorage.getItem(key) === value) return;
    localStorage.setItem(key, value);
  } catch {
    evictHeavyCaches(key);
    try {
      localStorage.setItem(key, value);
    } catch {
      // Non-fatal if browser blocks storage completely
    }
  }
}

// Safe localStorage accessor with in-memory cache backing
function getItem<T>(key: string, fallback: T): T {
  if (memoryCache.has(key)) {
    return memoryCache.get(key) as T;
  }
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return fallback;
    const parsed = JSON.parse(raw) as T;
    memoryCache.set(key, parsed);
    return parsed;
  } catch (err) {
    console.warn(`Error reading ${key} from localStorage:`, err);
    return fallback;
  }
}

function setItem<T>(key: string, value: T, notify: boolean = true): boolean {
  const prevInMemory = memoryCache.get(key);
  memoryCache.set(key, value);
  const stripState = { stripped: false };

  if (typeof window === 'undefined') return false;

  try {
    const cacheSafeValue = stripHeavyDataUrlsForCache(value, stripState);
    const serialized = JSON.stringify(cacheSafeValue);
    const existing = localStorage.getItem(key);

    if (existing === serialized && prevInMemory !== undefined) {
      return stripState.stripped;
    }

    try {
      localStorage.setItem(key, serialized);
    } catch {
      // Evict other bulky collection caches and retry once before dropping localStorage backup for this key
      evictHeavyCaches(key);
      try {
        localStorage.setItem(key, serialized);
      } catch {
        try {
          localStorage.removeItem(key);
        } catch {
          // ignore
        }
        console.warn(`Skipped localStorage persistence for ${key} (quota limit); keeping live data in memory & Firestore.`);
      }
    }

    if (notify) {
      setTimeout(() => {
        window.dispatchEvent(new CustomEvent('emiliatex_storage_update', { detail: { key } }));
      }, 0);
    }
  } catch (err) {
    console.warn(`Cache sync notice for ${key}:`, err);
  }
  return stripState.stripped;
}

// Track IDs that have been explicitly deleted so fallback data never resurrects them
export function getDeletedMatchIds(): string[] {
  return getItem<string[]>(KEYS.DELETED_MATCH_IDS, []);
}

export function markMatchAsDeleted(id: string): void {
  const current = getDeletedMatchIds();
  if (!current.includes(id)) {
    setItem(KEYS.DELETED_MATCH_IDS, [...current, id]);
  }
}

export function getDeletedQuinielaIds(): string[] {
  return getItem<string[]>(KEYS.DELETED_QUINIELA_IDS, []);
}

export function markQuinielaAsDeleted(id: string): void {
  const current = getDeletedQuinielaIds();
  if (!current.includes(id)) {
    setItem(KEYS.DELETED_QUINIELA_IDS, [...current, id]);
  }
}

export function getDeletedClientWorkIds(): string[] {
  return getItem<string[]>(KEYS.DELETED_CLIENT_WORK_IDS, []);
}

export function markClientWorkAsDeleted(id: string): void {
  const current = getDeletedClientWorkIds();
  if (!current.includes(id)) {
    setItem(KEYS.DELETED_CLIENT_WORK_IDS, [...current, id]);
  }
}

export function unmarkClientWorkAsDeleted(id: string): void {
  const current = getDeletedClientWorkIds();
  if (current.includes(id)) {
    setItem(KEYS.DELETED_CLIENT_WORK_IDS, current.filter(x => x !== id));
  }
}

export function getDeletedTournamentPhotoIds(): string[] {
  return getItem<string[]>(KEYS.DELETED_TOURNAMENT_PHOTO_IDS, []);
}

export function markTournamentPhotoAsDeleted(id: string): void {
  const current = getDeletedTournamentPhotoIds();
  if (!current.includes(id)) {
    setItem(KEYS.DELETED_TOURNAMENT_PHOTO_IDS, [...current, id]);
  }
}

export function unmarkTournamentPhotoAsDeleted(id: string): void {
  const current = getDeletedTournamentPhotoIds();
  if (current.includes(id)) {
    setItem(KEYS.DELETED_TOURNAMENT_PHOTO_IDS, current.filter(x => x !== id));
  }
}

// Recursively remove undefined fields so Firestore doesn't reject document writes with "Unsupported field value: undefined"
export function cleanFirestoreData<T>(obj: T): any {
  if (obj === null || obj === undefined) {
    return null;
  }
  if (Array.isArray(obj)) {
    return obj
      .filter(item => item !== undefined)
      .map(item => cleanFirestoreData(item));
  }
  if (typeof obj === 'object' && !(obj instanceof Date)) {
    const clean: Record<string, any> = {};
    for (const [k, v] of Object.entries(obj)) {
      if (v !== undefined) {
        const cleanedVal = cleanFirestoreData(v);
        if (cleanedVal !== undefined) {
          clean[k] = cleanedVal;
        }
      }
    }
    return clean;
  }
  return obj;
}

// ---------------- PRODUCTS ----------------

export function getProducts(): Product[] {
  const isInitialized = typeof window !== 'undefined' && localStorage.getItem(KEYS.INITIALIZED_PRODUCTS) === 'true';
  return getItem<Product[]>(KEYS.PRODUCTS, isInitialized ? [] : initialProducts);
}

export async function saveProduct(product: Product): Promise<Product[]> {
  try {
    await setDoc(doc(db, 'products', product.id), cleanFirestoreData(product));
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `products/${product.id}`);
  }

  const current = getProducts();
  const existsIndex = current.findIndex(p => p.id === product.id);
  let updated: Product[];
  if (existsIndex >= 0) {
    updated = [...current];
    updated[existsIndex] = product;
  } else {
    updated = [product, ...current];
  }
  const stripped = setItem(KEYS.PRODUCTS, updated);
  markCacheFresh(KEYS.PRODUCTS, stripped);
  notifyCollectionSubscribers(KEYS.PRODUCTS, updated);

  return updated;
}

export async function deleteProduct(id: string): Promise<Product[]> {
  try {
    await deleteDoc(doc(db, 'products', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `products/${id}`);
  }

  const current = getProducts();
  const updated = current.filter(p => p.id !== id);
  const stripped = setItem(KEYS.PRODUCTS, updated);
  markCacheFresh(KEYS.PRODUCTS, stripped);
  notifyCollectionSubscribers(KEYS.PRODUCTS, updated);

  return updated;
}

// ---------------- MATCHES & JORNADAS ----------------

export function getMatchJornada(match: TournamentMatch): string {
  if (match.jornada !== undefined && match.jornada !== null && String(match.jornada).trim() !== '') {
    const val = String(match.jornada).trim();
    if (!isNaN(Number(val))) {
      return `Jornada ${Number(val)}`;
    }
    return val.toLowerCase().startsWith('jornada') ? val : `Jornada ${val}`;
  }

  // Fallback: extract from phase or stage if mentions "jornada", "fecha", "fecha X"
  const combined = `${match.phase || ''} ${match.stage || ''}`;
  const found = combined.match(/(?:jornada|fecha|round)\s*(\d+)/i);
  if (found) {
    return `Jornada ${found[1]}`;
  }

  // Default to Jornada 1
  return 'Jornada 1';
}

export function getAvailableJornadas(matches: TournamentMatch[]): string[] {
  if (!matches || matches.length === 0) return ['Jornada 1'];
  
  const set = new Set<string>();
  for (const m of matches) {
    set.add(getMatchJornada(m));
  }
  
  // Sort jornadas logically: Jornada 1, Jornada 2, etc.
  return Array.from(set).sort((a, b) => {
    const numA = parseInt(a.replace(/[^0-9]/g, ''), 10);
    const numB = parseInt(b.replace(/[^0-9]/g, ''), 10);
    if (!isNaN(numA) && !isNaN(numB)) {
      return numA - numB;
    }
    return a.localeCompare(b);
  });
}

export function getActiveOrLatestJornada(matches: TournamentMatch[]): string {
  const jornadas = getAvailableJornadas(matches);
  if (jornadas.length === 0) return 'Jornada 1';

  // 1. Look for a jornada with "live" matches
  const liveMatch = matches.find(m => m.status === 'live');
  if (liveMatch) return getMatchJornada(liveMatch);

  // 2. Look for a jornada with "upcoming" matches
  const upcomingMatch = matches.find(m => m.status === 'upcoming');
  if (upcomingMatch) return getMatchJornada(upcomingMatch);

  // 3. Otherwise return the latest jornada in chronological order
  return jornadas[jornadas.length - 1];
}

export function getMatches(): TournamentMatch[] {
  const isInitialized = typeof window !== 'undefined' && localStorage.getItem(KEYS.INITIALIZED_MATCHES) === 'true';
  const rawList = getItem<TournamentMatch[]>(KEYS.MATCHES, isInitialized ? [] : initialMatches);
  const deletedIds = getDeletedMatchIds();
  if (deletedIds.length === 0) return rawList;
  return rawList.filter(m => !deletedIds.includes(m.id));
}

export async function saveMatch(match: TournamentMatch): Promise<TournamentMatch[]> {
  // Write to Firestore FIRST so a quota/permission error never leaves phantom matches in localStorage
  try {
    await setDoc(doc(db, 'matches', match.id), cleanFirestoreData(match));
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `matches/${match.id}`);
  }

  const current = getMatches();
  const existsIndex = current.findIndex(m => m.id === match.id);
  let updated: TournamentMatch[];
  if (existsIndex >= 0) {
    updated = [...current];
    updated[existsIndex] = match;
  } else {
    updated = [match, ...current];
  }
  
  // If previously marked deleted, unmark
  const deletedIds = getDeletedMatchIds();
  if (deletedIds.includes(match.id)) {
    setItem(KEYS.DELETED_MATCH_IDS, deletedIds.filter(id => id !== match.id));
  }
  
  if (typeof window !== 'undefined') {
    setRawFlag(KEYS.INITIALIZED_MATCHES, 'true');
  }
  setItem(KEYS.MATCHES, updated);
  notifyCollectionSubscribers(KEYS.MATCHES, updated);

  return updated;
}

export async function deleteMatch(id: string): Promise<TournamentMatch[]> {
  try {
    await deleteDoc(doc(db, 'matches', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `matches/${id}`);
  }

  // Permanently record as deleted
  markMatchAsDeleted(id);
  if (typeof window !== 'undefined') {
    setRawFlag(KEYS.INITIALIZED_MATCHES, 'true');
  }

  const current = getMatches();
  const updated = current.filter(p => p.id !== id);
  setItem(KEYS.MATCHES, updated);
  notifyCollectionSubscribers(KEYS.MATCHES, updated);

  // Purge all predictions referencing this deleted match across all participants and drafts
  try {
    purgeMatchPredictionsFromAll(id, updated).catch(err => {
      console.warn('Error auto-purging predictions for deleted match:', err);
    });
  } catch {
    // non-blocking
  }

  return updated;
}

export async function deleteAllMatches(): Promise<TournamentMatch[]> {
  const current = getMatches();
  for (const m of current) {
    markMatchAsDeleted(m.id);
    try {
      await deleteDoc(doc(db, 'matches', m.id));
    } catch (err) {
      console.warn(`Error deleting match ${m.id} in Firestore:`, err);
    }
  }
  if (typeof window !== 'undefined') {
    setRawFlag(KEYS.INITIALIZED_MATCHES, 'true');
  }
  setItem(KEYS.MATCHES, []);

  try {
    purgeAllOrphanedPredictions([]).catch(err => {
      console.warn('Error purging all predictions:', err);
    });
  } catch (err) {
    // non-blocking
  }

  return [];
}

// ---------------- PLAYERS ----------------

export function getPlayers(): Player[] {
  const isInitialized = typeof window !== 'undefined' && localStorage.getItem(KEYS.INITIALIZED_PLAYERS) === 'true';
  const stored = getItem<Player[]>(KEYS.PLAYERS, isInitialized ? [] : initialPlayers);
  if (stored && stored.length > 0 && stored.length < initialPlayers.length) {
    const existingIds = new Set(stored.map(p => p.id));
    const merged = [...stored];
    for (const initP of initialPlayers) {
      if (!existingIds.has(initP.id)) {
        merged.push(initP);
      }
    }
    return merged;
  }
  return stored;
}

export async function savePlayer(player: Player): Promise<Player[]> {
  try {
    await setDoc(doc(db, 'players', player.id), cleanFirestoreData(player));
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `players/${player.id}`);
  }

  const current = getPlayers();
  const existsIndex = current.findIndex(p => p.id === player.id);
  let updated: Player[];
  if (existsIndex >= 0) {
    updated = [...current];
    updated[existsIndex] = player;
  } else {
    updated = [player, ...current];
  }
  const stripped = setItem(KEYS.PLAYERS, updated);
  markCacheFresh(KEYS.PLAYERS, stripped);
  notifyCollectionSubscribers(KEYS.PLAYERS, updated);

  return updated;
}

export async function deletePlayer(id: string): Promise<Player[]> {
  try {
    await deleteDoc(doc(db, 'players', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `players/${id}`);
  }

  const current = getPlayers();
  const updated = current.filter(p => p.id !== id);
  const stripped = setItem(KEYS.PLAYERS, updated);
  markCacheFresh(KEYS.PLAYERS, stripped);
  notifyCollectionSubscribers(KEYS.PLAYERS, updated);

  return updated;
}

// ---------------- ACADEMIES ----------------

export function getAcademies(): Academy[] {
  return getItem<Academy[]>(KEYS.ACADEMIES, initialAcademies);
}

export async function saveAcademy(academy: Academy): Promise<Academy[]> {
  try {
    const cleanData = cleanFirestoreData(academy);
    await setDoc(doc(db, 'academies', academy.id), cleanData);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `academies/${academy.id}`);
  }

  const current = getAcademies();
  const existsIndex = current.findIndex(a => a.id === academy.id);
  let updated: Academy[];
  if (existsIndex >= 0) {
    updated = [...current];
    updated[existsIndex] = academy;
  } else {
    updated = [...current, academy];
  }
  const stripped = setItem(KEYS.ACADEMIES, updated);
  markCacheFresh(KEYS.ACADEMIES, stripped);
  notifyCollectionSubscribers(KEYS.ACADEMIES, updated);

  return updated;
}

export async function deleteAcademy(id: string): Promise<Academy[]> {
  try {
    await deleteDoc(doc(db, 'academies', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `academies/${id}`);
  }

  const current = getAcademies();
  const updated = current.filter(a => a.id !== id);
  const stripped = setItem(KEYS.ACADEMIES, updated);
  markCacheFresh(KEYS.ACADEMIES, stripped);
  notifyCollectionSubscribers(KEYS.ACADEMIES, updated);

  return updated;
}

export interface ComputedStandingsAcademy extends Academy {
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDiff: number;
  points: number;
}

/**
 * Computes official standings (PJ, PG, PE, PP, GF, GC, DG, PTS) dynamically
 * from finished and live tournament matches.
 */
export function normalizeTeamName(name?: string): string {
  if (!name) return '';
  return name
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');
}

/**
 * Normalizes category strings (e.g., 'Sub-15', 'Sub 15', 'sub-15' -> 'sub-15')
 */
export function normalizeCategory(cat?: any): string {
  if (!cat) return '';
  if (Array.isArray(cat)) {
    return cat.length > 0 ? normalizeCategory(cat[0]) : '';
  }
  const str = typeof cat === 'string' ? cat : String(cat);
  return str.trim().toLowerCase().replace(/[\s_]+/g, '-');
}

/**
 * Strict team matching: Matches exclusively by ID or exact normalized name.
 * Avoids dangerous substring collisions (e.g., prevents 'Atlético Los Andes' matching 'Atlético Dorado').
 */
export function isTeamMatch(
  matchTeamId: string | undefined,
  matchTeamName: string | undefined,
  acadId: string,
  acadNormName: string
): boolean {
  if (matchTeamId && acadId && matchTeamId === acadId) return true;
  if (!matchTeamName || !acadNormName) return false;
  return normalizeTeamName(matchTeamName) === acadNormName;
}

export function isAcademyRegisteredInCategory(acad: Academy, category?: string): boolean {
  if (!category || category === 'all') return true;
  const targetNorm = normalizeCategory(category);
  if (!targetNorm) return true;

  if (Array.isArray(acad.categories) && acad.categories.length > 0) {
    return acad.categories.some(c => normalizeCategory(c) === targetNorm);
  }
  if (acad.category) {
    if (Array.isArray(acad.category)) {
      return (acad.category as any).some((c: any) => normalizeCategory(c) === targetNorm);
    }
    return normalizeCategory(acad.category) === targetNorm;
  }
  return normalizeCategory('Sub-15') === targetNorm;
}

/**
 * Computes official standings (PJ, PG, PE, PP, GF, GC, DG, PTS) dynamically
 * from finished and live tournament matches with strict category isolation.
 *
 * CRITICAL AUDIT RULE:
 * If a category is specified (e.g., 'Sub-15'), ONLY academies registered in that
 * category appear in its standings, and stats are EXCLUSIVELY computed from matches
 * belonging to that category. A registered academy that does NOT have that category
 * enabled will NEVER be pulled into its standings table.
 */
export function computeAcademyStandings(
  academies: Academy[],
  matches: TournamentMatch[],
  category?: string
): ComputedStandingsAcademy[] {
  // 1. Build a unified registry of clubs: registered academies + truly unregistered teams present in matches
  const academyMap = new Map<string, Academy>();
  const registeredAcademyIds = new Set<string>();
  const registeredAcademyNormNames = new Set<string>();

  // Add registered academies
  for (const acad of academies) {
    if (acad && acad.name) {
      academyMap.set(acad.id, acad);
      registeredAcademyIds.add(acad.id);
      registeredAcademyNormNames.add(normalizeTeamName(acad.name));
    }
  }

  // Discover and add any external/unregistered teams referenced in matches
  for (const m of matches) {
    if (m.homeAcademyName) {
      const homeNorm = normalizeTeamName(m.homeAcademyName);
      const exists = Array.from(academyMap.values()).some(
        a => (m.homeAcademyId && a.id === m.homeAcademyId) || normalizeTeamName(a.name) === homeNorm
      );
      if (!exists) {
        const id = m.homeAcademyId || `acad-${homeNorm.replace(/[^a-z0-9]/g, '-') || Date.now()}`;
        const matchCat = (m.category as TournamentCategory) || 'Sub-15';
        academyMap.set(id, {
          id,
          name: m.homeAcademyName,
          acronym: m.homeAcademyName.slice(0, 3).toUpperCase(),
          logo: m.homeLogo || 'https://images.unsplash.com/photo-1579952363873-27f3bade9f55?w=150&auto=format&fit=crop&q=80',
          city: 'Torneo Élite',
          coach: '',
          category: matchCat,
          categories: [matchCat],
          played: 0,
          won: 0,
          drawn: 0,
          lost: 0,
          goalsFor: 0,
          goalsAgainst: 0,
          points: 0
        });
      }
    }

    if (m.awayAcademyName) {
      const awayNorm = normalizeTeamName(m.awayAcademyName);
      const exists = Array.from(academyMap.values()).some(
        a => (m.awayAcademyId && a.id === m.awayAcademyId) || normalizeTeamName(a.name) === awayNorm
      );
      if (!exists) {
        const id = m.awayAcademyId || `acad-${awayNorm.replace(/[^a-z0-9]/g, '-') || Date.now()}`;
        const matchCat = (m.category as TournamentCategory) || 'Sub-15';
        academyMap.set(id, {
          id,
          name: m.awayAcademyName,
          acronym: m.awayAcademyName.slice(0, 3).toUpperCase(),
          logo: m.awayLogo || 'https://images.unsplash.com/photo-1522778119026-d647f0596c20?w=150&auto=format&fit=crop&q=80',
          city: 'Torneo Élite',
          coach: '',
          category: matchCat,
          categories: [matchCat],
          played: 0,
          won: 0,
          drawn: 0,
          lost: 0,
          goalsFor: 0,
          goalsAgainst: 0,
          points: 0
        });
      }
    }
  }

  const allAcademies = Array.from(academyMap.values());
  const isSpecificCategory = Boolean(category && category !== 'all');
  const targetCategoryNorm = isSpecificCategory ? normalizeCategory(category) : '';

  const findRegisteredAcademy = (teamId?: string, teamName?: string): Academy | undefined => {
    const teamNorm = normalizeTeamName(teamName);
    return academies.find(a => isTeamMatch(teamId, teamName, a.id, normalizeTeamName(a.name)) || (teamNorm && normalizeTeamName(a.name) === teamNorm));
  };

  // 2. Filter academies strictly by category registration
  const matchingAcademies = allAcademies.filter(acad => {
    if (!isSpecificCategory) return true;

    const isKnownRegistered =
      registeredAcademyIds.has(acad.id) ||
      registeredAcademyNormNames.has(normalizeTeamName(acad.name));

    if (isKnownRegistered) {
      // Registered academies MUST explicitly have this category enabled
      return isAcademyRegisteredInCategory(acad, category);
    }

    // Only unregistered synthetic clubs discovered from matches are checked by match category
    const acadNorm = normalizeTeamName(acad.name);
    return matches.some(m => {
      const mCatNorm = normalizeCategory(m.category || 'Sub-15');
      if (mCatNorm !== targetCategoryNorm) return false;
      return isTeamMatch(m.homeAcademyId, m.homeAcademyName, acad.id, acadNorm) ||
             isTeamMatch(m.awayAcademyId, m.awayAcademyName, acad.id, acadNorm);
    });
  });

  // 3. Identify all valid finished / live matches strictly for this scope
  const validMatches = matches.filter(m => {
    if (isSpecificCategory) {
      const mCatNorm = normalizeCategory(m.category || 'Sub-15');
      if (mCatNorm !== targetCategoryNorm) {
        return false;
      }
      // If a team in the match is a registered academy that does NOT have this category enabled, exclude the stray match
      if (academies.length > 0) {
        const regHome = findRegisteredAcademy(m.homeAcademyId, m.homeAcademyName);
        if (regHome && !isAcademyRegisteredInCategory(regHome, category)) {
          return false;
        }
        const regAway = findRegisteredAcademy(m.awayAcademyId, m.awayAcademyName);
        if (regAway && !isAcademyRegisteredInCategory(regAway, category)) {
          return false;
        }
      }
    }
    const status = String(m.status || '').toLowerCase().trim();
    const isFinished = status === 'finished' || status === 'finalizado' || status === 'terminado' || status === 'concluido' || status === 'completado';
    const isLive = status === 'live' || status === 'en vivo' || status === 'en_vivo';
    const hasScores = m.homeScore !== undefined && m.homeScore !== null && 
                      m.awayScore !== undefined && m.awayScore !== null && 
                      !isNaN(Number(m.homeScore)) && !isNaN(Number(m.awayScore));

    return (isFinished || isLive) && hasScores;
  });

  // 4. Compute stats for each matching academy
  const computed: ComputedStandingsAcademy[] = matchingAcademies.map(acad => {
    const acadNormName = normalizeTeamName(acad.name);
    let played = 0;
    let won = 0;
    let drawn = 0;
    let lost = 0;
    let goalsFor = 0;
    let goalsAgainst = 0;

    for (const m of validMatches) {
      const isHome = isTeamMatch(m.homeAcademyId, m.homeAcademyName, acad.id, acadNormName);
      const isAway = isTeamMatch(m.awayAcademyId, m.awayAcademyName, acad.id, acadNormName);

      if (isHome) {
        played++;
        const h = Number(m.homeScore || 0);
        const a = Number(m.awayScore || 0);
        goalsFor += h;
        goalsAgainst += a;
        if (h > a) won++;
        else if (h === a) drawn++;
        else lost++;
      } else if (isAway) {
        played++;
        const h = Number(m.homeScore || 0);
        const a = Number(m.awayScore || 0);
        goalsFor += a;
        goalsAgainst += h;
        if (a > h) won++;
        else if (a === h) drawn++;
        else lost++;
      }
    }

    // STRICT CATEGORY AUDIT:
    // If a specific category is requested, stats are 100% computed from matches in that category.
    // If the academy hasn't played in this category, played = 0 and points = 0.
    let finalPlayed = played;
    let finalWon = won;
    let finalDrawn = drawn;
    let finalLost = lost;
    let finalGoalsFor = goalsFor;
    let finalGoalsAgainst = goalsAgainst;
    let finalPoints = won * 3 + drawn;

    // Only if general 'all' is requested AND there are literally 0 finished matches in the entire tournament,
    // preserve initial mock demo stats for initial setup preview
    if (!isSpecificCategory && validMatches.length === 0 && played === 0) {
      finalPlayed = acad.played || 0;
      finalWon = acad.won || 0;
      finalDrawn = acad.drawn || 0;
      finalLost = acad.lost || 0;
      finalGoalsFor = acad.goalsFor || 0;
      finalGoalsAgainst = acad.goalsAgainst || 0;
      finalPoints = acad.points || (finalWon * 3 + finalDrawn);
    }

    const finalGoalDiff = finalGoalsFor - finalGoalsAgainst;

    return {
      ...acad,
      played: finalPlayed,
      won: finalWon,
      drawn: finalDrawn,
      lost: finalLost,
      goalsFor: finalGoalsFor,
      goalsAgainst: finalGoalsAgainst,
      goalDiff: finalGoalDiff,
      points: finalPoints
    };
  });

  // 5. Official Sort: Points DESC, GoalDiff DESC, GoalsFor DESC, Won DESC, Name ASC
  computed.sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points;
    if (b.goalDiff !== a.goalDiff) return b.goalDiff - a.goalDiff;
    if (b.goalsFor !== a.goalsFor) return b.goalsFor - a.goalsFor;
    if (b.won !== a.won) return b.won - a.won;
    return a.name.localeCompare(b.name);
  });

  return computed;
}

/**
 * Persist computed standings across all academies to localStorage & Firestore,
 * ensuring each category has its own audited standings and stats breakdown.
 */
export async function syncAcademyStandingsToStorage(
  academies: Academy[],
  matches: TournamentMatch[]
): Promise<Academy[]> {
  // 1. Compute category-specific standings for each tournament category
  const categoryStandingsMap: Record<string, Map<string, ComputedStandingsAcademy>> = {};
  for (const cat of TOURNAMENT_CATEGORIES) {
    const list = computeAcademyStandings(academies, matches, cat);
    const map = new Map<string, ComputedStandingsAcademy>();
    list.forEach(item => map.set(item.id, item));
    categoryStandingsMap[cat] = map;
  }

  // 2. Compute overall standings
  const overallStandings = computeAcademyStandings(academies, matches, 'all');
  const overallMap = new Map<string, ComputedStandingsAcademy>();
  overallStandings.forEach(item => overallMap.set(item.id, item));

  // 3. Update academies with separated per-category stats
  const updated: Academy[] = academies.map(acad => {
    const overall = overallMap.get(acad.id);

    const categoryStats: Record<string, {
      played: number;
      won: number;
      drawn: number;
      lost: number;
      goalsFor: number;
      goalsAgainst: number;
      points: number;
    }> = {};

    for (const cat of TOURNAMENT_CATEGORIES) {
      const catData = categoryStandingsMap[cat]?.get(acad.id);
      if (catData) {
        categoryStats[cat] = {
          played: catData.played,
          won: catData.won,
          drawn: catData.drawn,
          lost: catData.lost,
          goalsFor: catData.goalsFor,
          goalsAgainst: catData.goalsAgainst,
          points: catData.points
        };
      }
    }

    return {
      id: acad.id,
      name: acad.name,
      acronym: acad.acronym,
      logo: acad.logo,
      city: acad.city,
      coach: acad.coach,
      category: acad.category,
      categories: acad.categories,
      played: overall?.played ?? (acad.played || 0),
      won: overall?.won ?? (acad.won || 0),
      drawn: overall?.drawn ?? (acad.drawn || 0),
      lost: overall?.lost ?? (acad.lost || 0),
      goalsFor: overall?.goalsFor ?? (acad.goalsFor || 0),
      goalsAgainst: overall?.goalsAgainst ?? (acad.goalsAgainst || 0),
      points: overall?.points ?? (acad.points || 0),
      foundationYear: acad.foundationYear,
      primaryColor: acad.primaryColor,
      categoryStats
    };
  });

  const prevMap = new Map<string, Academy>();
  academies.forEach(a => prevMap.set(a.id, a));

  const changedAcademies: Academy[] = [];
  for (const acad of updated) {
    const prev = prevMap.get(acad.id);
    const statsUnchanged =
      prev &&
      (prev.played || 0) === acad.played &&
      (prev.won || 0) === acad.won &&
      (prev.drawn || 0) === acad.drawn &&
      (prev.lost || 0) === acad.lost &&
      (prev.goalsFor || 0) === acad.goalsFor &&
      (prev.goalsAgainst || 0) === acad.goalsAgainst &&
      (prev.points || 0) === acad.points &&
      JSON.stringify(prev.categoryStats || {}) === JSON.stringify(acad.categoryStats || {});
    if (!statsUnchanged) {
      changedAcademies.push(acad);
    }
  }

  const stripped = setItem(KEYS.ACADEMIES, updated);
  markCacheFresh(KEYS.ACADEMIES, stripped);
  notifyCollectionSubscribers(KEYS.ACADEMIES, updated);

  // Only authenticated admins may update academies in Firestore, and only write academies whose stats changed
  if (auth.currentUser && changedAcademies.length > 0) {
    for (const acad of changedAcademies) {
      try {
        await updateDoc(doc(db, 'academies', acad.id), cleanFirestoreData({
          played: acad.played,
          won: acad.won,
          drawn: acad.drawn,
          lost: acad.lost,
          goalsFor: acad.goalsFor,
          goalsAgainst: acad.goalsAgainst,
          points: acad.points,
          categoryStats: acad.categoryStats,
        }));
      } catch (err) {
        console.warn(`Error updating academy ${acad.id} standings in Firestore:`, err);
      }
    }
  }

  return updated;
}

/**
 * Mark all matches of a specified jornada as finished and sync both tournament & quiniela points
 */
export async function finishJornadaMatches(
  jornada: string,
  matches: TournamentMatch[],
  academies: Academy[]
): Promise<{ updatedMatches: TournamentMatch[]; updatedAcademies: Academy[]; updatedQuinielas: QuinielaEntry[] }> {
  const updatedMatches = matches.map(m => {
    if (getMatchJornada(m) === jornada) {
      return {
        ...m,
        status: 'finished' as const,
        homeScore: Number(m.homeScore ?? 0),
        awayScore: Number(m.awayScore ?? 0)
      };
    }
    return m;
  });

  setItem(KEYS.MATCHES, updatedMatches);

  // Write updated matches to Firestore
  for (const m of updatedMatches) {
    if (getMatchJornada(m) === jornada) {
      try {
        await setDoc(doc(db, 'matches', m.id), cleanFirestoreData(m));
      } catch (err) {
        console.warn(`Error updating match ${m.id} in Firestore:`, err);
      }
    }
  }

  // Sync academy standings
  const updatedAcademies = await syncAcademyStandingsToStorage(academies, updatedMatches);

  // Recalculate Quinielas
  const updatedQuinielas = await recalculateAllQuinielas(updatedMatches);

  return { updatedMatches, updatedAcademies, updatedQuinielas };
}

/**
 * Recalculate and synchronize both tournament academy standings and quinielas in one unified operation
 */
export async function recalculateAllStandingsAndQuinielas(
  matches: TournamentMatch[],
  academies: Academy[]
): Promise<{ updatedAcademies: Academy[]; updatedQuinielas: QuinielaEntry[] }> {
  const updatedAcademies = await syncAcademyStandingsToStorage(academies, matches);
  const updatedQuinielas = await recalculateAllQuinielas(matches);
  return { updatedAcademies, updatedQuinielas };
}

// ---------------- ORDERS & QUOTATIONS ----------------

export function getOrders(): OrderQuotation[] {
  return getItem<OrderQuotation[]>(KEYS.ORDERS, initialOrders);
}

export async function addOrder(order: OrderQuotation): Promise<OrderQuotation[]> {
  const current = getOrders();
  const updated = [order, ...current];
  setItem(KEYS.ORDERS, updated);

  try {
    await setDoc(doc(db, 'orders', order.id), cleanFirestoreData(order));
  } catch (err) {
    // Orders creation is public, catch and report if error
    console.error('Error saving order to Firestore:', err);
  }

  return updated;
}

export async function updateOrderStatus(id: string, status: OrderStatus): Promise<OrderQuotation[]> {
  const current = getOrders();
  const updated = current.map(o => (o.id === id ? { ...o, status } : o));
  setItem(KEYS.ORDERS, updated);

  try {
    await updateDoc(doc(db, 'orders', id), { status });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `orders/${id}`);
  }

  return updated;
}

export async function deleteOrder(id: string): Promise<OrderQuotation[]> {
  const current = getOrders();
  const updated = current.filter(o => o.id !== id);
  setItem(KEYS.ORDERS, updated);

  try {
    await deleteDoc(doc(db, 'orders', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `orders/${id}`);
  }

  return updated;
}

// ---------------- SETTINGS ----------------

export function getSettings(): AppSettings {
  const current = getItem<AppSettings>(KEYS.SETTINGS, initialSettings);
  return {
    ...initialSettings,
    ...current,
    emailContact: current.emailContact && current.emailContact !== 'contacto@emiliatex.com'
      ? current.emailContact
      : initialSettings.emailContact,
    address: current.address && current.address !== 'Zona Industrial Textil, Medellín / Bogotá, Colombia'
      ? current.address
      : initialSettings.address,
    companyLogoUrl: (current.companyLogoUrl && !current.companyLogoUrl.includes('potent-quest-cq6d2'))
      ? current.companyLogoUrl
      : '/assets/emiliatex-logo.jpg'
  };
}

export async function saveSettings(settings: AppSettings): Promise<AppSettings> {
  setItem(KEYS.SETTINGS, settings);

  try {
    await setDoc(doc(db, 'settings', 'global'), cleanFirestoreData(settings), { merge: true });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'settings/global');
  }

  return settings;
}

// ---------------- SAMPLE DATA RESET / SEED ----------------

export function resetSampleData(): void {
  setItem(KEYS.PRODUCTS, initialProducts);
  setItem(KEYS.MATCHES, initialMatches);
  setItem(KEYS.PLAYERS, initialPlayers);
  setItem(KEYS.ACADEMIES, initialAcademies);
  setItem(KEYS.ORDERS, initialOrders);
  setItem(KEYS.SETTINGS, initialSettings);
}

// Seed initial data to Firestore ONLY when manually requested and collection is empty (bounded with limit(1))
export async function seedInitialFirestoreData(): Promise<void> {
  if (!auth.currentUser) return;

  try {
    if (localStorage.getItem(KEYS.INITIALIZED_PRODUCTS) !== 'true') {
      const prodSnap = await getDocs(query(collection(db, 'products'), limit(1)));
      if (prodSnap.empty) {
        for (const prod of initialProducts) {
          await setDoc(doc(db, 'products', prod.id), cleanFirestoreData(prod));
        }
      }
      setRawFlag(KEYS.INITIALIZED_PRODUCTS, 'true');
    }

    if (localStorage.getItem(KEYS.INITIALIZED_MATCHES) !== 'true') {
      const matchSnap = await getDocs(query(collection(db, 'matches'), limit(1)));
      if (matchSnap.empty) {
        for (const match of initialMatches) {
          await setDoc(doc(db, 'matches', match.id), cleanFirestoreData(match));
        }
      }
      setRawFlag(KEYS.INITIALIZED_MATCHES, 'true');
    }

    if (localStorage.getItem(KEYS.INITIALIZED_PLAYERS) !== 'true') {
      const plySnap = await getDocs(query(collection(db, 'players'), limit(1)));
      if (plySnap.empty) {
        for (const player of initialPlayers) {
          await setDoc(doc(db, 'players', player.id), cleanFirestoreData(player));
        }
      }
      setRawFlag(KEYS.INITIALIZED_PLAYERS, 'true');
    }

    if (localStorage.getItem(KEYS.INITIALIZED_ACADEMIES) !== 'true') {
      const acadSnap = await getDocs(query(collection(db, 'academies'), limit(1)));
      if (acadSnap.empty) {
        for (const acad of initialAcademies) {
          await setDoc(doc(db, 'academies', acad.id), cleanFirestoreData(acad));
        }
      }
      setRawFlag(KEYS.INITIALIZED_ACADEMIES, 'true');
    }

    const settingsDoc = await getDoc(doc(db, 'settings', 'global'));
    if (!settingsDoc.exists()) {
      await setDoc(doc(db, 'settings', 'global'), cleanFirestoreData(initialSettings));
    }

    if (localStorage.getItem(KEYS.INITIALIZED_TOURNAMENT_PHOTOS) !== 'true') {
      const photoSnap = await getDocs(query(collection(db, 'tournament_photos'), limit(1)));
      if (photoSnap.empty) {
        for (const photo of initialTournamentPhotos) {
          await setDoc(doc(db, 'tournament_photos', photo.id), cleanFirestoreData(photo));
        }
      }
      setRawFlag(KEYS.INITIALIZED_TOURNAMENT_PHOTOS, 'true');
    }
  } catch (err) {
    console.warn('Seed operation skipped or restricted:', err);
  }
}

// ---------------- QUOTA-OPTIMIZED LISTENERS & CACHED QUERIES ----------------

// Generic TTL-cached one-time fetch + shared subscriber registry (avoids permanent onSnapshot & duplicate reads)
function subscribeWithTtlFetch<T>(
  key: string,
  firestoreQuery: Query,
  transformDocs: (docs: any[]) => T,
  getLocalFallback: () => T,
  initFlagKey: string | null,
  callback: (data: T) => void,
  forceRefresh: boolean = false
): () => void {
  const unreg = registerCollectionSubscriber(key, callback);
  const ttlMs = CACHE_TTL_MS[key] || 5 * 60 * 1000;

  if (!forceRefresh && isCacheFresh(key, ttlMs)) {
    callback(getLocalFallback());
    return unreg;
  }

  let fetchPromise = inFlightFetches.get(key);
  if (!fetchPromise) {
    fetchPromise = getDocs(firestoreQuery)
      .then((snapshot) => {
        const result = transformDocs(snapshot.docs);
        if (initFlagKey && typeof window !== 'undefined') {
          setRawFlag(initFlagKey, 'true');
        }
        const stripped = setItem(key, result, false);
        markCacheFresh(key, stripped);
        notifyCollectionSubscribers(key, result);
        return result;
      })
      .catch((error) => {
        console.warn(`${key} fetch notice:`, error?.message || error);
        const fallback = getLocalFallback();
        notifyCollectionSubscribers(key, fallback);
        return fallback;
      })
      .finally(() => {
        inFlightFetches.delete(key);
      });
    inFlightFetches.set(key, fetchPromise);
  } else if (memoryCache.has(key)) {
    callback(getLocalFallback());
  }

  return unreg;
}

// Generic shared ref-counted onSnapshot for truly real-time collections (matches, settings, orders)
function subscribeSharedSnapshot<T>(
  key: string,
  attachListener: (onData: (data: T) => void) => () => void,
  getLocalFallback: () => T,
  callback: (data: T) => void
): () => void {
  const unreg = registerCollectionSubscriber(key, callback);

  if (memoryCache.has(key)) {
    callback(getLocalFallback());
  }

  const existing = activeSnapshots.get(key);
  if (existing) {
    existing.refCount += 1;
  } else {
    const unsub = attachListener((data) => {
      notifyCollectionSubscribers(key, data);
    });
    activeSnapshots.set(key, { unsub, refCount: 1 });
  }

  return () => {
    unreg();
    const entry = activeSnapshots.get(key);
    if (entry) {
      entry.refCount -= 1;
      if (entry.refCount <= 0) {
        entry.unsub();
        activeSnapshots.delete(key);
      }
    }
  };
}

export function subscribeProducts(callback: (products: Product[]) => void, forceRefresh = false): () => void {
  return subscribeWithTtlFetch<Product[]>(
    KEYS.PRODUCTS,
    query(collection(db, 'products'), limit(100)),
    (docs) => docs.map(d => d.data() as Product),
    getProducts,
    KEYS.INITIALIZED_PRODUCTS,
    callback,
    forceRefresh
  );
}

export function subscribeMatches(callback: (matches: TournamentMatch[]) => void): () => void {
  return subscribeSharedSnapshot<TournamentMatch[]>(
    KEYS.MATCHES,
    (emit) =>
      onSnapshot(
        query(collection(db, 'matches'), limit(400)),
        (snapshot) => {
          const deletedIds = getDeletedMatchIds();
          const allMatches = snapshot.docs.map(d => d.data() as TournamentMatch);
          const activeMatches = allMatches.filter(m => !deletedIds.includes(m.id));
          if (typeof window !== 'undefined') {
            setRawFlag(KEYS.INITIALIZED_MATCHES, 'true');
          }
          setItem(KEYS.MATCHES, activeMatches, false);
          emit(activeMatches);
        },
        (error) => {
          console.warn('Matches subscription notice:', error.message);
          emit(getMatches());
        }
      ),
    getMatches,
    callback
  );
}

export function subscribePlayers(callback: (players: Player[]) => void, forceRefresh = false): () => void {
  return subscribeWithTtlFetch<Player[]>(
    KEYS.PLAYERS,
    query(collection(db, 'players'), limit(500)),
    (docs) => docs.map(d => d.data() as Player),
    getPlayers,
    KEYS.INITIALIZED_PLAYERS,
    callback,
    forceRefresh
  );
}

export function subscribeAcademies(callback: (academies: Academy[]) => void, forceRefresh = false): () => void {
  return subscribeWithTtlFetch<Academy[]>(
    KEYS.ACADEMIES,
    query(collection(db, 'academies'), limit(100)),
    (docs) => docs.map(d => d.data() as Academy),
    getAcademies,
    KEYS.INITIALIZED_ACADEMIES,
    callback,
    forceRefresh
  );
}

export function subscribeOrders(callback: (orders: OrderQuotation[]) => void): () => void {
  if (!auth.currentUser) {
    callback(getOrders());
    return () => {};
  }
  return subscribeSharedSnapshot<OrderQuotation[]>(
    KEYS.ORDERS,
    (emit) =>
      onSnapshot(
        query(collection(db, 'orders'), limit(150)),
        (snapshot) => {
          const orders = snapshot.docs.map(d => d.data() as OrderQuotation);
          setItem(KEYS.ORDERS, orders, false);
          emit(orders);
        },
        (error) => {
          console.info('Orders access notice:', error.message);
          emit(getOrders());
        }
      ),
    getOrders,
    callback
  );
}

export function subscribeSettings(callback: (settings: AppSettings) => void): () => void {
  return subscribeSharedSnapshot<AppSettings>(
    KEYS.SETTINGS,
    (emit) =>
      onSnapshot(
        doc(db, 'settings', 'global'),
        (snapshot) => {
          if (snapshot.exists()) {
            const settings = snapshot.data() as AppSettings;
            setItem(KEYS.SETTINGS, settings, false);
            emit(settings);
          } else {
            emit(getSettings());
          }
        },
        (error) => {
          console.warn('Settings subscription notice:', error.message);
          emit(getSettings());
        }
      ),
    getSettings,
    callback
  );
}

// ---------------- QUINIELAS ----------------

export interface MatchPointsResult {
  exactHit: boolean;
  outcomeHit: boolean;
  points: number;
  description: string;
}

export function evaluateMatchPrediction(
  prediction: MatchPredictionScore | undefined,
  actualMatch: TournamentMatch
): MatchPointsResult {
  if (!prediction) {
    return { exactHit: false, outcomeHit: false, points: 0, description: 'Sin pronóstico' };
  }

  // A match is evaluated if it is finished or live with recorded scores
  const homeScoreValid = actualMatch.homeScore !== undefined && actualMatch.homeScore !== null && !isNaN(Number(actualMatch.homeScore));
  const awayScoreValid = actualMatch.awayScore !== undefined && actualMatch.awayScore !== null && !isNaN(Number(actualMatch.awayScore));
  const statusClean = String(actualMatch.status || '').toLowerCase().trim();
  const isFinished = statusClean === 'finished' || statusClean === 'finalizado' || statusClean === 'terminado' || statusClean === 'concluido' || statusClean === 'completado';
  const isLive = statusClean === 'live' || statusClean === 'en vivo' || statusClean === 'en_vivo';
  const isEvaluated = (isFinished || isLive) && homeScoreValid && awayScoreValid;

  if (!isEvaluated || !homeScoreValid || !awayScoreValid) {
    return { exactHit: false, outcomeHit: false, points: 0, description: 'Pendiente' };
  }

  const predHome = Number(prediction.homeScore ?? 0);
  const predAway = Number(prediction.awayScore ?? 0);
  const actualHome = Number(actualMatch.homeScore ?? 0);
  const actualAway = Number(actualMatch.awayScore ?? 0);

  const exact = predHome === actualHome && predAway === actualAway;
  if (exact) {
    return { exactHit: true, outcomeHit: true, points: 5, description: '¡Marcador Exacto (+5 pts)!' };
  }

  const predictedOutcome = Math.sign(predHome - predAway);
  const actualOutcome = Math.sign(actualHome - actualAway);

  if (predictedOutcome === actualOutcome) {
    return { exactHit: false, outcomeHit: true, points: 2, description: '¡Acierto Ganador/Empate (+2 pts)!' };
  }

  return { exactHit: false, outcomeHit: false, points: 0, description: 'Sin acierto (0 pts)' };
}

export function computeTotalQuinielaStats(
  predictions: Record<string, MatchPredictionScore> | undefined,
  matches: TournamentMatch[]
): { totalPoints: number; exactHitsCount: number; outcomeHitsCount: number } {
  let totalPoints = 0;
  let exactHitsCount = 0;
  let outcomeHitsCount = 0;

  if (!predictions) {
    return { totalPoints: 0, exactHitsCount: 0, outcomeHitsCount: 0 };
  }

  for (const match of matches) {
    const pred = predictions[match.id];
    if (pred) {
      const res = evaluateMatchPrediction(pred, match);
      totalPoints += res.points;
      if (res.exactHit) exactHitsCount++;
      else if (res.outcomeHit) outcomeHitsCount++;
    }
  }

  return { totalPoints, exactHitsCount, outcomeHitsCount };
}

export function getQuinielas(): QuinielaEntry[] {
  const isInitialized = typeof window !== 'undefined' && localStorage.getItem(KEYS.INITIALIZED_QUINIELAS) === 'true';
  const raw = getItem<QuinielaEntry[]>(KEYS.QUINIELAS, isInitialized ? [] : initialQuinielas);
  const deletedIds = getDeletedQuinielaIds();
  const deletedMatchIds = new Set(getDeletedMatchIds());

  const filtered = deletedIds.length === 0 ? raw : raw.filter(q => !deletedIds.includes(q.id));

  // Purge any predictions whose matches were permanently marked deleted
  if (deletedMatchIds.size > 0) {
    return filtered.map(q => {
      if (!q.predictions) return q;
      let hasOrphan = false;
      const cleanPreds: Record<string, MatchPredictionScore> = {};
      for (const [mId, score] of Object.entries(q.predictions)) {
        if (!deletedMatchIds.has(mId)) {
          cleanPreds[mId] = score;
        } else {
          hasOrphan = true;
        }
      }
      return hasOrphan ? { ...q, predictions: cleanPreds } : q;
    });
  }

  return filtered;
}

export function getUserSavedQuiniela(): { userName: string; userPhone: string; predictions: Record<string, MatchPredictionScore> } | null {
  const data = getItem<{ userName: string; userPhone: string; predictions: Record<string, MatchPredictionScore> } | null>(KEYS.USER_QUINIELA, null);
  if (!data || !data.predictions) return data;
  const deletedMatchIds = new Set(getDeletedMatchIds());
  if (deletedMatchIds.size > 0) {
    let hasOrphan = false;
    const cleanPreds: Record<string, MatchPredictionScore> = {};
    for (const [mId, score] of Object.entries(data.predictions)) {
      if (!deletedMatchIds.has(mId)) {
        cleanPreds[mId] = score;
      } else {
        hasOrphan = true;
      }
    }
    if (hasOrphan) {
      data.predictions = cleanPreds;
    }
  }
  return data;
}

export function saveUserLocalQuiniela(data: { userName: string; userPhone: string; predictions: Record<string, MatchPredictionScore> }): void {
  // Strip deleted matches before saving local draft
  const deletedMatchIds = new Set(getDeletedMatchIds());
  if (data.predictions && deletedMatchIds.size > 0) {
    const cleanPreds: Record<string, MatchPredictionScore> = {};
    for (const [mId, score] of Object.entries(data.predictions)) {
      if (!deletedMatchIds.has(mId)) {
        cleanPreds[mId] = score;
      }
    }
    data.predictions = cleanPreds;
  }
  setItem(KEYS.USER_QUINIELA, data);
}

export async function saveQuiniela(entry: QuinielaEntry): Promise<QuinielaEntry[]> {
  if (typeof window !== 'undefined') {
    setRawFlag(KEYS.INITIALIZED_QUINIELAS, 'true');
  }

  // If was previously marked deleted, unmark
  const deletedIds = getDeletedQuinielaIds();
  if (deletedIds.includes(entry.id)) {
    setItem(KEYS.DELETED_QUINIELA_IDS, deletedIds.filter(id => id !== entry.id));
  }

  // Strip deleted matches and non-existent matches from predictions before persisting
  const currentMatches = getMatches();
  const validMatchIds = new Set(currentMatches.map(m => m.id));
  const deletedMatchIds = new Set(getDeletedMatchIds());

  if (entry.predictions) {
    const clean: Record<string, MatchPredictionScore> = {};
    for (const [mId, score] of Object.entries(entry.predictions)) {
      if (validMatchIds.has(mId) && !deletedMatchIds.has(mId)) {
        clean[mId] = score;
      }
    }
    entry.predictions = clean;
  }

  // Recalculate stats based on clean predictions
  const stats = computeTotalQuinielaStats(entry.predictions, currentMatches);
  entry.totalPoints = stats.totalPoints;
  entry.exactHitsCount = stats.exactHitsCount;
  entry.outcomeHitsCount = stats.outcomeHitsCount;

  const current = getQuinielas();
  const existsIndex = current.findIndex(q => q.id === entry.id || (q.userPhone && q.userPhone === entry.userPhone));
  let updated: QuinielaEntry[];
  if (existsIndex >= 0) {
    updated = [...current];
    updated[existsIndex] = { ...updated[existsIndex], ...entry, updatedAt: new Date().toISOString() };
  } else {
    updated = [entry, ...current];
  }

  // Sort by points descending
  updated.sort((a, b) => b.totalPoints - a.totalPoints || b.exactHitsCount - a.exactHitsCount);
  const stripped = setItem(KEYS.QUINIELAS, updated);
  markCacheFresh(KEYS.QUINIELAS, stripped);
  notifyCollectionSubscribers(KEYS.QUINIELAS, updated);

  try {
    await setDoc(doc(db, 'quinielas', entry.id), cleanFirestoreData(entry));
  } catch (err) {
    console.warn('Firestore Quiniela write notice:', err);
  }

  return updated;
}

export async function deleteQuiniela(id: string): Promise<QuinielaEntry[]> {
  // Mark permanently as deleted
  markQuinielaAsDeleted(id);
  if (typeof window !== 'undefined') {
    setRawFlag(KEYS.INITIALIZED_QUINIELAS, 'true');
  }

  const current = getQuinielas();
  const updated = current.filter(q => q.id !== id);
  const stripped = setItem(KEYS.QUINIELAS, updated);
  markCacheFresh(KEYS.QUINIELAS, stripped);
  notifyCollectionSubscribers(KEYS.QUINIELAS, updated);

  try {
    await deleteDoc(doc(db, 'quinielas', id));
  } catch (err) {
    console.warn('Firestore Quiniela delete notice:', err);
  }

  return updated;
}

export async function deleteAllQuinielas(): Promise<QuinielaEntry[]> {
  if (typeof window !== 'undefined') {
    setRawFlag(KEYS.INITIALIZED_QUINIELAS, 'true');
  }

  const current = getQuinielas();
  current.forEach(q => markQuinielaAsDeleted(q.id));
  setItem(KEYS.QUINIELAS, []);
  markCacheFresh(KEYS.QUINIELAS, false);
  notifyCollectionSubscribers(KEYS.QUINIELAS, []);

  for (const q of current) {
    try {
      await deleteDoc(doc(db, 'quinielas', q.id));
    } catch (err) {
      console.warn('Firestore Quiniela delete notice:', err);
    }
  }

  return [];
}

export async function deleteSampleQuinielas(): Promise<QuinielaEntry[]> {
  const sampleIds = ['quiniela-dt-ramirez', 'quiniela-marcos-fan', 'quiniela-laura-academia', 'quiniela-valencia-cf'];
  if (typeof window !== 'undefined') {
    setRawFlag(KEYS.INITIALIZED_QUINIELAS, 'true');
  }

  sampleIds.forEach(id => markQuinielaAsDeleted(id));
  const current = getQuinielas();
  const updated = current.filter(q => !sampleIds.includes(q.id));
  const stripped = setItem(KEYS.QUINIELAS, updated);
  markCacheFresh(KEYS.QUINIELAS, stripped);
  notifyCollectionSubscribers(KEYS.QUINIELAS, updated);

  for (const id of sampleIds) {
    try {
      await deleteDoc(doc(db, 'quinielas', id));
    } catch {
      // ignore
    }
  }

  return updated;
}

/**
 * Recalculates all participants' scores, simultaneously pruning any orphaned predictions
 * for matches that were deleted from the tournament.
 */
export async function recalculateAllQuinielas(
  matches: TournamentMatch[],
  entriesList?: QuinielaEntry[]
): Promise<QuinielaEntry[]> {
  let sourceEntries = entriesList && entriesList.length > 0 ? [...entriesList] : getQuinielas();

  // Only read remote quinielas if not passed in and local cache is stale
  if ((!entriesList || entriesList.length === 0) && !isCacheFresh(KEYS.QUINIELAS, CACHE_TTL_MS[KEYS.QUINIELAS])) {
    try {
      const snap = await getDocs(query(collection(db, 'quinielas'), limit(200)));
      if (!snap.empty) {
        const firestoreList = snap.docs.map(d => ({ ...d.data(), id: d.id } as QuinielaEntry));
        const deletedIds = getDeletedQuinielaIds();
        const map = new Map<string, QuinielaEntry>();
        firestoreList.filter(q => !deletedIds.includes(q.id)).forEach(q => map.set(q.id, q));
        sourceEntries.filter(q => !deletedIds.includes(q.id)).forEach(q => map.set(q.id, q));
        sourceEntries = Array.from(map.values());
      }
    } catch (err) {
      console.warn('Could not fetch remote quinielas during recalculate:', err);
    }
  }

  const validMatchIds = new Set(matches.map(m => m.id));
  const deletedMatchIds = new Set(getDeletedMatchIds());

  // Also clean local user draft predictions if needed
  const userSaved = getUserSavedQuiniela();
  if (userSaved && userSaved.predictions) {
    let hadOrphans = false;
    const cleanPreds: Record<string, MatchPredictionScore> = {};
    for (const [mId, score] of Object.entries(userSaved.predictions)) {
      if (validMatchIds.has(mId) && !deletedMatchIds.has(mId)) {
        cleanPreds[mId] = score;
      } else {
        hadOrphans = true;
      }
    }
    if (hadOrphans) {
      saveUserLocalQuiniela({ ...userSaved, predictions: cleanPreds });
    }
  }

  const changedEntries: QuinielaEntry[] = [];

  const updated = sourceEntries.map(entry => {
    const prevPreds = entry.predictions || {};
    const sanitized: Record<string, MatchPredictionScore> = {};
    let predsChanged = false;
    for (const [mId, pred] of Object.entries(prevPreds)) {
      if (validMatchIds.has(mId) && !deletedMatchIds.has(mId)) {
        sanitized[mId] = pred;
      } else {
        predsChanged = true;
      }
    }

    const stats = computeTotalQuinielaStats(sanitized, matches);
    const scoreChanged =
      entry.totalPoints !== stats.totalPoints ||
      entry.exactHitsCount !== stats.exactHitsCount ||
      entry.outcomeHitsCount !== stats.outcomeHitsCount;

    if (!predsChanged && !scoreChanged) {
      return entry;
    }

    const nextEntry: QuinielaEntry = {
      ...entry,
      predictions: sanitized,
      totalPoints: stats.totalPoints,
      exactHitsCount: stats.exactHitsCount,
      outcomeHitsCount: stats.outcomeHitsCount,
      updatedAt: new Date().toISOString()
    };
    changedEntries.push(nextEntry);
    return nextEntry;
  });

  updated.sort((a, b) => 
    b.totalPoints - a.totalPoints || 
    b.exactHitsCount - a.exactHitsCount || 
    b.outcomeHitsCount - a.outcomeHitsCount ||
    a.userName.localeCompare(b.userName)
  );

  const stripped = setItem(KEYS.QUINIELAS, updated);
  markCacheFresh(KEYS.QUINIELAS, stripped);
  notifyCollectionSubscribers(KEYS.QUINIELAS, updated);

  // Only write entries whose points or predictions actually changed
  for (const entry of changedEntries) {
    try {
      await setDoc(doc(db, 'quinielas', entry.id), cleanFirestoreData(entry));
    } catch (err) {
      console.warn('Firestore Quiniela recalculate write notice:', err);
    }
  }

  return updated;
}

/**
 * Purge predictions for a single deleted match from all participants across Firestore & localStorage
 */
export async function purgeMatchPredictionsFromAll(
  deletedMatchId: string,
  updatedMatches: TournamentMatch[]
): Promise<QuinielaEntry[]> {
  // Purge from local user draft if present
  const userSaved = getUserSavedQuiniela();
  if (userSaved && userSaved.predictions && userSaved.predictions[deletedMatchId]) {
    const updatedUserPreds = { ...userSaved.predictions };
    delete updatedUserPreds[deletedMatchId];
    saveUserLocalQuiniela({
      ...userSaved,
      predictions: updatedUserPreds
    });
  }

  // Recalculating with the updatedMatches automatically strips all predictions for deletedMatchId
  return await recalculateAllQuinielas(updatedMatches);
}

/**
 * Scan all quinielas and strip any prediction for matches that are not in currentMatches
 */
export async function purgeAllOrphanedPredictions(
  currentMatches: TournamentMatch[]
): Promise<QuinielaEntry[]> {
  return await recalculateAllQuinielas(currentMatches);
}

export function subscribeQuinielas(callback: (quinielas: QuinielaEntry[]) => void, forceRefresh = false): () => void {
  return subscribeWithTtlFetch<QuinielaEntry[]>(
    KEYS.QUINIELAS,
    query(collection(db, 'quinielas'), limit(200)),
    (docs) => {
      const deletedIds = getDeletedQuinielaIds();
      const currentMatches = getMatches();
      const validMatchIds = new Set(currentMatches.map(m => m.id));
      const deletedMatchIds = new Set(getDeletedMatchIds());

      if (docs.length === 0) return getQuinielas();

      const list = docs
        .map(d => {
          const entry = { ...d.data(), id: d.id } as QuinielaEntry;
          if (entry.predictions) {
            const cleanPreds: Record<string, MatchPredictionScore> = {};
            let hasOrphan = false;
            for (const [mId, score] of Object.entries(entry.predictions)) {
              if (validMatchIds.has(mId) && !deletedMatchIds.has(mId)) {
                cleanPreds[mId] = score;
              } else {
                hasOrphan = true;
              }
            }
            if (hasOrphan) {
              entry.predictions = cleanPreds;
            }
          }
          return entry;
        })
        .filter(q => !deletedIds.includes(q.id));

      list.sort((a, b) => b.totalPoints - a.totalPoints || b.exactHitsCount - a.exactHitsCount);
      return list;
    },
    getQuinielas,
    KEYS.INITIALIZED_QUINIELAS,
    callback,
    forceRefresh
  );
}

// ---------------- CLIENT WORKS GALLERY ----------------
export function getClientWorks(): ClientWorkItem[] {
  const isInitialized = typeof window !== 'undefined' && localStorage.getItem(KEYS.INITIALIZED_CLIENT_WORKS) === 'true';
  const stored = getItem<ClientWorkItem[]>(KEYS.CLIENT_WORKS, isInitialized ? [] : initialClientWorks);
  const deletedIds = getDeletedClientWorkIds();
  if (deletedIds.length === 0) return stored;
  return stored.filter(item => !deletedIds.includes(item.id));
}

export async function saveClientWork(item: ClientWorkItem): Promise<ClientWorkItem[]> {
  try {
    await setDoc(doc(db, 'client_works', item.id), cleanFirestoreData(item));
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `client_works/${item.id}`);
  }

  unmarkClientWorkAsDeleted(item.id);
  const current = getClientWorks();
  const existsIdx = current.findIndex(w => w.id === item.id);
  let updated: ClientWorkItem[];
  if (existsIdx >= 0) {
    updated = [...current];
    updated[existsIdx] = item;
  } else {
    updated = [item, ...current];
  }
  if (typeof window !== 'undefined') {
    setRawFlag(KEYS.INITIALIZED_CLIENT_WORKS, 'true');
  }
  const stripped = setItem(KEYS.CLIENT_WORKS, updated);
  markCacheFresh(KEYS.CLIENT_WORKS, stripped);
  notifyCollectionSubscribers(KEYS.CLIENT_WORKS, updated);

  return updated;
}

export async function deleteClientWork(id: string): Promise<ClientWorkItem[]> {
  try {
    await deleteDoc(doc(db, 'client_works', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `client_works/${id}`);
  }
  try {
    await deleteDoc(doc(db, 'clientWorks', id));
  } catch {
    // Ignore alias if absent
  }

  markClientWorkAsDeleted(id);
  const current = getClientWorks();
  const updated = current.filter(w => w.id !== id);
  if (typeof window !== 'undefined') {
    setRawFlag(KEYS.INITIALIZED_CLIENT_WORKS, 'true');
  }
  const stripped = setItem(KEYS.CLIENT_WORKS, updated);
  markCacheFresh(KEYS.CLIENT_WORKS, stripped);
  notifyCollectionSubscribers(KEYS.CLIENT_WORKS, updated);

  return updated;
}

export function subscribeClientWorks(callback: (items: ClientWorkItem[]) => void, forceRefresh = false): () => void {
  return subscribeWithTtlFetch<ClientWorkItem[]>(
    KEYS.CLIENT_WORKS,
    query(collection(db, 'client_works'), limit(120)),
    (docs) => {
      const deletedIds = getDeletedClientWorkIds();
      if (docs.length === 0) return getClientWorks().filter(w => !deletedIds.includes(w.id));
      return docs
        .map(d => ({ ...d.data(), id: d.id } as ClientWorkItem))
        .filter(w => !deletedIds.includes(w.id));
    },
    () => {
      const deletedIds = getDeletedClientWorkIds();
      return getClientWorks().filter(w => !deletedIds.includes(w.id));
    },
    KEYS.INITIALIZED_CLIENT_WORKS,
    callback,
    forceRefresh
  );
}

// ---------------- TOURNAMENT PHOTOS (SOCIAL GALLERY) ----------------

export function getTournamentPhotos(): TournamentPhoto[] {
  const deletedIds = getDeletedTournamentPhotoIds();
  const stored = getItem<TournamentPhoto[] | null>(KEYS.TOURNAMENT_PHOTOS, null);
  if (stored !== null) {
    return stored.filter(p => !deletedIds.includes(p.id));
  }
  return initialTournamentPhotos.filter(p => !deletedIds.includes(p.id));
}

export async function saveTournamentPhoto(photo: TournamentPhoto): Promise<TournamentPhoto[]> {
  try {
    await setDoc(doc(db, 'tournament_photos', photo.id), cleanFirestoreData(photo));
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `tournament_photos/${photo.id}`);
  }

  unmarkTournamentPhotoAsDeleted(photo.id);
  const current = getTournamentPhotos();
  const existsIdx = current.findIndex(p => p.id === photo.id);
  let updated: TournamentPhoto[];
  if (existsIdx >= 0) {
    updated = [...current];
    updated[existsIdx] = photo;
  } else {
    updated = [photo, ...current];
  }

  if (typeof window !== 'undefined') {
    setRawFlag(KEYS.INITIALIZED_TOURNAMENT_PHOTOS, 'true');
  }
  const stripped = setItem(KEYS.TOURNAMENT_PHOTOS, updated);
  markCacheFresh(KEYS.TOURNAMENT_PHOTOS, stripped);
  notifyCollectionSubscribers(KEYS.TOURNAMENT_PHOTOS, updated);

  return updated;
}

export async function deleteTournamentPhoto(id: string): Promise<TournamentPhoto[]> {
  try {
    await deleteDoc(doc(db, 'tournament_photos', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `tournament_photos/${id}`);
  }
  try {
    await deleteDoc(doc(db, 'tournamentPhotos', id));
  } catch {
    // Ignore alias
  }

  markTournamentPhotoAsDeleted(id);
  const current = getTournamentPhotos();
  const updated = current.filter(p => p.id !== id);
  if (typeof window !== 'undefined') {
    setRawFlag(KEYS.INITIALIZED_TOURNAMENT_PHOTOS, 'true');
  }
  const stripped = setItem(KEYS.TOURNAMENT_PHOTOS, updated);
  markCacheFresh(KEYS.TOURNAMENT_PHOTOS, stripped);
  notifyCollectionSubscribers(KEYS.TOURNAMENT_PHOTOS, updated);

  return updated;
}

export function getLikedTournamentPhotoIds(): string[] {
  return getItem<string[]>(KEYS.LIKED_TOURNAMENT_PHOTO_IDS, []);
}

export async function toggleLikeTournamentPhoto(photoId: string): Promise<{ liked: boolean; count: number }> {
  const currentLikes = getLikedTournamentPhotoIds();
  const alreadyLiked = currentLikes.includes(photoId);
  const nextLiked = !alreadyLiked;

  const nextLikedIds = nextLiked
    ? [...currentLikes, photoId]
    : currentLikes.filter(id => id !== photoId);
  setItem(KEYS.LIKED_TOURNAMENT_PHOTO_IDS, nextLikedIds);

  const photos = getTournamentPhotos();
  const target = photos.find(p => p.id === photoId);
  let newCount = target ? (target.likesCount || 0) : 0;
  if (nextLiked) {
    newCount += 1;
  } else {
    newCount = Math.max(0, newCount - 1);
  }

  if (target) {
    target.likesCount = newCount;
    const stripped = setItem(KEYS.TOURNAMENT_PHOTOS, photos);
    markCacheFresh(KEYS.TOURNAMENT_PHOTOS, stripped);
    notifyCollectionSubscribers(KEYS.TOURNAMENT_PHOTOS, photos);
  }

  // Update in Firestore
  try {
    const docRef = doc(db, 'tournament_photos', photoId);
    await updateDoc(docRef, { likesCount: newCount });
  } catch {
    try {
      if (target) {
        await setDoc(doc(db, 'tournament_photos', photoId), cleanFirestoreData({ ...target, likesCount: newCount }), { merge: true });
      }
    } catch {
      // offline fallback
    }
  }

  return { liked: nextLiked, count: newCount };
}

export function subscribeTournamentPhotos(callback: (photos: TournamentPhoto[]) => void, forceRefresh = false): () => void {
  return subscribeWithTtlFetch<TournamentPhoto[]>(
    KEYS.TOURNAMENT_PHOTOS,
    query(collection(db, 'tournament_photos'), limit(150)),
    (docs) => {
      const deletedIds = getDeletedTournamentPhotoIds();
      if (docs.length === 0) {
        return getTournamentPhotos()
          .filter(p => !deletedIds.includes(p.id))
          .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
      }
      return docs
        .map(d => ({ ...d.data(), id: d.id } as TournamentPhoto))
        .filter(p => !deletedIds.includes(p.id))
        .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
    },
    () => {
      const deletedIds = getDeletedTournamentPhotoIds();
      return getTournamentPhotos()
        .filter(p => !deletedIds.includes(p.id))
        .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
    },
    KEYS.INITIALIZED_TOURNAMENT_PHOTOS,
    callback,
    forceRefresh
  );
}

// ---------------- WHATSAPP HELPER ----------------
export function formatWhatsAppLink(phone: string, text: string): string {
  const cleanPhone = phone.replace(/[^0-9]/g, '');
  const encodedText = encodeURIComponent(text);
  return `https://wa.me/${cleanPhone}?text=${encodedText}`;
}

// ---------------- TIME FORMATTER (12-Hour AM/PM) ----------------
export function formatMatchTime(timeStr?: string): string {
  if (!timeStr) return '';
  const clean = timeStr.replace(/\s*hrs\.?/i, '').replace(/\s*horas?/i, '').trim();
  if (!clean) return '';

  // If already formatted with AM/PM
  if (/am|pm/i.test(clean)) {
    return clean.toUpperCase();
  }

  // Check for 24-hour military pattern "HH:mm" or "H:mm"
  const match = clean.match(/^(\d{1,2}):(\d{2})$/);
  if (match) {
    let hours = parseInt(match[1], 10);
    const minutes = match[2];
    if (!isNaN(hours)) {
      const period = hours >= 12 ? 'PM' : 'AM';
      hours = hours % 12;
      if (hours === 0) hours = 12;
      return `${hours}:${minutes} ${period}`;
    }
  }

  return clean;
}
