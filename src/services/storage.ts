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
import { 
  Product, 
  TournamentMatch, 
  Player, 
  Academy, 
  OrderQuotation, 
  AppSettings, 
  OrderStatus, 
  QuinielaEntry, 
  MatchPredictionScore, 
  TournamentCategory, 
  ClientWorkItem, 
  TOURNAMENT_CATEGORIES, 
  TournamentPhoto 
} from '../types';
import { 
  initialProducts, 
  initialMatches, 
  initialPlayers, 
  initialAcademies, 
  initialSettings,
  initialTournamentPhotos
} from '../data/initialData';

const KEYS = {
  PRODUCTS: 'products',
  MATCHES: 'matches',
  PLAYERS: 'players',
  ACADEMIES: 'academies',
  ORDERS: 'orders',
  SETTINGS: 'settings',
  QUINIELAS: 'quinielas',
  CLIENT_WORKS: 'client_works',
  TOURNAMENT_PHOTOS: 'tournament_photos',
  // Strictly browser-local UI preferences / draft state (never tournament standings/matches)
  USER_QUINIELA: 'emiliatex_user_quiniela_v1',
  LIKED_TOURNAMENT_PHOTO_IDS: 'emiliatex_liked_tournament_photo_ids_v1',
};

// In-memory primary cache backed 100% by Firestore (zero localStorage for tournament/cloud data)
const memoryCache = new Map<string, unknown>();
const collectionSubscribers = new Map<string, Set<(data: any) => void>>();
const activeSnapshots = new Map<string, { unsub: () => void; refCount: number }>();
const inFlightFetches = new Map<string, Promise<unknown>>();

// Live Firestore sync error reporting (e.g. QuotaExceeded / Network / Permission issues)
let lastSyncError: string | null = null;
const syncErrorSubscribers = new Set<(error: string | null) => void>();

export function reportFirestoreSyncError(error: unknown, contextPath: string): void {
  const rawMessage = error instanceof Error ? error.message : String(error);
  const isQuota =
    rawMessage.includes('Quota exceeded') ||
    rawMessage.includes('RESOURCE_EXHAUSTED') ||
    rawMessage.includes('resource-exhausted');

  const friendlyMessage = isQuota
    ? 'Se alcanzó el límite diario gratuito de lecturas/escrituras en Firebase Firestore. La sincronización en la nube se reanudará automáticamente con el reinicio diario o tras actualizar el plan.'
    : `Error de sincronización con Firebase (${contextPath}): ${rawMessage}`;

  lastSyncError = friendlyMessage;
  syncErrorSubscribers.forEach(cb => {
    try {
      cb(lastSyncError);
    } catch {
      // ignore subscriber callback error
    }
  });
}

export function clearFirestoreSyncError(): void {
  if (lastSyncError !== null) {
    lastSyncError = null;
    syncErrorSubscribers.forEach(cb => {
      try {
        cb(null);
      } catch {
        // ignore
      }
    });
  }
}

export function subscribeFirestoreSyncError(callback: (error: string | null) => void): () => void {
  syncErrorSubscribers.add(callback);
  callback(lastSyncError);
  return () => {
    syncErrorSubscribers.delete(callback);
  };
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

function getMemoryCollection<T>(key: string, fallback: T): T {
  if (memoryCache.has(key)) {
    return memoryCache.get(key) as T;
  }
  return fallback;
}

function setMemoryCollection<T>(key: string, value: T, notify: boolean = true): void {
  memoryCache.set(key, value);
  if (notify) {
    notifyCollectionSubscribers(key, value);
  }
}

// Safe localStorage accessor ONLY for browser-local draft/like preferences
function getBrowserPref<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function setBrowserPref<T>(key: string, value: T): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Non-fatal if browser blocks storage or quota is full
  }
}

// Generic shared ref-counted onSnapshot listener for real-time cross-device sync
function subscribeSharedSnapshot<T>(
  key: string,
  attachListener: (onData: (data: T) => void) => () => void,
  getCurrent: () => T,
  callback: (data: T) => void
): () => void {
  const unreg = registerCollectionSubscriber(key, callback);

  if (memoryCache.has(key)) {
    callback(getCurrent());
  }

  const existing = activeSnapshots.get(key);
  if (existing) {
    existing.refCount += 1;
  } else {
    const unsub = attachListener((data) => {
      clearFirestoreSyncError();
      setMemoryCollection(key, data, false);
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

// One-time per-session bounded fetch for heavy/semi-static collections (products, players, galleries)
// Admin mutations still push updates immediately via setMemoryCollection -> notifyCollectionSubscribers
function subscribeSessionCached<T>(
  key: string,
  firestoreQuery: Query,
  transformDocs: (docs: any[]) => T,
  getCurrent: () => T,
  callback: (data: T) => void
): () => void {
  const unreg = registerCollectionSubscriber(key, callback);

  if (memoryCache.has(key)) {
    callback(getCurrent());
    return unreg;
  }

  let fetchPromise = inFlightFetches.get(key);
  if (!fetchPromise) {
    fetchPromise = getDocs(firestoreQuery)
      .then((snapshot) => {
        clearFirestoreSyncError();
        const result = transformDocs(snapshot.docs);
        setMemoryCollection(key, result, false);
        notifyCollectionSubscribers(key, result);
        return result;
      })
      .catch((error) => {
        console.warn(`${key} fetch notice:`, error?.message || error);
        reportFirestoreSyncError(error, key);
        const current = getCurrent();
        notifyCollectionSubscribers(key, current);
        return current;
      })
      .finally(() => {
        inFlightFetches.delete(key);
      });
    inFlightFetches.set(key, fetchPromise);
  }

  return unreg;
}

// Recursively remove undefined fields so Firestore doesn't reject document writes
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
  return getMemoryCollection<Product[]>(KEYS.PRODUCTS, []);
}

export async function saveProduct(product: Product): Promise<Product[]> {
  try {
    await setDoc(doc(db, 'products', product.id), cleanFirestoreData(product));
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `products/${product.id}`);
  }

  const current = getProducts();
  const existsIndex = current.findIndex(p => p.id === product.id);
  const updated = existsIndex >= 0
    ? current.map((p, idx) => (idx === existsIndex ? product : p))
    : [product, ...current];
  setMemoryCollection(KEYS.PRODUCTS, updated);
  return updated;
}

export async function deleteProduct(id: string): Promise<Product[]> {
  try {
    await deleteDoc(doc(db, 'products', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `products/${id}`);
  }

  const updated = getProducts().filter(p => p.id !== id);
  setMemoryCollection(KEYS.PRODUCTS, updated);
  return updated;
}

export function subscribeProducts(callback: (products: Product[]) => void): () => void {
  return subscribeSessionCached<Product[]>(
    KEYS.PRODUCTS,
    query(collection(db, 'products'), limit(100)),
    (docs) => docs.map(d => ({ ...d.data(), id: d.id } as Product)),
    getProducts,
    callback
  );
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

  // Fallback: extract from phase or stage if mentions "jornada", "fecha", "round"
  const combined = `${match.phase || ''} ${match.stage || ''}`;
  const found = combined.match(/(?:jornada|fecha|round)\s*(\d+)/i);
  if (found) {
    return `Jornada ${found[1]}`;
  }

  return 'Jornada 1';
}

function getJornadaSortWeight(label: string): number {
  const num = parseInt(label.replace(/[^0-9]/g, ''), 10);
  if (!isNaN(num)) return num;
  const lower = label.toLowerCase();
  if (lower.includes('octavos')) return 1000;
  if (lower.includes('cuartos')) return 1001;
  if (lower.includes('semifinal')) return 1002;
  if (lower.includes('gran final') || lower === 'final') return 1003;
  if (lower.includes('fase final')) return 1004;
  return 500;
}

export function getAvailableJornadas(matches: TournamentMatch[]): string[] {
  if (!matches || matches.length === 0) return ['Jornada 1'];

  const set = new Set<string>();
  for (const m of matches) {
    set.add(getMatchJornada(m));
  }

  return Array.from(set).sort((a, b) => {
    const weightA = getJornadaSortWeight(a);
    const weightB = getJornadaSortWeight(b);
    if (weightA !== weightB) return weightA - weightB;
    return a.localeCompare(b);
  });
}

export function getActiveOrLatestJornada(matches: TournamentMatch[]): string {
  const jornadas = getAvailableJornadas(matches);
  if (jornadas.length === 0) return 'Jornada 1';

  // Check from newest/highest matchday down so every computer lands on the same active matchday
  const jornadasDesc = [...jornadas].reverse();

  const liveJornada = jornadasDesc.find(j =>
    matches.some(m => getMatchJornada(m) === j && m.status === 'live')
  );
  if (liveJornada) return liveJornada;

  const upcomingJornada = jornadasDesc.find(j =>
    matches.some(m => getMatchJornada(m) === j && m.status === 'upcoming')
  );
  if (upcomingJornada) return upcomingJornada;

  return jornadas[jornadas.length - 1];
}

export function getMatches(): TournamentMatch[] {
  return getMemoryCollection<TournamentMatch[]>(KEYS.MATCHES, []);
}

export async function saveMatch(match: TournamentMatch): Promise<TournamentMatch[]> {
  try {
    await setDoc(doc(db, 'matches', match.id), cleanFirestoreData(match));
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `matches/${match.id}`);
  }

  const current = getMatches();
  const existsIndex = current.findIndex(m => m.id === match.id);
  const updated = existsIndex >= 0
    ? current.map((m, idx) => (idx === existsIndex ? match : m))
    : [match, ...current];
  setMemoryCollection(KEYS.MATCHES, updated);
  return updated;
}

export async function deleteMatch(id: string): Promise<TournamentMatch[]> {
  try {
    await deleteDoc(doc(db, 'matches', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `matches/${id}`);
  }

  const updated = getMatches().filter(m => m.id !== id);
  setMemoryCollection(KEYS.MATCHES, updated);

  // Purge any predictions referencing this deleted match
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
    try {
      await deleteDoc(doc(db, 'matches', m.id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `matches/${m.id}`);
    }
  }
  setMemoryCollection(KEYS.MATCHES, []);

  try {
    purgeAllOrphanedPredictions([]).catch(err => {
      console.warn('Error purging all predictions:', err);
    });
  } catch {
    // non-blocking
  }

  return [];
}

export function subscribeMatches(callback: (matches: TournamentMatch[]) => void): () => void {
  return subscribeSharedSnapshot<TournamentMatch[]>(
    KEYS.MATCHES,
    (emit) =>
      onSnapshot(
        query(collection(db, 'matches'), limit(1200)),
        (snapshot) => {
          emit(snapshot.docs.map(d => ({ ...d.data(), id: d.id } as TournamentMatch)));
        },
        (error) => {
          console.warn('Matches subscription notice:', error.message);
          reportFirestoreSyncError(error, 'matches');
        }
      ),
    getMatches,
    callback
  );
}

// ---------------- PLAYERS ----------------

export function getPlayers(): Player[] {
  return getMemoryCollection<Player[]>(KEYS.PLAYERS, []);
}

export async function savePlayer(player: Player): Promise<Player[]> {
  try {
    await setDoc(doc(db, 'players', player.id), cleanFirestoreData(player));
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `players/${player.id}`);
  }

  const current = getPlayers();
  const existsIndex = current.findIndex(p => p.id === player.id);
  const updated = existsIndex >= 0
    ? current.map((p, idx) => (idx === existsIndex ? player : p))
    : [player, ...current];
  setMemoryCollection(KEYS.PLAYERS, updated);
  return updated;
}

export async function deletePlayer(id: string): Promise<Player[]> {
  try {
    await deleteDoc(doc(db, 'players', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `players/${id}`);
  }

  const updated = getPlayers().filter(p => p.id !== id);
  setMemoryCollection(KEYS.PLAYERS, updated);
  return updated;
}

export function subscribePlayers(callback: (players: Player[]) => void): () => void {
  return subscribeSessionCached<Player[]>(
    KEYS.PLAYERS,
    query(collection(db, 'players'), limit(500)),
    (docs) => docs.map(d => ({ ...d.data(), id: d.id } as Player)),
    getPlayers,
    callback
  );
}

// ---------------- ACADEMIES ----------------

export function getAcademies(): Academy[] {
  return getMemoryCollection<Academy[]>(KEYS.ACADEMIES, []);
}

export async function saveAcademy(academy: Academy): Promise<Academy[]> {
  try {
    await setDoc(doc(db, 'academies', academy.id), cleanFirestoreData(academy));
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `academies/${academy.id}`);
  }

  const current = getAcademies();
  const existsIndex = current.findIndex(a => a.id === academy.id);
  const updated = existsIndex >= 0
    ? current.map((a, idx) => (idx === existsIndex ? academy : a))
    : [...current, academy];
  setMemoryCollection(KEYS.ACADEMIES, updated);
  return updated;
}

export async function deleteAcademy(id: string): Promise<Academy[]> {
  try {
    await deleteDoc(doc(db, 'academies', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `academies/${id}`);
  }

  const updated = getAcademies().filter(a => a.id !== id);
  setMemoryCollection(KEYS.ACADEMIES, updated);
  return updated;
}

export function subscribeAcademies(callback: (academies: Academy[]) => void): () => void {
  return subscribeSharedSnapshot<Academy[]>(
    KEYS.ACADEMIES,
    (emit) =>
      onSnapshot(
        query(collection(db, 'academies'), limit(100)),
        (snapshot) => {
          emit(snapshot.docs.map(d => ({ ...d.data(), id: d.id } as Academy)));
        },
        (error) => {
          console.warn('Academies subscription notice:', error.message);
          reportFirestoreSyncError(error, 'academies');
        }
      ),
    getAcademies,
    callback
  );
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

export function normalizeTeamName(name?: string): string {
  if (!name) return '';
  return name
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');
}

export function normalizeCategory(cat?: any): string {
  if (!cat) return '';
  if (Array.isArray(cat)) {
    return cat.length > 0 ? normalizeCategory(cat[0]) : '';
  }
  const str = typeof cat === 'string' ? cat : String(cat);
  return str.trim().toLowerCase().replace(/[\s_]+/g, '-');
}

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

export function computeAcademyStandings(
  academies: Academy[],
  matches: TournamentMatch[],
  category?: string
): ComputedStandingsAcademy[] {
  const academyMap = new Map<string, Academy>();
  const registeredAcademyIds = new Set<string>();
  const registeredAcademyNormNames = new Set<string>();

  for (const acad of academies) {
    if (acad && acad.name) {
      academyMap.set(acad.id, acad);
      registeredAcademyIds.add(acad.id);
      registeredAcademyNormNames.add(normalizeTeamName(acad.name));
    }
  }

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
    return academies.find(
      a => isTeamMatch(teamId, teamName, a.id, normalizeTeamName(a.name)) || (teamNorm && normalizeTeamName(a.name) === teamNorm)
    );
  };

  const matchingAcademies = allAcademies.filter(acad => {
    if (!isSpecificCategory) return true;

    const isKnownRegistered =
      registeredAcademyIds.has(acad.id) ||
      registeredAcademyNormNames.has(normalizeTeamName(acad.name));

    if (isKnownRegistered) {
      return isAcademyRegisteredInCategory(acad, category);
    }

    const acadNorm = normalizeTeamName(acad.name);
    return matches.some(m => {
      const mCatNorm = normalizeCategory(m.category || 'Sub-15');
      if (mCatNorm !== targetCategoryNorm) return false;
      return isTeamMatch(m.homeAcademyId, m.homeAcademyName, acad.id, acadNorm) ||
             isTeamMatch(m.awayAcademyId, m.awayAcademyName, acad.id, acadNorm);
    });
  });

  const validMatches = matches.filter(m => {
    if (isSpecificCategory) {
      const mCatNorm = normalizeCategory(m.category || 'Sub-15');
      if (mCatNorm !== targetCategoryNorm) {
        return false;
      }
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

    let finalPlayed = played;
    let finalWon = won;
    let finalDrawn = drawn;
    let finalLost = lost;
    let finalGoalsFor = goalsFor;
    let finalGoalsAgainst = goalsAgainst;
    let finalPoints = won * 3 + drawn;

    if (!isSpecificCategory && validMatches.length === 0 && played === 0) {
      finalPlayed = acad.played || 0;
      finalWon = acad.won || 0;
      finalDrawn = acad.drawn || 0;
      finalLost = acad.lost || 0;
      finalGoalsFor = acad.goalsFor || 0;
      finalGoalsAgainst = acad.goalsAgainst || 0;
      finalPoints = acad.points || (finalWon * 3 + finalDrawn);
    }

    return {
      ...acad,
      played: finalPlayed,
      won: finalWon,
      drawn: finalDrawn,
      lost: finalLost,
      goalsFor: finalGoalsFor,
      goalsAgainst: finalGoalsAgainst,
      goalDiff: finalGoalsFor - finalGoalsAgainst,
      points: finalPoints
    };
  });

  computed.sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points;
    if (b.goalDiff !== a.goalDiff) return b.goalDiff - a.goalDiff;
    if (b.goalsFor !== a.goalsFor) return b.goalsFor - a.goalsFor;
    if (b.won !== a.won) return b.won - a.won;
    return a.name.localeCompare(b.name);
  });

  return computed;
}

export async function syncAcademyStandingsToStorage(
  academies: Academy[],
  matches: TournamentMatch[]
): Promise<Academy[]> {
  const categoryStandingsMap: Record<string, Map<string, ComputedStandingsAcademy>> = {};
  for (const cat of TOURNAMENT_CATEGORIES) {
    const list = computeAcademyStandings(academies, matches, cat);
    const map = new Map<string, ComputedStandingsAcademy>();
    list.forEach(item => map.set(item.id, item));
    categoryStandingsMap[cat] = map;
  }

  const overallStandings = computeAcademyStandings(academies, matches, 'all');
  const overallMap = new Map<string, ComputedStandingsAcademy>();
  overallStandings.forEach(item => overallMap.set(item.id, item));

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

  setMemoryCollection(KEYS.ACADEMIES, updated);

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

  for (const m of updatedMatches) {
    if (getMatchJornada(m) === jornada) {
      try {
        await setDoc(doc(db, 'matches', m.id), cleanFirestoreData(m));
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `matches/${m.id}`);
      }
    }
  }

  setMemoryCollection(KEYS.MATCHES, updatedMatches);
  const updatedAcademies = await syncAcademyStandingsToStorage(academies, updatedMatches);
  const updatedQuinielas = await recalculateAllQuinielas(updatedMatches);

  return { updatedMatches, updatedAcademies, updatedQuinielas };
}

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
  return getMemoryCollection<OrderQuotation[]>(KEYS.ORDERS, []);
}

export async function addOrder(order: OrderQuotation): Promise<OrderQuotation[]> {
  try {
    await setDoc(doc(db, 'orders', order.id), cleanFirestoreData(order));
  } catch (err) {
    console.error('Error saving order to Firestore:', err);
  }

  const updated = [order, ...getOrders()];
  setMemoryCollection(KEYS.ORDERS, updated);
  return updated;
}

export async function updateOrderStatus(id: string, status: OrderStatus): Promise<OrderQuotation[]> {
  try {
    await updateDoc(doc(db, 'orders', id), { status });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `orders/${id}`);
  }

  const updated = getOrders().map(o => (o.id === id ? { ...o, status } : o));
  setMemoryCollection(KEYS.ORDERS, updated);
  return updated;
}

export async function deleteOrder(id: string): Promise<OrderQuotation[]> {
  try {
    await deleteDoc(doc(db, 'orders', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `orders/${id}`);
  }

  const updated = getOrders().filter(o => o.id !== id);
  setMemoryCollection(KEYS.ORDERS, updated);
  return updated;
}

export function subscribeOrders(callback: (orders: OrderQuotation[]) => void): () => void {
  if (!auth.currentUser) {
    callback([]);
    return () => {};
  }
  return subscribeSharedSnapshot<OrderQuotation[]>(
    KEYS.ORDERS,
    (emit) =>
      onSnapshot(
        query(collection(db, 'orders'), limit(150)),
        (snapshot) => {
          emit(snapshot.docs.map(d => ({ ...d.data(), id: d.id } as OrderQuotation)));
        },
        (error) => {
          console.info('Orders access notice:', error.message);
        }
      ),
    getOrders,
    callback
  );
}

// ---------------- SETTINGS ----------------

function normalizeSettings(raw?: Partial<AppSettings> | null): AppSettings {
  const current = raw || {};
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

export function getSettings(): AppSettings {
  return normalizeSettings(getMemoryCollection<AppSettings | null>(KEYS.SETTINGS, null));
}

export async function saveSettings(settings: AppSettings): Promise<AppSettings> {
  try {
    await setDoc(doc(db, 'settings', 'global'), cleanFirestoreData(settings), { merge: true });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'settings/global');
  }

  const normalized = normalizeSettings(settings);
  setMemoryCollection(KEYS.SETTINGS, normalized);
  return normalized;
}

export function subscribeSettings(callback: (settings: AppSettings) => void): () => void {
  return subscribeSharedSnapshot<AppSettings>(
    KEYS.SETTINGS,
    (emit) =>
      onSnapshot(
        doc(db, 'settings', 'global'),
        (snapshot) => {
          if (snapshot.exists()) {
            emit(normalizeSettings(snapshot.data() as AppSettings));
          } else {
            emit(getSettings());
          }
        },
        (error) => {
          console.warn('Settings subscription notice:', error.message);
          reportFirestoreSyncError(error, 'settings/global');
        }
      ),
    getSettings,
    callback
  );
}

// ---------------- MANUAL INITIAL SEED TO CLOUD ----------------

export async function seedInitialFirestoreData(): Promise<void> {
  if (!auth.currentUser) return;

  try {
    const prodSnap = await getDocs(query(collection(db, 'products'), limit(1)));
    if (prodSnap.empty) {
      for (const prod of initialProducts) {
        await setDoc(doc(db, 'products', prod.id), cleanFirestoreData(prod));
      }
    }

    const matchSnap = await getDocs(query(collection(db, 'matches'), limit(1)));
    if (matchSnap.empty) {
      for (const match of initialMatches) {
        await setDoc(doc(db, 'matches', match.id), cleanFirestoreData(match));
      }
    }

    const plySnap = await getDocs(query(collection(db, 'players'), limit(1)));
    if (plySnap.empty) {
      for (const player of initialPlayers) {
        await setDoc(doc(db, 'players', player.id), cleanFirestoreData(player));
      }
    }

    const acadSnap = await getDocs(query(collection(db, 'academies'), limit(1)));
    if (acadSnap.empty) {
      for (const acad of initialAcademies) {
        await setDoc(doc(db, 'academies', acad.id), cleanFirestoreData(acad));
      }
    }

    const settingsDoc = await getDoc(doc(db, 'settings', 'global'));
    if (!settingsDoc.exists()) {
      await setDoc(doc(db, 'settings', 'global'), cleanFirestoreData(initialSettings));
    }

    const photoSnap = await getDocs(query(collection(db, 'tournament_photos'), limit(1)));
    if (photoSnap.empty) {
      for (const photo of initialTournamentPhotos) {
        await setDoc(doc(db, 'tournament_photos', photo.id), cleanFirestoreData(photo));
      }
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'seedInitialFirestoreData');
  }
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

  if (predHome === actualHome && predAway === actualAway) {
    return { exactHit: true, outcomeHit: true, points: 5, description: '¡Marcador Exacto (+5 pts)!' };
  }

  if (Math.sign(predHome - predAway) === Math.sign(actualHome - actualAway)) {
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
  return getMemoryCollection<QuinielaEntry[]>(KEYS.QUINIELAS, []);
}

export function getUserSavedQuiniela(): { userName: string; userPhone: string; predictions: Record<string, MatchPredictionScore> } | null {
  return getBrowserPref<{ userName: string; userPhone: string; predictions: Record<string, MatchPredictionScore> } | null>(KEYS.USER_QUINIELA, null);
}

export function saveUserLocalQuiniela(data: { userName: string; userPhone: string; predictions: Record<string, MatchPredictionScore> }): void {
  setBrowserPref(KEYS.USER_QUINIELA, data);
}

export async function saveQuiniela(entry: QuinielaEntry): Promise<QuinielaEntry[]> {
  const currentMatches = getMatches();
  const validMatchIds = new Set(currentMatches.map(m => m.id));

  if (entry.predictions && validMatchIds.size > 0) {
    const clean: Record<string, MatchPredictionScore> = {};
    for (const [mId, score] of Object.entries(entry.predictions)) {
      if (validMatchIds.has(mId)) {
        clean[mId] = score;
      }
    }
    entry.predictions = clean;
  }

  const stats = computeTotalQuinielaStats(entry.predictions, currentMatches);
  entry.totalPoints = stats.totalPoints;
  entry.exactHitsCount = stats.exactHitsCount;
  entry.outcomeHitsCount = stats.outcomeHitsCount;

  try {
    await setDoc(doc(db, 'quinielas', entry.id), cleanFirestoreData(entry));
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `quinielas/${entry.id}`);
  }

  const current = getQuinielas();
  const existsIndex = current.findIndex(q => q.id === entry.id || (q.userPhone && q.userPhone === entry.userPhone));
  let updated: QuinielaEntry[];
  if (existsIndex >= 0) {
    updated = [...current];
    updated[existsIndex] = { ...updated[existsIndex], ...entry, updatedAt: new Date().toISOString() };
  } else {
    updated = [entry, ...current];
  }

  updated.sort((a, b) => b.totalPoints - a.totalPoints || b.exactHitsCount - a.exactHitsCount);
  setMemoryCollection(KEYS.QUINIELAS, updated);
  return updated;
}

export async function deleteQuiniela(id: string): Promise<QuinielaEntry[]> {
  try {
    await deleteDoc(doc(db, 'quinielas', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `quinielas/${id}`);
  }

  const updated = getQuinielas().filter(q => q.id !== id);
  setMemoryCollection(KEYS.QUINIELAS, updated);
  return updated;
}

export async function deleteAllQuinielas(): Promise<QuinielaEntry[]> {
  const current = getQuinielas();
  for (const q of current) {
    try {
      await deleteDoc(doc(db, 'quinielas', q.id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `quinielas/${q.id}`);
    }
  }
  setMemoryCollection(KEYS.QUINIELAS, []);
  return [];
}

export async function deleteSampleQuinielas(): Promise<QuinielaEntry[]> {
  const sampleIds = ['quiniela-dt-ramirez', 'quiniela-marcos-fan', 'quiniela-laura-academia', 'quiniela-valencia-cf'];
  for (const id of sampleIds) {
    try {
      await deleteDoc(doc(db, 'quinielas', id));
    } catch {
      // ignore if doc does not exist
    }
  }
  const updated = getQuinielas().filter(q => !sampleIds.includes(q.id));
  setMemoryCollection(KEYS.QUINIELAS, updated);
  return updated;
}

export async function recalculateAllQuinielas(
  matches: TournamentMatch[],
  entriesList?: QuinielaEntry[]
): Promise<QuinielaEntry[]> {
  let sourceEntries = entriesList && entriesList.length > 0 ? [...entriesList] : getQuinielas();

  if (sourceEntries.length === 0) {
    try {
      const snap = await getDocs(query(collection(db, 'quinielas'), limit(200)));
      sourceEntries = snap.docs.map(d => ({ ...d.data(), id: d.id } as QuinielaEntry));
    } catch (err) {
      console.warn('Could not fetch remote quinielas during recalculate:', err);
    }
  }

  const validMatchIds = new Set(matches.map(m => m.id));

  const userSaved = getUserSavedQuiniela();
  if (userSaved && userSaved.predictions && validMatchIds.size > 0) {
    let hadOrphans = false;
    const cleanPreds: Record<string, MatchPredictionScore> = {};
    for (const [mId, score] of Object.entries(userSaved.predictions)) {
      if (validMatchIds.has(mId)) {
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
      if (validMatchIds.has(mId)) {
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

  setMemoryCollection(KEYS.QUINIELAS, updated);

  for (const entry of changedEntries) {
    try {
      await setDoc(doc(db, 'quinielas', entry.id), cleanFirestoreData(entry));
    } catch (err) {
      console.warn('Firestore Quiniela recalculate write notice:', err);
    }
  }

  return updated;
}

export async function purgeMatchPredictionsFromAll(
  deletedMatchId: string,
  updatedMatches: TournamentMatch[]
): Promise<QuinielaEntry[]> {
  const userSaved = getUserSavedQuiniela();
  if (userSaved && userSaved.predictions && userSaved.predictions[deletedMatchId]) {
    const updatedUserPreds = { ...userSaved.predictions };
    delete updatedUserPreds[deletedMatchId];
    saveUserLocalQuiniela({
      ...userSaved,
      predictions: updatedUserPreds
    });
  }

  return await recalculateAllQuinielas(updatedMatches);
}

export async function purgeAllOrphanedPredictions(
  currentMatches: TournamentMatch[]
): Promise<QuinielaEntry[]> {
  return await recalculateAllQuinielas(currentMatches);
}

export function subscribeQuinielas(callback: (quinielas: QuinielaEntry[]) => void): () => void {
  return subscribeSharedSnapshot<QuinielaEntry[]>(
    KEYS.QUINIELAS,
    (emit) =>
      onSnapshot(
        query(collection(db, 'quinielas'), limit(200)),
        (snapshot) => {
          const list = snapshot.docs.map(d => ({ ...d.data(), id: d.id } as QuinielaEntry));
          list.sort((a, b) => b.totalPoints - a.totalPoints || b.exactHitsCount - a.exactHitsCount);
          emit(list);
        },
        (error) => {
          console.warn('Quinielas subscription notice:', error.message);
          reportFirestoreSyncError(error, 'quinielas');
        }
      ),
    getQuinielas,
    callback
  );
}

// ---------------- CLIENT WORKS GALLERY ----------------

export function getClientWorks(): ClientWorkItem[] {
  return getMemoryCollection<ClientWorkItem[]>(KEYS.CLIENT_WORKS, []);
}

export async function saveClientWork(item: ClientWorkItem): Promise<ClientWorkItem[]> {
  try {
    await setDoc(doc(db, 'client_works', item.id), cleanFirestoreData(item));
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `client_works/${item.id}`);
  }

  const current = getClientWorks();
  const existsIdx = current.findIndex(w => w.id === item.id);
  const updated = existsIdx >= 0
    ? current.map((w, idx) => (idx === existsIdx ? item : w))
    : [item, ...current];
  setMemoryCollection(KEYS.CLIENT_WORKS, updated);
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

  const updated = getClientWorks().filter(w => w.id !== id);
  setMemoryCollection(KEYS.CLIENT_WORKS, updated);
  return updated;
}

export function subscribeClientWorks(callback: (items: ClientWorkItem[]) => void): () => void {
  return subscribeSessionCached<ClientWorkItem[]>(
    KEYS.CLIENT_WORKS,
    query(collection(db, 'client_works'), limit(120)),
    (docs) => docs.map(d => ({ ...d.data(), id: d.id } as ClientWorkItem)),
    getClientWorks,
    callback
  );
}

// ---------------- TOURNAMENT PHOTOS (SOCIAL GALLERY) ----------------

export function getTournamentPhotos(): TournamentPhoto[] {
  return getMemoryCollection<TournamentPhoto[]>(KEYS.TOURNAMENT_PHOTOS, []);
}

export async function saveTournamentPhoto(photo: TournamentPhoto): Promise<TournamentPhoto[]> {
  try {
    await setDoc(doc(db, 'tournament_photos', photo.id), cleanFirestoreData(photo));
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `tournament_photos/${photo.id}`);
  }

  const current = getTournamentPhotos();
  const existsIdx = current.findIndex(p => p.id === photo.id);
  const updated = existsIdx >= 0
    ? current.map((p, idx) => (idx === existsIdx ? photo : p))
    : [photo, ...current];
  setMemoryCollection(KEYS.TOURNAMENT_PHOTOS, updated);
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
    // Ignore alias if absent
  }

  const updated = getTournamentPhotos().filter(p => p.id !== id);
  setMemoryCollection(KEYS.TOURNAMENT_PHOTOS, updated);
  return updated;
}

export function getLikedTournamentPhotoIds(): string[] {
  return getBrowserPref<string[]>(KEYS.LIKED_TOURNAMENT_PHOTO_IDS, []);
}

export async function toggleLikeTournamentPhoto(photoId: string): Promise<{ liked: boolean; count: number }> {
  const currentLikes = getLikedTournamentPhotoIds();
  const nextLiked = !currentLikes.includes(photoId);
  const nextLikedIds = nextLiked
    ? [...currentLikes, photoId]
    : currentLikes.filter(id => id !== photoId);
  setBrowserPref(KEYS.LIKED_TOURNAMENT_PHOTO_IDS, nextLikedIds);

  const photos = getTournamentPhotos();
  const target = photos.find(p => p.id === photoId);
  let newCount = target ? (target.likesCount || 0) : 0;
  newCount = nextLiked ? newCount + 1 : Math.max(0, newCount - 1);

  if (target) {
    const updated = photos.map(p => (p.id === photoId ? { ...p, likesCount: newCount } : p));
    setMemoryCollection(KEYS.TOURNAMENT_PHOTOS, updated);
  }

  try {
    await updateDoc(doc(db, 'tournament_photos', photoId), { likesCount: newCount });
  } catch {
    // Non-fatal if offline or quota exceeded
  }

  return { liked: nextLiked, count: newCount };
}

export function subscribeTournamentPhotos(callback: (photos: TournamentPhoto[]) => void): () => void {
  return subscribeSessionCached<TournamentPhoto[]>(
    KEYS.TOURNAMENT_PHOTOS,
    query(collection(db, 'tournament_photos'), limit(150)),
    (docs) => {
      const list = docs.map(d => ({ ...d.data(), id: d.id } as TournamentPhoto));
      list.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
      return list;
    },
    getTournamentPhotos,
    callback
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

  if (/am|pm/i.test(clean)) {
    return clean.toUpperCase();
  }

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
