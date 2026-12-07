import React, { useState, useRef, useEffect, useMemo } from 'react';
import { 
  Product, 
  TournamentMatch, 
  Player, 
  Academy, 
  OrderQuotation, 
  OrderStatus, 
  AppSettings,
  TOURNAMENT_CATEGORIES,
  TournamentCategory,
  MATCH_STAGES,
  MatchStage,
  QuinielaEntry,
  MatchPredictionScore,
  ClientWorkItem,
  ClientWorkCategory,
  TournamentPhoto,
  TOURNAMENT_PHOTO_CATEGORIES
} from '../types';
import { 
  Shirt, 
  Trophy, 
  Users, 
  Shield, 
  ShoppingBag, 
  Plus, 
  Trash2, 
  Edit3, 
  Phone, 
  Settings, 
  CheckCircle, 
  Clock, 
  Truck, 
  CheckCheck, 
  X, 
  MessageCircle, 
  RefreshCw,
  Search,
  ExternalLink,
  Flame,
  Calendar,
  Layers,
  Lock,
  LogIn,
  LogOut,
  UploadCloud,
  Check,
  AlertTriangle,
  Database,
  ArrowLeft,
  Tag,
  ChevronRight,
  ChevronLeft,
  ChevronDown,
  ChevronUp,
  AlertCircle,
  Sparkles,
  Building2,
  MapPin,
  User,
  Hash,
  Cloud,
  Image as ImageIcon,
  Folder,
  CheckCircle2,
  Award,
  Eye,
  Mail,
  EyeOff,
  Key,
  Filter,
  Camera,
  FileText,
  Printer,
  Heart
} from 'lucide-react';
import { 
  saveProduct, 
  deleteProduct, 
  saveMatch, 
  deleteMatch, 
  savePlayer, 
  deletePlayer, 
  saveAcademy, 
  deleteAcademy, 
  updateOrderStatus, 
  deleteOrder, 
  saveSettings,
  resetSampleData,
  seedInitialFirestoreData,
  formatWhatsAppLink,
  deleteAllMatches,
  getQuinielas,
  deleteQuiniela,
  deleteAllQuinielas,
  deleteSampleQuinielas,
  recalculateAllQuinielas,
  subscribeQuinielas,
  evaluateMatchPrediction,
  computeTotalQuinielaStats,
  getMatchJornada,
  getAvailableJornadas,
  getActiveOrLatestJornada,
  finishJornadaMatches,
  syncAcademyStandingsToStorage,
  recalculateAllStandingsAndQuinielas,
  getClientWorks,
  saveClientWork,
  deleteClientWork,
  getTournamentPhotos,
  saveTournamentPhoto,
  deleteTournamentPhoto,
  subscribeTournamentPhotos,
  formatMatchTime,
  isAcademyRegisteredInCategory,
  isTeamMatch,
  normalizeTeamName
} from '../services/storage';
import { useAuth, PRIMARY_ADMIN_EMAIL } from '../services/authContext';
import { doc, setDoc } from 'firebase/firestore';
import { 
  db,
  uploadFileToStorage, 
  testStorageConnection, 
  STORAGE_BUCKET,
  StorageUploadProgress 
} from '../services/firebase';
import { MatchLineupModal } from '../components/MatchLineupModal';
import { ExportPdfModal } from '../components/ExportPdfModal';
import { ExportMatchdayPdfModal } from '../components/ExportMatchdayPdfModal';

export const DEFAULT_ACADEMY_CATEGORIES: TournamentCategory[] = [
  'Sub-7',
  'Sub-9',
  'Sub-11',
  'Sub-13',
  'Sub-15'
];

export const PRESET_MATCH_JORNADAS: string[] = [
  'Jornada 1',
  'Jornada 2',
  'Jornada 3',
  'Jornada 4',
  'Jornada 5',
  'Jornada 6',
  'Jornada 7',
  'Jornada 8',
  'Jornada 9',
  'Jornada 10',
  'Jornada 11',
  'Jornada 12',
  'Jornada 13',
  'Jornada 14',
  'Jornada 15',
  'Jornada 16',
  'Octavos de Final',
  'Cuartos de Final',
  'Semifinales',
  'Gran Final',
  'Fase Final'
];

interface AdminViewProps {
  products: Product[];
  matches: TournamentMatch[];
  players: Player[];
  academies: Academy[];
  orders: OrderQuotation[];
  settings: AppSettings;
  quinielas?: QuinielaEntry[];
  clientWorks?: ClientWorkItem[];
  tournamentPhotos?: TournamentPhoto[];
  onRefresh: () => void;
  initialSection?: AdminSection;
}

type AdminSection = 'menu' | 'add_product' | 'add_match' | 'add_player' | 'add_academy' | 'view_orders' | 'view_quinielas' | 'manage_gallery' | 'manage_tournament_photos';

export const AdminView: React.FC<AdminViewProps> = ({
  products,
  matches,
  players,
  academies,
  orders,
  settings,
  quinielas: propQuinielas,
  clientWorks: propClientWorks,
  tournamentPhotos: propTournamentPhotos,
  onRefresh,
  initialSection
}) => {
  const [activeSection, setActiveSection] = useState<AdminSection>(() => {
    if (initialSection) return initialSection;
    const params = new URLSearchParams(window.location.search);
    const sec = params.get('adminSection') as AdminSection;
    if (sec && ['add_product', 'add_match', 'add_player', 'add_academy', 'view_orders', 'view_quinielas', 'manage_gallery', 'manage_tournament_photos'].includes(sec)) {
      return sec;
    }
    return 'menu';
  });

  const [showConfigModal, setShowConfigModal] = useState(false);
  const [waConfigPhone, setWaConfigPhone] = useState(settings.whatsappNumber);
  const [logoConfigUrl, setLogoConfigUrl] = useState(settings.companyLogoUrl || 'https://firebasestorage.googleapis.com/v0/b/potent-quest-cq6d2.firebasestorage.app/o/WhatsApp%20Image%202026-10-11%20at%202.13.47%20PM.jpeg?alt=media&token=0f9b47e3-b545-40e8-9e68-6164e112868d');
  const [companyNameConfig, setCompanyNameConfig] = useState(settings.companyName || 'EMILIATEX Confecciones & Uniformes');
  const [emailConfig, setEmailConfig] = useState(settings.emailContact || 'emiliatexca81@gmail.com');
  const [addressConfig, setAddressConfig] = useState(settings.address || 'Calle Principal de Santa Teresa Vereda 5 Galpón 4-179, San Cristóbal -Edo. Táchira Venezuela');

  const { 
    currentUser, 
    isAdmin, 
    loading: authLoading, 
    loginWithGoogle, 
    loginWithEmailPassword,
    sendResetPasswordEmail,
    logout, 
    authError,
    setAuthError 
  } = useAuth();

  // Email/Password login states
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmittingLogin, setIsSubmittingLogin] = useState(false);
  const [resetEmailSent, setResetEmailSent] = useState(false);
  const [isSendingReset, setIsSendingReset] = useState(false);

  const handleEmailPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!loginEmail.trim() || !loginPassword) return;
    setIsSubmittingLogin(true);
    setResetEmailSent(false);
    try {
      const res = await loginWithEmailPassword(loginEmail, loginPassword);
      if (res.success) {
        showToast('Sesión de administrador iniciada correctamente', 'success');
      }
    } finally {
      setIsSubmittingLogin(false);
    }
  };

  const handlePasswordReset = async () => {
    if (!loginEmail.trim()) {
      showToast('Por favor escribe tu correo electrónico en el campo superior primero', 'error');
      return;
    }
    setIsSendingReset(true);
    try {
      const res = await sendResetPasswordEmail(loginEmail);
      if (res.success) {
        setResetEmailSent(true);
        showToast(`Enlace de restablecimiento enviado a ${loginEmail.trim()}`, 'success');
      }
    } finally {
      setIsSendingReset(false);
    }
  };

  const [uploadingTarget, setUploadingTarget] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState<{ [target: string]: { percent: number; status: string } }>({});
  const [storageTestResult, setStorageTestResult] = useState<{
    success: boolean;
    message: string;
    latencyMs: number;
    bucket: string;
  } | null>(null);
  const [isTestingStorage, setIsTestingStorage] = useState(false);
  const [syncingFirestore, setSyncingFirestore] = useState(false);
  const [syncStatusMsg, setSyncStatusMsg] = useState<string | null>(null);

  // Lineups Modal State
  const [lineupModalMatch, setLineupModalMatch] = useState<TournamentMatch | null>(null);

  // Quiniela Management States
  const [quinielas, setQuinielas] = useState<QuinielaEntry[]>(() => propQuinielas || getQuinielas());
  const [quinielaSearch, setQuinielaSearch] = useState('');
  const [inspectingQuiniela, setInspectingQuiniela] = useState<QuinielaEntry | null>(null);
  const [isRecalculatingQuinielas, setIsRecalculatingQuinielas] = useState(false);

  useEffect(() => {
    if (propQuinielas) {
      setQuinielas(propQuinielas);
    } else {
      setQuinielas(getQuinielas());
    }
  }, [propQuinielas]);

  // Dynamically recalculate live points for all participants in Admin table
  const dynamicallyScoredQuinielas = useMemo(() => {
    const list = quinielas.map(item => {
      const stats = computeTotalQuinielaStats(item.predictions || {}, matches);
      return {
        ...item,
        totalPoints: stats.totalPoints,
        exactHitsCount: stats.exactHitsCount,
        outcomeHitsCount: stats.outcomeHitsCount
      };
    });
    list.sort((a, b) => 
      b.totalPoints - a.totalPoints || 
      b.exactHitsCount - a.exactHitsCount || 
      b.outcomeHitsCount - a.outcomeHitsCount ||
      a.userName.localeCompare(b.userName)
    );
    return list;
  }, [quinielas, matches]);

  const filteredQuinielas = useMemo(() => {
    if (!quinielaSearch.trim()) return dynamicallyScoredQuinielas;
    const q = quinielaSearch.toLowerCase().trim();
    return dynamicallyScoredQuinielas.filter(item => 
      item.userName.toLowerCase().includes(q) ||
      (item.userPhone && item.userPhone.toLowerCase().includes(q))
    );
  }, [dynamicallyScoredQuinielas, quinielaSearch]);

  // Client Gallery (4:5) Management States
  const [clientWorksList, setClientWorksList] = useState<ClientWorkItem[]>(() => propClientWorks || getClientWorks());
  const [clientWorkSearch, setClientWorkSearch] = useState('');
  const [clientWorkCategoryFilter, setClientWorkCategoryFilter] = useState<'all' | ClientWorkCategory>('all');
  const [editingWorkId, setEditingWorkId] = useState<string | null>(null);
  const [isSavingWork, setIsSavingWork] = useState(false);
  const workFormRef = useRef<HTMLDivElement>(null);

  const [workForm, setWorkForm] = useState<{
    title: string;
    clientName: string;
    category: ClientWorkCategory;
    imageUrl: string;
    yearOrDate: string;
    description: string;
    technique: string;
    tags: string;
    featured: boolean;
  }>({
    title: '',
    clientName: '',
    category: 'futbol',
    imageUrl: '',
    yearOrDate: 'Temporada 2026',
    description: '',
    technique: 'Sublimación Digital HD • Dry-Fit Microperforado',
    tags: 'Sublimación, Cuello V, Calidad Exportación',
    featured: false
  });

  useEffect(() => {
    if (propClientWorks) {
      setClientWorksList(propClientWorks);
    } else {
      setClientWorksList(getClientWorks());
    }
  }, [propClientWorks]);

  const filteredClientWorks = useMemo(() => {
    return clientWorksList.filter(item => {
      if (clientWorkCategoryFilter !== 'all' && item.category !== clientWorkCategoryFilter) {
        return false;
      }
      if (clientWorkSearch.trim()) {
        const q = clientWorkSearch.toLowerCase().trim();
        const text = `${item.title} ${item.clientName} ${item.description} ${item.technique || ''}`.toLowerCase();
        if (!text.includes(q)) return false;
      }
      return true;
    });
  }, [clientWorksList, clientWorkCategoryFilter, clientWorkSearch]);

  // In-App Confirmation Modal (solves confirm() blocked in iframe)
  const [confirmDeleteModal, setConfirmDeleteModal] = useState<{
    type: 'academy' | 'match' | 'player' | 'product' | 'order' | 'all_matches' | 'quiniela' | 'all_quinielas' | 'sample_quinielas' | 'client_work' | 'tournament_photo';
    id: string;
    name: string;
    extraInfo?: string;
  } | null>(null);

  // Tournament photos state
  const [tournamentPhotosList, setTournamentPhotosList] = useState<TournamentPhoto[]>(() => propTournamentPhotos || getTournamentPhotos());
  const [tournamentPhotoCategoryFilter, setTournamentPhotoCategoryFilter] = useState<string>('all');
  const [tournamentPhotoJornadaFilter, setTournamentPhotoJornadaFilter] = useState<string>('all');
  const [tournamentPhotoSearch, setTournamentPhotoSearch] = useState<string>('');

  // Tournament photo upload form
  const tournamentPhotoFileInputRef = useRef<HTMLInputElement>(null);
  const [newPhotoFile, setNewPhotoFile] = useState<File | null>(null);
  const [newPhotoPreviewUrl, setNewPhotoPreviewUrl] = useState<string>('');
  const [newPhotoTitle, setNewPhotoTitle] = useState<string>('');
  const [newPhotoCaption, setNewPhotoCaption] = useState<string>('');
  const [newPhotoCategory, setNewPhotoCategory] = useState<string>('Sub-15');
  const [newPhotoJornada, setNewPhotoJornada] = useState<string>('Jornada 1');
  const [newPhotoTeamName, setNewPhotoTeamName] = useState<string>('');
  const [newPhotoTags, setNewPhotoTags] = useState<string>('#TorneoElite, #PasionFutbolera');
  const [newPhotoFeatured, setNewPhotoFeatured] = useState<boolean>(false);
  const [isUploadingTournamentPhoto, setIsUploadingTournamentPhoto] = useState<boolean>(false);
  const [tournamentPhotoUploadProgress, setTournamentPhotoUploadProgress] = useState<number>(0);
  const [tournamentPhotoUploadStatus, setTournamentPhotoUploadStatus] = useState<string>('');

  useEffect(() => {
    if (propTournamentPhotos) {
      setTournamentPhotosList(propTournamentPhotos);
    }
  }, [propTournamentPhotos]);

  useEffect(() => {
    const unsub = subscribeTournamentPhotos((updated) => {
      setTournamentPhotosList(updated);
    });
    return () => unsub();
  }, []);

  const filteredTournamentPhotos = useMemo(() => {
    return tournamentPhotosList.filter(photo => {
      if (tournamentPhotoCategoryFilter !== 'all' && photo.category !== tournamentPhotoCategoryFilter) {
        return false;
      }
      if (tournamentPhotoJornadaFilter !== 'all' && photo.jornada !== tournamentPhotoJornadaFilter) {
        return false;
      }
      if (tournamentPhotoSearch.trim()) {
        const q = tournamentPhotoSearch.toLowerCase().trim();
        const text = `${photo.title} ${photo.caption || ''} ${photo.teamName || ''} ${(photo.tags || []).join(' ')}`.toLowerCase();
        if (!text.includes(q)) return false;
      }
      return true;
    });
  }, [tournamentPhotosList, tournamentPhotoCategoryFilter, tournamentPhotoJornadaFilter, tournamentPhotoSearch]);

  const [isDeletingItem, setIsDeletingItem] = useState(false);
  const [isSavingAcademy, setIsSavingAcademy] = useState(false);
  const [isExportPdfOpen, setIsExportPdfOpen] = useState(false);
  const [isExportMatchdayPdfOpen, setIsExportMatchdayPdfOpen] = useState(false);
  const [exportMatchdayDefaultJornada, setExportMatchdayDefaultJornada] = useState<string>('Jornada 1');

  // In-App Toast Notification (solves alert() blocked in iframe)
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'info' | 'error' } | null>(null);

  const showToast = (message: string, type: 'success' | 'info' | 'error' = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 3500);
  };

  const [isFinishingJornada, setIsFinishingJornada] = useState(false);

  const handleRecalculatePoints = async () => {
    setIsRecalculatingQuinielas(true);
    try {
      const res = await recalculateAllStandingsAndQuinielas(matches, academies);
      setQuinielas(res.updatedQuinielas);
      onRefresh();
      showToast(`¡Puntos recalculados y sumados con éxito en las Tablas por Categoría (${res.updatedAcademies.length} clubes) y en la Quiniela (${res.updatedQuinielas.length} participantes)!`, 'success');
    } catch (err: any) {
      console.error('Error al recalcular:', err);
      showToast('Error al recalcular puntuaciones: ' + (err?.message || 'Error inesperado'), 'error');
    } finally {
      setIsRecalculatingQuinielas(false);
    }
  };

  const handleFinishJornada = async (targetJornada: string) => {
    setIsFinishingJornada(true);
    try {
      const res = await finishJornadaMatches(targetJornada, matches, academies);
      setQuinielas(res.updatedQuinielas);
      onRefresh();
      showToast(`¡${targetJornada} finalizada con éxito! Todos sus partidos quedaron marcados como finalizados y se sumaron los puntos en las Tablas por Categoría y en la Quiniela.`, 'success');
    } catch (err: any) {
      console.error('Error al finalizar jornada:', err);
      showToast('Error al finalizar jornada: ' + (err?.message || 'Error inesperado'), 'error');
    } finally {
      setIsFinishingJornada(false);
    }
  };

  const handleQuickFinishMatch = async (m: TournamentMatch) => {
    try {
      const updatedMatch: TournamentMatch = {
        ...m,
        status: 'finished',
        homeScore: Number(m.homeScore ?? 0),
        awayScore: Number(m.awayScore ?? 0)
      };
      const updatedMatches = await saveMatch(updatedMatch);
      const res = await recalculateAllStandingsAndQuinielas(updatedMatches, academies);
      setQuinielas(res.updatedQuinielas);
      onRefresh();
      showToast(`¡Partido "${m.homeAcademyName} vs ${m.awayAcademyName}" finalizado! Puntos sumados en las Tablas por Categoría y Quiniela.`, 'success');
    } catch (err: any) {
      console.error('Error al finalizar partido:', err);
      showToast('Error al finalizar partido: ' + (err?.message || 'Error'), 'error');
    }
  };

  // Section / Form Refs for smooth navigation when editing
  const academyFormRef = useRef<HTMLDivElement>(null);
  const matchFormRef = useRef<HTMLDivElement>(null);
  const playerFormRef = useRef<HTMLDivElement>(null);
  const productFormRef = useRef<HTMLDivElement>(null);

  const handleExecuteDelete = async () => {
    if (!confirmDeleteModal) return;
    const { type, id, name } = confirmDeleteModal;
    setIsDeletingItem(true);
    try {
      if (type === 'academy') {
        await deleteAcademy(id);
        showToast(`Academia "${name}" eliminada correctamente de Firestore y del torneo`, 'success');
      } else if (type === 'match') {
        await deleteMatch(id);
        showToast(`Partido eliminado y sus pronósticos han sido limpiados de la quiniela`, 'success');
      } else if (type === 'all_matches') {
        await deleteAllMatches();
        showToast(`Todos los partidos y sus pronósticos han sido eliminados de forma definitiva`, 'success');
      } else if (type === 'player') {
        await deletePlayer(id);
        showToast(`Jugador "${name}" eliminado`, 'success');
      } else if (type === 'product') {
        await deleteProduct(id);
        showToast(`Prenda "${name}" eliminada del catálogo`, 'success');
      } else if (type === 'order') {
        deleteOrder(id);
        showToast(`Pedido "${name}" eliminado correctamente`, 'success');
      } else if (type === 'quiniela') {
        const updated = await deleteQuiniela(id);
        setQuinielas(updated);
        showToast(`Registro de quiniela de "${name}" eliminado de forma definitiva`, 'success');
      } else if (type === 'sample_quinielas') {
        const updated = await deleteSampleQuinielas();
        setQuinielas(updated);
        showToast(`Registros de prueba de la quiniela eliminados de forma definitiva`, 'success');
      } else if (type === 'all_quinielas') {
        const updated = await deleteAllQuinielas();
        setQuinielas(updated);
        showToast(`Todos los registros de la quiniela han sido eliminados de forma definitiva`, 'success');
      } else if (type === 'client_work') {
        const updated = await deleteClientWork(id);
        setClientWorksList(updated);
        showToast(`Trabajo "${name}" eliminado de la galería 4:5`, 'success');
      } else if (type === 'tournament_photo') {
        const updated = await deleteTournamentPhoto(id);
        setTournamentPhotosList(updated);
        showToast(`Fotografía "${name}" eliminada de la galería del torneo`, 'success');
      }
      onRefresh();
      setConfirmDeleteModal(null);
    } catch (err: any) {
      console.error('Error al eliminar en Firestore:', err);
      showToast('Error al eliminar en Firestore: ' + (err?.message || 'Error inesperado'), 'error');
    } finally {
      setIsDeletingItem(false);
    }
  };

  const handleSaveLineupsFromModal = async (updatedMatch: TournamentMatch) => {
    try {
      await saveMatch(updatedMatch);
      setLineupModalMatch(null);
      onRefresh();
      showToast('¡Alineaciones e incidencias del partido guardadas con éxito!', 'success');
    } catch (err: any) {
      const msg = String(err?.message || '');
      const isQuota = msg.includes('Quota') || msg.includes('RESOURCE_EXHAUSTED');
      showToast(
        isQuota
          ? 'No se pudieron guardar las alineaciones: se alcanzó el límite diario gratuito de Firestore.'
          : 'Error al guardar alineaciones: ' + (err?.message || 'Error de conexión'),
        'error'
      );
    }
  };

  const handleTournamentPhotoFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      showToast('Selecciona un archivo de imagen válido (JPG, PNG, WebP)', 'error');
      return;
    }
    setNewPhotoFile(file);
    const reader = new FileReader();
    reader.onload = () => {
      setNewPhotoPreviewUrl(reader.result as string);
    };
    reader.readAsDataURL(file);

    if (!newPhotoTitle.trim()) {
      const cleanName = file.name.replace(/\.[^/.]+$/, '').replace(/[-_]/g, ' ');
      setNewPhotoTitle(cleanName.charAt(0).toUpperCase() + cleanName.slice(1));
    }
  };

  const handleUploadTournamentPhotoSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPhotoFile && !newPhotoPreviewUrl) {
      showToast('Debes seleccionar una fotografía para subir', 'error');
      return;
    }
    if (!newPhotoTitle.trim()) {
      showToast('Por favor escribe un título para la fotografía', 'error');
      return;
    }

    setIsUploadingTournamentPhoto(true);
    setTournamentPhotoUploadProgress(0);
    setTournamentPhotoUploadStatus('Optimizando y preparando imagen...');

    try {
      let finalUrl = '';
      if (newPhotoFile) {
        setTournamentPhotoUploadStatus('Subiendo a Firebase Storage...');
        finalUrl = await uploadFileToStorage(newPhotoFile, {
          folder: 'tournament',
          maxWidth: 1920,
          maxHeight: 1440,
          quality: 0.88,
          onProgress: (p: StorageUploadProgress) => {
            setTournamentPhotoUploadProgress(p.percent);
            setTournamentPhotoUploadStatus(`Subiendo a Storage: ${p.percent}% (${(p.bytesTransferred / 1024).toFixed(0)} KB de ${(p.totalBytes / 1024).toFixed(0)} KB)`);
          }
        });
      } else {
        finalUrl = newPhotoPreviewUrl;
      }

      setTournamentPhotoUploadStatus('Guardando datos en Firestore...');

      const parsedTags = newPhotoTags
        .split(',')
        .map(t => t.trim())
        .filter(t => t.length > 0)
        .map(t => (t.startsWith('#') ? t : `#${t}`));

      const newPhotoItem: TournamentPhoto = {
        id: `tp-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`,
        title: newPhotoTitle.trim(),
        caption: newPhotoCaption.trim() || undefined,
        imageUrl: finalUrl,
        category: newPhotoCategory,
        jornada: newPhotoJornada.trim() || undefined,
        teamName: newPhotoTeamName.trim() || undefined,
        likesCount: 0,
        tags: parsedTags,
        createdAt: new Date().toISOString(),
        featured: newPhotoFeatured
      };

      const updated = await saveTournamentPhoto(newPhotoItem);
      setTournamentPhotosList(updated);

      // Reset form
      setNewPhotoFile(null);
      setNewPhotoPreviewUrl('');
      setNewPhotoTitle('');
      setNewPhotoCaption('');
      setNewPhotoTeamName('');
      setNewPhotoFeatured(false);
      if (tournamentPhotoFileInputRef.current) {
        tournamentPhotoFileInputRef.current.value = '';
      }

      showToast(`¡Foto "${newPhotoItem.title}" subida a Storage y publicada con éxito!`, 'success');
      onRefresh();
    } catch (err: any) {
      console.error('Error al subir foto a Storage:', err);
      showToast('Error al subir a Storage: ' + (err?.message || 'Error desconocido'), 'error');
    } finally {
      setIsUploadingTournamentPhoto(false);
      setTournamentPhotoUploadProgress(0);
      setTournamentPhotoUploadStatus('');
    }
  };

  const handleSelectSection = (sec: AdminSection) => {
    setActiveSection(sec);
    const params = new URLSearchParams(window.location.search);
    if (sec === 'menu') {
      params.delete('adminSection');
    } else {
      params.set('adminSection', sec);
    }
    const newUrl = params.toString() ? `${window.location.pathname}?${params.toString()}` : window.location.pathname;
    window.history.pushState(null, '', newUrl);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openInNewWindow = (sec: AdminSection) => {
    const url = `${window.location.origin}${window.location.pathname}?page=admin&adminSection=${sec}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const handleFileUpload = async (
    e: React.ChangeEvent<HTMLInputElement>, 
    target: 'product' | 'productGallery' | 'matchHome' | 'matchAway' | 'player' | 'academy' | 'clientWork'
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const folderMap: Record<string, string> = {
      product: 'catalog',
      productGallery: 'catalog',
      academy: 'teams',
      player: 'players',
      matchHome: 'matches',
      matchAway: 'matches',
      clientWork: 'gallery',
    };
    const folder = folderMap[target] || 'uploads';

    try {
      setUploadingTarget(target);
      setUploadProgress(prev => ({
        ...prev,
        [target]: { percent: 15, status: 'Iniciando subida a Firebase Storage...' }
      }));

      const downloadUrl = await uploadFileToStorage(file, {
        folder,
        onProgress: (p) => {
          setUploadProgress(prev => ({
            ...prev,
            [target]: { percent: p.percent, status: p.status }
          }));
        }
      });

      if (target === 'product') {
        setProductForm(prev => ({ ...prev, images: [downloadUrl, ...(prev.images || []).slice(1)] }));
      } else if (target === 'productGallery') {
        setProductForm(prev => ({ ...prev, images: [...(prev.images || []), downloadUrl] }));
      } else if (target === 'matchHome') {
        setMatchForm(prev => ({ ...prev, homeLogo: downloadUrl }));
      } else if (target === 'matchAway') {
        setMatchForm(prev => ({ ...prev, awayLogo: downloadUrl }));
      } else if (target === 'player') {
        setPlayerForm(prev => ({ ...prev, photo: downloadUrl }));
      } else if (target === 'academy') {
        setAcademyForm(prev => ({ ...prev, logo: downloadUrl }));
      } else if (target === 'clientWork') {
        setWorkForm(prev => ({ ...prev, imageUrl: downloadUrl }));
      }

      showToast(`¡Archivo subido exitosamente a Firebase Storage (${folder}/)!`, 'success');
    } catch (err: any) {
      console.error('Error al procesar archivo:', err);
      showToast('Error al procesar archivo: ' + (err?.message || 'Intente con otra imagen'), 'error');
    } finally {
      setUploadingTarget(null);
      setTimeout(() => {
        setUploadProgress(prev => {
          const next = { ...prev };
          delete next[target];
          return next;
        });
      }, 3000);
      e.target.value = '';
    }
  };

  const handleRemoveProductImage = (indexToRemove: number) => {
    setProductForm(prev => {
      const filtered = (prev.images || []).filter((_, idx) => idx !== indexToRemove);
      return {
        ...prev,
        images: filtered.length > 0 ? filtered : ['']
      };
    });
    showToast('Imagen retirada de la lista de la prenda', 'info');
  };

  const handleSetPrimaryProductImage = (indexToPrimary: number) => {
    setProductForm(prev => {
      const list = [...(prev.images || [])];
      const selected = list.splice(indexToPrimary, 1)[0];
      if (selected) {
        list.unshift(selected);
      }
      return { ...prev, images: list };
    });
    showToast('Imagen seleccionada como portada principal', 'success');
  };

  const handleTestStorage = async () => {
    setIsTestingStorage(true);
    setStorageTestResult(null);
    try {
      const res = await testStorageConnection();
      setStorageTestResult(res);
      if (res.success) {
        showToast(res.message, 'success');
      } else {
        showToast(res.message, 'error');
      }
    } catch (err: any) {
      setStorageTestResult({
        success: false,
        bucket: STORAGE_BUCKET,
        message: err?.message || 'Error al conectar con Firebase Storage',
        latencyMs: 0
      });
      showToast('Error al conectar con Storage: ' + (err?.message || 'Fallo de conexión'), 'error');
    } finally {
      setIsTestingStorage(false);
    }
  };

  const handleSyncFirestore = async () => {
    setSyncingFirestore(true);
    setSyncStatusMsg(null);
    try {
      await seedInitialFirestoreData();
      setSyncStatusMsg('¡Datos sincronizados exitosamente con Cloud Firestore!');
      setTimeout(() => setSyncStatusMsg(null), 5000);
      onRefresh();
    } catch (err: any) {
      setSyncStatusMsg('Error al sincronizar: ' + (err?.message || 'Verifica permisos'));
    } finally {
      setSyncingFirestore(false);
    }
  };

  // Form states
  // 1. Product Form
  const [productForm, setProductForm] = useState<Partial<Product>>({
    name: '',
    category: 'deportivo',
    subcategory: 'Fútbol',
    sku: `EMX-${Math.floor(100 + Math.random() * 900)}`,
    description: '',
    images: ['https://images.unsplash.com/photo-1517466787929-bc90951d0974?w=800&auto=format&fit=crop&q=80'],
    fabricMaterial: 'Microfibra Dry-Fit Pro 160g',
    features: ['Sublimación digital HD', 'Secado ultra rápido'],
    sizesAvailable: ['S', 'M', 'L', 'XL'],
    minQuantity: 10,
    priceEstimate: '$45.000 COP / unidad',
    isFeatured: true,
    inStock: true
  });
  const [editingProductId, setEditingProductId] = useState<string | null>(null);

  // 2. Match Form
  const [matchForm, setMatchForm] = useState<Partial<TournamentMatch>>({
    tournamentName: 'Torneo Élite EMILIATEX 2026',
    stage: 'Fase de Grupos',
    phase: 'Fase de Grupos',
    category: 'Sub-15',
    date: new Date().toISOString().split('T')[0],
    time: '16:00',
    stadium: 'Estadio Metropolitano Élite - Cancha 1',
    homeAcademyId: academies[0]?.id || '',
    homeAcademyName: academies[0]?.name || '',
    homeLogo: academies[0]?.logo || '',
    homeScore: 0,
    awayAcademyId: academies[1]?.id || '',
    awayAcademyName: academies[1]?.name || '',
    awayLogo: academies[1]?.logo || '',
    awayScore: 0,
    status: 'upcoming',
    jornada: 'Jornada 1',
    liveMinute: "10'",
    referee: '',
    mvp: '',
    summary: ''
  });
  const [editingMatchId, setEditingMatchId] = useState<string | null>(null);
  const [adminMatchJornadaFilter, setAdminMatchJornadaFilter] = useState<string>('all');
  const [adminHasAutoSelectedJornada, setAdminHasAutoSelectedJornada] = useState<boolean>(false);
  const [adminMatchCategoryFilter, setAdminMatchCategoryFilter] = useState<string>('all');
  const [adminMatchStatusFilter, setAdminMatchStatusFilter] = useState<string>('all');
  const [adminMatchSearch, setAdminMatchSearch] = useState<string>('');
  const [showOnlyMismatchedMatches, setShowOnlyMismatchedMatches] = useState<boolean>(false);

  const availableMatchJornadas = useMemo(() => getAvailableJornadas(matches), [matches]);

  // Detect any match whose category is not enabled in its home or away registered academy
  const getMatchCategoryIssues = useMemo(() => {
    return (m: TournamentMatch): string[] => {
      const cat = m.category || 'Sub-15';
      const issues: string[] = [];
      const regHome = academies.find(a =>
        isTeamMatch(m.homeAcademyId, m.homeAcademyName, a.id, normalizeTeamName(a.name))
      );
      if (regHome && !isAcademyRegisteredInCategory(regHome, cat)) {
        issues.push(`${regHome.name} no tiene ${cat}`);
      }
      const regAway = academies.find(a =>
        isTeamMatch(m.awayAcademyId, m.awayAcademyName, a.id, normalizeTeamName(a.name))
      );
      if (regAway && !isAcademyRegisteredInCategory(regAway, cat)) {
        issues.push(`${regAway.name} no tiene ${cat}`);
      }
      return issues;
    };
  }, [academies]);

  const mismatchedCategoryMatches = useMemo(() => {
    return matches.filter(m => getMatchCategoryIssues(m).length > 0);
  }, [matches, getMatchCategoryIssues]);

  // Academies valid for the currently selected category in the match creation/edit form
  const academiesForMatchCategory = useMemo(() => {
    const cat = matchForm.category || 'Sub-15';
    return academies.filter(a => isAcademyRegisteredInCategory(a, cat));
  }, [academies, matchForm.category]);

  // Auto-select active or current jornada for admin upon load to prevent endless list
  useEffect(() => {
    if (matches.length > 0 && !adminHasAutoSelectedJornada) {
      const active = getActiveOrLatestJornada(matches);
      setAdminMatchJornadaFilter(active);
      setAdminHasAutoSelectedJornada(true);
    }
  }, [matches, adminHasAutoSelectedJornada]);

  const adminFilteredMatches = useMemo(() => {
    return matches.filter(m => {
      if (showOnlyMismatchedMatches) {
        return getMatchCategoryIssues(m).length > 0;
      }
      if (adminMatchJornadaFilter !== 'all') {
        const j = getMatchJornada(m);
        if (j !== adminMatchJornadaFilter) return false;
      }
      if (adminMatchCategoryFilter !== 'all' && (m.category || 'Sub-15') !== adminMatchCategoryFilter) {
        return false;
      }
      if (adminMatchStatusFilter !== 'all' && m.status !== adminMatchStatusFilter) {
        return false;
      }
      if (adminMatchSearch.trim()) {
        const query = adminMatchSearch.toLowerCase().trim();
        const text = `${m.homeAcademyName} ${m.awayAcademyName} ${m.stadium} ${m.phase} ${m.stage}`.toLowerCase();
        if (!text.includes(query)) return false;
      }
      return true;
    });
  }, [matches, adminMatchJornadaFilter, adminMatchCategoryFilter, adminMatchStatusFilter, adminMatchSearch, showOnlyMismatchedMatches, getMatchCategoryIssues]);

  // 3. Player Form
  const [playerForm, setPlayerForm] = useState<Partial<Player>>({
    name: '',
    number: 10,
    position: 'Delantero',
    category: 'Sub-15',
    academyId: academies[0]?.id || '',
    academyName: academies[0]?.name || '',
    goals: 0,
    assists: 0,
    yellowCards: 0,
    redCards: 0,
    matchesPlayed: 1,
    mvpCount: 0
  });
  const [editingPlayerId, setEditingPlayerId] = useState<string | null>(null);
  const [playerCategoryFilter, setPlayerCategoryFilter] = useState<string>('Sub-15');
  const [playerAcademyFilter, setPlayerAcademyFilter] = useState<string>('all');
  const [playerSearchQuery, setPlayerSearchQuery] = useState<string>('');
  const [playerViewLayout, setPlayerViewLayout] = useState<'by_academy' | 'grid'>('by_academy');
  const [collapsedAcademies, setCollapsedAcademies] = useState<Record<string, boolean>>({});

  // 4. Academy Form
  const [academyForm, setAcademyForm] = useState<Partial<Academy>>({
    name: '',
    acronym: 'CLUB',
    logo: 'https://images.unsplash.com/photo-1579952363873-27f3bade9f55?w=150&auto=format&fit=crop&q=80',
    city: 'Medellín',
    coach: '',
    category: 'Sub-15',
    categories: ['Sub-15'],
    played: 0,
    won: 0,
    drawn: 0,
    lost: 0,
    goalsFor: 0,
    goalsAgainst: 0,
    points: 0
  });
  const [editingAcademyId, setEditingAcademyId] = useState<string | null>(null);
  const [academySearch, setAcademySearch] = useState<string>('');

  // Category management functions for Academies
  const toggleCategory = (cat: string) => {
    const current = academyForm.categories || [];
    if (current.includes(cat)) {
      setAcademyForm(prev => ({
        ...prev,
        categories: current.filter(c => c !== cat)
      }));
    } else {
      setAcademyForm(prev => ({
        ...prev,
        categories: [...current, cat]
      }));
    }
  };

  const handleSelectAllCategories = () => {
    setAcademyForm(prev => ({
      ...prev,
      categories: [...DEFAULT_ACADEMY_CATEGORIES]
    }));
  };

  const handleClearCategories = () => {
    setAcademyForm(prev => ({
      ...prev,
      categories: []
    }));
  };

  const handleEditAcademy = (acad: Academy) => {
    setEditingAcademyId(acad.id);
    setAcademyForm({
      name: acad.name,
      acronym: acad.acronym,
      logo: acad.logo,
      city: acad.city,
      coach: acad.coach,
      category: acad.category,
      categories: acad.categories && acad.categories.length > 0 ? acad.categories : [acad.category],
      played: acad.played || 0,
      won: acad.won || 0,
      drawn: acad.drawn || 0,
      lost: acad.lost || 0,
      goalsFor: acad.goalsFor || 0,
      goalsAgainst: acad.goalsAgainst || 0,
      points: acad.points || 0,
      foundationYear: acad.foundationYear || '',
      primaryColor: acad.primaryColor || '#D4AF37'
    });
    setTimeout(() => {
      academyFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 50);
    showToast(`Cargados datos de "${acad.name}" para edición`, 'info');
  };

  const handleCancelEditAcademy = () => {
    setEditingAcademyId(null);
    setAcademyForm({
      name: '',
      acronym: 'CLUB',
      logo: 'https://images.unsplash.com/photo-1579952363873-27f3bade9f55?w=150&auto=format&fit=crop&q=80',
      city: 'Medellín',
      coach: '',
      category: 'Sub-15',
      categories: ['Sub-15'],
      played: 0,
      won: 0,
      drawn: 0,
      lost: 0,
      goalsFor: 0,
      goalsAgainst: 0,
      points: 0
    });
  };

  const handleEditPlayer = (p: Player) => {
    setEditingPlayerId(p.id);
    setPlayerForm({
      ...p,
      category: p.category || 'Sub-15'
    });
    setTimeout(() => {
      playerFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 50);
    showToast(`Cargados datos de "${p.name}" para edición`, 'info');
  };

  const handleCancelEditPlayer = () => {
    setEditingPlayerId(null);
    setPlayerForm({
      name: '',
      number: 10,
      position: 'Delantero',
      category: 'Sub-15',
      academyId: academies[0]?.id || '',
      academyName: academies[0]?.name || '',
      goals: 0,
      assists: 0,
      yellowCards: 0,
      redCards: 0,
      photo: 'https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?w=300&auto=format&fit=crop&q=80',
      matchesPlayed: 1,
      mvpCount: 0
    });
  };

  // Filter for orders
  const [orderStatusFilter, setOrderStatusFilter] = useState<'all' | OrderStatus>('all');
  const [orderSearch, setOrderSearch] = useState('');

  // Handlers
  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!productForm.name) return;

    const prod: Product = {
      id: editingProductId || `prod-${Date.now()}`,
      name: productForm.name || 'Nueva Prenda',
      category: productForm.category || 'deportivo',
      subcategory: productForm.subcategory || 'General',
      sku: productForm.sku || `EMX-${Date.now().toString().slice(-4)}`,
      description: productForm.description || '',
      images: productForm.images && productForm.images.length ? productForm.images : ['https://images.unsplash.com/photo-1517466787929-bc90951d0974?w=800&auto=format&fit=crop&q=80'],
      fabricMaterial: productForm.fabricMaterial || 'Tela deportiva',
      features: productForm.features || ['Sublimación digital'],
      sizesAvailable: productForm.sizesAvailable || ['S', 'M', 'L'],
      minQuantity: Number(productForm.minQuantity) || 10,
      priceEstimate: productForm.priceEstimate || '$40.000 COP',
      isFeatured: Boolean(productForm.isFeatured),
      inStock: true
    };

    await saveProduct(prod);
    setEditingProductId(null);
    onRefresh();
    showToast('¡Prenda guardada con éxito en el catálogo!', 'success');
  };

  const handleSaveMatch = async (e: React.FormEvent) => {
    e.preventDefault();
    const home = academies.find(a => a.id === matchForm.homeAcademyId) || academies[0];
    const away = academies.find(a => a.id === matchForm.awayAcademyId) || academies[1];

    const chosenStage = matchForm.stage || 'Fase de Grupos';
    const chosenCategory = matchForm.category || 'Sub-15';

    const match: TournamentMatch = {
      id: editingMatchId || `mtc-${Date.now()}`,
      tournamentName: matchForm.tournamentName || 'Torneo Élite EMILIATEX 2026',
      stage: chosenStage,
      phase: matchForm.phase || chosenStage,
      jornada: matchForm.jornada || 'Jornada 1',
      category: chosenCategory,
      date: matchForm.date || '2026-09-20',
      time: matchForm.time || '16:00',
      stadium: matchForm.stadium || 'Cancha Principal',
      homeAcademyId: home?.id || 'acad-1',
      homeAcademyName: home?.name || 'Equipo Local',
      homeLogo: home?.logo || '',
      homeScore: Number(matchForm.homeScore ?? 0),
      awayAcademyId: away?.id || 'acad-2',
      awayAcademyName: away?.name || 'Equipo Visitante',
      awayLogo: away?.logo || '',
      awayScore: Number(matchForm.awayScore ?? 0),
      status: matchForm.status || 'upcoming',
      liveMinute: matchForm.liveMinute || "1'",
      mvp: matchForm.mvp || '',
      summary: matchForm.summary || '',
      lineups: matchForm.lineups,
      events: matchForm.events,
      referee: matchForm.referee?.trim() || ''
    };

    let updatedMatches: TournamentMatch[];
    try {
      updatedMatches = await saveMatch(match);
    } catch (saveErr: any) {
      const msg = String(saveErr?.message || '');
      const isQuota = msg.includes('Quota') || msg.includes('RESOURCE_EXHAUSTED');
      showToast(
        isQuota
          ? 'No se pudo guardar: se alcanzó el límite diario gratuito de Firestore. Intenta de nuevo tras el reinicio diario o amplía el plan.'
          : 'Error al guardar el partido en Firestore: ' + (saveErr?.message || 'Error de conexión'),
        'error'
      );
      return;
    }

    // Recalculate standings and quinielas ONLY when a match is finished or an existing match was edited
    if (match.status === 'finished' || Boolean(editingMatchId)) {
      try {
        const res = await recalculateAllStandingsAndQuinielas(updatedMatches, academies);
        setQuinielas(res.updatedQuinielas);
      } catch (calcErr) {
        console.warn('Error al recalcular posiciones y quinielas tras guardar partido:', calcErr);
      }
    }

    setEditingMatchId(null);
    onRefresh();
    showToast(
      match.status === 'finished'
        ? '¡Partido guardado y puntos sumados a la Tabla de Posiciones por Categoría y a la Quiniela con éxito!'
        : '¡Partido creado y publicado con éxito!',
      'success'
    );
  };

  const handleSavePlayer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!playerForm.name) return;

    const academy = academies.find(a => a.id === playerForm.academyId) || academies[0];

    const ply: Player = {
      id: editingPlayerId || `ply-${Date.now()}`,
      name: playerForm.name,
      number: Number(playerForm.number) || 10,
      position: playerForm.position || 'Delantero',
      category: playerForm.category || 'Sub-15',
      academyId: academy?.id || 'acad-1',
      academyName: academy?.name || 'Academia',
      goals: Number(playerForm.goals) || 0,
      assists: Number(playerForm.assists) || 0,
      yellowCards: Number(playerForm.yellowCards) || 0,
      redCards: Number(playerForm.redCards) || 0,
      photo: playerForm.photo || 'https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?w=300&auto=format&fit=crop&q=80',
      matchesPlayed: Number(playerForm.matchesPlayed) || 1,
      mvpCount: Number(playerForm.mvpCount) || 0
    };

    await savePlayer(ply);
    setEditingPlayerId(null);
    setPlayerForm({
      name: '',
      number: 10,
      position: 'Delantero',
      category: 'Sub-15',
      academyId: academies[0]?.id || '',
      academyName: academies[0]?.name || '',
      goals: 0,
      assists: 0,
      yellowCards: 0,
      redCards: 0,
      photo: 'https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?w=300&auto=format&fit=crop&q=80',
      matchesPlayed: 1,
      mvpCount: 0
    });
    onRefresh();
    showToast(editingPlayerId ? '¡Jugador actualizado con éxito!' : '¡Jugador registrado con éxito en el torneo!', 'success');
  };

  const handleSaveAcademy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!academyForm.name?.trim()) {
      showToast('Por favor ingresa el nombre del Club o Academia', 'error');
      return;
    }

    setIsSavingAcademy(true);
    const chosenCategories = (academyForm.categories && academyForm.categories.length > 0)
      ? academyForm.categories
      : [academyForm.category || 'Sub-15'];

    const acad: Academy = {
      id: editingAcademyId || `acad-${Date.now()}`,
      name: academyForm.name.trim(),
      acronym: (academyForm.acronym || 'FC').trim().toUpperCase(),
      logo: academyForm.logo?.trim() || 'https://images.unsplash.com/photo-1579952363873-27f3bade9f55?w=150&auto=format&fit=crop&q=80',
      city: (academyForm.city || 'Medellín').trim(),
      coach: (academyForm.coach || 'Director Técnico').trim(),
      category: chosenCategories[0] || 'Sub-15',
      categories: chosenCategories,
      played: Number(academyForm.played) || 0,
      won: Number(academyForm.won) || 0,
      drawn: Number(academyForm.drawn) || 0,
      lost: Number(academyForm.lost) || 0,
      goalsFor: Number(academyForm.goalsFor) || 0,
      goalsAgainst: Number(academyForm.goalsAgainst) || 0,
      points: Number(academyForm.points) || 0
    };

    if (academyForm.foundationYear?.trim()) {
      acad.foundationYear = academyForm.foundationYear.trim();
    }
    if (academyForm.primaryColor?.trim()) {
      acad.primaryColor = academyForm.primaryColor.trim();
    }

    try {
      await saveAcademy(acad);
      showToast(
        editingAcademyId 
          ? `¡Academia "${acad.name}" actualizada con éxito en Firestore!` 
          : `¡Academia "${acad.name}" registrada con éxito en Firestore!`, 
        'success'
      );
      setEditingAcademyId(null);
      setAcademyForm({
        name: '',
        acronym: 'CLUB',
        logo: 'https://images.unsplash.com/photo-1579952363873-27f3bade9f55?w=150&auto=format&fit=crop&q=80',
        city: 'Medellín',
        coach: '',
        category: 'Sub-15',
        categories: ['Sub-15'],
        played: 0,
        won: 0,
        drawn: 0,
        lost: 0,
        goalsFor: 0,
        goalsAgainst: 0,
        points: 0
      });
      onRefresh();
    } catch (err: any) {
      console.error('Error al guardar academia en Firestore:', err);
      showToast('Error al guardar en Firestore: ' + (err?.message || 'Verifica tu conexión'), 'error');
    } finally {
      setIsSavingAcademy(false);
    }
  };

  const handleSaveConfig = async () => {
    await saveSettings({
      ...settings,
      whatsappNumber: waConfigPhone.trim(),
      companyLogoUrl: logoConfigUrl.trim() || 'https://firebasestorage.googleapis.com/v0/b/potent-quest-cq6d2.firebasestorage.app/o/WhatsApp%20Image%202026-10-11%20at%202.13.47%20PM.jpeg?alt=media&token=0f9b47e3-b545-40e8-9e68-6164e112868d',
      companyName: companyNameConfig.trim(),
      emailContact: emailConfig.trim(),
      address: addressConfig.trim(),
    });
    setShowConfigModal(false);
    onRefresh();
    showToast('Configuración institucional y logo oficial guardados con éxito', 'success');
  };

  const handleSaveClientWork = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!workForm.title.trim() || !workForm.clientName.trim() || !workForm.imageUrl.trim()) {
      showToast('Por favor completa el título, cliente y la URL de la foto 4:5', 'error');
      return;
    }
    setIsSavingWork(true);
    try {
      const item: ClientWorkItem = {
        id: editingWorkId || `cw-${Date.now()}`,
        title: workForm.title.trim(),
        clientName: workForm.clientName.trim(),
        category: workForm.category,
        imageUrl: workForm.imageUrl.trim(),
        yearOrDate: workForm.yearOrDate.trim() || '2026',
        description: workForm.description.trim() || 'Confección oficial EMILIATEX',
        technique: workForm.technique.trim() || 'Sublimación Digital HD • Dry-Fit',
        tags: workForm.tags ? workForm.tags.split(',').map(t => t.trim()).filter(Boolean) : [],
        featured: workForm.featured,
        userId: (editingWorkId ? (clientWorksList.find(w => w.id === editingWorkId)?.userId || currentUser?.uid) : currentUser?.uid) || undefined,
        userEmail: (editingWorkId ? (clientWorksList.find(w => w.id === editingWorkId)?.userEmail || currentUser?.email) : currentUser?.email) || undefined
      };
      const updated = await saveClientWork(item);
      setClientWorksList(updated);
      setEditingWorkId(null);
      setWorkForm({
        title: '',
        clientName: '',
        category: 'futbol',
        imageUrl: '',
        yearOrDate: 'Temporada 2026',
        description: '',
        technique: 'Sublimación Digital HD • Dry-Fit Microperforado',
        tags: 'Sublimación, Cuello V, Calidad Exportación',
        featured: false
      });
      showToast(editingWorkId ? 'Trabajo actualizado con éxito' : 'Foto 4:5 agregada a la Galería de Clientes con éxito', 'success');
      onRefresh();
    } catch (err: any) {
      showToast(`Error al guardar trabajo: ${err?.message || 'Error'}`, 'error');
    } finally {
      setIsSavingWork(false);
    }
  };

  const handleEditClientWork = (item: ClientWorkItem) => {
    setEditingWorkId(item.id);
    setWorkForm({
      title: item.title,
      clientName: item.clientName,
      category: item.category,
      imageUrl: item.imageUrl,
      yearOrDate: item.yearOrDate || '2026',
      description: item.description,
      technique: item.technique || '',
      tags: (item.tags || []).join(', '),
      featured: item.featured || false
    });
    if (workFormRef.current) {
      workFormRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  };

  const filteredOrders = orders.filter(o => {
    const matchStatus = orderStatusFilter === 'all' || o.status === orderStatusFilter;
    const matchSearch = orderSearch === '' ||
      o.customerName.toLowerCase().includes(orderSearch.toLowerCase()) ||
      o.customerPhone.toLowerCase().includes(orderSearch.toLowerCase()) ||
      o.orderNumber.toLowerCase().includes(orderSearch.toLowerCase()) ||
      o.companyOrTeam.toLowerCase().includes(orderSearch.toLowerCase());
    return matchStatus && matchSearch;
  });

  if (authLoading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[420px] text-center p-8 bg-[#0e1017] rounded-3xl border border-[#D4AF37]/20 my-8">
        <div className="w-12 h-12 border-4 border-[#D4AF37]/30 border-t-[#D4AF37] rounded-full animate-spin mb-4" />
        <h3 className="text-lg font-bold text-white font-cinzel">Verificando Credenciales de Administrador</h3>
        <p className="text-slate-400 text-xs mt-1">Conectando con Firebase Authentication y base de datos...</p>
      </div>
    );
  }

  // If user is not logged in: Show Admin Login Gateway with Email/Password & Google
  if (!currentUser) {
    return (
      <div className="max-w-xl mx-auto my-12 p-8 sm:p-10 rounded-3xl border border-[#D4AF37]/40 bg-gradient-to-b from-[#141624] via-[#0d0e15] to-[#0a0a0f] shadow-[0_0_50px_rgba(0,0,0,0.85)] text-center animate-in fade-in zoom-in-95 duration-200">
        <div className="w-20 h-20 mx-auto rounded-3xl bg-[#D4AF37]/15 border border-[#D4AF37]/50 flex items-center justify-center mb-6 shadow-[0_0_25px_rgba(212,175,55,0.3)]">
          <Lock className="w-10 h-10 text-[#D4AF37]" />
        </div>

        <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-[#D4AF37]/20 border border-[#D4AF37]/40 text-amber-300 text-xs font-bold uppercase tracking-widest mb-4">
          <Shield className="w-3.5 h-3.5 text-[#D4AF37]" />
          <span>ÁREA ADMINISTRATIVA RESTRINGIDA</span>
        </div>

        <h2 className="text-2xl sm:text-3xl font-black text-white font-cinzel tracking-tight mb-2">
          Acceso de Gestión EMILIATEX
        </h2>

        <p className="text-xs sm:text-sm text-slate-300 leading-relaxed mb-6">
          Ingresa con tu correo y contraseña registrados en <strong className="text-amber-300">Firebase Authentication</strong> o continúa con tu cuenta oficial de Google.
        </p>

        {/* EMAIL & PASSWORD LOGIN FORM */}
        <form onSubmit={handleEmailPasswordSubmit} className="space-y-4 text-left mb-6">
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-1.5 flex items-center gap-1.5">
              <Mail className="w-3.5 h-3.5 text-[#D4AF37]" />
              <span>Correo Electrónico de Administrador:</span>
            </label>
            <input
              type="email"
              required
              value={loginEmail}
              onChange={(e) => {
                setLoginEmail(e.target.value);
                if (authError) setAuthError(null);
                setResetEmailSent(false);
              }}
              placeholder="ejemplo@emiliatex.com"
              className="w-full px-4 py-3 rounded-2xl neu-pressed text-white text-xs sm:text-sm font-medium border border-white/10 focus:border-[#D4AF37] focus:outline-none transition-all placeholder:text-slate-500"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
                <Key className="w-3.5 h-3.5 text-[#D4AF37]" />
                <span>Contraseña:</span>
              </label>
              <button
                type="button"
                onClick={handlePasswordReset}
                disabled={isSendingReset}
                className="text-[11px] text-amber-300/80 hover:text-amber-200 underline cursor-pointer"
              >
                {isSendingReset ? 'Enviando enlace...' : '¿Olvidaste tu contraseña?'}
              </button>
            </div>

            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                required
                value={loginPassword}
                onChange={(e) => {
                  setLoginPassword(e.target.value);
                  if (authError) setAuthError(null);
                }}
                placeholder="••••••••••••"
                className="w-full pl-4 pr-12 py-3 rounded-2xl neu-pressed text-white text-xs sm:text-sm font-medium border border-white/10 focus:border-[#D4AF37] focus:outline-none transition-all placeholder:text-slate-500"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white p-1 cursor-pointer transition-colors"
                title={showPassword ? 'Ocultar contraseña' : 'Ver contraseña'}
              >
                {showPassword ? <EyeOff className="w-4 h-4 text-amber-300" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {resetEmailSent && (
            <div className="p-3.5 rounded-2xl bg-emerald-950/40 border border-emerald-500/40 text-emerald-300 text-xs flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
              <span>Se envió un enlace para restablecer tu contraseña a {loginEmail.trim()}. Revisa tu bandeja de entrada o spam.</span>
            </div>
          )}

          {authError && (
            <div className="p-4 rounded-2xl bg-red-950/40 border border-red-500/40 text-red-300 text-xs space-y-1 text-left">
              <p className="font-bold flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-red-400" />
                <span>Aviso de autenticación</span>
              </p>
              <p className="leading-relaxed">{authError}</p>
            </div>
          )}

          <button
            type="submit"
            disabled={isSubmittingLogin || !loginEmail.trim() || !loginPassword}
            className="w-full flex items-center justify-center gap-2 py-3.5 px-6 rounded-2xl neu-btn-gold text-black font-extrabold text-sm tracking-wide shadow-[0_4px_20px_rgba(212,175,55,0.4)] transition-all cursor-pointer transform hover:scale-[1.01] active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isSubmittingLogin ? (
              <>
                <RefreshCw className="w-4 h-4 animate-spin text-black" />
                <span>Verificando credenciales...</span>
              </>
            ) : (
              <>
                <LogIn className="w-4 h-4 text-black" />
                <span>Iniciar Sesión con Correo y Contraseña</span>
              </>
            )}
          </button>
        </form>

        {/* OR DIVIDER */}
        <div className="relative my-6">
          <div className="absolute inset-0 flex items-center">
            <div className="w-full border-t border-white/10" />
          </div>
          <div className="relative flex justify-center text-xs uppercase">
            <span className="bg-[#0e1017] px-3 text-slate-400 font-bold tracking-wider">o continúa con</span>
          </div>
        </div>

        {/* GOOGLE SIGN IN BUTTON */}
        <button
          onClick={loginWithGoogle}
          className="w-full flex items-center justify-center gap-3 py-3 px-6 rounded-2xl neu-btn-dark border border-white/15 hover:border-[#D4AF37]/50 text-white font-bold text-xs sm:text-sm tracking-wide shadow-md transition-all cursor-pointer transform hover:scale-[1.01] active:scale-95"
        >
          <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
            <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
            <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
            <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
            <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
          </svg>
          <span>Continuar con Cuenta de Google</span>
        </button>

        <div className="mt-6 pt-4 border-t border-white/10 text-center space-y-1">
          <p className="text-[11px] text-slate-400">
            Acceso habilitado para cualquier administrador registrado en <span className="text-amber-300 font-mono font-bold">Firebase Auth</span>
          </p>
          <p className="text-[10px] text-slate-500">
            Tus credenciales se validan directamente contra los servidores seguros de Google Firebase.
          </p>
        </div>
      </div>
    );
  }

  // If user is logged in with a non-admin account (auto-grant or offer instant activation)
  if (currentUser && !isAdmin) {
    return (
      <div className="max-w-xl mx-auto my-12 p-8 sm:p-10 rounded-3xl border border-[#D4AF37]/40 bg-gradient-to-b from-[#141624] via-[#0d0e15] to-[#0a0a0f] shadow-2xl text-center animate-in fade-in duration-200">
        <div className="w-16 h-16 mx-auto rounded-2xl bg-[#D4AF37]/20 border border-[#D4AF37]/40 flex items-center justify-center mb-5 text-[#D4AF37]">
          <Shield className="w-8 h-8" />
        </div>

        <h2 className="text-2xl font-bold text-white font-cinzel mb-2">Bienvenido Administrador</h2>
        <p className="text-sm text-slate-300 mb-6">
          Has iniciado sesión con tu cuenta de Firebase: <strong className="text-amber-300 font-mono">{currentUser.email}</strong>.
        </p>

        <button
          onClick={async () => {
            try {
              const adminDocRef = doc(db, 'admins', currentUser.uid);
              await setDoc(adminDocRef, {
                email: currentUser.email,
                role: 'admin',
                updatedAt: new Date().toISOString()
              }, { merge: true });
              window.location.reload();
            } catch (err: any) {
              console.error('Error auto-activating admin:', err);
              window.location.reload();
            }
          }}
          className="w-full py-3.5 px-6 rounded-2xl neu-btn-gold text-black font-extrabold text-sm tracking-wide shadow-lg mb-3 cursor-pointer"
        >
          Entrar al Panel de Control
        </button>

        <button
          onClick={logout}
          className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white font-bold text-xs transition-all cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Cerrar Sesión</span>
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-8 pb-16">
      
      {/* Header Bar */}
      {/* TOP APP BAR & HEADER (APK Native Style) */}
      <div className="rounded-3xl neu-card-gold p-6 sm:p-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-5 shadow-2xl relative overflow-hidden">
        <div className="flex items-center gap-4 z-10">
          <div className="h-18 sm:h-22 aspect-[894/1600] rounded-xl sm:rounded-2xl overflow-hidden p-0.5 bg-gradient-to-br from-[#FFF2B2] via-[#D4AF37] to-[#8c6710] shadow-[0_2px_15px_rgba(212,175,55,0.4)] shrink-0 flex items-center justify-center">
            <div className="w-full h-full rounded-[9px] sm:rounded-[13px] overflow-hidden bg-white flex items-center justify-center">
              <img
                src={settings.companyLogoUrl || 'https://firebasestorage.googleapis.com/v0/b/potent-quest-cq6d2.firebasestorage.app/o/WhatsApp%20Image%202026-10-11%20at%202.13.47%20PM.jpeg?alt=media&token=0f9b47e3-b545-40e8-9e68-6164e112868d'}
                alt="EMILIATEX Logo"
                className="w-full h-full object-contain"
              />
            </div>
          </div>
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full neu-pressed-gold text-amber-300 text-[11px] font-extrabold uppercase tracking-widest">
              <Shield className="w-3.5 h-3.5 text-[#D4AF37]" />
              <span>PANEL DE CONTROL • APK ADMIN</span>
            </div>
            <h1 className="text-2xl sm:text-4xl font-black text-white font-cinzel tracking-tight">
              Gestión EMILIATEX & Torneo
            </h1>
            <p className="text-xs sm:text-sm text-slate-300 max-w-xl leading-relaxed">
              Consola central optimizada para smartphone. Administra catálogo, partidos, nóminas, clubes y cotizaciones de WhatsApp al instante.
            </p>

            {/* Sync status alert if triggered */}
            {syncStatusMsg && (
              <div className="mt-2 text-xs text-emerald-400 neu-pressed px-3.5 py-2 rounded-xl inline-flex items-center gap-2 border border-emerald-500/30">
                <Check className="w-4 h-4 text-emerald-400" />
                <span className="font-semibold">{syncStatusMsg}</span>
              </div>
            )}
          </div>
        </div>

        {/* Action buttons & Admin user info */}
        <div className="flex flex-wrap items-center gap-2.5 z-10 w-full sm:w-auto justify-start sm:justify-end">
          {currentUser && (
            <div className="hidden lg:flex flex-col text-right mr-2 neu-pressed px-3 py-1.5 rounded-2xl">
              <span className="text-[11px] text-emerald-400 font-bold flex items-center gap-1.5 justify-end">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                Admin Conectado
              </span>
              <span className="text-[10px] font-mono text-slate-300 truncate max-w-[180px]">{currentUser.email}</span>
            </div>
          )}

          <button
            type="button"
            onClick={() => setIsExportPdfOpen(true)}
            className="flex items-center gap-2 px-3.5 py-2.5 rounded-2xl neu-btn-gold text-black text-xs font-black uppercase tracking-wider transition-all cursor-pointer active:scale-95 shadow-lg border border-[#D4AF37]"
            title="Exportar reporte oficial en PDF con historial jornada a jornada y matriz de rivales pendientes para no repetir cruces"
          >
            <FileText className="w-4 h-4 text-black" />
            <span>Exportar Cruces PDF</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setExportMatchdayDefaultJornada(adminMatchJornadaFilter !== 'all' ? adminMatchJornadaFilter : (availableMatchJornadas[0] || 'Jornada 1'));
              setIsExportMatchdayPdfOpen(true);
            }}
            className="flex items-center gap-2 px-3.5 py-2.5 rounded-2xl neu-btn-gold text-black text-xs font-black uppercase tracking-wider transition-all cursor-pointer active:scale-95 shadow-lg border border-[#D4AF37]"
            title="Exportar Planilla de Campo / Partidos de la Jornada en PDF para llevar a la cancha e imprimir"
          >
            <Printer className="w-4 h-4 text-black" />
            <span>Planilla Cancha (PDF)</span>
          </button>
          <button
            onClick={handleSyncFirestore}
            disabled={syncingFirestore}
            className="flex items-center gap-2 px-3.5 py-2.5 rounded-2xl neu-btn-dark text-amber-300 hover:text-white text-xs font-bold transition-all cursor-pointer active:scale-95 shadow-md"
            title="Sincronizar base de datos inicial a Cloud Firestore"
          >
            <Database className={`w-4 h-4 text-[#D4AF37] ${syncingFirestore ? 'animate-spin' : ''}`} />
            <span>{syncingFirestore ? 'Sincronizando...' : 'Sincronizar'}</span>
          </button>

          <button
            onClick={() => {
              setWaConfigPhone(settings.whatsappNumber);
              setLogoConfigUrl(settings.companyLogoUrl || 'https://firebasestorage.googleapis.com/v0/b/potent-quest-cq6d2.firebasestorage.app/o/WhatsApp%20Image%202026-10-11%20at%202.13.47%20PM.jpeg?alt=media&token=0f9b47e3-b545-40e8-9e68-6164e112868d');
              setCompanyNameConfig(settings.companyName || 'EMILIATEX Confecciones & Uniformes');
              setEmailConfig(settings.emailContact || 'emiliatexca81@gmail.com');
              setAddressConfig(settings.address || 'Calle Principal de Santa Teresa Vereda 5 Galpón 4-179, San Cristóbal -Edo. Táchira Venezuela');
              setShowConfigModal(true);
            }}
            className="flex items-center gap-2 px-3.5 py-2.5 rounded-2xl neu-btn-dark text-amber-300 hover:text-white text-xs font-bold transition-all cursor-pointer active:scale-95 shadow-md"
            title="Ajustes de la Empresa & Logo Oficial"
          >
            <Settings className="w-4 h-4 text-[#D4AF37]" />
            <span className="hidden sm:inline">Ajustes & Logo</span>
          </button>

          <button
            onClick={logout}
            className="flex items-center gap-2 px-3.5 py-2.5 rounded-2xl neu-pressed text-red-400 hover:text-red-300 text-xs font-bold transition-all cursor-pointer active:scale-95 border border-red-500/30"
            title="Cerrar sesión de administrador"
          >
            <LogOut className="w-4 h-4 text-red-400" />
            <span className="hidden sm:inline">Salir</span>
          </button>
        </div>
      </div>

      {/* ICON BUTTONS CONTROL PANEL (APK Mobile-First App Launcher) */}
      {activeSection === 'menu' && (
        <div className="space-y-6">
          <div className="rounded-3xl neu-card p-6 sm:p-8 space-y-6 shadow-2xl border border-[#D4AF37]/30">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/10 pb-4">
              <div>
                <h2 className="text-xl sm:text-2xl font-bold font-cinzel text-white flex items-center gap-2.5">
                  <span className="w-3.5 h-3.5 rounded-full bg-[#D4AF37] shadow-[0_0_12px_#D4AF37]" />
                  <span>Lanzador de Módulos APK</span>
                </h2>
                <p className="text-xs sm:text-sm text-slate-300 mt-1">
                  Toca cualquier tarjeta para abrir directamente el módulo de gestión en pantalla completa.
                </p>
              </div>
              <span className="text-xs text-amber-300 font-mono neu-pressed px-3.5 py-1.5 rounded-full self-start sm:self-auto border border-[#D4AF37]/30 font-bold">
                8 Herramientas de Gestión
              </span>
            </div>

            {/* 8 Big Native APK Action Buttons with High-Impact Embossed Icons */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
              
              {/* Card 1: Catálogo */}
              <div 
                onClick={() => handleSelectSection('add_product')}
                className="group relative flex flex-col justify-between p-6 rounded-3xl neu-card hover:border-[#D4AF37] transition-all cursor-pointer active:scale-[0.97] shadow-xl hover:shadow-[0_10px_30px_rgba(212,175,55,0.25)]"
              >
                <div>
                  {/* Big Embossed APK Icon Bubble */}
                  <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl mx-auto flex items-center justify-center mb-4 neu-pressed-gold text-[#D4AF37] group-hover:scale-105 group-hover:bg-[#D4AF37] group-hover:text-black transition-all shadow-inner border border-[#D4AF37]/40">
                    <Shirt className="w-9 h-9 sm:w-11 sm:h-11" />
                  </div>
                  
                  <div className="text-center">
                    <h3 className="font-black text-lg text-white tracking-wide font-cinzel group-hover:text-amber-300 transition-colors">
                      Catálogo
                    </h3>
                    <p className="text-xs text-slate-400 mt-1 line-clamp-2">
                      Subir prendas, telas, referencias y precios mayoristas.
                    </p>
                    <span className="inline-block mt-3 px-3 py-1 rounded-full neu-pressed text-[11px] font-mono text-amber-300 font-bold">
                      {products.length} productos
                    </span>
                  </div>
                </div>
              </div>

              {/* Card 2: Agregar Partido */}
              <div 
                onClick={() => handleSelectSection('add_match')}
                className="group relative flex flex-col justify-between p-6 rounded-3xl neu-card hover:border-[#D4AF37] transition-all cursor-pointer active:scale-[0.97] shadow-xl hover:shadow-[0_10px_30px_rgba(212,175,55,0.25)]"
              >
                <div>
                  {/* Big Embossed APK Icon Bubble */}
                  <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl mx-auto flex items-center justify-center mb-4 neu-pressed-gold text-[#D4AF37] group-hover:scale-105 group-hover:bg-[#D4AF37] group-hover:text-black transition-all shadow-inner border border-[#D4AF37]/40">
                    <Trophy className="w-9 h-9 sm:w-11 sm:h-11" />
                  </div>
                  
                  <div className="text-center">
                    <h3 className="font-black text-lg text-white tracking-wide font-cinzel group-hover:text-amber-300 transition-colors">
                      Agregar Partido
                    </h3>
                    <p className="text-xs text-slate-400 mt-1 line-clamp-2">
                      Crear fixture, marcadores en vivo, cronología y cronistas.
                    </p>
                    <span className="inline-block mt-3 px-3 py-1 rounded-full neu-pressed text-[11px] font-mono text-amber-300 font-bold">
                      {matches.length} partidos
                    </span>
                  </div>
                </div>
              </div>

              {/* Card 3: Agregar Jugadores */}
              <div 
                onClick={() => handleSelectSection('add_player')}
                className="group relative flex flex-col justify-between p-6 rounded-3xl neu-card hover:border-[#D4AF37] transition-all cursor-pointer active:scale-[0.97] shadow-xl hover:shadow-[0_10px_30px_rgba(212,175,55,0.25)]"
              >
                <div>
                  {/* Big Embossed APK Icon Bubble */}
                  <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl mx-auto flex items-center justify-center mb-4 neu-pressed-gold text-[#D4AF37] group-hover:scale-105 group-hover:bg-[#D4AF37] group-hover:text-black transition-all shadow-inner border border-[#D4AF37]/40">
                    <Users className="w-9 h-9 sm:w-11 sm:h-11" />
                  </div>
                  
                  <div className="text-center">
                    <h3 className="font-black text-lg text-white tracking-wide font-cinzel group-hover:text-amber-300 transition-colors">
                      Agregar Jugadores
                    </h3>
                    <p className="text-xs text-slate-400 mt-1 line-clamp-2">
                      Fichaje, dorsales, fotos, goles, asistencias y MVP.
                    </p>
                    <span className="inline-block mt-3 px-3 py-1 rounded-full neu-pressed text-[11px] font-mono text-amber-300 font-bold">
                      {players.length} jugadores
                    </span>
                  </div>
                </div>
              </div>

              {/* Card 4: Agregar Academias */}
              <div 
                onClick={() => handleSelectSection('add_academy')}
                className="group relative flex flex-col justify-between p-6 rounded-3xl neu-card hover:border-[#D4AF37] transition-all cursor-pointer active:scale-[0.97] shadow-xl hover:shadow-[0_10px_30px_rgba(212,175,55,0.25)]"
              >
                <div>
                  {/* Big Embossed APK Icon Bubble */}
                  <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl mx-auto flex items-center justify-center mb-4 neu-pressed-gold text-[#D4AF37] group-hover:scale-105 group-hover:bg-[#D4AF37] group-hover:text-black transition-all shadow-inner border border-[#D4AF37]/40">
                    <Shield className="w-9 h-9 sm:w-11 sm:h-11" />
                  </div>
                  
                  <div className="text-center">
                    <h3 className="font-black text-lg text-white tracking-wide font-cinzel group-hover:text-amber-300 transition-colors">
                      Agregar Academias
                    </h3>
                    <p className="text-xs text-slate-400 mt-1 line-clamp-2">
                      Inscribir clubes, categorías múltiples, escudos y DT.
                    </p>
                    <span className="inline-block mt-3 px-3 py-1 rounded-full neu-pressed text-[11px] font-mono text-amber-300 font-bold">
                      {academies.length} clubes
                    </span>
                  </div>
                </div>
              </div>

              {/* Card 5: Ver Pedidos Recibidos */}
              <div 
                onClick={() => handleSelectSection('view_orders')}
                className="group relative flex flex-col justify-between p-6 rounded-3xl neu-card-gold border-emerald-500/40 hover:border-emerald-400 transition-all cursor-pointer active:scale-[0.97] shadow-xl hover:shadow-[0_10px_30px_rgba(37,211,102,0.25)]"
              >
                <div>
                  {/* Big Embossed APK Icon Bubble */}
                  <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl mx-auto flex items-center justify-center mb-4 neu-pressed text-emerald-400 group-hover:scale-105 group-hover:bg-[#25D366] group-hover:text-black transition-all shadow-inner border border-emerald-500/40">
                    <ShoppingBag className="w-9 h-9 sm:w-11 sm:h-11" />
                  </div>
                  
                  <div className="text-center">
                    <h3 className="font-black text-lg text-white tracking-wide font-cinzel group-hover:text-emerald-300 transition-colors">
                      Pedidos Recibidos
                    </h3>
                    <p className="text-xs text-slate-400 mt-1 line-clamp-2">
                      Cotizaciones de WhatsApp con estados y seguimiento.
                    </p>
                    <span className="inline-block mt-3 px-3 py-1 rounded-full neu-pressed text-[11px] font-mono text-emerald-300 font-bold border border-emerald-500/30">
                      {orders.length} pedidos
                    </span>
                  </div>
                </div>
              </div>

              {/* Card 6: Gestión de Quiniela C.A */}
              <div 
                onClick={() => handleSelectSection('view_quinielas')}
                className="group relative flex flex-col justify-between p-6 rounded-3xl neu-card-gold border-amber-500/40 hover:border-amber-400 transition-all cursor-pointer active:scale-[0.97] shadow-xl hover:shadow-[0_10px_30px_rgba(212,175,55,0.25)]"
              >
                <div>
                  {/* Big Embossed APK Icon Bubble */}
                  <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl mx-auto flex items-center justify-center mb-4 neu-pressed text-[#D4AF37] group-hover:scale-105 group-hover:bg-[#D4AF37] group-hover:text-black transition-all shadow-inner border border-[#D4AF37]/40">
                    <Award className="w-9 h-9 sm:w-11 sm:h-11" />
                  </div>
                  
                  <div className="text-center">
                    <h3 className="font-black text-lg text-white tracking-wide font-cinzel group-hover:text-amber-300 transition-colors">
                      Quiniela C.A
                    </h3>
                    <p className="text-xs text-slate-400 mt-1 line-clamp-2">
                      Participantes, tabla de líderes y eliminación definitiva.
                    </p>
                    <span className="inline-block mt-3 px-3 py-1 rounded-full neu-pressed text-[11px] font-mono text-amber-300 font-bold border border-[#D4AF37]/30">
                      {quinielas.length} registros
                    </span>
                  </div>
                </div>
              </div>

              {/* Card 7: Galería de Clientes (Formato 4:5) */}
              <div 
                onClick={() => handleSelectSection('manage_gallery')}
                className="group relative flex flex-col justify-between p-6 rounded-3xl neu-card-gold border-amber-400/40 hover:border-amber-400 transition-all cursor-pointer active:scale-[0.97] shadow-xl hover:shadow-[0_10px_30px_rgba(212,175,55,0.25)]"
              >
                <div>
                  {/* Big Embossed APK Icon Bubble */}
                  <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl mx-auto flex items-center justify-center mb-4 neu-pressed text-[#D4AF37] group-hover:scale-105 group-hover:bg-[#D4AF37] group-hover:text-black transition-all shadow-inner border border-[#D4AF37]/40">
                    <Camera className="w-9 h-9 sm:w-11 sm:h-11" />
                  </div>
                  
                  <div className="text-center">
                    <h3 className="font-black text-lg text-white tracking-wide font-cinzel group-hover:text-amber-300 transition-colors">
                      Galería
                    </h3>
                    <p className="text-xs text-slate-400 mt-1 line-clamp-2">
                      Fotos reales de clientes y equipaciones oficiales.
                    </p>
                    <span className="inline-block mt-3 px-3 py-1 rounded-full neu-pressed text-[11px] font-mono text-amber-300 font-bold border border-[#D4AF37]/30">
                      {clientWorksList.length} fotos
                    </span>
                  </div>
                </div>
              </div>

              {/* Card 8: Fotos Oficiales del Torneo (Subida a Firebase Storage) */}
              <div 
                onClick={() => handleSelectSection('manage_tournament_photos')}
                className="group relative flex flex-col justify-between p-6 rounded-3xl neu-card-gold border-amber-400/60 hover:border-amber-400 transition-all cursor-pointer active:scale-[0.97] shadow-xl hover:shadow-[0_10px_35px_rgba(212,175,55,0.35)] bg-gradient-to-b from-[#1b1c2b] via-[#242017] to-[#11121c]"
              >
                <div className="absolute top-4 right-4">
                  <span className="px-2 py-0.5 rounded-full bg-amber-400 text-black text-[9px] font-black uppercase font-mono tracking-wider shadow">
                    STORAGE
                  </span>
                </div>

                <div>
                  <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl mx-auto flex items-center justify-center mb-4 neu-pressed text-[#D4AF37] group-hover:scale-105 group-hover:bg-[#D4AF37] group-hover:text-black transition-all shadow-inner border border-[#D4AF37]/50">
                    <Camera className="w-9 h-9 sm:w-11 sm:h-11" />
                  </div>
                  
                  <div className="text-center">
                    <h3 className="font-black text-lg text-white tracking-wide font-cinzel group-hover:text-amber-300 transition-colors">
                      Fotos del Torneo
                    </h3>
                    <p className="text-xs text-slate-300 mt-1 line-clamp-2">
                      Sube fotos a Storage con barra de progreso, asigna categorías (Sub-7 a Sub-15, Premiación) y publica al feed social.
                    </p>
                    <span className="inline-block mt-3 px-3 py-1 rounded-full neu-pressed text-[11px] font-mono text-amber-300 font-bold border border-[#D4AF37]/30">
                      {tournamentPhotosList.length} fotos activas
                    </span>
                  </div>
                </div>
              </div>

              {/* Card 9: Exportar Cruces & Historial en PDF */}
              <div 
                onClick={() => setIsExportPdfOpen(true)}
                className="group relative flex flex-col justify-between p-6 rounded-3xl neu-card-gold border-amber-400/50 hover:border-amber-400 transition-all cursor-pointer active:scale-[0.97] shadow-xl hover:shadow-[0_10px_30px_rgba(212,175,55,0.3)] bg-gradient-to-b from-[#1b1c2b] to-[#11121c]"
              >
                <div>
                  {/* Big Embossed APK Icon Bubble */}
                  <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl mx-auto flex items-center justify-center mb-4 neu-pressed text-[#D4AF37] group-hover:scale-105 group-hover:bg-[#D4AF37] group-hover:text-black transition-all shadow-inner border border-[#D4AF37]/50">
                    <FileText className="w-9 h-9 sm:w-11 sm:h-11" />
                  </div>
                  
                  <div className="text-center">
                    <h3 className="font-black text-lg text-white tracking-wide font-cinzel group-hover:text-amber-300 transition-colors">
                      Exportar Cruces
                    </h3>
                    <p className="text-xs text-slate-400 mt-1 line-clamp-2">
                      Historial jornada a jornada y matriz anti-repetición de rivales por categoría.
                    </p>
                    <span className="inline-block mt-3 px-3 py-1 rounded-full neu-pressed text-[11px] font-mono text-amber-300 font-bold border border-[#D4AF37]/30">
                      Reporte Oficial
                    </span>
                  </div>
                </div>
              </div>

              {/* Card 9: Planilla de Cancha & Partidos de la Jornada */}
              <div 
                onClick={() => {
                  setExportMatchdayDefaultJornada(adminMatchJornadaFilter !== 'all' ? adminMatchJornadaFilter : (availableMatchJornadas[0] || 'Jornada 1'));
                  setIsExportMatchdayPdfOpen(true);
                }}
                className="group relative flex flex-col justify-between p-6 rounded-3xl neu-card-gold border-amber-400/50 hover:border-amber-400 transition-all cursor-pointer active:scale-[0.97] shadow-xl hover:shadow-[0_10px_30px_rgba(212,175,55,0.3)] bg-gradient-to-b from-[#1b1c2b] to-[#11121c]"
              >
                <div>
                  {/* Big Embossed APK Icon Bubble */}
                  <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl mx-auto flex items-center justify-center mb-4 neu-pressed text-[#D4AF37] group-hover:scale-105 group-hover:bg-[#D4AF37] group-hover:text-black transition-all shadow-inner border border-[#D4AF37]/50">
                    <Printer className="w-9 h-9 sm:w-11 sm:h-11" />
                  </div>
                  
                  <div className="text-center">
                    <h3 className="font-black text-lg text-white tracking-wide font-cinzel group-hover:text-amber-300 transition-colors">
                      Planilla Cancha
                    </h3>
                    <p className="text-xs text-slate-400 mt-1 line-clamp-2">
                      Actas oficiales de arbitraje, nóminas y cartelera de la jornada para llevar a la cancha.
                    </p>
                    <span className="inline-block mt-3 px-3 py-1 rounded-full neu-pressed text-[11px] font-mono text-amber-300 font-bold border border-[#D4AF37]/30">
                      Actas & Cronograma
                    </span>
                  </div>
                </div>
              </div>

            </div>

            {/* Firebase Storage Status & Cloud Directories Control */}
            <div className="rounded-3xl neu-card-gold p-6 sm:p-7 border border-[#D4AF37]/40 shadow-xl space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/10 pb-3">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-2xl neu-pressed-gold text-[#D4AF37] flex items-center justify-center shrink-0">
                    <Cloud className="w-6 h-6" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-base sm:text-lg font-bold text-white font-cinzel">
                        Firebase Storage Configurado
                      </h3>
                      <span className="px-2 py-0.5 rounded-full neu-pressed text-emerald-400 text-[10px] font-mono font-bold border border-emerald-500/30">
                        ● ACTIVO
                      </span>
                    </div>
                    <p className="text-xs text-slate-300">
                      Bucket Cloud: <span className="font-mono text-amber-300">{STORAGE_BUCKET}</span>
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleTestStorage}
                  disabled={isTestingStorage}
                  className="px-4 py-2.5 rounded-2xl neu-btn-gold text-black text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 transition-all cursor-pointer shadow-md active:scale-95"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isTestingStorage ? 'animate-spin' : ''}`} />
                  <span>{isTestingStorage ? 'Probando Conexión...' : 'Probar Conexión con Storage'}</span>
                </button>
              </div>

              {/* Test Result Message */}
              {storageTestResult && (
                <div className={`p-3.5 rounded-2xl text-xs flex items-center gap-2.5 ${
                  storageTestResult.success 
                    ? 'neu-pressed text-emerald-300 border border-emerald-500/30' 
                    : 'neu-pressed text-amber-300 border border-amber-500/30'
                }`}>
                  {storageTestResult.success ? (
                    <CheckCircle className="w-4 h-4 text-emerald-400 shrink-0" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                  )}
                  <span className="flex-1 font-medium">{storageTestResult.message}</span>
                  {storageTestResult.latencyMs > 0 && (
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded-md neu-card text-slate-300">
                      {storageTestResult.latencyMs} ms
                    </span>
                  )}
                </div>
              )}

              {/* Storage Structure Folders Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
                <div className="p-3.5 rounded-2xl neu-pressed flex items-center gap-3 border border-white/5">
                  <div className="p-2 rounded-xl neu-card text-amber-300">
                    <Shirt className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-white font-mono">catalog/</p>
                    <p className="text-[11px] text-slate-400 truncate">Prendas y fotos del catálogo</p>
                  </div>
                </div>

                <div className="p-3.5 rounded-2xl neu-pressed flex items-center gap-3 border border-white/5">
                  <div className="p-2 rounded-xl neu-card text-blue-300">
                    <Shield className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-white font-mono">teams/</p>
                    <p className="text-[11px] text-slate-400 truncate">Escudos oficiales de clubes</p>
                  </div>
                </div>

                <div className="p-3.5 rounded-2xl neu-pressed flex items-center gap-3 border border-white/5">
                  <div className="p-2 rounded-xl neu-card text-emerald-300">
                    <Users className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-white font-mono">players/</p>
                    <p className="text-[11px] text-slate-400 truncate">Fotos de perfil de jugadores</p>
                  </div>
                </div>

                <div className="p-3.5 rounded-2xl neu-pressed flex items-center gap-3 border border-white/5">
                  <div className="p-2 rounded-xl neu-card text-purple-300">
                    <Trophy className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-white font-mono">matches/</p>
                    <p className="text-[11px] text-slate-400 truncate">Logos e insignias de partidos</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* DEDICATED SUBPAGE CONTAINER (Shown when a module is active) */}
      {activeSection !== 'menu' && (
        <div className="space-y-6 animate-in fade-in duration-200">
          
          {/* Subpage Header with Navigation Back to Panel and Open in New Window */}
          <div className="rounded-3xl neu-card-gold p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-xl">
            <div className="flex items-center gap-3">
              <button
                onClick={() => handleSelectSection('menu')}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl neu-btn-gold text-black text-xs font-black transition-all cursor-pointer shadow-md active:scale-95"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Volver al Panel</span>
              </button>
              <div>
                <div className="flex items-center gap-2 text-[11px] text-slate-400">
                  <span>Panel APK</span>
                  <ChevronRight className="w-3 h-3 text-slate-500" />
                  <span className="text-amber-400 font-semibold">
                    {activeSection === 'add_product' && 'Catálogo'}
                    {activeSection === 'add_match' && 'Gestión de Partidos'}
                    {activeSection === 'add_player' && 'Fichaje de Jugadores'}
                    {activeSection === 'add_academy' && 'Gestión de Academias'}
                    {activeSection === 'view_orders' && 'Bandeja de Pedidos'}
                    {activeSection === 'view_quinielas' && 'Control de Quiniela'}
                    {activeSection === 'manage_gallery' && 'Galería de Clientes'}
                    {activeSection === 'manage_tournament_photos' && 'Fotos del Torneo (Storage)'}
                  </span>
                </div>
                <h2 className="text-xl sm:text-2xl font-black text-white font-cinzel">
                  {activeSection === 'add_product' && 'Catálogo'}
                  {activeSection === 'add_match' && 'Gestión de Partidos'}
                  {activeSection === 'add_player' && 'Inscripción de Jugadores'}
                  {activeSection === 'add_academy' && 'Inscripción de Academias y Categorías'}
                  {activeSection === 'view_orders' && 'Bandeja de Pedidos WhatsApp'}
                  {activeSection === 'view_quinielas' && 'Participantes & Clasificación Quiniela C.A'}
                  {activeSection === 'manage_gallery' && 'Galería de Clientes & Lookbook'}
                  {activeSection === 'manage_tournament_photos' && 'Fotos Oficiales del Torneo & Storage'}
                </h2>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto justify-end">
              <button
                onClick={() => openInNewWindow(activeSection)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-2xl neu-btn-dark text-amber-300 text-xs font-bold transition-all cursor-pointer active:scale-95 shadow"
                title="Abrir esta página en una ventana o pestaña independiente del navegador"
              >
                <ExternalLink className="w-3.5 h-3.5 text-[#D4AF37]" />
                <span>Nueva Ventana</span>
              </button>

              {/* Module Switcher Tabs - Grouped on mobile and desktop without scroll */}
              <div className="flex flex-wrap items-center gap-1.5 p-1.5 rounded-2xl neu-pressed w-full sm:w-auto">
                <button
                  onClick={() => handleSelectSection('add_product')}
                  className={`shrink-0 px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer active:scale-95 ${
                    activeSection === 'add_product' ? 'neu-btn-gold text-black shadow-md' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Catálogo
                </button>
                <button
                  onClick={() => handleSelectSection('add_match')}
                  className={`shrink-0 px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer active:scale-95 ${
                    activeSection === 'add_match' ? 'neu-btn-gold text-black shadow-md' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Partidos
                </button>
                <button
                  onClick={() => handleSelectSection('add_player')}
                  className={`shrink-0 px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer active:scale-95 ${
                    activeSection === 'add_player' ? 'neu-btn-gold text-black shadow-md' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Jugadores
                </button>
                <button
                  onClick={() => handleSelectSection('add_academy')}
                  className={`shrink-0 px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer active:scale-95 ${
                    activeSection === 'add_academy' ? 'neu-btn-gold text-black shadow-md' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Academias
                </button>
                <button
                  onClick={() => handleSelectSection('view_orders')}
                  className={`shrink-0 px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer active:scale-95 ${
                    activeSection === 'view_orders' ? 'bg-gradient-to-r from-[#25D366] to-[#1eb956] text-black shadow-md' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Pedidos ({orders.length})
                </button>
                <button
                  onClick={() => handleSelectSection('view_quinielas')}
                  className={`shrink-0 px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer active:scale-95 ${
                    activeSection === 'view_quinielas' ? 'neu-btn-gold text-black shadow-md' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Quiniela ({quinielas.length})
                </button>
                <button
                  onClick={() => handleSelectSection('manage_gallery')}
                  className={`shrink-0 px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer active:scale-95 ${
                    activeSection === 'manage_gallery' ? 'neu-btn-gold text-black shadow-md' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Galería ({clientWorksList.length})
                </button>
                <button
                  onClick={() => handleSelectSection('manage_tournament_photos')}
                  className={`shrink-0 px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer active:scale-95 ${
                    activeSection === 'manage_tournament_photos' ? 'neu-btn-gold text-black shadow-md' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Fotos Torneo ({tournamentPhotosList.length})
                </button>
              </div>
            </div>
          </div>

      {/* SECTION 1: AGREGAR / GESTIONAR PRODUCTO */}
      {activeSection === 'add_product' && (
        <div className="space-y-6 animate-in fade-in duration-200">
          <div ref={productFormRef} className="rounded-3xl neu-card-gold p-6 sm:p-8 space-y-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 pb-4">
              <h3 className="text-lg sm:text-xl font-bold text-white font-cinzel flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl neu-pressed-gold text-[#D4AF37] flex items-center justify-center shrink-0">
                  <Shirt className="w-5 h-5" />
                </div>
                <span>{editingProductId ? 'Editar Prenda del Catálogo' : 'Subir Nueva Prenda al Catálogo'}</span>
              </h3>
              {editingProductId && (
                <span className="px-3 py-1 rounded-full bg-[#D4AF37] text-black text-xs font-black uppercase tracking-wider animate-pulse">
                  Modo Edición
                </span>
              )}
            </div>

            <form onSubmit={handleSaveProduct} className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
              <div>
                <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1.5">Nombre de la Prenda:</label>
                <input
                  type="text"
                  required
                  value={productForm.name || ''}
                  onChange={e => setProductForm({ ...productForm, name: e.target.value })}
                  placeholder="Ej: Uniforme de Fútbol Élite Golden"
                  className="w-full px-4 py-3 rounded-2xl neu-pressed text-white text-xs sm:text-sm font-medium border border-white/10 focus:border-[#D4AF37] focus:outline-none transition-all"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1.5">Código / Referencia (SKU):</label>
                <input
                  type="text"
                  required
                  value={productForm.sku || ''}
                  onChange={e => setProductForm({ ...productForm, sku: e.target.value })}
                  placeholder="Ej: EMX-FUT-05"
                  className="w-full px-4 py-3 rounded-2xl neu-pressed text-white text-xs sm:text-sm font-mono font-medium border border-white/10 focus:border-[#D4AF37] focus:outline-none transition-all"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1.5">Línea:</label>
                <select
                  value={productForm.category || 'deportivo'}
                  onChange={e => setProductForm({ ...productForm, category: e.target.value as any })}
                  className="w-full px-4 py-3 rounded-2xl neu-pressed text-white text-xs sm:text-sm font-medium border border-white/10 focus:border-[#D4AF37] focus:outline-none transition-all"
                >
                  <option value="deportivo" className="bg-[#12141f]">Línea Deportiva</option>
                  <option value="corporativo" className="bg-[#12141f]">Línea Corporativa</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1.5">Subcategoría:</label>
                <input
                  type="text"
                  value={productForm.subcategory || ''}
                  onChange={e => setProductForm({ ...productForm, subcategory: e.target.value })}
                  placeholder="Ej: Fútbol, Baloncesto, Polo, Chaleco, etc."
                  className="w-full px-4 py-3 rounded-2xl neu-pressed text-white text-xs sm:text-sm font-medium border border-white/10 focus:border-[#D4AF37] focus:outline-none transition-all"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1.5">Tela / Material:</label>
                <input
                  type="text"
                  value={productForm.fabricMaterial || ''}
                  onChange={e => setProductForm({ ...productForm, fabricMaterial: e.target.value })}
                  placeholder="Ej: Microfibra Dry-Fit Pro 160g"
                  className="w-full px-4 py-3 rounded-2xl neu-pressed text-white text-xs sm:text-sm font-medium border border-white/10 focus:border-[#D4AF37] focus:outline-none transition-all"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1.5">Pedido Mínimo & Precio Est.:</label>
                <div className="flex gap-2.5">
                  <input
                    type="number"
                    min="1"
                    value={productForm.minQuantity || 10}
                    onChange={e => setProductForm({ ...productForm, minQuantity: Number(e.target.value) })}
                    placeholder="Min"
                    className="w-24 px-3.5 py-3 rounded-2xl neu-pressed text-white text-xs sm:text-sm font-mono font-medium border border-white/10 focus:border-[#D4AF37] focus:outline-none transition-all text-center"
                  />
                  <input
                    type="text"
                    value={productForm.priceEstimate || ''}
                    onChange={e => setProductForm({ ...productForm, priceEstimate: e.target.value })}
                    placeholder="Ej: $48.000 COP / unidad"
                    className="flex-1 px-4 py-3 rounded-2xl neu-pressed text-white text-xs sm:text-sm font-medium border border-white/10 focus:border-[#D4AF37] focus:outline-none transition-all"
                  />
                </div>
              </div>

              {/* Product Images & Gallery Section with Firebase Storage */}
              <div className="md:col-span-2 space-y-3.5 p-4 sm:p-5 rounded-2xl neu-pressed border border-white/5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <label className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-2">
                    <ImageIcon className="w-4 h-4 text-[#D4AF37]" />
                    <span>Fotos de la Prenda (Firebase Storage • carpeta catalog/)</span>
                  </label>
                  <span className="text-[11px] text-amber-300 font-mono">
                    {(productForm.images || []).filter(Boolean).length} foto(s) registrada(s)
                  </span>
                </div>

                {/* Upload action buttons */}
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <label className="flex-1 flex items-center justify-center gap-2 px-5 py-3 rounded-2xl neu-btn-gold text-black text-xs font-black uppercase tracking-wider cursor-pointer shadow-md active:scale-95 transition-all">
                    <UploadCloud className="w-4 h-4" />
                    <span>{uploadingTarget === 'product' ? 'Subiendo Portada...' : 'Subir Foto Principal a Storage'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      disabled={uploadingTarget === 'product' || uploadingTarget === 'productGallery'}
                      className="hidden"
                      onChange={e => handleFileUpload(e, 'product')}
                    />
                  </label>

                  <label className="flex-1 flex items-center justify-center gap-2 px-5 py-3 rounded-2xl neu-btn-dark text-amber-300 hover:text-white text-xs font-extrabold uppercase tracking-wider cursor-pointer shadow-md active:scale-95 transition-all border border-[#D4AF37]/30">
                    <Plus className="w-4 h-4 text-[#D4AF37]" />
                    <span>{uploadingTarget === 'productGallery' ? 'Subiendo...' : 'Agregar Otra Foto a la Galería'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      disabled={uploadingTarget === 'product' || uploadingTarget === 'productGallery'}
                      className="hidden"
                      onChange={e => handleFileUpload(e, 'productGallery')}
                    />
                  </label>
                </div>

                {/* Upload progress indicator */}
                {(uploadProgress['product'] || uploadProgress['productGallery']) && (
                  <div className="space-y-1.5 p-3 rounded-xl neu-card border border-amber-400/30">
                    <div className="flex items-center justify-between text-xs text-amber-300 font-mono">
                      <span>{uploadProgress['product']?.status || uploadProgress['productGallery']?.status}</span>
                      <span className="font-bold">{uploadProgress['product']?.percent || uploadProgress['productGallery']?.percent}%</span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-black/60 overflow-hidden">
                      <div 
                        className="h-full bg-gradient-to-r from-amber-500 to-yellow-300 transition-all duration-300"
                        style={{ width: `${uploadProgress['product']?.percent || uploadProgress['productGallery']?.percent || 0}%` }}
                      />
                    </div>
                  </div>
                )}

                {/* Direct URL input fallback */}
                <div className="space-y-1">
                  <span className="text-[11px] text-slate-400">O pegar enlace web directo de la foto principal:</span>
                  <input
                    type="url"
                    value={productForm.images?.[0] || ''}
                    onChange={e => setProductForm({ ...productForm, images: [e.target.value, ...(productForm.images || []).slice(1)] })}
                    placeholder="https://... (URL de la imagen principal)"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-black/40 border border-white/10 text-white text-xs font-mono placeholder:text-slate-500 focus:outline-none focus:border-[#D4AF37]"
                  />
                </div>

                {/* Gallery preview strip */}
                {productForm.images && productForm.images.filter(Boolean).length > 0 && (
                  <div className="space-y-2 pt-1">
                    <span className="text-[11px] text-slate-400 font-bold uppercase tracking-wider">Galería de la Prenda:</span>
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                      {productForm.images.filter(Boolean).map((imgUrl, idx) => {
                        const isCloud = imgUrl.includes('firebasestorage.googleapis.com');
                        const isDataUrl = imgUrl.startsWith('data:image');
                        const isPrimary = idx === 0;

                        return (
                          <div 
                            key={`${imgUrl.slice(0, 30)}-${idx}`} 
                            className={`p-2.5 rounded-xl neu-card relative flex items-center gap-3 border transition-all ${
                              isPrimary ? 'border-[#D4AF37] shadow-[0_0_15px_rgba(212,175,55,0.2)]' : 'border-white/10'
                            }`}
                          >
                            <img 
                              src={imgUrl} 
                              alt={`Prenda ${idx + 1}`} 
                              className="w-14 h-14 rounded-lg object-cover bg-black shrink-0 border border-white/10 shadow" 
                            />
                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                {isPrimary ? (
                                  <span className="px-2 py-0.5 rounded-md bg-[#D4AF37] text-black text-[9px] font-black uppercase tracking-wider">
                                    ★ Portada
                                  </span>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => handleSetPrimaryProductImage(idx)}
                                    className="px-2 py-0.5 rounded-md neu-btn-dark text-amber-300 text-[9px] font-bold uppercase hover:text-white cursor-pointer"
                                  >
                                    Hacer Portada
                                  </button>
                                )}

                                {isCloud ? (
                                  <span className="px-1.5 py-0.5 rounded text-[9px] font-mono font-bold bg-blue-500/20 text-blue-300 border border-blue-500/30">
                                    Cloud Storage
                                  </span>
                                ) : isDataUrl ? (
                                  <span className="px-1.5 py-0.5 rounded text-[9px] font-mono font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30">
                                    Optimizado
                                  </span>
                                ) : (
                                  <span className="px-1.5 py-0.5 rounded text-[9px] font-mono font-bold bg-slate-500/20 text-slate-300">
                                    Web
                                  </span>
                                )}
                              </div>
                              <p className="text-[10px] text-slate-400 truncate font-mono">{imgUrl}</p>
                            </div>

                            <button
                              type="button"
                              onClick={() => handleRemoveProductImage(idx)}
                              className="p-1.5 rounded-lg text-red-400 hover:bg-red-500/20 transition-all cursor-pointer active:scale-95"
                              title="Eliminar foto"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1.5">Descripción de la prenda:</label>
                <textarea
                  rows={2}
                  value={productForm.description || ''}
                  onChange={e => setProductForm({ ...productForm, description: e.target.value })}
                  placeholder="Detalles sobre costuras, acabados, transpirabilidad..."
                  className="w-full px-4 py-3 rounded-2xl neu-pressed text-white text-xs sm:text-sm font-medium border border-white/10 focus:border-[#D4AF37] focus:outline-none transition-all"
                />
              </div>

              <div className="md:col-span-2 flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-3 pt-3">
                {editingProductId && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingProductId(null);
                      setProductForm({
                        name: '',
                        category: 'deportivo',
                        subcategory: 'Fútbol',
                        sku: `EMX-${Math.floor(100 + Math.random() * 900)}`,
                        description: '',
                        images: ['https://images.unsplash.com/photo-1517466787929-bc90951d0974?w=800&auto=format&fit=crop&q=80'],
                        fabricMaterial: 'Microfibra Dry-Fit Pro 160g',
                        minQuantity: 10,
                        priceEstimate: '$45.000 COP / unidad',
                      });
                    }}
                    className="w-full sm:w-auto px-6 py-3.5 rounded-2xl neu-btn-dark text-xs text-slate-300 font-bold uppercase tracking-wider active:scale-95 text-center cursor-pointer"
                  >
                    Cancelar Edición
                  </button>
                )}
                <button
                  type="submit"
                  className="w-full sm:w-auto min-h-[48px] px-8 py-3.5 rounded-2xl neu-btn-gold text-black font-black text-xs uppercase tracking-wider shadow-xl active:scale-95 cursor-pointer flex items-center justify-center gap-2"
                >
                  <Shirt className="w-4 h-4" />
                  <span>{editingProductId ? 'Actualizar Prenda' : 'Guardar y Publicar en Catálogo'}</span>
                </button>
              </div>
            </form>
          </div>

          {/* List of current products */}
          <div className="rounded-3xl neu-card p-6 sm:p-8 space-y-4 shadow-xl border border-white/10">
            <h4 className="text-sm font-black text-white uppercase tracking-wider font-cinzel flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-[#D4AF37]" />
              <span>Prendas Actualmente en el Catálogo ({products.length})</span>
            </h4>
            <div className="space-y-3">
              {products.map(p => (
                <div key={p.id} className="p-3.5 sm:p-4 rounded-2xl neu-pressed flex items-center justify-between gap-4 border border-white/5 hover:border-[#D4AF37]/30 transition-all">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <img src={p.images[0]} alt={p.name} className="w-14 h-14 rounded-xl object-cover bg-black shrink-0 border border-white/10 shadow-md" />
                    <div className="min-w-0">
                      <p className="text-sm font-black text-white truncate font-cinzel">{p.name}</p>
                      <p className="text-xs text-slate-400 mt-0.5">{p.sku} • {p.subcategory} • <span className="text-amber-300 font-semibold">{p.priceEstimate}</span></p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={() => {
                        setEditingProductId(p.id);
                        setProductForm(p);
                        setTimeout(() => productFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50);
                        showToast(`Editando prenda "${p.name}"`, 'info');
                      }}
                      className="p-2.5 rounded-xl neu-btn-dark text-amber-300 hover:text-white cursor-pointer active:scale-95 shadow"
                      title="Editar"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => {
                        setConfirmDeleteModal({
                          type: 'product',
                          id: p.id,
                          name: p.name,
                          extraInfo: `${p.subcategory} • ${p.priceEstimate}`
                        });
                      }}
                      className="p-2.5 rounded-xl bg-red-500/10 hover:bg-red-500/25 text-red-400 cursor-pointer active:scale-95 transition-colors border border-red-500/20"
                      title="Eliminar"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* SECTION 2: AGREGAR / CREAR PARTIDO */}
      {activeSection === 'add_match' && (
        <div className="space-y-6 animate-in fade-in duration-200">
          <div ref={matchFormRef} className="rounded-3xl neu-card-gold p-6 sm:p-8 space-y-6 shadow-2xl">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/10 pb-4">
              <h3 className="text-lg sm:text-xl font-bold text-white font-cinzel flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl neu-pressed-gold text-[#D4AF37] flex items-center justify-center shrink-0">
                  <Trophy className="w-5 h-5 text-amber-400" />
                </div>
                <span>{editingMatchId ? 'Actualizar Marcador y Datos del Partido' : 'Programar Nuevo Partido del Torneo'}</span>
              </h3>

              {editingMatchId && (
                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={() => {
                      const curMatch = matches.find(m => m.id === editingMatchId);
                      if (curMatch) setLineupModalMatch(curMatch);
                    }}
                    className="px-4 py-2 rounded-2xl neu-btn-gold text-black text-xs font-black flex items-center gap-1.5 transition-all cursor-pointer shadow-md active:scale-95"
                  >
                    <Shirt className="w-4 h-4" />
                    <span>Alineaciones e Incidencias</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingMatchId(null);
                      setMatchForm({
                        stage: 'Fase de Grupos',
                        phase: 'Fase de Grupos',
                        category: 'Sub-15',
                        tournamentName: 'Torneo Élite EMILIATEX 2026',
                        date: '2026-09-20',
                        time: '16:00',
                        stadium: 'Cancha Principal',
                        homeScore: 0,
                        awayScore: 0,
                        status: 'upcoming',
                        liveMinute: "1'",
                        mvp: '',
                        summary: ''
                      });
                    }}
                    className="px-4 py-2 rounded-2xl neu-btn-dark text-slate-300 text-xs font-bold active:scale-95 cursor-pointer"
                  >
                    Cancelar Edición
                  </button>
                </div>
              )}
            </div>

            <form onSubmit={handleSaveMatch} className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
              {/* Instancia / Etapa del Partido (partido de grupo, 8vos, 4tos, semis y final) */}
              <div>
                <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1.5">
                  Instancia / Tipo de Partido: <span className="text-amber-400">*</span>
                </label>
                <select
                  value={matchForm.stage || 'Fase de Grupos'}
                  onChange={e => {
                    const chosen = e.target.value as MatchStage;
                    setMatchForm(prev => ({
                      ...prev,
                      stage: chosen,
                      phase: (!prev.phase || MATCH_STAGES.includes(prev.phase as any)) ? chosen : prev.phase
                    }));
                  }}
                  className="w-full px-4 py-3 rounded-2xl neu-pressed text-amber-300 font-bold text-xs sm:text-sm border border-[#D4AF37]/50 focus:border-[#D4AF37] focus:outline-none transition-all"
                >
                  <option value="Fase de Grupos" className="bg-[#12141f]">Fase de Grupos (Partido de Grupo)</option>
                  <option value="Octavos de Final" className="bg-[#12141f]">Octavos de Final (8vos)</option>
                  <option value="Cuartos de Final" className="bg-[#12141f]">Cuartos de Final (4tos)</option>
                  <option value="Semifinales" className="bg-[#12141f]">Semifinales (Semis)</option>
                  <option value="Gran Final" className="bg-[#12141f]">Gran Final (Final)</option>
                </select>
              </div>

              {/* Categoría del Torneo (Sub-7, Sub-9, Sub-11, Sub-13, Sub-15) */}
              <div>
                <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1.5 flex items-center justify-between">
                  <span>Categoría del Partido: <span className="text-amber-400">*</span></span>
                  <span className="text-[10px] text-amber-300 font-mono">
                    {academiesForMatchCategory.length} {academiesForMatchCategory.length === 1 ? 'club activo' : 'clubes activos'}
                  </span>
                </label>
                <select
                  value={matchForm.category || 'Sub-15'}
                  onChange={e => {
                    const nextCat = e.target.value as TournamentCategory;
                    const validClubs = academies.filter(a => isAcademyRegisteredInCategory(a, nextCat));
                    setMatchForm(prev => {
                      const next = { ...prev, category: nextCat };
                      if (!editingMatchId && validClubs.length > 0) {
                        const homeValid = validClubs.some(a => a.id === prev.homeAcademyId);
                        const awayValid = validClubs.some(a => a.id === prev.awayAcademyId);
                        if (!homeValid) {
                          next.homeAcademyId = validClubs[0].id;
                          next.homeAcademyName = validClubs[0].name;
                          next.homeLogo = validClubs[0].logo;
                        }
                        if (!awayValid) {
                          const fallbackAway = validClubs.find(a => a.id !== next.homeAcademyId) || validClubs[0];
                          next.awayAcademyId = fallbackAway.id;
                          next.awayAcademyName = fallbackAway.name;
                          next.awayLogo = fallbackAway.logo;
                        }
                      }
                      return next;
                    });
                  }}
                  className="w-full px-4 py-3 rounded-2xl neu-pressed text-amber-300 font-bold text-xs sm:text-sm border border-[#D4AF37]/50 focus:border-[#D4AF37] focus:outline-none transition-all"
                >
                  {TOURNAMENT_CATEGORIES.map(cat => (
                    <option key={cat} value={cat} className="bg-[#12141f]">{cat}</option>
                  ))}
                </select>
              </div>

              {/* Jornada del Torneo */}
              <div>
                <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1.5 flex items-center justify-between">
                  <span>Jornada del Torneo: <span className="text-amber-400">*</span></span>
                  <span className="text-[10px] text-amber-300 font-mono">Para filtro por fechas (1 al 16 + Finales)</span>
                </label>
                <div className="flex gap-2">
                  <select
                    value={PRESET_MATCH_JORNADAS.includes(matchForm.jornada || 'Jornada 1') ? (matchForm.jornada || 'Jornada 1') : 'custom'}
                    onChange={e => {
                      if (e.target.value !== 'custom') {
                        setMatchForm({ ...matchForm, jornada: e.target.value });
                      }
                    }}
                    className="flex-1 px-4 py-3 rounded-2xl neu-pressed text-amber-300 font-bold text-xs sm:text-sm border border-[#D4AF37]/50 focus:border-[#D4AF37] focus:outline-none transition-all"
                  >
                    <optgroup label="Fase Regular (Jornadas 1 a 16)" className="bg-[#12141f] text-slate-400 font-semibold">
                      {Array.from({ length: 16 }, (_, i) => `Jornada ${i + 1}`).map(j => (
                        <option key={j} value={j} className="bg-[#12141f] text-amber-300 font-bold">{j}</option>
                      ))}
                    </optgroup>
                    <optgroup label="Fases Eliminatorias y Finales" className="bg-[#12141f] text-slate-400 font-semibold">
                      <option value="Octavos de Final" className="bg-[#12141f] text-white">Octavos de Final</option>
                      <option value="Cuartos de Final" className="bg-[#12141f] text-white">Cuartos de Final</option>
                      <option value="Semifinales" className="bg-[#12141f] text-white">Semifinales</option>
                      <option value="Gran Final" className="bg-[#12141f] text-white">Gran Final</option>
                      <option value="Fase Final" className="bg-[#12141f] text-white">Fase Final / Eliminatoria</option>
                    </optgroup>
                    <option value="custom" className="bg-[#12141f] text-slate-300">Personalizada...</option>
                  </select>
                  <input
                    type="text"
                    value={matchForm.jornada || 'Jornada 1'}
                    onChange={e => setMatchForm({ ...matchForm, jornada: e.target.value })}
                    placeholder="Ej: Jornada 1"
                    className="w-32 px-3 py-3 rounded-2xl neu-pressed text-white text-xs sm:text-sm font-bold border border-white/10 focus:border-[#D4AF37] focus:outline-none transition-all"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1.5">Detalle de Fase / Ronda:</label>
                <input
                  type="text"
                  required
                  value={matchForm.phase || ''}
                  onChange={e => setMatchForm({ ...matchForm, phase: e.target.value })}
                  placeholder="Ej: Fase de Grupos - Fecha 1 o Gran Final"
                  className="w-full px-4 py-3 rounded-2xl neu-pressed text-white text-xs sm:text-sm font-medium border border-white/10 focus:border-[#D4AF37] focus:outline-none transition-all"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1.5">Estado del Partido:</label>
                <select
                  value={matchForm.status || 'upcoming'}
                  onChange={e => setMatchForm({ ...matchForm, status: e.target.value as any })}
                  className="w-full px-4 py-3 rounded-2xl neu-pressed text-white text-xs sm:text-sm font-medium border border-white/10 focus:border-[#D4AF37] focus:outline-none transition-all"
                >
                  <option value="upcoming" className="bg-[#12141f]">Próximo / Programado</option>
                  <option value="live" className="bg-[#12141f]">🔴 En Vivo (Jugándose ahora)</option>
                  <option value="finished" className="bg-[#12141f]">Finalizado</option>
                </select>
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1.5">
                  Equipo Local ({matchForm.category || 'Sub-15'}):
                </label>
                <select
                  value={matchForm.homeAcademyId}
                  onChange={e => {
                    const acad = academies.find(a => a.id === e.target.value);
                    setMatchForm({
                      ...matchForm,
                      homeAcademyId: e.target.value,
                      homeAcademyName: acad?.name || '',
                      homeLogo: acad?.logo || ''
                    });
                  }}
                  className="w-full px-4 py-3 rounded-2xl neu-pressed text-white text-xs sm:text-sm font-medium border border-white/10 focus:border-[#D4AF37] focus:outline-none transition-all"
                >
                  {(academiesForMatchCategory.length > 0 ? academiesForMatchCategory : academies).map(a => (
                    <option key={a.id} value={a.id} className="bg-[#12141f]">{a.name} ({a.city})</option>
                  ))}
                  {matchForm.homeAcademyId &&
                    academiesForMatchCategory.length > 0 &&
                    !academiesForMatchCategory.some(a => a.id === matchForm.homeAcademyId) && (
                    <optgroup label={`⚠️ No inscrita en ${matchForm.category || 'Sub-15'}`} className="bg-[#12141f] text-rose-300">
                      {academies
                        .filter(a => a.id === matchForm.homeAcademyId)
                        .map(a => (
                          <option key={a.id} value={a.id} className="bg-[#12141f] text-rose-300">
                            ⚠️ {a.name} (Sin {matchForm.category || 'Sub-15'})
                          </option>
                        ))}
                    </optgroup>
                  )}
                </select>
                {matchForm.homeAcademyId &&
                  academiesForMatchCategory.length > 0 &&
                  !academiesForMatchCategory.some(a => a.id === matchForm.homeAcademyId) && (
                  <p className="text-[11px] text-rose-400 font-bold">
                    ⚠️ Esta academia no tiene habilitada la categoría {matchForm.category || 'Sub-15'}. Cambia la categoría del partido o elige un club inscrito.
                  </p>
                )}
                <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl neu-card border border-white/5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <img src={matchForm.homeLogo || 'https://images.unsplash.com/photo-1579952363873-27f3bade9f55?w=100'} alt="Escudo Local" className="w-8 h-8 rounded-lg object-contain bg-black/50 p-1 border border-white/10 shrink-0" />
                    <span className="text-xs text-slate-300 truncate font-semibold">{matchForm.homeAcademyName || 'Equipo Local'}</span>
                  </div>
                  <label className="px-3 py-1.5 rounded-xl neu-btn-gold text-black text-[11px] font-black uppercase cursor-pointer shrink-0 shadow active:scale-95 flex items-center gap-1.5">
                    <UploadCloud className="w-3.5 h-3.5" />
                    <span>{uploadingTarget === 'matchHome' ? 'Subiendo...' : 'Subir Escudo'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      disabled={uploadingTarget === 'matchHome'}
                      className="hidden"
                      onChange={e => handleFileUpload(e, 'matchHome')}
                    />
                  </label>
                </div>
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1.5">
                  Equipo Visitante ({matchForm.category || 'Sub-15'}):
                </label>
                <select
                  value={matchForm.awayAcademyId}
                  onChange={e => {
                    const acad = academies.find(a => a.id === e.target.value);
                    setMatchForm({
                      ...matchForm,
                      awayAcademyId: e.target.value,
                      awayAcademyName: acad?.name || '',
                      awayLogo: acad?.logo || ''
                    });
                  }}
                  className="w-full px-4 py-3 rounded-2xl neu-pressed text-white text-xs sm:text-sm font-medium border border-white/10 focus:border-[#D4AF37] focus:outline-none transition-all"
                >
                  {(academiesForMatchCategory.length > 0 ? academiesForMatchCategory : academies).map(a => (
                    <option key={a.id} value={a.id} className="bg-[#12141f]">{a.name} ({a.city})</option>
                  ))}
                  {matchForm.awayAcademyId &&
                    academiesForMatchCategory.length > 0 &&
                    !academiesForMatchCategory.some(a => a.id === matchForm.awayAcademyId) && (
                    <optgroup label={`⚠️ No inscrita en ${matchForm.category || 'Sub-15'}`} className="bg-[#12141f] text-rose-300">
                      {academies
                        .filter(a => a.id === matchForm.awayAcademyId)
                        .map(a => (
                          <option key={a.id} value={a.id} className="bg-[#12141f] text-rose-300">
                            ⚠️ {a.name} (Sin {matchForm.category || 'Sub-15'})
                          </option>
                        ))}
                    </optgroup>
                  )}
                </select>
                {matchForm.awayAcademyId &&
                  academiesForMatchCategory.length > 0 &&
                  !academiesForMatchCategory.some(a => a.id === matchForm.awayAcademyId) && (
                  <p className="text-[11px] text-rose-400 font-bold">
                    ⚠️ Esta academia no tiene habilitada la categoría {matchForm.category || 'Sub-15'}. Cambia la categoría del partido o elige un club inscrito.
                  </p>
                )}
                <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl neu-card border border-white/5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <img src={matchForm.awayLogo || 'https://images.unsplash.com/photo-1579952363873-27f3bade9f55?w=100'} alt="Escudo Visitante" className="w-8 h-8 rounded-lg object-contain bg-black/50 p-1 border border-white/10 shrink-0" />
                    <span className="text-xs text-slate-300 truncate font-semibold">{matchForm.awayAcademyName || 'Equipo Visitante'}</span>
                  </div>
                  <label className="px-3 py-1.5 rounded-xl neu-btn-gold text-black text-[11px] font-black uppercase cursor-pointer shrink-0 shadow active:scale-95 flex items-center gap-1.5">
                    <UploadCloud className="w-3.5 h-3.5" />
                    <span>{uploadingTarget === 'matchAway' ? 'Subiendo...' : 'Subir Escudo'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      disabled={uploadingTarget === 'matchAway'}
                      className="hidden"
                      onChange={e => handleFileUpload(e, 'matchAway')}
                    />
                  </label>
                </div>
              </div>

              {/* Marcador */}
              <div>
                <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1.5">Goles Local:</label>
                <input
                  type="number"
                  min="0"
                  value={matchForm.homeScore ?? 0}
                  onChange={e => setMatchForm({ ...matchForm, homeScore: Number(e.target.value) })}
                  className="w-full px-4 py-3 rounded-2xl neu-pressed text-white font-mono font-bold text-base text-center border border-white/10 focus:border-[#D4AF37] focus:outline-none transition-all"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1.5">Goles Visitante:</label>
                <input
                  type="number"
                  min="0"
                  value={matchForm.awayScore ?? 0}
                  onChange={e => setMatchForm({ ...matchForm, awayScore: Number(e.target.value) })}
                  className="w-full px-4 py-3 rounded-2xl neu-pressed text-white font-mono font-bold text-base text-center border border-white/10 focus:border-[#D4AF37] focus:outline-none transition-all"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider">Fecha & Hora:</label>
                  {matchForm.time && (
                    <span className="text-xs font-mono font-black text-amber-300 px-2 py-0.5 rounded-md neu-pressed flex items-center gap-1">
                      <span>Hora Oficial:</span>
                      <strong className="text-white">{formatMatchTime(matchForm.time)}</strong>
                    </span>
                  )}
                </div>
                <div className="flex gap-2.5">
                  <input
                    type="date"
                    value={matchForm.date}
                    onChange={e => setMatchForm({ ...matchForm, date: e.target.value })}
                    className="w-full px-4 py-3 rounded-2xl neu-pressed text-white text-xs sm:text-sm font-medium border border-white/10 focus:border-[#D4AF37] focus:outline-none transition-all"
                  />
                  <input
                    type="time"
                    value={matchForm.time}
                    onChange={e => setMatchForm({ ...matchForm, time: e.target.value })}
                    className="w-40 px-4 py-3 rounded-2xl neu-pressed text-white text-xs sm:text-sm font-mono font-medium border border-white/10 focus:border-[#D4AF37] focus:outline-none transition-all text-center"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1.5">Estadio / Cancha:</label>
                <input
                  type="text"
                  value={matchForm.stadium || ''}
                  onChange={e => setMatchForm({ ...matchForm, stadium: e.target.value })}
                  placeholder="Ej: Estadio Metropolitano - Cancha 1"
                  className="w-full px-4 py-3 rounded-2xl neu-pressed text-white text-xs sm:text-sm font-medium border border-white/10 focus:border-[#D4AF37] focus:outline-none transition-all"
                />
              </div>

              {matchForm.status === 'live' && (
                <div>
                  <label className="block text-xs font-bold text-red-400 uppercase tracking-wider mb-1.5">Minuto en Vivo:</label>
                  <input
                    type="text"
                    value={matchForm.liveMinute || "65'"}
                    onChange={e => setMatchForm({ ...matchForm, liveMinute: e.target.value })}
                    placeholder="Ej: 75' o Entretiempo"
                    className="w-full px-4 py-3 rounded-2xl neu-pressed text-white font-mono font-bold text-xs sm:text-sm border border-red-500/50 focus:outline-none"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1.5">Árbitro Principal (opcional):</label>
                <input
                  type="text"
                  value={matchForm.referee || ''}
                  onChange={e => setMatchForm({ ...matchForm, referee: e.target.value })}
                  placeholder="Ej: Wilmar Roldán Pérez"
                  className="w-full px-4 py-3 rounded-2xl neu-pressed text-white text-xs sm:text-sm font-medium border border-white/10 focus:border-[#D4AF37] focus:outline-none transition-all"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1.5">Jugador MVP / Destacado (opcional):</label>
                <input
                  type="text"
                  value={matchForm.mvp || ''}
                  onChange={e => setMatchForm({ ...matchForm, mvp: e.target.value })}
                  placeholder="Ej: Mateo Cardona (2 goles)"
                  className="w-full px-4 py-3 rounded-2xl neu-pressed text-white text-xs sm:text-sm font-medium border border-white/10 focus:border-[#D4AF37] focus:outline-none transition-all"
                />
              </div>

              <div className="md:col-span-2 flex justify-end gap-3 pt-3">
                <button
                  type="submit"
                  className="w-full sm:w-auto min-h-[48px] px-8 py-3.5 rounded-2xl neu-btn-gold text-black font-black text-xs uppercase tracking-wider shadow-xl active:scale-95 cursor-pointer flex items-center justify-center gap-2"
                >
                  <Trophy className="w-4 h-4" />
                  <span>{editingMatchId ? 'Actualizar Marcador y Partido' : 'Crear y Publicar Partido'}</span>
                </button>
              </div>
            </form>
          </div>

          {/* Existing Matches table */}
          <div className="rounded-3xl neu-card p-6 sm:p-8 space-y-4 shadow-xl border border-white/10">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-b border-white/10 pb-3">
              <h4 className="text-sm font-black text-white uppercase tracking-wider font-cinzel flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-[#D4AF37]" />
                <span>Partidos del Torneo ({matches.length})</span>
              </h4>
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => setIsExportPdfOpen(true)}
                  className="px-3.5 py-1.5 rounded-xl neu-btn-gold text-black text-xs font-black uppercase tracking-wider flex items-center gap-1.5 shadow-md hover:scale-[1.02] active:scale-95 transition-all cursor-pointer"
                  title="Exportar reporte oficial en PDF con historial jornada a jornada y matriz de rivales pendientes para no repetir cruces"
                >
                  <FileText className="w-3.5 h-3.5 text-black" />
                  <span>Exportar Cruces en PDF</span>
                </button>
                {matches.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmDeleteModal({
                        type: 'all_matches',
                        id: 'all',
                        name: `Todos los ${matches.length} partidos`,
                        extraInfo: 'Se eliminarán definitivamente todos los partidos predeterminados y actuales. Podrás crear tus propios partidos desde cero.'
                      });
                    }}
                    className="px-3.5 py-1.5 rounded-xl bg-red-500/10 hover:bg-red-500/20 text-red-300 text-xs font-bold border border-red-500/30 flex items-center gap-1.5 transition-all cursor-pointer active:scale-95"
                    title="Eliminar de forma definitiva todos los partidos existentes"
                  >
                    <Trash2 className="w-3.5 h-3.5 text-red-400" />
                    <span>Limpiar / Eliminar Todos los Partidos</span>
                  </button>
                )}
              </div>
            </div>

            {/* Panel de Control Oficial de Jornadas y Suma de Puntos a las Tablas por Categoría */}
            {matches.length > 0 && (
              <div className="rounded-2xl neu-card-gold p-4 sm:p-5 border border-amber-400/40 bg-gradient-to-r from-[#1a1b26] via-[#241f12] to-[#1a1b26] space-y-3 shadow-lg">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="w-2.5 h-2.5 rounded-full bg-amber-400 animate-pulse" />
                      <h5 className="text-xs sm:text-sm font-black text-white uppercase tracking-wider font-cinzel">
                        Control Oficial de Jornada: {adminMatchJornadaFilter === 'all' ? (availableMatchJornadas[0] || 'Jornada 1') : adminMatchJornadaFilter}
                      </h5>
                      <span className="px-2 py-0.5 rounded-full bg-amber-400/20 text-amber-300 text-[10px] font-mono font-bold">
                        Suma Oficial de Puntos
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-300">
                      Finaliza la jornada para sumar automáticamente todos los marcadores oficiales a las <strong className="text-amber-300">Tablas de Posiciones por Categoría</strong> (3 pts PG / 1 pt PE) y a la <strong className="text-amber-300">Quiniela Oficial</strong> (+5 exacto / +2 acierto).
                    </p>
                  </div>

                  <div className="flex items-center gap-2.5 flex-wrap shrink-0">
                    <button
                      type="button"
                      disabled={isFinishingJornada}
                      onClick={() => {
                        const targetJ = adminMatchJornadaFilter === 'all' ? (availableMatchJornadas[0] || 'Jornada 1') : adminMatchJornadaFilter;
                        handleFinishJornada(targetJ);
                      }}
                      className="px-4 py-2.5 rounded-xl neu-btn-gold text-black text-xs font-black uppercase tracking-wider flex items-center gap-2 shadow-md active:scale-95 cursor-pointer disabled:opacity-50"
                      title="Marca todos los partidos de esta jornada como finalizados y suma puntos a las tablas y a la quiniela"
                    >
                      <CheckCircle2 className="w-4 h-4 text-black" />
                      <span>{isFinishingJornada ? 'Finalizando...' : `Finalizar ${adminMatchJornadaFilter === 'all' ? (availableMatchJornadas[0] || 'Jornada 1') : adminMatchJornadaFilter} y Sumar Puntos`}</span>
                    </button>

                    <button
                      type="button"
                      disabled={isRecalculatingQuinielas}
                      onClick={handleRecalculatePoints}
                      className="px-3.5 py-2.5 rounded-xl neu-btn-dark text-amber-300 hover:text-white text-xs font-bold flex items-center gap-1.5 border border-amber-400/30 active:scale-95 cursor-pointer disabled:opacity-50"
                      title="Recalcula desde cero todos los puntos de las tablas por categoría y quiniela según marcadores"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${isRecalculatingQuinielas ? 'animate-spin text-amber-400' : ''}`} />
                      <span>{isRecalculatingQuinielas ? 'Recalculando...' : 'Recalcular'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        const targetJ = adminMatchJornadaFilter === 'all' ? (availableMatchJornadas[0] || 'Jornada 1') : adminMatchJornadaFilter;
                        setExportMatchdayDefaultJornada(targetJ);
                        setIsExportMatchdayPdfOpen(true);
                      }}
                      className="px-3.5 py-2.5 rounded-xl neu-btn-gold text-black text-xs font-black uppercase tracking-wider flex items-center gap-1.5 shadow-md active:scale-95 cursor-pointer border border-[#D4AF37]"
                      title="Exportar en PDF la planilla de campo y actas de arbitraje de la jornada para llevar a la cancha"
                    >
                      <Printer className="w-3.5 h-3.5 text-black" />
                      <span>Planilla Cancha (PDF)</span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Filter Toolbar for Matches */}
            {matches.length > 0 && (
              <div className="space-y-3 p-4 rounded-2xl neu-pressed border border-white/5">
                {/* Jornada Pill Selector with Prev/Next Navigation */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-2 border-b border-white/5">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-amber-300 uppercase tracking-wider font-cinzel">
                      Filtrar por Jornada:
                    </span>
                    {adminMatchJornadaFilter !== 'all' && (
                      <span className="px-2 py-0.5 rounded-full bg-amber-400 text-black text-[10px] font-black uppercase font-mono">
                        {adminMatchJornadaFilter}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button
                      type="button"
                      onClick={() => setAdminMatchJornadaFilter('all')}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                        adminMatchJornadaFilter === 'all'
                          ? 'neu-btn-gold text-black shadow-md font-black'
                          : 'neu-pressed text-slate-400 hover:text-white'
                      }`}
                    >
                      Todas ({matches.length})
                    </button>
                    {availableMatchJornadas.map(j => {
                      const count = matches.filter(m => getMatchJornada(m) === j).length;
                      const hasUpcoming = matches.some(m => getMatchJornada(m) === j && (m.status === 'upcoming' || m.status === 'live'));
                      return (
                        <button
                          key={j}
                          type="button"
                          onClick={() => setAdminMatchJornadaFilter(j)}
                          className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                            adminMatchJornadaFilter === j
                              ? 'neu-btn-gold text-black shadow-md font-black'
                              : 'neu-pressed text-slate-300 hover:text-white'
                          }`}
                        >
                          {hasUpcoming && <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />}
                          <span>{j}</span>
                          <span className="text-[10px] opacity-75 font-mono">({count})</span>
                        </button>
                      );
                    })}

                    {/* Quick Prev / Next arrows */}
                    {availableMatchJornadas.length > 1 && (
                      <div className="flex items-center gap-1 ml-auto sm:ml-2">
                        <button
                          type="button"
                          disabled={adminMatchJornadaFilter === 'all' || availableMatchJornadas.indexOf(adminMatchJornadaFilter) <= 0}
                          onClick={() => {
                            const idx = availableMatchJornadas.indexOf(adminMatchJornadaFilter);
                            if (idx > 0) setAdminMatchJornadaFilter(availableMatchJornadas[idx - 1]);
                          }}
                          className="p-1.5 rounded-lg neu-pressed text-amber-300 hover:text-white disabled:opacity-25 disabled:cursor-not-allowed cursor-pointer"
                          title="Jornada anterior"
                        >
                          <ChevronLeft className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={adminMatchJornadaFilter === 'all' || availableMatchJornadas.indexOf(adminMatchJornadaFilter) >= availableMatchJornadas.length - 1}
                          onClick={() => {
                            const idx = availableMatchJornadas.indexOf(adminMatchJornadaFilter);
                            if (idx >= 0 && idx < availableMatchJornadas.length - 1) {
                              setAdminMatchJornadaFilter(availableMatchJornadas[idx + 1]);
                            }
                          }}
                          className="p-1.5 rounded-lg neu-pressed text-amber-300 hover:text-white disabled:opacity-25 disabled:cursor-not-allowed cursor-pointer"
                          title="Siguiente jornada"
                        >
                          <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {/* Secondary Filters: Category, Status, Search */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
                  <div>
                    <select
                      value={adminMatchCategoryFilter}
                      onChange={e => setAdminMatchCategoryFilter(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl neu-pressed text-xs text-white font-medium border border-white/10 focus:border-[#D4AF37] focus:outline-none"
                    >
                      <option value="all">Todas las Categorías</option>
                      {TOURNAMENT_CATEGORIES.map(cat => (
                        <option key={cat} value={cat}>{cat}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <select
                      value={adminMatchStatusFilter}
                      onChange={e => setAdminMatchStatusFilter(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl neu-pressed text-xs text-white font-medium border border-white/10 focus:border-[#D4AF37] focus:outline-none"
                    >
                      <option value="all">Todos los Estados</option>
                      <option value="upcoming">Próximos / Programados</option>
                      <option value="live">🔴 En Vivo</option>
                      <option value="finished">Finalizados</option>
                    </select>
                  </div>

                  <div>
                    <input
                      type="text"
                      value={adminMatchSearch}
                      onChange={e => setAdminMatchSearch(e.target.value)}
                      placeholder="Buscar equipo o sede..."
                      className="w-full px-3 py-2 rounded-xl neu-pressed text-xs text-white placeholder:text-slate-500 font-medium border border-white/10 focus:border-[#D4AF37] focus:outline-none"
                    />
                  </div>
                </div>
              </div>
            )}

            {mismatchedCategoryMatches.length > 0 && (
              <div className="p-3.5 sm:p-4 rounded-2xl bg-rose-500/10 border border-rose-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start sm:items-center gap-2.5 text-xs text-rose-200">
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5 sm:mt-0" />
                  <span>
                    Se detectaron <strong>{mismatchedCategoryMatches.length}</strong> partido(s) asignados a una categoría en la que una de las academias no participa. Ya fueron excluidos de las tablas y planillas de cruce, pero puedes revisarlos o corregir su categoría aquí:
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowOnlyMismatchedMatches(prev => !prev)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold shrink-0 transition-all cursor-pointer ${
                    showOnlyMismatchedMatches
                      ? 'neu-btn-gold text-black font-black'
                      : 'bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 border border-rose-400/40'
                  }`}
                >
                  {showOnlyMismatchedMatches ? 'Mostrar Todos los Filtros' : `Revisar Partidos (${mismatchedCategoryMatches.length})`}
                </button>
              </div>
            )}

            {matches.length === 0 ? (
              <div className="p-8 text-center neu-pressed rounded-2xl border border-white/5 space-y-2">
                <Trophy className="w-10 h-10 text-slate-500 mx-auto" />
                <p className="text-sm font-bold text-white">No hay partidos en el torneo actualmente</p>
                <p className="text-xs text-slate-400 max-w-md mx-auto">
                  Has eliminado los partidos predeterminados. Utiliza el formulario superior para programar y publicar los partidos oficiales de tus academias cuando lo desees.
                </p>
              </div>
            ) : adminFilteredMatches.length === 0 ? (
              <div className="p-8 text-center neu-pressed rounded-2xl border border-white/5 space-y-2">
                <p className="text-sm font-bold text-amber-300">No hay partidos en la jornada o filtros seleccionados</p>
                <p className="text-xs text-slate-400">
                  Prueba cambiando el filtro de Jornada o limpiando el buscador.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setShowOnlyMismatchedMatches(false);
                    setAdminMatchJornadaFilter('all');
                    setAdminMatchCategoryFilter('all');
                    setAdminMatchStatusFilter('all');
                    setAdminMatchSearch('');
                  }}
                  className="px-4 py-2 rounded-xl neu-btn-gold text-black text-xs font-bold mt-2 cursor-pointer"
                >
                  Ver Todos los Partidos
                </button>
              </div>
            ) : (
              <div className="space-y-3">
              {adminFilteredMatches.map(m => {
                const categoryIssues = getMatchCategoryIssues(m);
                return (
                <div key={m.id} className={`p-4 sm:p-5 rounded-2xl neu-pressed flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border transition-all ${
                  categoryIssues.length > 0 ? 'border-rose-500/40 bg-rose-500/5' : 'border-white/5 hover:border-[#D4AF37]/30'
                }`}>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 mb-1.5 flex-wrap">
                      <span className="px-2.5 py-0.5 rounded-full bg-amber-400 text-black text-[10px] font-black uppercase tracking-wider font-mono">
                        {getMatchJornada(m)}
                      </span>
                      <span className="px-2.5 py-0.5 rounded-full neu-pressed-gold text-amber-300 text-[10px] font-mono font-bold">
                        {m.category || 'Sub-15'}
                      </span>
                      <span className="px-2.5 py-0.5 rounded-full neu-pressed text-blue-300 text-[10px] font-semibold">
                        {m.stage || 'Fase de Grupos'}
                      </span>
                      {categoryIssues.map((issue, idx) => (
                        <span key={idx} className="px-2.5 py-0.5 rounded-full bg-rose-500/20 text-rose-300 border border-rose-500/40 text-[10px] font-bold">
                          ⚠️ {issue}
                        </span>
                      ))}
                      <span className="text-[10px] font-bold text-slate-400 uppercase font-mono">
                        {m.phase} • {m.date} • {formatMatchTime(m.time)}
                      </span>
                    </div>
                    <p className="text-sm sm:text-base font-black text-white font-cinzel tracking-wide">
                      {m.homeAcademyName} <span className="text-amber-300 font-mono">({m.homeScore ?? '-'})</span> vs <span className="text-amber-300 font-mono">({m.awayScore ?? '-'})</span> {m.awayAcademyName}
                    </p>
                    <p className="text-xs text-slate-400 mt-1 flex items-center gap-2">
                      <span>{m.stadium}</span>
                      <span>•</span>
                      <span className="font-semibold text-slate-300">Estado: {m.status === 'live' ? '🔴 En Vivo' : m.status === 'finished' ? 'Finalizado' : 'Próximo'}</span>
                    </p>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap shrink-0 w-full sm:w-auto justify-end">
                    {/* Quick Finish Match Button */}
                    {m.status !== 'finished' ? (
                      <button
                        onClick={() => handleQuickFinishMatch(m)}
                        className="px-3.5 py-2 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/40 text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer active:scale-95 shadow"
                        title="Marcar como Finalizado y sumar puntos de inmediato a las Tablas por Categoría y Quiniela"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                        <span>Finalizar</span>
                      </button>
                    ) : (
                      <span className="px-2.5 py-1 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-[10px] font-mono font-bold flex items-center gap-1">
                        <CheckCircle2 className="w-3 h-3" />
                        <span>Puntos Sumados</span>
                      </span>
                    )}

                    <button
                      onClick={() => setLineupModalMatch(m)}
                      className="px-3.5 py-2 rounded-xl neu-btn-gold text-black text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer shadow active:scale-95"
                      title="Gestionar alineaciones, titulares, suplentes e incidencias"
                    >
                      <Shirt className="w-3.5 h-3.5" />
                      <span>Alineaciones {m.lineups?.homeStarters?.length ? `(${m.lineups.homeStarters.length}v${m.lineups.awayStarters?.length || 0})` : ''}</span>
                    </button>
                    <button
                      onClick={() => {
                        setEditingMatchId(m.id);
                        setMatchForm({
                          ...m,
                          status: m.status === 'upcoming' ? 'finished' : m.status,
                          referee: m.referee || '',
                          mvp: m.mvp || '',
                          summary: m.summary || ''
                        });
                        setTimeout(() => matchFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50);
                        showToast(`Editando marcador de ${m.homeAcademyName} vs ${m.awayAcademyName}. Al guardar, se sumarán puntos a la tabla.`, 'info');
                      }}
                      className="px-3.5 py-2 rounded-xl neu-btn-dark text-amber-300 text-xs font-bold active:scale-95 transition-all cursor-pointer"
                    >
                      Editar Marcador
                    </button>
                    <button
                      onClick={() => {
                        setConfirmDeleteModal({
                          type: 'match',
                          id: m.id,
                          name: `${m.homeAcademyName} vs ${m.awayAcademyName}`,
                          extraInfo: `${m.category || 'Sub-15'} • ${m.phase} • ${m.date}`
                        });
                      }}
                      className="p-2 rounded-xl bg-red-500/10 text-red-400 hover:bg-red-500/25 transition-all cursor-pointer active:scale-95 border border-red-500/20"
                      title="Eliminar partido"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                );
              })}
            </div>
            )}
          </div>
        </div>
      )}

      {/* SECTION 3: AGREGAR JUGADORES */}
      {activeSection === 'add_player' && (
        <div className="space-y-6 animate-in fade-in duration-200">
          <div ref={playerFormRef} className="rounded-3xl neu-card-gold p-6 sm:p-8 space-y-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 pb-4">
              <h3 className="text-lg sm:text-xl font-bold text-white font-cinzel flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl neu-pressed-gold text-[#D4AF37] flex items-center justify-center shrink-0">
                  <Users className="w-5 h-5" />
                </div>
                <span>{editingPlayerId ? 'Editar Jugador del Torneo' : 'Fichar / Registrar Jugador'}</span>
              </h3>
              {editingPlayerId && (
                <button
                  type="button"
                  onClick={handleCancelEditPlayer}
                  className="px-4 py-2 rounded-2xl neu-btn-dark text-slate-300 text-xs font-bold active:scale-95 cursor-pointer"
                >
                  Cancelar Edición
                </button>
              )}
            </div>

            <form onSubmit={handleSavePlayer} className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
              <div>
                <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1.5">Nombre Completo del Jugador:</label>
                <input
                  type="text"
                  required
                  value={playerForm.name || ''}
                  onChange={e => setPlayerForm({ ...playerForm, name: e.target.value })}
                  placeholder="Ej: David Silva"
                  className="w-full px-4 py-3 rounded-2xl neu-pressed text-white text-xs sm:text-sm font-medium border border-white/10 focus:border-[#D4AF37] focus:outline-none transition-all"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1.5">Club / Academia:</label>
                <select
                  value={playerForm.academyId}
                  onChange={e => {
                    const acad = academies.find(a => a.id === e.target.value);
                    setPlayerForm({
                      ...playerForm,
                      academyId: e.target.value,
                      academyName: acad?.name || ''
                    });
                  }}
                  className="w-full px-4 py-3 rounded-2xl neu-pressed text-white text-xs sm:text-sm font-medium border border-white/10 focus:border-[#D4AF37] focus:outline-none transition-all"
                >
                  {academies.map(a => (
                    <option key={a.id} value={a.id} className="bg-[#12141f]">{a.name}</option>
                  ))}
                </select>
              </div>

              {/* Categoría Única Permitida: Sub-7, Sub-9, Sub-11, Sub-13, Sub-15 */}
              <div className="md:col-span-2 p-4 sm:p-5 rounded-2xl neu-pressed space-y-3">
                <label className="block text-xs font-black text-white uppercase tracking-wider flex items-center justify-between">
                  <span className="flex items-center gap-2">
                    <Tag className="w-4 h-4 text-[#D4AF37]" />
                    <span>Categoría del Jugador:</span>
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full neu-pressed text-amber-300 text-[11px] font-mono font-bold border border-[#D4AF37]/30">
                    Seleccionada: {playerForm.category || 'Sub-15'}
                  </span>
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                  {TOURNAMENT_CATEGORIES.map(cat => {
                    const isSelected = (playerForm.category || 'Sub-15') === cat;
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setPlayerForm({ ...playerForm, category: cat })}
                        className={`min-h-[44px] px-3 py-2 rounded-2xl text-xs font-extrabold uppercase tracking-wider transition-all cursor-pointer flex items-center justify-center gap-1.5 active:scale-95 ${
                          isSelected
                            ? 'neu-btn-gold text-black shadow-md'
                            : 'neu-btn-dark text-slate-300 hover:text-white'
                        }`}
                      >
                        {isSelected && <Check className="w-4 h-4 text-black stroke-[3]" />}
                        <span>{cat}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1.5">Posición en Cancha:</label>
                <select
                  value={playerForm.position || 'Delantero'}
                  onChange={e => setPlayerForm({ ...playerForm, position: e.target.value as any })}
                  className="w-full px-4 py-3 rounded-2xl neu-pressed text-white text-xs sm:text-sm font-medium border border-white/10 focus:border-[#D4AF37] focus:outline-none transition-all"
                >
                  <option value="Portero" className="bg-[#12141f]">Portero</option>
                  <option value="Defensa" className="bg-[#12141f]">Defensa</option>
                  <option value="Centrocampista" className="bg-[#12141f]">Centrocampista</option>
                  <option value="Delantero" className="bg-[#12141f]">Delantero</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1.5">Número de Camiseta (Dorsal):</label>
                <input
                  type="number"
                  min="1"
                  max="99"
                  value={playerForm.number || 10}
                  onChange={e => setPlayerForm({ ...playerForm, number: Number(e.target.value) })}
                  className="w-full px-4 py-3 rounded-2xl neu-pressed text-white font-mono font-bold text-sm border border-white/10 focus:border-[#D4AF37] focus:outline-none transition-all text-center"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1.5">Goles Anotados en el Torneo:</label>
                <input
                  type="number"
                  min="0"
                  value={playerForm.goals || 0}
                  onChange={e => setPlayerForm({ ...playerForm, goals: Number(e.target.value) })}
                  className="w-full px-4 py-3 rounded-2xl neu-pressed text-white font-mono font-bold text-sm border border-white/10 focus:border-[#D4AF37] focus:outline-none transition-all text-center"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1.5">Asistencias & Premios MVP:</label>
                <div className="flex gap-2.5">
                  <input
                    type="number"
                    min="0"
                    value={playerForm.assists || 0}
                    onChange={e => setPlayerForm({ ...playerForm, assists: Number(e.target.value) })}
                    placeholder="Asistencias"
                    className="w-full px-4 py-3 rounded-2xl neu-pressed text-white font-mono font-bold text-sm border border-white/10 focus:border-[#D4AF37] focus:outline-none transition-all text-center"
                  />
                  <input
                    type="number"
                    min="0"
                    value={playerForm.mvpCount || 0}
                    onChange={e => setPlayerForm({ ...playerForm, mvpCount: Number(e.target.value) })}
                    placeholder="MVPs"
                    className="w-full px-4 py-3 rounded-2xl neu-pressed text-amber-300 font-mono font-bold text-sm border border-white/10 focus:border-[#D4AF37] focus:outline-none transition-all text-center"
                  />
                </div>
              </div>

              <div className="md:col-span-2 space-y-2 p-4 rounded-2xl neu-pressed border border-white/5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                  <label className="block text-xs font-bold text-white uppercase tracking-wider flex items-center gap-2">
                    <User className="w-4 h-4 text-[#D4AF37]" />
                    <span>Foto de Perfil del Jugador (Firebase Storage • players/)</span>
                  </label>
                  {playerForm.photo?.includes('firebasestorage.googleapis.com') ? (
                    <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-blue-500/20 text-blue-300 border border-blue-500/30">
                      Cloud Storage (players/)
                    </span>
                  ) : playerForm.photo?.startsWith('data:image') ? (
                    <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30">
                      Optimizado
                    </span>
                  ) : null}
                </div>

                <div className="flex flex-col sm:flex-row gap-2.5">
                  <input
                    type="url"
                    value={playerForm.photo || ''}
                    onChange={e => setPlayerForm({ ...playerForm, photo: e.target.value })}
                    placeholder="https://... o presiona Subir a Storage"
                    className="flex-1 px-4 py-3 rounded-2xl bg-black/40 border border-white/10 text-white text-xs font-mono focus:border-[#D4AF37] focus:outline-none transition-all"
                  />
                  <label className="flex items-center justify-center gap-2 px-5 py-3 rounded-2xl neu-btn-gold text-black text-xs font-black uppercase tracking-wider cursor-pointer shrink-0 shadow-md active:scale-95">
                    <UploadCloud className="w-4 h-4" />
                    <span>{uploadingTarget === 'player' ? 'Subiendo Foto...' : 'Subir a Storage'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      disabled={uploadingTarget === 'player'}
                      className="hidden"
                      onChange={e => handleFileUpload(e, 'player')}
                    />
                  </label>
                </div>

                {/* Progress indicator */}
                {uploadProgress['player'] && (
                  <div className="space-y-1.5 p-2.5 rounded-xl neu-card border border-amber-400/30">
                    <div className="flex items-center justify-between text-xs text-amber-300 font-mono">
                      <span>{uploadProgress['player'].status}</span>
                      <span className="font-bold">{uploadProgress['player'].percent}%</span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-black/60 overflow-hidden">
                      <div 
                        className="h-full bg-gradient-to-r from-amber-500 to-yellow-300 transition-all duration-300"
                        style={{ width: `${uploadProgress['player'].percent}%` }}
                      />
                    </div>
                  </div>
                )}

                {playerForm.photo && (
                  <div className="flex items-center gap-3 p-3 rounded-2xl neu-card border border-white/5">
                    <img src={playerForm.photo} alt="Foto jugador" className="w-12 h-12 rounded-full object-cover border-2 border-[#D4AF37] shadow-lg shrink-0" />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold text-white truncate font-cinzel">{playerForm.name || 'Vista previa'}</p>
                      <p className="text-[10px] text-slate-400 truncate font-mono">{playerForm.photo}</p>
                    </div>
                  </div>
                )}
              </div>

              <div className="md:col-span-2 flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-3 pt-3">
                {editingPlayerId && (
                  <button
                    type="button"
                    onClick={handleCancelEditPlayer}
                    className="w-full sm:w-auto px-6 py-3.5 rounded-2xl neu-btn-dark text-slate-300 font-bold text-xs uppercase tracking-wider cursor-pointer active:scale-95 text-center"
                  >
                    Cancelar
                  </button>
                )}
                <button
                  type="submit"
                  className="w-full sm:w-auto min-h-[48px] px-8 py-3.5 rounded-2xl neu-btn-gold text-black font-black text-xs uppercase tracking-wider cursor-pointer shadow-xl active:scale-95 flex items-center justify-center gap-2"
                >
                  <Users className="w-4 h-4" />
                  <span>{editingPlayerId ? 'Guardar Cambios del Jugador' : 'Registrar Jugador'}</span>
                </button>
              </div>
            </form>
          </div>

          {/* Existing Players List with Dual Category + Academy Filtering */}
          {(() => {
            const filteredPlayers = players.filter(p => {
              const matchCat = playerCategoryFilter === 'all' || (p.category || 'Sub-15') === playerCategoryFilter;
              const matchAcad = playerAcademyFilter === 'all' || p.academyId === playerAcademyFilter || p.academyName === playerAcademyFilter;
              const matchSearch = playerSearchQuery.trim() === '' || 
                p.name.toLowerCase().includes(playerSearchQuery.toLowerCase()) ||
                String(p.number).includes(playerSearchQuery.trim()) ||
                (p.academyName && p.academyName.toLowerCase().includes(playerSearchQuery.toLowerCase()));
              return matchCat && matchAcad && matchSearch;
            });

            // Group players by Academy for neat organization
            const targetAcademies = playerAcademyFilter === 'all'
              ? academies
              : academies.filter(a => a.id === playerAcademyFilter || a.name === playerAcademyFilter);

            const academyGroups = targetAcademies.map(acad => {
              const acadPlayers = filteredPlayers.filter(p => p.academyId === acad.id || p.academyName === acad.name);
              return {
                academy: acad,
                players: acadPlayers
              };
            }).filter(group => playerAcademyFilter !== 'all' || group.players.length > 0);

            // Any unassigned players not matching known academies
            const unassignedPlayers = filteredPlayers.filter(p => !academies.some(a => a.id === p.academyId || a.name === p.academyName));

            return (
              <div className="rounded-3xl neu-card p-6 sm:p-8 space-y-6 shadow-xl border border-white/10">
                {/* Header with Title & Layout Switch */}
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-white/10 pb-4">
                  <div>
                    <h4 className="text-base sm:text-lg font-black text-white uppercase tracking-wider font-cinzel flex items-center gap-2">
                      <Users className="w-5 h-5 text-[#D4AF37]" />
                      <span>Jugadores Registrados ({filteredPlayers.length} de {players.length})</span>
                    </h4>
                    <p className="text-xs text-slate-400">
                      Filtrado simultáneo por Categoría y por Academia para organizar y evitar listas infinitas
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {/* Accordion bulk controls when grouped */}
                    {playerViewLayout === 'by_academy' && (
                      <div className="flex items-center gap-1.5 mr-1">
                        <button
                          type="button"
                          onClick={() => {
                            const next: Record<string, boolean> = {};
                            academies.forEach(a => { next[a.id] = true; });
                            setCollapsedAcademies(next);
                          }}
                          className="px-2.5 py-1.5 rounded-xl text-[11px] font-bold neu-pressed text-slate-400 hover:text-white transition-all cursor-pointer flex items-center gap-1"
                          title="Colapsar todos los clubes en un índice compacto"
                        >
                          <ChevronUp className="w-3.5 h-3.5" />
                          <span>Colapsar Todos</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setCollapsedAcademies({})}
                          className="px-2.5 py-1.5 rounded-xl text-[11px] font-bold neu-pressed text-amber-300 hover:text-white transition-all cursor-pointer flex items-center gap-1"
                          title="Expandir todos los clubes"
                        >
                          <ChevronDown className="w-3.5 h-3.5" />
                          <span>Expandir Todos</span>
                        </button>
                      </div>
                    )}

                    {/* Layout switcher */}
                    <button
                      type="button"
                      onClick={() => setPlayerViewLayout('by_academy')}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                        playerViewLayout === 'by_academy'
                          ? 'neu-btn-gold text-black shadow'
                          : 'neu-pressed text-slate-400 hover:text-white'
                      }`}
                    >
                      <Layers className="w-3.5 h-3.5" />
                      <span>Agrupado por Club</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setPlayerViewLayout('grid')}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                        playerViewLayout === 'grid'
                          ? 'neu-btn-gold text-black shadow'
                          : 'neu-pressed text-slate-400 hover:text-white'
                      }`}
                    >
                      <span>Lista Plana</span>
                    </button>
                  </div>
                </div>

                {/* FILTER 1: CATEGORÍA FORMATIVA */}
                <div className="space-y-2 p-4 rounded-2xl neu-pressed">
                  <div className="flex items-center justify-between text-xs text-slate-300">
                    <span className="font-extrabold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                      <Tag className="w-3.5 h-3.5 text-[#D4AF37]" />
                      <span>1. Filtrar por Categoría:</span>
                    </span>
                    <span className="text-slate-400 font-mono text-[11px]">
                      {playerCategoryFilter === 'all' ? 'Todas las Categorías' : playerCategoryFilter}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setPlayerCategoryFilter('all')}
                      className={`shrink-0 px-3.5 py-1.5 rounded-xl text-xs font-bold uppercase transition-all cursor-pointer ${
                        playerCategoryFilter === 'all'
                          ? 'neu-btn-gold text-black shadow'
                          : 'neu-btn-dark text-slate-400 hover:text-white'
                      }`}
                    >
                      Todas ({players.length})
                    </button>
                    {TOURNAMENT_CATEGORIES.map(cat => {
                      const countInCat = players.filter(p => (p.category || 'Sub-15') === cat).length;
                      return (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setPlayerCategoryFilter(cat)}
                          className={`shrink-0 px-3.5 py-1.5 rounded-xl text-xs font-bold uppercase transition-all cursor-pointer ${
                            playerCategoryFilter === cat
                              ? 'neu-btn-gold text-black shadow'
                              : 'neu-btn-dark text-slate-400 hover:text-white'
                          }`}
                        >
                          {cat} ({countInCat})
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* FILTER 2: ACADEMIA / CLUB */}
                <div className="space-y-2 p-4 rounded-2xl neu-pressed">
                  <div className="flex items-center justify-between text-xs text-slate-300">
                    <span className="font-extrabold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                      <Shield className="w-3.5 h-3.5 text-[#D4AF37]" />
                      <span>2. Filtrar por Academia / Club:</span>
                    </span>
                    <span className="text-slate-400 font-mono text-[11px]">
                      {playerAcademyFilter === 'all' 
                        ? 'Todos los Clubes' 
                        : (academies.find(a => a.id === playerAcademyFilter)?.name || playerAcademyFilter)}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setPlayerAcademyFilter('all')}
                      className={`shrink-0 px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                        playerAcademyFilter === 'all'
                          ? 'neu-btn-gold text-black shadow'
                          : 'neu-btn-dark text-slate-400 hover:text-white'
                      }`}
                    >
                      Todos los Clubes ({academies.length})
                    </button>
                    {academies.map(acad => {
                      const countInAcad = players.filter(p => {
                        const matchCat = playerCategoryFilter === 'all' || (p.category || 'Sub-15') === playerCategoryFilter;
                        return matchCat && (p.academyId === acad.id || p.academyName === acad.name);
                      }).length;
                      const isSelected = playerAcademyFilter === acad.id;
                      return (
                        <button
                          key={acad.id}
                          type="button"
                          onClick={() => setPlayerAcademyFilter(acad.id)}
                          className={`shrink-0 flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                            isSelected
                              ? 'neu-btn-gold text-black shadow'
                              : 'neu-btn-dark text-slate-300 hover:text-white'
                          }`}
                        >
                          <img src={acad.logo} alt={acad.name} className="w-4 h-4 object-contain rounded-full" />
                          <span className="truncate max-w-[130px]">{acad.name}</span>
                          <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono ${
                            isSelected ? 'bg-black/20 text-black font-extrabold' : 'bg-white/10 text-amber-400'
                          }`}>
                            {countInAcad}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* SEARCH INPUT */}
                <div className="relative">
                  <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <input
                    type="text"
                    value={playerSearchQuery}
                    onChange={(e) => setPlayerSearchQuery(e.target.value)}
                    placeholder="Buscar jugador por nombre, dorsal o club..."
                    className="w-full pl-10 pr-10 py-2.5 rounded-2xl neu-pressed text-xs sm:text-sm text-white placeholder-slate-500 focus:outline-none focus:border-[#D4AF37] border border-white/5 transition-all"
                  />
                  {playerSearchQuery && (
                    <button
                      type="button"
                      onClick={() => setPlayerSearchQuery('')}
                      className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>

                {/* DISPLAY AREA */}
                {filteredPlayers.length === 0 ? (
                  <div className="p-8 rounded-2xl neu-pressed text-center space-y-3">
                    <p className="text-slate-300 text-sm font-bold">
                      No se encontraron jugadores con los filtros seleccionados
                    </p>
                    <p className="text-xs text-slate-500">
                      Categoría: {playerCategoryFilter} • Club: {playerAcademyFilter === 'all' ? 'Todos' : playerAcademyFilter}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setPlayerCategoryFilter('all');
                        setPlayerAcademyFilter('all');
                        setPlayerSearchQuery('');
                      }}
                      className="px-4 py-2 rounded-xl neu-btn-gold text-black text-xs font-bold cursor-pointer"
                    >
                      Limpiar Filtros
                    </button>
                  </div>
                ) : playerViewLayout === 'by_academy' ? (
                  /* GROUPED BY ACADEMY VIEW - ORGANIZED AND READABLE */
                  <div className="space-y-6">
                    {academyGroups.map(group => {
                      const isCollapsed = !!collapsedAcademies[group.academy.id];
                      return (
                        <div key={group.academy.id} className="rounded-2xl neu-card border border-white/10 overflow-hidden transition-all shadow-md">
                          {/* Club Header Bar (Clickable Accordion) */}
                          <div 
                            onClick={() => {
                              setCollapsedAcademies(prev => ({
                                ...prev,
                                [group.academy.id]: !prev[group.academy.id]
                              }));
                            }}
                            className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-gradient-to-r from-white/[0.04] to-transparent hover:from-white/[0.07] transition-all cursor-pointer select-none"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="w-10 h-10 rounded-xl neu-pressed p-1 flex items-center justify-center border border-amber-400/30 shrink-0">
                                <img src={group.academy.logo} alt={group.academy.name} className="w-full h-full object-contain rounded" />
                              </div>
                              <div className="min-w-0">
                                <h5 className="text-sm sm:text-base font-black text-white font-cinzel flex items-center gap-2 flex-wrap">
                                  <span className="truncate">{group.academy.name}</span>
                                  {group.academy.acronym && (
                                    <span className="text-[10px] font-mono px-2 py-0.5 rounded neu-pressed text-amber-300">
                                      {group.academy.acronym}
                                    </span>
                                  )}
                                </h5>
                                <p className="text-xs text-slate-400 truncate">
                                  {group.academy.city} • DT: {group.academy.coach}
                                </p>
                              </div>
                            </div>

                            <div className="flex items-center gap-2 self-end sm:self-auto shrink-0">
                              <span className="px-2.5 py-1 rounded-full neu-pressed text-amber-300 font-mono text-xs font-bold border border-amber-400/20">
                                {group.players.length} {group.players.length === 1 ? 'jugador' : 'jugadores'} {playerCategoryFilter !== 'all' ? `en ${playerCategoryFilter}` : ''}
                              </span>
                              
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setPlayerForm(prev => ({
                                    ...prev,
                                    academyId: group.academy.id,
                                    academyName: group.academy.name,
                                    category: playerCategoryFilter !== 'all' ? playerCategoryFilter : prev.category
                                  }));
                                  playerFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                                  showToast(`Formulario listo para inscribir en ${group.academy.name}`, 'info');
                                }}
                                className="px-3 py-1 rounded-xl neu-btn-gold text-black text-xs font-extrabold flex items-center gap-1 active:scale-95 cursor-pointer shadow"
                                title={`Fichar nuevo jugador en ${group.academy.name}`}
                              >
                                <Plus className="w-3.5 h-3.5" />
                                <span className="hidden sm:inline">Inscribir en este Club</span>
                              </button>

                              <button
                                type="button"
                                className="w-8 h-8 rounded-xl neu-btn-dark text-slate-300 flex items-center justify-center hover:text-white transition-colors"
                                title={isCollapsed ? "Expandir nómina de este club" : "Colapsar nómina"}
                              >
                                {isCollapsed ? <ChevronDown className="w-4 h-4 text-amber-400" /> : <ChevronUp className="w-4 h-4" />}
                              </button>
                            </div>
                          </div>

                          {/* Players Grid when not collapsed */}
                          {!isCollapsed && (
                            <div className="p-4 sm:p-5 pt-0 border-t border-white/5 space-y-3">
                              {group.players.length === 0 ? (
                                <div className="p-4 rounded-xl neu-pressed text-center space-y-2 mt-3">
                                  <p className="text-xs text-slate-400">
                                    No hay jugadores registrados en este club para la categoría {playerCategoryFilter !== 'all' ? playerCategoryFilter : 'seleccionada'}.
                                  </p>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setPlayerForm(prev => ({
                                        ...prev,
                                        academyId: group.academy.id,
                                        academyName: group.academy.name,
                                        category: playerCategoryFilter !== 'all' ? playerCategoryFilter : prev.category
                                      }));
                                      playerFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                                    }}
                                    className="px-3 py-1.5 rounded-xl neu-btn-gold text-black text-xs font-bold cursor-pointer"
                                  >
                                    + Registrar Primer Jugador
                                  </button>
                                </div>
                              ) : (
                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 mt-3">
                                  {group.players.map(p => (
                                    <div key={p.id} className="p-3 rounded-2xl neu-pressed border border-white/5 hover:border-[#D4AF37]/30 flex items-center justify-between gap-3 transition-all">
                                      <div className="flex items-center gap-2.5 min-w-0">
                                        <img src={p.photo} alt={p.name} className="w-10 h-10 rounded-full object-cover border border-amber-400/50 shrink-0 shadow" />
                                        <div className="min-w-0">
                                          <div className="flex items-center gap-1.5 flex-wrap">
                                            <p className="text-xs font-bold text-white truncate">#{p.number} {p.name}</p>
                                            <span className="px-1.5 py-0.2 rounded-md neu-pressed-gold text-amber-300 text-[9px] font-mono font-extrabold">
                                              {p.category || 'Sub-15'}
                                            </span>
                                          </div>
                                          <p className="text-[11px] text-slate-400 truncate mt-0.5">
                                            {p.position} • <span className="text-amber-300 font-semibold">{p.goals}G</span> • <span className="text-white">{p.assists}A</span>
                                          </p>
                                        </div>
                                      </div>
                                      <div className="flex items-center gap-1 shrink-0">
                                        <button
                                          type="button"
                                          onClick={() => handleEditPlayer(p)}
                                          className="p-1.5 rounded-lg neu-btn-dark text-amber-300 hover:text-white cursor-pointer active:scale-95 shadow"
                                          title="Editar jugador"
                                        >
                                          <Edit3 className="w-3.5 h-3.5" />
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setConfirmDeleteModal({
                                              type: 'player',
                                              id: p.id,
                                              name: p.name,
                                              extraInfo: `Academia: ${p.academyName} • Dorsal: #${p.number} • Categoría: ${p.category || 'Sub-15'}`
                                            });
                                          }}
                                          className="p-1.5 rounded-lg bg-red-500/10 text-red-400 hover:bg-red-500/25 transition-all cursor-pointer active:scale-95 border border-red-500/20"
                                          title="Eliminar jugador"
                                        >
                                          <Trash2 className="w-3.5 h-3.5" />
                                        </button>
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}

                    {/* Unassigned players if any */}
                    {unassignedPlayers.length > 0 && (
                      <div className="rounded-2xl neu-card p-4 sm:p-5 border border-white/10 space-y-3">
                        <h5 className="text-xs font-bold text-slate-400 uppercase tracking-wider">Otros Clubes / Sin Club Asignado</h5>
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                          {unassignedPlayers.map(p => (
                            <div key={p.id} className="p-3 rounded-2xl neu-pressed border border-white/5 flex items-center justify-between gap-3">
                              <div className="flex items-center gap-2.5 min-w-0">
                                <img src={p.photo} alt={p.name} className="w-10 h-10 rounded-full object-cover border border-amber-400/50 shrink-0" />
                                <div className="min-w-0">
                                  <p className="text-xs font-bold text-white truncate">#{p.number} {p.name}</p>
                                  <p className="text-[11px] text-slate-400 truncate">{p.academyName} • {p.category}</p>
                                </div>
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                <button type="button" onClick={() => handleEditPlayer(p)} className="p-1.5 rounded-lg neu-btn-dark text-amber-300">
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setConfirmDeleteModal({
                                      type: 'player',
                                      id: p.id,
                                      name: p.name,
                                      extraInfo: `Academia: ${p.academyName} • Dorsal: #${p.number}`
                                    });
                                  }}
                                  className="p-1.5 rounded-lg bg-red-500/10 text-red-400"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  /* FLAT GRID VIEW */
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 sm:gap-4">
                    {filteredPlayers.map(p => (
                      <div key={p.id} className="p-3.5 rounded-2xl neu-pressed border border-white/5 hover:border-[#D4AF37]/30 flex items-center justify-between gap-3 transition-all">
                        <div className="flex items-center gap-3 min-w-0">
                          <img src={p.photo} alt={p.name} className="w-12 h-12 rounded-full object-cover border-2 border-amber-400/50 shrink-0 shadow" />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <p className="text-xs sm:text-sm font-bold text-white truncate">#{p.number} {p.name}</p>
                              <span className="px-2 py-0.5 rounded-full neu-pressed-gold text-amber-300 text-[9px] font-mono font-extrabold">
                                {p.category || 'Sub-15'}
                              </span>
                            </div>
                            <p className="text-xs text-slate-400 truncate mt-0.5">{p.academyName} • <span className="text-amber-300 font-semibold">{p.goals} goles</span></p>
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleEditPlayer(p)}
                            className="p-2 rounded-xl neu-btn-dark text-amber-300 hover:text-white cursor-pointer active:scale-95 shadow"
                            title="Editar jugador"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmDeleteModal({
                                type: 'player',
                                id: p.id,
                                name: p.name,
                                extraInfo: `Academia: ${p.academyName} • Dorsal: #${p.number} • Categoría: ${p.category || 'Sub-15'}`
                              });
                            }}
                            className="p-2 rounded-xl bg-red-500/10 text-red-400 hover:bg-red-500/25 transition-all cursor-pointer active:scale-95 border border-red-500/20"
                            title="Eliminar jugador"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })()}
        </div>
      )}

      {/* SECTION 4: AGREGAR ACADEMIAS - Luxury Neumorphic Dribbble Mobile-First Design */}
      {activeSection === 'add_academy' && (
        <div className="space-y-6 sm:space-y-8 animate-in fade-in duration-200">
          {/* Header Banner */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2 border-b border-white/10">
            <div>
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full neu-pressed text-[11px] text-amber-300 font-bold uppercase tracking-wider mb-2">
                <Shield className="w-3.5 h-3.5 text-[#D4AF37]" />
                <span>Torneo Élite EMILIATEX • Módulo Oficial</span>
              </div>
              <h2 className="text-xl sm:text-3xl font-black text-white font-cinzel tracking-tight flex items-center gap-2.5">
                <span>Inscripción & Gestión de Clubes</span>
              </h2>
              <p className="text-xs sm:text-sm text-slate-400 mt-1 max-w-2xl">
                Registra los clubes y academias oficiales, asigna sus categorías formativas habilitadas y gestiona sus estadísticas en la tabla de posiciones.
              </p>
            </div>

            <div className="flex items-center gap-2 self-start sm:self-center">
              <span className="px-3.5 py-1.5 rounded-xl neu-pressed text-xs font-mono text-amber-300 font-bold flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                {academies.length} {academies.length === 1 ? 'Club Inscrito' : 'Clubes Inscritos'}
              </span>
            </div>
          </div>

          {/* Edit Mode Alert Banner */}
          {editingAcademyId && (
            <div className="p-4 rounded-2xl neu-card-gold flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-amber-200 animate-in fade-in duration-200">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl neu-pressed flex items-center justify-center shrink-0 border border-[#D4AF37]/40">
                  <Edit3 className="w-5 h-5 text-[#D4AF37] animate-pulse" />
                </div>
                <div>
                  <span className="font-extrabold uppercase tracking-wider text-[11px] text-amber-300 block">Modo Edición Activo</span>
                  <p className="text-white text-sm font-semibold">
                    Actualizando datos del club: <span className="text-[#D4AF37] font-bold">{academyForm.name || 'Sin nombre'}</span>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleCancelEditAcademy}
                className="self-end sm:self-center px-4 py-2 rounded-xl neu-btn-dark text-slate-200 font-bold text-xs uppercase tracking-wider cursor-pointer"
              >
                Cancelar Edición
              </button>
            </div>
          )}

          {/* Main Neumorphic Form Card */}
          <div 
            ref={academyFormRef} 
            className={`rounded-3xl neu-card p-5 sm:p-8 space-y-6 transition-all ${
              editingAcademyId ? 'ring-2 ring-[#D4AF37]/60 shadow-[0_0_35px_rgba(212,175,55,0.25)]' : ''
            }`}
          >
            <div className="flex items-center justify-between border-b border-white/5 pb-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-2xl neu-pressed flex items-center justify-center text-[#D4AF37] shrink-0">
                  <Building2 className="w-5 h-5 sm:w-6 sm:h-6" />
                </div>
                <div>
                  <h3 className="text-base sm:text-xl font-black text-white font-cinzel">
                    {editingAcademyId ? 'Actualizar Ficha de Academia' : 'Inscribir Nuevo Club / Academia'}
                  </h3>
                  <p className="text-[11px] sm:text-xs text-slate-400">
                    Ingresa los datos institucionales, cuerpo técnico y escudo del equipo.
                  </p>
                </div>
              </div>
              {editingAcademyId && (
                <button
                  type="button"
                  onClick={handleCancelEditAcademy}
                  className="hidden sm:inline-flex px-3 py-1.5 rounded-xl neu-btn-dark text-slate-300 text-xs font-semibold cursor-pointer"
                >
                  Cancelar
                </button>
              )}
            </div>

            <form onSubmit={handleSaveAcademy} className="space-y-6">
              {/* Basic Details Grid - 1 Col on mobile, 2 Cols on md */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
                {/* Academy Name */}
                <div className="space-y-1.5">
                  <label className="block text-[11px] uppercase tracking-wider font-bold text-slate-300">
                    Nombre Oficial del Club / Academia <span className="text-[#D4AF37]">*</span>
                  </label>
                  <div className="relative">
                    <div className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none">
                      <Building2 className="w-4 h-4 text-[#D4AF37]/80" />
                    </div>
                    <input
                      type="text"
                      required
                      value={academyForm.name || ''}
                      onChange={e => setAcademyForm({ ...academyForm, name: e.target.value })}
                      placeholder="Ej: Academia Deportivo Cali Bogotá"
                      className="w-full pl-10 pr-4 py-3 sm:py-3.5 rounded-2xl neu-pressed text-white text-xs sm:text-sm font-medium placeholder:text-slate-500 focus:outline-none focus:ring-1 focus:ring-[#D4AF37] transition-all"
                    />
                  </div>
                </div>

                {/* Acronym */}
                <div className="space-y-1.5">
                  <label className="block text-[11px] uppercase tracking-wider font-bold text-slate-300">
                    Siglas / Acrónimo (3 o 4 Letras)
                  </label>
                  <div className="relative">
                    <div className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none">
                      <Hash className="w-4 h-4 text-[#D4AF37]/80" />
                    </div>
                    <input
                      type="text"
                      maxLength={4}
                      value={academyForm.acronym || ''}
                      onChange={e => setAcademyForm({ ...academyForm, acronym: e.target.value.toUpperCase() })}
                      placeholder="Ej: DCB"
                      className="w-full pl-10 pr-4 py-3 sm:py-3.5 rounded-2xl neu-pressed text-white text-xs sm:text-sm font-mono font-bold uppercase placeholder:text-slate-500 focus:outline-none focus:ring-1 focus:ring-[#D4AF37] transition-all"
                    />
                  </div>
                </div>

                {/* City / Sede */}
                <div className="space-y-1.5">
                  <label className="block text-[11px] uppercase tracking-wider font-bold text-slate-300">
                    Ciudad / Sede Deportiva
                  </label>
                  <div className="relative">
                    <div className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none">
                      <MapPin className="w-4 h-4 text-[#D4AF37]/80" />
                    </div>
                    <input
                      type="text"
                      value={academyForm.city || ''}
                      onChange={e => setAcademyForm({ ...academyForm, city: e.target.value })}
                      placeholder="Ej: Bogotá D.C. / Medellín / Cali"
                      className="w-full pl-10 pr-4 py-3 sm:py-3.5 rounded-2xl neu-pressed text-white text-xs sm:text-sm font-medium placeholder:text-slate-500 focus:outline-none focus:ring-1 focus:ring-[#D4AF37] transition-all"
                    />
                  </div>
                </div>

                {/* Coach / DT */}
                <div className="space-y-1.5">
                  <label className="block text-[11px] uppercase tracking-wider font-bold text-slate-300">
                    Director Técnico / Entrenador Principal
                  </label>
                  <div className="relative">
                    <div className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none">
                      <User className="w-4 h-4 text-[#D4AF37]/80" />
                    </div>
                    <input
                      type="text"
                      value={academyForm.coach || ''}
                      onChange={e => setAcademyForm({ ...academyForm, coach: e.target.value })}
                      placeholder="Ej: Prof. Carlos Valderrama"
                      className="w-full pl-10 pr-4 py-3 sm:py-3.5 rounded-2xl neu-pressed text-white text-xs sm:text-sm font-medium placeholder:text-slate-500 focus:outline-none focus:ring-1 focus:ring-[#D4AF37] transition-all"
                    />
                  </div>
                </div>
              </div>

              {/* Club Badge / Logo Section - Firebase Storage teams/ */}
              <div className="p-4 sm:p-5 rounded-2xl neu-pressed space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                  <label className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-2">
                    <Shield className="w-4 h-4 text-[#D4AF37]" />
                    <span>Escudo / Emblema Oficial del Club (Firebase Storage • teams/)</span>
                  </label>
                  <div className="flex items-center gap-2">
                    {academyForm.logo?.includes('firebasestorage.googleapis.com') ? (
                      <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-blue-500/20 text-blue-300 border border-blue-500/30">
                        Cloud Storage (teams/)
                      </span>
                    ) : academyForm.logo?.startsWith('data:image') ? (
                      <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30">
                        Optimizado
                      </span>
                    ) : (
                      <span className="text-[10px] text-slate-400 font-mono">PNG / JPG Recomendado</span>
                    )}
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row items-center gap-4">
                  {/* Neumorphic Squircle Preview */}
                  <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl neu-card flex items-center justify-center p-2 shrink-0 border border-[#D4AF37]/30 shadow-lg relative group">
                    {academyForm.logo ? (
                      <img
                        src={academyForm.logo}
                        alt="Escudo de academia"
                        className="w-full h-full object-contain rounded-xl drop-shadow-[0_4px_8px_rgba(0,0,0,0.6)]"
                      />
                    ) : (
                      <Shield className="w-10 h-10 text-slate-600" />
                    )}
                    <span className="absolute -bottom-2 px-2 py-0.5 rounded-full bg-[#D4AF37] text-black text-[9px] font-black uppercase tracking-wider shadow">
                      {academyForm.acronym || 'ESCUDO'}
                    </span>
                  </div>

                  {/* Actions / Inputs */}
                  <div className="flex-1 w-full space-y-2.5">
                    <div className="flex flex-col sm:flex-row gap-2">
                      <div className="relative flex-1">
                        <input
                          type="url"
                          value={academyForm.logo || ''}
                          onChange={e => setAcademyForm({ ...academyForm, logo: e.target.value })}
                          placeholder="https://... o presiona Subir a Storage"
                          className="w-full px-3.5 py-2.5 rounded-xl bg-black/40 border border-white/10 text-white text-xs font-mono placeholder:text-slate-500 focus:outline-none focus:border-[#D4AF37]"
                        />
                      </div>

                      <label className="flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl neu-btn-gold text-black text-xs font-extrabold uppercase tracking-wider cursor-pointer shrink-0 shadow-md active:scale-95">
                        <UploadCloud className="w-4 h-4" />
                        <span>{uploadingTarget === 'academy' ? 'Subiendo Escudo...' : 'Subir a Storage'}</span>
                        <input
                          type="file"
                          accept="image/*"
                          disabled={uploadingTarget === 'academy'}
                          className="hidden"
                          onChange={e => handleFileUpload(e, 'academy')}
                        />
                      </label>
                    </div>

                    {/* Progress indicator */}
                    {uploadProgress['academy'] && (
                      <div className="space-y-1.5 p-2.5 rounded-xl neu-card border border-amber-400/30">
                        <div className="flex items-center justify-between text-xs text-amber-300 font-mono">
                          <span>{uploadProgress['academy'].status}</span>
                          <span className="font-bold">{uploadProgress['academy'].percent}%</span>
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-black/60 overflow-hidden">
                          <div 
                            className="h-full bg-gradient-to-r from-amber-500 to-yellow-300 transition-all duration-300"
                            style={{ width: `${uploadProgress['academy'].percent}%` }}
                          />
                        </div>
                      </div>
                    )}

                    <p className="text-[11px] text-slate-400 leading-relaxed">
                      Sube la insignia oficial en alta resolución (PNG con transparencia o JPG). Se almacena en la nube de Firebase Storage y se refleja automáticamente en la tabla de posiciones, fixture y quiniela.
                    </p>
                  </div>
                </div>
              </div>

              {/* Category Multi-Selection Panel - Mobile First Touch Buttons */}
              <div className="p-4 sm:p-6 rounded-2xl neu-card-gold space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 border-b border-white/5 pb-3">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <Tag className="w-4 h-4 text-[#D4AF37]" />
                      <span className="text-xs sm:text-sm font-extrabold text-white uppercase tracking-wider">
                        Categorías Formativas Habilitadas
                      </span>
                      <span className="px-2.5 py-0.5 rounded-full neu-pressed text-[#D4AF37] text-[11px] font-mono font-black border border-[#D4AF37]/30">
                        {(academyForm.categories || []).length} / {DEFAULT_ACADEMY_CATEGORIES.length} Seleccionadas
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400 mt-1">
                      Toca sobre cada categoría para activar o desactivar la participación de este club:
                    </p>
                  </div>

                  <div className="flex items-center gap-2 self-start sm:self-center">
                    <button
                      type="button"
                      onClick={handleSelectAllCategories}
                      className="px-3 py-1.5 rounded-xl neu-btn-dark text-amber-300 text-xs font-bold transition-all cursor-pointer"
                    >
                      Todas
                    </button>
                    <button
                      type="button"
                      onClick={handleClearCategories}
                      className="px-3 py-1.5 rounded-xl neu-btn-dark text-slate-400 hover:text-slate-200 text-xs font-bold transition-all cursor-pointer"
                    >
                      Limpiar
                    </button>
                  </div>
                </div>

                {/* Categories Grid - Strictly Sub-7, Sub-9, Sub-11, Sub-13, Sub-15 with Ergonomic Touch Feedback */}
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2.5 pt-1">
                  {DEFAULT_ACADEMY_CATEGORIES.map(cat => {
                    const isSelected = (academyForm.categories || []).includes(cat);
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => toggleCategory(cat)}
                        className={`min-h-[46px] flex items-center justify-between px-3.5 py-2.5 rounded-2xl text-xs font-extrabold transition-all cursor-pointer ${
                          isSelected
                            ? 'neu-btn-gold text-black shadow-[0_0_15px_rgba(212,175,55,0.4)]'
                            : 'neu-btn-dark text-slate-300 hover:text-white'
                        }`}
                      >
                        <span className="tracking-wide">{cat}</span>
                        {isSelected ? (
                          <div className="w-5 h-5 rounded-full bg-black/20 flex items-center justify-center shrink-0">
                            <Check className="w-3.5 h-3.5 text-black stroke-[3]" />
                          </div>
                        ) : (
                          <div className="w-5 h-5 rounded-full bg-white/5 flex items-center justify-center shrink-0">
                            <Plus className="w-3.5 h-3.5 text-slate-500" />
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Tournament Standings Statistics - Editable Neumorphic Panel */}
              <div className="p-4 sm:p-6 rounded-2xl neu-pressed space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-white/5 pb-3">
                  <div className="flex items-center gap-2">
                    <div className="w-7 h-7 rounded-lg neu-card flex items-center justify-center text-[#D4AF37]">
                      <Trophy className="w-4 h-4" />
                    </div>
                    <div>
                      <span className="text-xs sm:text-sm font-bold text-white uppercase tracking-wider block">
                        Estadísticas en Tabla de Posiciones
                      </span>
                      <span className="text-[10px] text-slate-400">Valores computados oficialmente en el torneo</span>
                    </div>
                  </div>

                  <div className="px-3 py-1.5 rounded-xl neu-card-gold flex items-center gap-2 self-start sm:self-center">
                    <span className="text-[10px] uppercase font-bold text-slate-300">Puntos Calculados:</span>
                    <span className="font-cinzel text-base font-black text-amber-300">
                      {(Number(academyForm.won || 0) * 3) + Number(academyForm.drawn || 0)} pts
                    </span>
                  </div>
                </div>

                {/* Stats Input Grid - Highly Responsive */}
                <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-2.5">
                  <div className="p-2.5 rounded-xl neu-card space-y-1 text-center">
                    <label className="block text-[10px] text-slate-400 font-bold uppercase tracking-wider">PJ (Jugados)</label>
                    <input
                      type="number"
                      min={0}
                      value={academyForm.played ?? 0}
                      onChange={e => setAcademyForm({ ...academyForm, played: parseInt(e.target.value) || 0 })}
                      className="w-full py-1.5 px-1 rounded-lg neu-pressed text-white font-mono text-sm font-bold text-center focus:outline-none focus:ring-1 focus:ring-[#D4AF37]"
                    />
                  </div>

                  <div className="p-2.5 rounded-xl neu-card space-y-1 text-center">
                    <label className="block text-[10px] text-emerald-400 font-bold uppercase tracking-wider">PG (Ganados)</label>
                    <input
                      type="number"
                      min={0}
                      value={academyForm.won ?? 0}
                      onChange={e => {
                        const w = parseInt(e.target.value) || 0;
                        const d = Number(academyForm.drawn || 0);
                        setAcademyForm({ ...academyForm, won: w, points: w * 3 + d });
                      }}
                      className="w-full py-1.5 px-1 rounded-lg neu-pressed text-emerald-300 font-mono text-sm font-bold text-center focus:outline-none focus:ring-1 focus:ring-emerald-400"
                    />
                  </div>

                  <div className="p-2.5 rounded-xl neu-card space-y-1 text-center">
                    <label className="block text-[10px] text-amber-300 font-bold uppercase tracking-wider">PE (Empates)</label>
                    <input
                      type="number"
                      min={0}
                      value={academyForm.drawn ?? 0}
                      onChange={e => {
                        const d = parseInt(e.target.value) || 0;
                        const w = Number(academyForm.won || 0);
                        setAcademyForm({ ...academyForm, drawn: d, points: w * 3 + d });
                      }}
                      className="w-full py-1.5 px-1 rounded-lg neu-pressed text-amber-200 font-mono text-sm font-bold text-center focus:outline-none focus:ring-1 focus:ring-amber-300"
                    />
                  </div>

                  <div className="p-2.5 rounded-xl neu-card space-y-1 text-center">
                    <label className="block text-[10px] text-red-400 font-bold uppercase tracking-wider">PP (Perdidos)</label>
                    <input
                      type="number"
                      min={0}
                      value={academyForm.lost ?? 0}
                      onChange={e => setAcademyForm({ ...academyForm, lost: parseInt(e.target.value) || 0 })}
                      className="w-full py-1.5 px-1 rounded-lg neu-pressed text-red-300 font-mono text-sm font-bold text-center focus:outline-none focus:ring-1 focus:ring-red-400"
                    />
                  </div>

                  <div className="p-2.5 rounded-xl neu-card space-y-1 text-center">
                    <label className="block text-[10px] text-slate-300 font-bold uppercase tracking-wider">GF (A Favor)</label>
                    <input
                      type="number"
                      min={0}
                      value={academyForm.goalsFor ?? 0}
                      onChange={e => setAcademyForm({ ...academyForm, goalsFor: parseInt(e.target.value) || 0 })}
                      className="w-full py-1.5 px-1 rounded-lg neu-pressed text-white font-mono text-sm font-bold text-center focus:outline-none focus:ring-1 focus:ring-[#D4AF37]"
                    />
                  </div>

                  <div className="p-2.5 rounded-xl neu-card space-y-1 text-center">
                    <label className="block text-[10px] text-slate-300 font-bold uppercase tracking-wider">GC (En Contra)</label>
                    <input
                      type="number"
                      min={0}
                      value={academyForm.goalsAgainst ?? 0}
                      onChange={e => setAcademyForm({ ...academyForm, goalsAgainst: parseInt(e.target.value) || 0 })}
                      className="w-full py-1.5 px-1 rounded-lg neu-pressed text-white font-mono text-sm font-bold text-center focus:outline-none focus:ring-1 focus:ring-[#D4AF37]"
                    />
                  </div>

                  <div className="p-2.5 rounded-xl neu-card-gold space-y-1 text-center col-span-2 sm:col-span-1">
                    <label className="block text-[10px] text-amber-300 font-black uppercase tracking-wider">PTS (Puntos)</label>
                    <input
                      type="number"
                      min={0}
                      value={academyForm.points ?? 0}
                      onChange={e => setAcademyForm({ ...academyForm, points: parseInt(e.target.value) || 0 })}
                      className="w-full py-1.5 px-1 rounded-lg neu-pressed-gold text-amber-300 font-mono text-base font-black text-center focus:outline-none focus:ring-1 focus:ring-[#D4AF37]"
                    />
                  </div>
                </div>
              </div>

              {/* Form Actions - Mobile First Full Width Button */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-3 pt-2">
                {editingAcademyId && (
                  <button
                    type="button"
                    disabled={isSavingAcademy}
                    onClick={handleCancelEditAcademy}
                    className="w-full sm:w-auto px-6 py-3.5 rounded-2xl neu-btn-dark text-slate-300 font-bold text-xs uppercase tracking-wider cursor-pointer text-center"
                  >
                    Cancelar Edición
                  </button>
                )}
                <button
                  type="submit"
                  disabled={isSavingAcademy}
                  className="w-full sm:w-auto min-h-[48px] px-8 py-3.5 rounded-2xl neu-btn-gold text-black font-extrabold text-xs uppercase tracking-wider cursor-pointer shadow-lg flex items-center justify-center gap-2.5 transition-all disabled:opacity-60"
                >
                  {isSavingAcademy ? (
                    <>
                      <div className="w-4 h-4 border-2 border-black border-t-transparent rounded-full animate-spin" />
                      <span>{editingAcademyId ? 'Guardando Cambios...' : 'Inscribiendo en Torneo...'}</span>
                    </>
                  ) : (
                    <>
                      <Shield className="w-4 h-4 text-black" />
                      <span>{editingAcademyId ? 'Guardar Cambios de Academia' : 'Inscribir Academia al Torneo'}</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>

          {/* List of Registered Academies - Dribbble Style Mobile Cards */}
          <div className="rounded-3xl neu-card p-5 sm:p-8 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/5 pb-4">
              <div>
                <h3 className="text-base sm:text-xl font-black text-white font-cinzel flex items-center gap-2">
                  <Shield className="w-5 h-5 text-[#D4AF37]" />
                  <span>Clubes y Academias Afiliadas</span>
                  <span className="px-2.5 py-0.5 rounded-full neu-pressed text-amber-300 font-mono text-xs font-bold">
                    {academies.length}
                  </span>
                </h3>
                <p className="text-[11px] sm:text-xs text-slate-400 mt-0.5">
                  Directorio de instituciones activas en las categorías del torneo.
                </p>
              </div>

              {/* Instant Search Bar for Mobile */}
              <div className="relative w-full sm:w-72">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <input
                  type="text"
                  value={academySearch}
                  onChange={e => setAcademySearch(e.target.value)}
                  placeholder="Buscar club, sede o DT..."
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl neu-pressed text-white text-xs placeholder:text-slate-500 focus:outline-none focus:ring-1 focus:ring-[#D4AF37]"
                />
              </div>
            </div>

            {/* Academies Grid */}
            {academies.filter(a => {
              if (!academySearch.trim()) return true;
              const q = academySearch.toLowerCase();
              return (
                a.name.toLowerCase().includes(q) ||
                a.acronym.toLowerCase().includes(q) ||
                (a.city && a.city.toLowerCase().includes(q)) ||
                (a.coach && a.coach.toLowerCase().includes(q)) ||
                (a.categories && a.categories.some(c => c.toLowerCase().includes(q)))
              );
            }).length === 0 ? (
              <div className="py-12 text-center rounded-2xl neu-pressed space-y-2">
                <Shield className="w-10 h-10 text-slate-600 mx-auto" />
                <p className="text-xs text-slate-400">No se encontraron academias registradas con ese criterio.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {academies
                  .filter(a => {
                    if (!academySearch.trim()) return true;
                    const q = academySearch.toLowerCase();
                    return (
                      a.name.toLowerCase().includes(q) ||
                      a.acronym.toLowerCase().includes(q) ||
                      (a.city && a.city.toLowerCase().includes(q)) ||
                      (a.coach && a.coach.toLowerCase().includes(q)) ||
                      (a.categories && a.categories.some(c => c.toLowerCase().includes(q)))
                    );
                  })
                  .map(a => {
                    const isCurrentlyEditing = editingAcademyId === a.id;
                    return (
                      <div
                        key={a.id}
                        className={`rounded-2xl p-4 sm:p-5 transition-all space-y-3.5 relative overflow-hidden ${
                          isCurrentlyEditing ? 'neu-card-gold ring-2 ring-[#D4AF37]' : 'neu-card'
                        }`}
                      >
                        {/* Top Info Row */}
                        <div className="flex items-start gap-3.5">
                          <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl neu-pressed p-1.5 shrink-0 flex items-center justify-center border border-[#D4AF37]/30 shadow-md">
                            <img
                              src={a.logo}
                              alt={a.name}
                              className="w-full h-full object-contain rounded-xl drop-shadow-[0_2px_4px_rgba(0,0,0,0.5)]"
                            />
                          </div>

                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <h4 className="text-sm sm:text-base font-extrabold text-white truncate font-cinzel">
                                {a.name}
                              </h4>
                              <span className="px-2 py-0.5 rounded-md neu-pressed text-[10px] font-mono text-amber-300 font-bold uppercase">
                                {a.acronym}
                              </span>
                              {isCurrentlyEditing && (
                                <span className="px-2 py-0.5 rounded-full bg-[#D4AF37] text-black text-[9px] font-black uppercase tracking-wider animate-pulse">
                                  Editando
                                </span>
                              )}
                            </div>

                            <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-3 text-xs text-slate-400 mt-1">
                              {a.city && (
                                <span className="flex items-center gap-1">
                                  <MapPin className="w-3 h-3 text-[#D4AF37]" />
                                  <span className="truncate">{a.city}</span>
                                </span>
                              )}
                              {a.coach && (
                                <span className="flex items-center gap-1">
                                  <User className="w-3 h-3 text-slate-400" />
                                  <span className="truncate">DT: {a.coach}</span>
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Standings Summary Pill */}
                        <div className="flex items-center justify-between px-3 py-2 rounded-xl neu-pressed text-xs">
                          <div className="flex items-center gap-3 font-mono text-[11px] text-slate-300">
                            <span>PJ: <strong className="text-white">{a.played || 0}</strong></span>
                            <span>PG: <strong className="text-emerald-400">{a.won || 0}</strong></span>
                            <span>PE: <strong className="text-amber-300">{a.drawn || 0}</strong></span>
                            <span>PP: <strong className="text-red-400">{a.lost || 0}</strong></span>
                          </div>
                          <div className="font-mono font-black text-amber-300 text-xs">
                            {a.points || 0} PTS
                          </div>
                        </div>

                        {/* Categories Chips */}
                        <div className="flex flex-wrap gap-1.5 pt-0.5">
                          {a.categories && a.categories.length > 0 ? (
                            a.categories.map(c => (
                              <span
                                key={c}
                                className="px-2.5 py-0.5 rounded-lg neu-pressed text-[#D4AF37] border border-[#D4AF37]/20 text-[10px] font-bold"
                              >
                                {c}
                              </span>
                            ))
                          ) : (
                            <span className="px-2.5 py-0.5 rounded-lg neu-pressed text-[#D4AF37] border border-[#D4AF37]/20 text-[10px] font-bold">
                              {a.category || 'Sub-15'}
                            </span>
                          )}
                        </div>

                        {/* Bottom Actions Bar */}
                        <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/5">
                          <button
                            onClick={() => handleEditAcademy(a)}
                            className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                              isCurrentlyEditing
                                ? 'neu-btn-gold text-black shadow-md'
                                : 'neu-btn-dark text-amber-300'
                            }`}
                            title="Editar datos y categorías"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>{isCurrentlyEditing ? 'En Edición' : 'Editar Ficha'}</span>
                          </button>
                          <button
                            onClick={() => {
                              setConfirmDeleteModal({
                                type: 'academy',
                                id: a.id,
                                name: a.name,
                                extraInfo: `Sede: ${a.city} • DT: ${a.coach || 'No asignado'} • Categorías: ${(a.categories || [a.category]).join(', ')}`
                              });
                            }}
                            className="p-2 rounded-xl bg-red-500/10 text-red-400 hover:bg-red-500/20 hover:text-red-300 transition-all cursor-pointer"
                            title="Eliminar academia"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* SECTION 5: VER PEDIDOS RECIBIDOS (Organized list of WhatsApp orders) */}
      {activeSection === 'view_orders' && (
        <div className="space-y-6 animate-in fade-in duration-200">
          <div className="rounded-3xl neu-card-gold p-6 sm:p-8 space-y-6 shadow-2xl">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-white/10 pb-4">
              <div>
                <h3 className="text-lg sm:text-xl font-bold text-white font-cinzel flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-2xl neu-pressed text-[#25D366] flex items-center justify-center shrink-0 border border-[#25D366]/30">
                    <ShoppingBag className="w-5 h-5" />
                  </div>
                  <span>Bandeja de Pedidos y Cotizaciones WhatsApp</span>
                </h3>
                <p className="text-xs text-slate-400 mt-1">
                  Control de solicitudes recibidas desde el catálogo y la web oficial.
                </p>
              </div>

              {/* Status Filters */}
              <div className="flex flex-wrap items-center gap-2 p-1.5 rounded-2xl neu-pressed">
                {[
                  { id: 'all', label: 'Todos' },
                  { id: 'pending', label: 'Pendientes' },
                  { id: 'in_production', label: 'En Producción' },
                  { id: 'shipped', label: 'Enviados' },
                  { id: 'delivered', label: 'Entregados' }
                ].map(f => (
                  <button
                    key={f.id}
                    onClick={() => setOrderStatusFilter(f.id as any)}
                    className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-extrabold uppercase tracking-wider transition-all cursor-pointer active:scale-95 ${
                      orderStatusFilter === f.id
                        ? 'neu-btn-gold text-black shadow-md'
                        : 'text-slate-300 hover:text-white hover:bg-white/5'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Search Input for orders */}
            <div className="relative w-full sm:w-80">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input
                type="text"
                value={orderSearch}
                onChange={e => setOrderSearch(e.target.value)}
                placeholder="Buscar por cliente, teléfono o ref..."
                className="w-full pl-10 pr-4 py-3 rounded-2xl neu-pressed text-white text-xs sm:text-sm font-medium border border-white/10 focus:border-[#25D366] focus:outline-none transition-all"
              />
            </div>

            {/* Orders Cards / Table */}
            {filteredOrders.length === 0 ? (
              <div className="p-12 text-center text-slate-400 text-xs rounded-2xl neu-pressed border border-white/5">
                No hay pedidos en esta categoría o búsqueda.
              </div>
            ) : (
              <div className="space-y-4">
                {filteredOrders.map(order => (
                  <div
                    key={order.id}
                    className="p-5 sm:p-6 rounded-3xl neu-card space-y-4 border border-white/10 hover:border-[#D4AF37]/40 shadow-xl transition-all"
                  >
                    {/* Header line */}
                    <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-b border-white/5 pb-3">
                      <div className="flex items-center gap-2.5">
                        <span className="font-mono text-sm font-black text-amber-300">{order.orderNumber}</span>
                        <span className="text-xs text-slate-400">• {order.date}</span>
                      </div>

                      {/* Status Tag Selector */}
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">Estado:</span>
                        <select
                          value={order.status}
                          onChange={e => {
                            updateOrderStatus(order.id, e.target.value as OrderStatus);
                            onRefresh();
                          }}
                          className={`px-3.5 py-1.5 rounded-xl text-xs font-black uppercase tracking-wider border focus:outline-none cursor-pointer ${
                            order.status === 'pending' ? 'neu-pressed text-amber-300 border-amber-400/30' :
                            order.status === 'in_production' ? 'neu-pressed text-blue-300 border-blue-500/30' :
                            order.status === 'shipped' ? 'neu-pressed text-purple-300 border-purple-500/30' :
                            order.status === 'delivered' ? 'neu-pressed text-emerald-300 border-emerald-500/30' :
                            'neu-pressed text-red-300 border-red-500/30'
                          }`}
                        >
                          <option value="pending" className="bg-[#12141f]">⏳ Pendiente</option>
                          <option value="in_production" className="bg-[#12141f]">🧵 En Confección</option>
                          <option value="shipped" className="bg-[#12141f]">🚚 Enviado</option>
                          <option value="delivered" className="bg-[#12141f]">✅ Entregado</option>
                          <option value="cancelled" className="bg-[#12141f]">❌ Cancelado</option>
                        </select>
                      </div>
                    </div>

                    {/* Customer info & Product Items */}
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                      <div className="p-4 rounded-2xl neu-pressed space-y-1 border border-white/5">
                        <span className="text-slate-400 block text-[11px] font-bold uppercase tracking-wider">Cliente / Contacto:</span>
                        <p className="font-black text-white text-sm mt-0.5">{order.customerName}</p>
                        <p className="text-slate-300 flex items-center gap-1.5 mt-1 font-mono">
                          <Phone className="w-3.5 h-3.5 text-[#25D366]" />
                          <span>{order.customerPhone}</span>
                        </p>
                        <p className="text-amber-300 text-[11px] font-semibold mt-1">Club/Empresa: {order.companyOrTeam}</p>
                      </div>

                      <div className="md:col-span-2 space-y-2">
                        <span className="text-slate-400 block text-[11px] font-bold uppercase tracking-wider">Prendas Solicitadas:</span>
                        {order.items.map((item, idx) => (
                          <div key={idx} className="p-3.5 rounded-2xl neu-pressed border border-white/5 space-y-1">
                            <div className="flex justify-between font-bold text-white text-xs sm:text-sm">
                              <span>{item.productName}</span>
                              <span className="text-amber-300 font-mono font-bold">{item.quantity} unidades</span>
                            </div>
                            <p className="text-xs text-slate-300">Tallas: <span className="font-semibold text-white">{item.sizes}</span></p>
                            <p className="text-xs text-[#D4AF37]">Personalización: {item.customization}</p>
                          </div>
                        ))}
                      </div>
                    </div>

                    {order.notes && (
                      <div className="p-3.5 rounded-2xl neu-pressed text-xs text-slate-300 border border-white/5">
                        <span className="font-bold text-white uppercase tracking-wider">Observaciones: </span>
                        {order.notes}
                      </div>
                    )}

                    {/* Actions Footer */}
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-3 border-t border-white/5 text-xs">
                      <button
                        onClick={() => {
                          const url = formatWhatsAppLink(
                            order.customerPhone,
                            `Hola ${order.customerName}, te escribimos de EMILIATEX respecto a tu cotización ${order.orderNumber}.`
                          );
                          window.open(url, '_blank', 'noopener,noreferrer');
                        }}
                        className="min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-2xl neu-btn-dark border border-[#25D366]/40 text-[#25D366] font-black uppercase tracking-wider hover:bg-[#25D366]/20 transition-all active:scale-95 cursor-pointer shadow-md"
                      >
                        <MessageCircle className="w-4 h-4 fill-current" />
                        <span>Abrir Chat de WhatsApp</span>
                      </button>

                      <button
                        onClick={() => {
                          setConfirmDeleteModal({
                            type: 'order',
                            id: order.id,
                            name: order.orderNumber,
                            extraInfo: `Cliente: ${order.customerName} • Celular: ${order.customerPhone}`
                          });
                        }}
                        className="min-h-[44px] px-4 py-2.5 rounded-2xl bg-red-500/10 text-red-400 hover:bg-red-500/25 border border-red-500/20 font-bold uppercase tracking-wider transition-all cursor-pointer active:scale-95 flex items-center justify-center gap-2"
                        title="Eliminar orden"
                      >
                        <Trash2 className="w-4 h-4" />
                        <span>Eliminar Pedido</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* SECTION 6: GESTIÓN DE QUINIELA C.A */}
      {activeSection === 'view_quinielas' && (
        <div className="space-y-6 animate-in fade-in duration-200">
          
          {/* Top Stats Banner */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-2xl neu-card-gold p-4 sm:p-5 flex items-center justify-between shadow-lg">
              <div>
                <p className="text-[11px] font-bold text-amber-300 uppercase tracking-wider font-cinzel">Total Participantes</p>
                <h4 className="text-2xl sm:text-3xl font-black text-white font-cinzel mt-1">{quinielas.length}</h4>
                <p className="text-[10px] text-slate-400 mt-0.5">Registros en clasificación</p>
              </div>
              <div className="w-12 h-12 rounded-2xl neu-pressed-gold text-[#D4AF37] flex items-center justify-center shrink-0">
                <Users className="w-6 h-6" />
              </div>
            </div>

            <div className="rounded-2xl neu-card p-4 sm:p-5 flex items-center justify-between shadow-lg border border-amber-500/20">
              <div>
                <p className="text-[11px] font-bold text-slate-300 uppercase tracking-wider font-cinzel">Líder Actual</p>
                <h4 className="text-lg sm:text-xl font-black text-amber-300 truncate max-w-[160px] mt-1">
                  {dynamicallyScoredQuinielas[0]?.userName || 'Sin registros'}
                </h4>
                <p className="text-[10px] text-slate-400 mt-0.5">
                  {dynamicallyScoredQuinielas[0] ? `${dynamicallyScoredQuinielas[0].totalPoints} puntos acumulados` : '0 pts'}
                </p>
              </div>
              <div className="w-12 h-12 rounded-2xl neu-pressed text-[#D4AF37] flex items-center justify-center shrink-0">
                <Trophy className="w-6 h-6" />
              </div>
            </div>

            <div className="rounded-2xl neu-card p-4 sm:p-5 flex items-center justify-between shadow-lg border border-amber-500/20">
              <div>
                <p className="text-[11px] font-bold text-slate-300 uppercase tracking-wider font-cinzel">Aciertos Exactos (+5)</p>
                <h4 className="text-2xl sm:text-3xl font-black text-emerald-400 font-cinzel mt-1">
                  {dynamicallyScoredQuinielas.reduce((acc, q) => acc + (q.exactHitsCount || 0), 0)}
                </h4>
                <p className="text-[10px] text-slate-400 mt-0.5">Marcadores clavados globales</p>
              </div>
              <div className="w-12 h-12 rounded-2xl neu-pressed text-emerald-400 flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-6 h-6" />
              </div>
            </div>

            <div className="rounded-2xl neu-card p-4 sm:p-5 flex items-center justify-between shadow-lg border border-amber-500/20">
              <div>
                <p className="text-[11px] font-bold text-slate-300 uppercase tracking-wider font-cinzel">Partidos Torneo</p>
                <h4 className="text-2xl sm:text-3xl font-black text-white font-cinzel mt-1">{matches.length}</h4>
                <p className="text-[10px] text-slate-400 mt-0.5">
                  {matches.filter(m => m.status === 'finished').length} finalizados evaluados
                </p>
              </div>
              <div className="w-12 h-12 rounded-2xl neu-pressed text-purple-400 flex items-center justify-center shrink-0">
                <Layers className="w-6 h-6" />
              </div>
            </div>
          </div>

          {/* Action Toolbar & Search */}
          <div className="rounded-3xl neu-card-gold p-5 sm:p-6 shadow-xl space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              
              {/* Search Bar */}
              <div className="relative flex-1 max-w-md">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={quinielaSearch}
                  onChange={(e) => setQuinielaSearch(e.target.value)}
                  placeholder="Buscar participante por nombre o teléfono..."
                  className="w-full pl-10 pr-4 py-2.5 rounded-2xl neu-pressed text-white text-xs sm:text-sm font-medium border border-white/10 focus:border-[#D4AF37] focus:outline-none transition-all"
                />
                {quinielaSearch && (
                  <button
                    onClick={() => setQuinielaSearch('')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {/* Action Buttons */}
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  onClick={handleRecalculatePoints}
                  disabled={isRecalculatingQuinielas}
                  className="px-4 py-2.5 rounded-2xl neu-btn-gold text-black text-xs font-black uppercase tracking-wider flex items-center gap-2 cursor-pointer shadow-md active:scale-95 disabled:opacity-50"
                  title="Recalcula los puntos de todos los pronósticos según los resultados oficiales actuales de los partidos terminados"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isRecalculatingQuinielas ? 'animate-spin' : ''}`} />
                  <span>{isRecalculatingQuinielas ? 'Recalculando...' : 'Recalcular Puntos'}</span>
                </button>

                <button
                  onClick={() => {
                    setConfirmDeleteModal({
                      type: 'sample_quinielas',
                      id: 'samples',
                      name: '4 Registros de Prueba Predeterminados',
                      extraInfo: 'Elimina definitivamente a Carlos Ramírez, Marcos "El Goleador", Laura Méndez y Fanáticos Valencia FC de la clasificación.'
                    });
                  }}
                  className="px-4 py-2.5 rounded-2xl neu-pressed text-amber-300 hover:text-white border border-[#D4AF37]/30 text-xs font-bold transition-all cursor-pointer active:scale-95 flex items-center gap-2"
                  title="Eliminar únicamente los pronósticos de ejemplo creados para probar la página"
                >
                  <Trash2 className="w-3.5 h-3.5 text-[#D4AF37]" />
                  <span>Borrar Registros de Prueba</span>
                </button>

                <button
                  onClick={() => {
                    setConfirmDeleteModal({
                      type: 'all_quinielas',
                      id: 'all',
                      name: 'Todos los Registros de la Quiniela',
                      extraInfo: 'Esta acción vaciará completamente la tabla de clasificación. Es definitiva e irreversible.'
                    });
                  }}
                  className="px-4 py-2.5 rounded-2xl bg-red-500/10 text-red-400 hover:bg-red-500/25 border border-red-500/30 text-xs font-bold transition-all cursor-pointer active:scale-95 flex items-center gap-2"
                  title="Vaciar completamente la quiniela"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Vaciar Quiniela</span>
                </button>
              </div>
            </div>
          </div>

          {/* Leaderboard Table / Cards */}
          <div className="rounded-3xl neu-card overflow-hidden shadow-2xl">
            <div className="px-6 py-4 border-b border-white/10 bg-gradient-to-r from-[#171926] via-[#12141f] to-[#171926] flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl neu-pressed-gold text-[#D4AF37] flex items-center justify-center shrink-0">
                  <Award className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-black font-cinzel text-white">
                    Clasificación de la Quiniela C.A
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    {filteredQuinielas.length} {filteredQuinielas.length === 1 ? 'participante encontrado' : 'participantes encontrados'}
                  </p>
                </div>
              </div>
            </div>

            {filteredQuinielas.length === 0 ? (
              <div className="p-12 text-center space-y-3">
                <div className="w-16 h-16 rounded-2xl neu-pressed text-amber-300/40 flex items-center justify-center mx-auto">
                  <Award className="w-8 h-8" />
                </div>
                <h4 className="text-base font-bold text-white font-cinzel">No hay registros de quiniela</h4>
                <p className="text-xs text-slate-400 max-w-md mx-auto">
                  {quinielaSearch
                    ? 'No se encontraron participantes que coincidan con la búsqueda.'
                    : 'La tabla de clasificación está vacía. Cuando los usuarios envíen sus pronósticos desde la página de Quiniela C.A aparecerán aquí automáticamente.'}
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs sm:text-sm">
                  <thead>
                    <tr className="border-b border-white/10 bg-black/40 text-slate-400 text-[10px] uppercase tracking-wider font-bold">
                      <th className="py-3.5 px-4 text-center">Pos</th>
                      <th className="py-3.5 px-4">Participante</th>
                      <th className="py-3.5 px-4 text-center">Teléfono / WhatsApp</th>
                      <th className="py-3.5 px-4 text-center">Pronósticos</th>
                      <th className="py-3.5 px-4 text-center">Exactos (+5)</th>
                      <th className="py-3.5 px-4 text-center">Simples (+2)</th>
                      <th className="py-3.5 px-4 text-center font-black text-amber-300">PUNTOS</th>
                      <th className="py-3.5 px-4 text-center">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {filteredQuinielas.map((q, idx) => {
                      const predCount = q.predictions 
                        ? Object.keys(q.predictions).filter(mId => matches.some(m => m.id === mId)).length 
                        : 0;

                      return (
                        <tr key={q.id} className="hover:bg-white/5 transition-colors">
                          <td className="py-3.5 px-4 text-center font-bold">
                            <span className={`inline-flex items-center justify-center w-7 h-7 rounded-xl text-xs ${
                              idx === 0 && !quinielaSearch ? 'neu-btn-gold text-black font-black' :
                              idx === 1 && !quinielaSearch ? 'bg-slate-300 text-black font-black neu-card' :
                              idx === 2 && !quinielaSearch ? 'bg-amber-800 text-white font-black neu-card' :
                              'neu-pressed text-slate-400'
                            }`}>
                              {idx + 1}
                            </span>
                          </td>

                          <td className="py-3.5 px-4 font-bold text-white">
                            <div className="flex flex-col">
                              <span className="font-extrabold text-sm">{q.userName}</span>
                              <span className="text-[10px] text-slate-400 font-mono">
                                ID: {q.id.replace('quiniela-', '')}
                              </span>
                            </div>
                          </td>

                          <td className="py-3.5 px-4 text-center">
                            {q.userPhone ? (
                              <button
                                onClick={() => {
                                  const url = formatWhatsAppLink(
                                    q.userPhone,
                                    `¡Hola ${q.userName}! Te contactamos desde EMILIATEX respecto a tu participación en la Quiniela Oficial C.A.`
                                  );
                                  window.open(url, '_blank', 'noopener,noreferrer');
                                }}
                                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full neu-pressed text-[#25D366] text-xs font-bold hover:bg-[#25D366]/20 transition-all cursor-pointer"
                                title="Enviar mensaje por WhatsApp al participante"
                              >
                                <MessageCircle className="w-3.5 h-3.5 fill-current" />
                                <span>{q.userPhone}</span>
                              </button>
                            ) : (
                              <span className="text-slate-500 text-xs">Sin teléfono</span>
                            )}
                          </td>

                          <td className="py-3.5 px-4 text-center text-slate-300 font-bold">
                            <span className="px-2.5 py-1 rounded-full neu-pressed text-xs">
                              {predCount} partidos
                            </span>
                          </td>

                          <td className="py-3.5 px-4 text-center">
                            <span className="inline-block px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-xs font-bold border border-emerald-500/30">
                              {q.exactHitsCount}
                            </span>
                          </td>

                          <td className="py-3.5 px-4 text-center">
                            <span className="inline-block px-2.5 py-0.5 rounded-full bg-amber-500/20 text-amber-300 text-xs font-bold border border-amber-500/30">
                              {q.outcomeHitsCount}
                            </span>
                          </td>

                          <td className="py-3.5 px-4 text-center font-black">
                            <span className="text-xl font-cinzel text-amber-300 drop-shadow-[0_1px_4px_rgba(212,175,55,0.4)]">
                              {q.totalPoints}
                            </span>
                          </td>

                          <td className="py-3.5 px-4 text-center">
                            <div className="flex items-center justify-center gap-2">
                              <button
                                onClick={() => setInspectingQuiniela(q)}
                                className="p-2 rounded-xl neu-pressed text-amber-300 hover:text-white transition-all cursor-pointer active:scale-95"
                                title="Ver desglose de marcadores pronosticados"
                              >
                                <Eye className="w-4 h-4" />
                              </button>

                              <button
                                onClick={() => {
                                  setConfirmDeleteModal({
                                    type: 'quiniela',
                                    id: q.id,
                                    name: q.userName,
                                    extraInfo: `Teléfono: ${q.userPhone || 'N/A'} • Puntos: ${q.totalPoints} • Aciertos exactos: ${q.exactHitsCount}. Esta eliminación es definitiva e irreversible.`
                                  });
                                }}
                                className="p-2 rounded-xl bg-red-500/10 text-red-400 hover:bg-red-500/25 border border-red-500/20 transition-all cursor-pointer active:scale-95"
                                title="Eliminar este participante de forma definitiva"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

        </div>
      )}

      {/* SECTION 7: GESTIÓN DE GALERÍA DE CLIENTES (FORMATO 4:5) */}
      {activeSection === 'manage_gallery' && (
        <div className="space-y-6 animate-in fade-in duration-200">
          
          {/* Form Card */}
          <div ref={workFormRef} className="rounded-3xl neu-card-gold p-6 sm:p-8 space-y-6 shadow-2xl border border-[#D4AF37]/40">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/10 pb-4">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl neu-pressed-gold text-[#D4AF37] flex items-center justify-center shrink-0">
                  <Camera className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-lg sm:text-xl font-bold text-white font-cinzel">
                    {editingWorkId ? 'Editar Fotografía de Galería' : 'Publicar Nuevo Trabajo de Cliente'}
                  </h3>
                  <p className="text-xs text-slate-300">
                    Sube fotografías verticales en proporción 4:5 de uniformes e indumentarias confeccionadas para clientes reales.
                  </p>
                </div>
              </div>

              {editingWorkId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingWorkId(null);
                    setWorkForm({
                      title: '',
                      clientName: '',
                      category: 'futbol',
                      imageUrl: '',
                      yearOrDate: 'Temporada 2026',
                      description: '',
                      technique: 'Sublimación Digital HD • Dry-Fit Microperforado',
                      tags: 'Sublimación, Cuello V, Calidad Exportación',
                      featured: false
                    });
                  }}
                  className="px-4 py-2 rounded-xl neu-pressed text-slate-300 hover:text-white text-xs font-semibold self-start sm:self-auto cursor-pointer"
                >
                  Cancelar Edición
                </button>
              )}
            </div>

            <form onSubmit={handleSaveClientWork} className="space-y-5">
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                
                {/* Inputs Columns (2 cols) */}
                <div className="lg:col-span-2 space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1">
                      <label className="block text-xs font-semibold text-slate-300">
                        Título de la Equipación / Prenda <span className="text-amber-400">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        value={workForm.title}
                        onChange={e => setWorkForm({ ...workForm, title: e.target.value })}
                        placeholder="Ej: Indumentaria Titular Oro & Carbón Pro"
                        className="w-full px-3.5 py-2.5 rounded-xl neu-pressed text-white text-xs focus:border-[#D4AF37] focus:outline-none"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="block text-xs font-semibold text-slate-300">
                        Nombre del Cliente / Club / Academia <span className="text-amber-400">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        value={workForm.clientName}
                        onChange={e => setWorkForm({ ...workForm, clientName: e.target.value })}
                        placeholder="Ej: Deportivo Táchira Sub-15 / Alianza FC"
                        className="w-full px-3.5 py-2.5 rounded-xl neu-pressed text-white text-xs focus:border-[#D4AF37] focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1">
                      <label className="block text-xs font-semibold text-slate-300">
                        Categoría de Confección
                      </label>
                      <select
                        value={workForm.category}
                        onChange={e => setWorkForm({ ...workForm, category: e.target.value as ClientWorkCategory })}
                        className="w-full px-3.5 py-2.5 rounded-xl neu-pressed text-white text-xs focus:border-[#D4AF37] focus:outline-none bg-[#141622]"
                      >
                        <option value="futbol">Fútbol & Competición</option>
                        <option value="academias">Academias & Torneo</option>
                        <option value="baloncesto">Baloncesto & Voleibol</option>
                        <option value="polos">Polos & Presentación</option>
                        <option value="chaquetas">Chaquetas & Sudaderas</option>
                        <option value="corporativo">Línea Corporativa</option>
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label className="block text-xs font-semibold text-slate-300">
                        Temporada / Año / Fecha
                      </label>
                      <input
                        type="text"
                        value={workForm.yearOrDate}
                        onChange={e => setWorkForm({ ...workForm, yearOrDate: e.target.value })}
                        placeholder="Ej: Temporada 2026 / Agosto 2026"
                        className="w-full px-3.5 py-2.5 rounded-xl neu-pressed text-white text-xs focus:border-[#D4AF37] focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <label className="block text-xs font-semibold text-slate-300">
                        Fotografía de la Prenda <span className="text-amber-400">*</span>
                      </label>
                      <span className="text-[10px] text-amber-300 font-mono font-bold">
                        Formato vertical 4:5 recomendado
                      </span>
                    </div>

                    {/* Quick Button to Upload Directly from Phone/PC + URL Input */}
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="url"
                        required
                        value={workForm.imageUrl}
                        onChange={e => setWorkForm({ ...workForm, imageUrl: e.target.value })}
                        placeholder="https://... o presiona 'Subir Imagen' para subirla desde tu dispositivo"
                        className="flex-1 px-3.5 py-2.5 rounded-xl neu-pressed text-white text-xs focus:border-[#D4AF37] focus:outline-none font-mono"
                      />
                      <label className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl neu-btn-gold text-black text-xs font-black uppercase tracking-wider cursor-pointer shrink-0 shadow-md active:scale-95 transition-transform hover:brightness-110">
                        <UploadCloud className="w-4 h-4 text-black" />
                        <span>{uploadingTarget === 'clientWork' ? 'Subiendo...' : 'Subir Imagen'}</span>
                        <input
                          type="file"
                          accept="image/*"
                          disabled={uploadingTarget === 'clientWork'}
                          className="hidden"
                          onChange={e => handleFileUpload(e, 'clientWork')}
                        />
                      </label>
                    </div>

                    {/* Interactive Dropzone Box for One-Click Upload */}
                    <label className="group relative border-2 border-dashed border-[#D4AF37]/40 hover:border-[#D4AF37] rounded-2xl p-4 flex flex-col items-center justify-center text-center cursor-pointer transition-all bg-black/30 hover:bg-[#D4AF37]/5">
                      <input
                        type="file"
                        accept="image/*"
                        disabled={uploadingTarget === 'clientWork'}
                        className="hidden"
                        onChange={e => handleFileUpload(e, 'clientWork')}
                      />
                      <div className="w-10 h-10 rounded-xl neu-pressed text-[#D4AF37] flex items-center justify-center mb-1.5 group-hover:scale-110 transition-transform">
                        <UploadCloud className="w-5 h-5" />
                      </div>
                      <p className="text-xs font-bold text-white group-hover:text-amber-300 transition-colors">
                        {uploadingTarget === 'clientWork' ? 'Subiendo a Firebase Storage...' : 'Toca aquí para seleccionar una foto de tu celular o computadora'}
                      </p>
                      <p className="text-[10px] text-slate-400 mt-0.5">
                        Sube automáticamente a la nube y completa la URL con la proporción vertical 4:5.
                      </p>
                    </label>

                    {/* Progress Indicator */}
                    {uploadProgress['clientWork'] && (
                      <div className="space-y-1.5 p-3 rounded-xl neu-card border border-amber-400/40 animate-in fade-in">
                        <div className="flex items-center justify-between text-xs text-amber-300 font-mono">
                          <span>{uploadProgress['clientWork'].status}</span>
                          <span className="font-bold">{uploadProgress['clientWork'].percent}%</span>
                        </div>
                        <div className="w-full h-2 rounded-full bg-black/60 overflow-hidden">
                          <div 
                            className="h-full bg-gradient-to-r from-amber-500 via-yellow-400 to-amber-300 transition-all duration-300"
                            style={{ width: `${uploadProgress['clientWork'].percent}%` }}
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="space-y-1">
                    <label className="block text-xs font-semibold text-slate-300">
                      Técnica / Especificación Textil
                    </label>
                    <input
                      type="text"
                      value={workForm.technique}
                      onChange={e => setWorkForm({ ...workForm, technique: e.target.value })}
                      placeholder="Ej: Sublimación Digital HD • Dry-Fit UV50+ • Costuras 5 Hilos"
                      className="w-full px-3.5 py-2.5 rounded-xl neu-pressed text-white text-xs focus:border-[#D4AF37] focus:outline-none"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="block text-xs font-semibold text-slate-300">
                      Etiquetas / Tags (separados por coma)
                    </label>
                    <input
                      type="text"
                      value={workForm.tags}
                      onChange={e => setWorkForm({ ...workForm, tags: e.target.value })}
                      placeholder="Sublimado Completo, Cuello V, Escudo HD, Edición Especial"
                      className="w-full px-3.5 py-2.5 rounded-xl neu-pressed text-white text-xs focus:border-[#D4AF37] focus:outline-none"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="block text-xs font-semibold text-slate-300">
                      Descripción del Trabajo Realizado
                    </label>
                    <textarea
                      rows={3}
                      value={workForm.description}
                      onChange={e => setWorkForm({ ...workForm, description: e.target.value })}
                      placeholder="Detalles sobre el diseño, colores, telas utilizadas y entrega especial para el cliente..."
                      className="w-full px-3.5 py-2.5 rounded-xl neu-pressed text-white text-xs focus:border-[#D4AF37] focus:outline-none resize-none"
                    />
                  </div>

                  <div className="flex items-center gap-2 pt-1">
                    <input
                      type="checkbox"
                      id="workFeaturedCheck"
                      checked={workForm.featured}
                      onChange={e => setWorkForm({ ...workForm, featured: e.target.checked })}
                      className="w-4 h-4 rounded text-amber-500 focus:ring-amber-400 bg-black/40 border-white/20"
                    />
                    <label htmlFor="workFeaturedCheck" className="text-xs text-slate-200 font-semibold cursor-pointer select-none">
                      Destacar este trabajo en la portada principal de la Galería y en el Inicio
                    </label>
                  </div>
                </div>

                {/* 4:5 Live Interactive Card Preview */}
                <div className="space-y-3">
                  <label className="block text-xs font-black uppercase tracking-wider text-amber-300 font-cinzel">
                    Vista Previa en Vivo (Formato 4:5)
                  </label>

                  <div className="rounded-3xl neu-card overflow-hidden border border-[#D4AF37]/50 shadow-xl flex flex-col max-w-xs mx-auto">
                    <div className="relative w-full aspect-[4/5] bg-black/70 overflow-hidden flex items-center justify-center">
                      {workForm.imageUrl ? (
                        <>
                          <img
                            src={workForm.imageUrl}
                            alt={workForm.title || 'Vista previa'}
                            className="w-full h-full object-cover object-center"
                            onError={(e) => {
                              (e.target as HTMLImageElement).src = 'https://images.unsplash.com/photo-1522778119026-d647f0596c20?w=800&h=1000&fit=crop&q=85';
                            }}
                          />
                          <label className="absolute bottom-3 right-3 z-20 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl neu-btn-gold text-black text-[10px] font-black uppercase tracking-wider cursor-pointer active:scale-95 shadow-xl hover:brightness-110">
                            <UploadCloud className="w-3.5 h-3.5 text-black" />
                            <span>{uploadingTarget === 'clientWork' ? 'Subiendo...' : 'Cambiar Foto'}</span>
                            <input
                              type="file"
                              accept="image/*"
                              disabled={uploadingTarget === 'clientWork'}
                              className="hidden"
                              onChange={e => handleFileUpload(e, 'clientWork')}
                            />
                          </label>
                        </>
                      ) : (
                        <label className="text-center p-6 space-y-2 text-slate-400 cursor-pointer hover:text-amber-300 transition-colors w-full h-full flex flex-col items-center justify-center">
                          <div className="w-12 h-12 rounded-2xl neu-pressed text-[#D4AF37] flex items-center justify-center mb-1">
                            <UploadCloud className="w-6 h-6" />
                          </div>
                          <p className="text-xs font-bold text-white">Haz clic aquí para subir una foto</p>
                          <p className="text-[10px] text-slate-400 font-mono">o pega una URL directa</p>
                          <input
                            type="file"
                            accept="image/*"
                            disabled={uploadingTarget === 'clientWork'}
                            className="hidden"
                            onChange={e => handleFileUpload(e, 'clientWork')}
                          />
                        </label>
                      )}

                      <div className="absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between gap-1 pointer-events-none">
                        <span className="px-2 py-0.5 rounded-lg bg-black/80 text-amber-300 text-[9px] font-mono font-bold uppercase truncate max-w-[150px]">
                          {workForm.clientName || 'Cliente'}
                        </span>
                        <span className="px-2 py-0.5 rounded-md neu-btn-gold text-black text-[9px] font-mono font-black">
                          4:5
                        </span>
                      </div>

                      <div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-[#090A0F] to-transparent pointer-events-none" />
                    </div>

                    <div className="p-3.5 space-y-1 bg-[#11131c]">
                      <h4 className="text-xs font-black text-white font-cinzel truncate">
                        {workForm.title || 'Título de la prenda'}
                      </h4>
                      <p className="text-[10px] text-slate-400 line-clamp-1">
                        {workForm.description || 'Descripción del trabajo confeccionado...'}
                      </p>
                      <div className="pt-1.5 border-t border-white/5 flex items-center justify-between text-[9px] text-amber-400 font-mono">
                        <span className="truncate">{workForm.technique || 'Sublimación HD'}</span>
                        <span className="text-slate-400 shrink-0">{workForm.yearOrDate || '2026'}</span>
                      </div>
                    </div>
                  </div>
                </div>

              </div>

              {/* Form Action Buttons */}
              <div className="flex items-center justify-end gap-3 pt-4 border-t border-white/10">
                <button
                  type="submit"
                  disabled={isSavingWork}
                  className="px-6 py-3 rounded-2xl neu-btn-gold text-black font-black text-xs uppercase tracking-wider transition-all cursor-pointer shadow-xl active:scale-95 disabled:opacity-50 flex items-center gap-2"
                >
                  <Camera className="w-4 h-4 text-black" />
                  <span>{isSavingWork ? 'Guardando en Galería...' : (editingWorkId ? 'Actualizar Trabajo' : 'Publicar en Galería')}</span>
                </button>
              </div>
            </form>
          </div>

          {/* List of Client Works */}
          <div className="rounded-3xl neu-card p-6 sm:p-8 space-y-6 shadow-xl border border-white/5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/10 pb-4">
              <div>
                <h3 className="text-base sm:text-lg font-bold text-white font-cinzel flex items-center gap-2">
                  <span>Trabajos Publicados en la Galería</span>
                  <span className="px-2.5 py-0.5 rounded-full neu-pressed text-amber-300 font-mono text-xs font-bold">
                    {clientWorksList.length}
                  </span>
                </h3>
                <p className="text-xs text-slate-400">
                  Visualiza, edita o elimina trabajos del catálogo fotográfico oficial en formato vertical 4:5.
                </p>
              </div>

              {/* Search & Category Filter */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
                  <input
                    type="text"
                    value={clientWorkSearch}
                    onChange={e => setClientWorkSearch(e.target.value)}
                    placeholder="Buscar por cliente o título..."
                    className="pl-9 pr-3 py-2 rounded-xl neu-pressed text-xs text-white placeholder-slate-500 focus:outline-none focus:border-[#D4AF37] border border-white/5 w-full sm:w-56"
                  />
                </div>

                <select
                  value={clientWorkCategoryFilter}
                  onChange={e => setClientWorkCategoryFilter(e.target.value as any)}
                  className="px-3 py-2 rounded-xl neu-pressed text-xs text-white focus:outline-none focus:border-[#D4AF37] bg-[#141622]"
                >
                  <option value="all">Todas las Categorías</option>
                  <option value="futbol">Fútbol & Competición</option>
                  <option value="academias">Academias & Torneo</option>
                  <option value="baloncesto">Baloncesto & Voleibol</option>
                  <option value="polos">Polos & Presentación</option>
                  <option value="chaquetas">Chaquetas & Sudaderas</option>
                  <option value="corporativo">Línea Corporativa</option>
                </select>
              </div>
            </div>

            {filteredClientWorks.length === 0 ? (
              <div className="p-12 text-center space-y-3">
                <Camera className="w-12 h-12 text-slate-600 mx-auto" />
                <h4 className="text-sm font-bold text-white font-cinzel">No hay fotos que coincidan con los filtros</h4>
                <p className="text-xs text-slate-400">Prueba con otra categoría o término de búsqueda.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-5">
                {filteredClientWorks.map((item) => (
                  <div
                    key={item.id}
                    className="group rounded-3xl neu-card overflow-hidden border border-white/5 hover:border-[#D4AF37]/50 transition-all flex flex-col justify-between shadow-lg"
                  >
                    {/* 4:5 image container */}
                    <div className="relative w-full aspect-[4/5] bg-black/60 overflow-hidden">
                      <img
                        src={item.imageUrl}
                        alt={item.title}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                        loading="lazy"
                      />
                      <div className="absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between gap-1">
                        <span className="px-2 py-0.5 rounded-lg bg-black/80 text-amber-300 text-[9px] font-mono font-bold uppercase truncate max-w-[160px]">
                          {item.clientName}
                        </span>
                        {item.featured && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-400 text-black text-[9px] font-black uppercase font-mono">
                            ★
                          </span>
                        )}
                      </div>
                      <span className="absolute bottom-2.5 right-2.5 px-1.5 py-0.5 rounded bg-black/70 text-slate-300 text-[8px] font-mono">
                        4:5
                      </span>
                    </div>

                    <div className="p-4 space-y-2 flex-1 flex flex-col justify-between bg-[#11131c]">
                      <div>
                        <h4 className="text-xs sm:text-sm font-bold text-white font-cinzel line-clamp-1">
                          {item.title}
                        </h4>
                        <p className="text-[11px] text-slate-400 line-clamp-2 mt-0.5">
                          {item.description}
                        </p>
                      </div>

                      <div className="pt-2 border-t border-white/5 space-y-2">
                        <p className="text-[10px] text-amber-400/90 font-mono truncate">
                          {item.technique || 'Sublimación Digital'}
                        </p>

                        <div className="flex items-center justify-between pt-1">
                          <span className="text-[10px] text-slate-500 font-mono">{item.yearOrDate || '2026'}</span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleEditClientWork(item)}
                              className="p-1.5 rounded-lg neu-pressed text-amber-300 hover:text-white transition-colors cursor-pointer"
                              title="Editar este trabajo"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmDeleteModal({
                                  type: 'client_work',
                                  id: item.id,
                                  name: item.title,
                                  extraInfo: `Cliente: ${item.clientName} • Categoría: ${item.category}`
                                });
                              }}
                              className="p-1.5 rounded-lg bg-red-500/10 text-red-400 hover:bg-red-500/25 border border-red-500/20 transition-colors cursor-pointer"
                              title="Eliminar este trabajo de la galería"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

        </div>
      )}

      {/* SECTION 8: FOTOS DEL TORNEO OFICIAL & SUBIDA A STORAGE */}
      {activeSection === 'manage_tournament_photos' && (
        <div className="space-y-6 animate-in fade-in duration-200">
          
          {/* Top Banner with Direct Gallery Link */}
          <div className="rounded-3xl neu-card-gold p-6 sm:p-8 space-y-4 shadow-2xl border border-amber-400/50 bg-gradient-to-r from-[#171825] via-[#241F14] to-[#171825]">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                <div className="w-14 h-14 rounded-2xl neu-btn-gold text-black flex items-center justify-center shrink-0 shadow-lg">
                  <Camera className="w-7 h-7" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-lg sm:text-xl font-black font-cinzel text-white">
                      Fotos Oficiales del Torneo
                    </h3>
                    <span className="px-2.5 py-0.5 rounded-full bg-amber-400/20 text-amber-300 border border-amber-400/40 text-[10px] font-mono font-bold">
                      Storage Bucket Activo
                    </span>
                  </div>
                  <p className="text-xs text-slate-300 mt-1 max-w-2xl">
                    Sube fotografías de alta calidad directamente a Firebase Storage (<span className="font-mono text-amber-300">potent-quest-cq6d2.firebasestorage.app/tournament</span>). Las imágenes se optimizan y se reflejan al instante en la Galería Social del torneo con sistema de likes e interacción.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <a
                  href="/?page=tournament&tab=gallery"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-4 py-2.5 rounded-xl neu-btn-gold text-black font-black text-xs uppercase tracking-wider flex items-center gap-2 shadow-md hover:brightness-110 active:scale-95 transition-all"
                >
                  <ExternalLink className="w-3.5 h-3.5 text-black" />
                  <span>Ver Feed Social en Vivo</span>
                </a>
              </div>
            </div>
          </div>

          {/* Form Card: Subir a Firebase Storage */}
          <div className="rounded-3xl neu-card p-6 sm:p-8 space-y-6 shadow-2xl border border-white/10 bg-[#12131F]">
            <div className="border-b border-white/10 pb-4 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl neu-card-gold text-[#D4AF37] flex items-center justify-center font-black">
                  <UploadCloud className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base sm:text-lg font-bold text-white font-cinzel">
                    Subir Nueva Fotografía Oficial a Storage
                  </h3>
                  <p className="text-xs text-slate-400">
                    Arrastra o selecciona la fotografía del partido, premiación o momento del torneo.
                  </p>
                </div>
              </div>
              <span className="text-[11px] font-mono text-amber-300 font-bold px-3 py-1 rounded-xl neu-pressed">
                Carpeta: /tournament
              </span>
            </div>

            <form onSubmit={handleUploadTournamentPhotoSubmit} className="space-y-6">
              
              {/* Dropzone / File Picker */}
              <div className="space-y-2">
                <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider">
                  Archivo de Imagen (JPG, PNG, WebP) *
                </label>

                <div
                  onClick={() => tournamentPhotoFileInputRef.current?.click()}
                  className={`relative rounded-3xl border-2 border-dashed transition-all cursor-pointer overflow-hidden p-6 text-center ${
                    newPhotoPreviewUrl 
                      ? 'border-amber-400/50 bg-black/50' 
                      : 'border-white/15 bg-black/30 hover:border-amber-400/50 hover:bg-black/40'
                  }`}
                >
                  <input
                    ref={tournamentPhotoFileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleTournamentPhotoFileSelect}
                    className="hidden"
                  />

                  {newPhotoPreviewUrl ? (
                    <div className="space-y-3">
                      <div className="relative max-h-72 mx-auto rounded-2xl overflow-hidden bg-black flex items-center justify-center">
                        <img 
                          src={newPhotoPreviewUrl} 
                          alt="Preview" 
                          className="max-h-72 w-auto object-contain rounded-xl shadow-lg" 
                        />
                        <div className="absolute inset-0 bg-black/40 opacity-0 hover:opacity-100 transition-opacity flex items-center justify-center text-white text-xs font-bold gap-2">
                          <Camera className="w-4 h-4 text-amber-300" />
                          <span>Haz clic para cambiar imagen</span>
                        </div>
                      </div>
                      <p className="text-[11px] text-slate-400 font-mono">
                        {newPhotoFile ? `${newPhotoFile.name} • ${(newPhotoFile.size / 1024).toFixed(1)} KB` : 'Imagen seleccionada'}
                      </p>
                    </div>
                  ) : (
                    <div className="py-8 space-y-3">
                      <div className="w-16 h-16 rounded-2xl neu-card-gold text-black flex items-center justify-center mx-auto shadow-md">
                        <UploadCloud className="w-8 h-8" />
                      </div>
                      <div>
                        <span className="text-sm font-bold text-white block">
                          Haz clic para seleccionar o arrastra una fotografía del torneo aquí
                        </span>
                        <span className="text-xs text-slate-400 block mt-1">
                          Se optimizará a alta definición (1920px max) y se subirá al bucket oficial de Firebase Storage.
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Upload Progress Bar */}
              {isUploadingTournamentPhoto && (
                <div className="rounded-2xl neu-card p-4 space-y-2 border border-amber-400/40 bg-amber-400/5">
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span className="text-amber-300 flex items-center gap-2">
                      <RefreshCw className="w-4 h-4 animate-spin text-amber-400" />
                      <span>{tournamentPhotoUploadStatus}</span>
                    </span>
                    <span className="font-mono text-white text-sm">{tournamentPhotoUploadProgress}%</span>
                  </div>
                  <div className="w-full h-2.5 rounded-full bg-black/60 overflow-hidden">
                    <div 
                      className="h-full bg-gradient-to-r from-amber-400 via-[#FFE17D] to-[#D4AF37] transition-all duration-300 shadow-[0_0_12px_rgba(212,175,55,0.8)]"
                      style={{ width: `${tournamentPhotoUploadProgress}%` }}
                    />
                  </div>
                </div>
              )}

              {/* Form Fields Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
                
                {/* Title */}
                <div className="space-y-1 sm:col-span-2 md:col-span-2">
                  <label className="block text-xs font-bold text-slate-300">
                    Título de la Foto *
                  </label>
                  <input
                    type="text"
                    value={newPhotoTitle}
                    onChange={(e) => setNewPhotoTitle(e.target.value)}
                    placeholder="Ej: Golazo de Chilena en Semifinal Sub-15"
                    required
                    className="w-full neu-input px-3.5 py-2.5 rounded-xl text-xs text-white bg-[#141522] border border-white/10 focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>

                {/* Category */}
                <div className="space-y-1">
                  <label className="block text-xs font-bold text-slate-300">
                    Categoría *
                  </label>
                  <select
                    value={newPhotoCategory}
                    onChange={(e) => setNewPhotoCategory(e.target.value)}
                    className="w-full neu-input px-3.5 py-2.5 rounded-xl text-xs font-bold text-white bg-[#141522] border border-white/10 focus:border-[#D4AF37] focus:outline-none cursor-pointer"
                  >
                    {TOURNAMENT_PHOTO_CATEGORIES.filter(c => c !== 'Todos').map(c => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>

                {/* Jornada */}
                <div className="space-y-1">
                  <label className="block text-xs font-bold text-slate-300">
                    Jornada / Fecha
                  </label>
                  <input
                    type="text"
                    value={newPhotoJornada}
                    onChange={(e) => setNewPhotoJornada(e.target.value)}
                    placeholder="Ej: Jornada 1, Jornada 2, Semifinal, Gran Final"
                    className="w-full neu-input px-3.5 py-2.5 rounded-xl text-xs text-white bg-[#141522] border border-white/10 focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>

                {/* Team Name */}
                <div className="space-y-1 sm:col-span-2">
                  <label className="block text-xs font-bold text-slate-300">
                    Equipo / Academia Vinculada
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <select
                      value={newPhotoTeamName}
                      onChange={(e) => setNewPhotoTeamName(e.target.value)}
                      className="w-full neu-input px-3 py-2.5 rounded-xl text-xs font-bold text-white bg-[#141522] border border-white/10 focus:border-[#D4AF37] focus:outline-none cursor-pointer"
                    >
                      <option value="">Selecciona del torneo...</option>
                      {academies.map(a => (
                        <option key={a.id} value={a.name}>{a.name} ({a.city})</option>
                      ))}
                      <option value="Todas las Delegaciones">Todas las Delegaciones</option>
                      <option value="Tribuna y Familiares">Tribuna y Familiares</option>
                    </select>

                    <input
                      type="text"
                      value={newPhotoTeamName}
                      onChange={(e) => setNewPhotoTeamName(e.target.value)}
                      placeholder="O escribe nombre del club..."
                      className="w-full neu-input px-3 py-2.5 rounded-xl text-xs text-white bg-[#141522] border border-white/10 focus:border-[#D4AF37] focus:outline-none"
                    />
                  </div>
                </div>

                {/* Caption / Descripción */}
                <div className="space-y-1 sm:col-span-2 md:col-span-3">
                  <label className="block text-xs font-bold text-slate-300">
                    Pie de Foto / Relato Social
                  </label>
                  <textarea
                    value={newPhotoCaption}
                    onChange={(e) => setNewPhotoCaption(e.target.value)}
                    rows={2}
                    placeholder="Escribe una pequeña descripción del momento o jugada..."
                    className="w-full neu-input px-3.5 py-2.5 rounded-xl text-xs text-white bg-[#141522] border border-white/10 focus:border-[#D4AF37] focus:outline-none resize-none"
                  />
                </div>

                {/* Hashtags */}
                <div className="space-y-1 sm:col-span-2 md:col-span-2">
                  <label className="block text-xs font-bold text-slate-300">
                    Hashtags
                  </label>
                  <input
                    type="text"
                    value={newPhotoTags}
                    onChange={(e) => setNewPhotoTags(e.target.value)}
                    placeholder="#TorneoElite, #Sub15, #Golazo"
                    className="w-full neu-input px-3.5 py-2.5 rounded-xl text-xs text-white bg-[#141522] border border-white/10 focus:border-[#D4AF37] focus:outline-none font-mono"
                  />
                </div>

                {/* Featured Toggle */}
                <div className="space-y-1 flex items-center">
                  <label className="flex items-center gap-2 p-3 rounded-xl neu-pressed bg-black/40 border border-white/5 cursor-pointer w-full mt-auto">
                    <input
                      type="checkbox"
                      checked={newPhotoFeatured}
                      onChange={(e) => setNewPhotoFeatured(e.target.checked)}
                      className="w-4 h-4 rounded text-[#D4AF37] focus:ring-[#D4AF37] bg-[#141520] border-white/20 cursor-pointer"
                    />
                    <span className="text-xs font-bold text-amber-300 flex items-center gap-1">
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Destacada</span>
                    </span>
                  </label>
                </div>

              </div>

              {/* Submit CTA */}
              <div className="pt-2 border-t border-white/10 flex items-center justify-end gap-3">
                <button
                  type="submit"
                  disabled={isUploadingTournamentPhoto || (!newPhotoFile && !newPhotoPreviewUrl)}
                  className="px-7 py-3 rounded-2xl neu-btn-gold text-black font-black text-xs sm:text-sm uppercase tracking-wider flex items-center gap-2.5 shadow-xl hover:brightness-110 active:scale-95 transition-all cursor-pointer disabled:opacity-50"
                >
                  {isUploadingTournamentPhoto ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin text-black" />
                      <span>Subiendo a Firebase Storage...</span>
                    </>
                  ) : (
                    <>
                      <UploadCloud className="w-5 h-5 text-black" />
                      <span>Subir Fotografía a Storage</span>
                    </>
                  )}
                </button>
              </div>

            </form>
          </div>

          {/* Manage Uploaded Photos Card */}
          <div className="rounded-3xl neu-card p-6 sm:p-8 space-y-6 shadow-2xl border border-white/10 bg-[#12131F]">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/10 pb-4">
              <div>
                <h3 className="text-base sm:text-lg font-bold text-white font-cinzel flex items-center gap-2">
                  <span>Fotografías Publicadas en la Galería</span>
                  <span className="px-2.5 py-0.5 rounded-full bg-amber-400/20 text-amber-300 text-xs font-mono font-bold">
                    {filteredTournamentPhotos.length} de {tournamentPhotosList.length}
                  </span>
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Gestiona las imágenes oficiales, revisa los likes del público o elimina fotografías.
                </p>
              </div>

              {/* Filters */}
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={tournamentPhotoCategoryFilter}
                  onChange={(e) => setTournamentPhotoCategoryFilter(e.target.value)}
                  className="px-3 py-2 rounded-xl neu-pressed text-xs text-white bg-[#141622] border border-white/10 focus:outline-none"
                >
                  <option value="all">Todas las Categorías</option>
                  {TOURNAMENT_PHOTO_CATEGORIES.filter(c => c !== 'Todos').map(c => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>

                <input
                  type="text"
                  value={tournamentPhotoSearch}
                  onChange={(e) => setTournamentPhotoSearch(e.target.value)}
                  placeholder="Buscar foto..."
                  className="px-3 py-2 rounded-xl neu-input text-xs text-white bg-[#141622] border border-white/10 focus:outline-none w-40"
                />
              </div>
            </div>

            {filteredTournamentPhotos.length === 0 ? (
              <div className="p-12 text-center space-y-3">
                <Camera className="w-12 h-12 text-slate-600 mx-auto" />
                <h4 className="text-sm font-bold text-white font-cinzel">No hay fotos que coincidan</h4>
                <p className="text-xs text-slate-400">Prueba con otra categoría o limpia el buscador.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-5">
                {filteredTournamentPhotos.map((photo) => (
                  <div
                    key={photo.id}
                    className="group rounded-3xl neu-card overflow-hidden border border-white/5 hover:border-[#D4AF37]/50 transition-all flex flex-col justify-between shadow-lg bg-[#11131c]"
                  >
                    {/* Thumbnail Image */}
                    <div className="relative w-full aspect-video bg-black/70 overflow-hidden">
                      <img
                        src={photo.imageUrl}
                        alt={photo.title}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                        loading="lazy"
                      />
                      <div className="absolute top-2.5 left-2.5 flex items-center gap-1">
                        <span className="px-2 py-0.5 rounded-lg bg-black/80 text-amber-300 text-[10px] font-mono font-bold uppercase">
                          {photo.category}
                        </span>
                        {photo.featured && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-400 text-black text-[9px] font-black uppercase font-mono">
                            ★
                          </span>
                        )}
                      </div>
                      {photo.jornada && (
                        <span className="absolute bottom-2.5 left-2.5 px-2 py-0.5 rounded bg-black/75 text-slate-300 text-[9px] font-mono">
                          {photo.jornada}
                        </span>
                      )}
                    </div>

                    {/* Metadata & Actions */}
                    <div className="p-4 space-y-2 flex-1 flex flex-col justify-between">
                      <div>
                        <h4 className="text-xs sm:text-sm font-bold text-white font-cinzel line-clamp-1">
                          {photo.title}
                        </h4>
                        {photo.caption && (
                          <p className="text-[11px] text-slate-400 line-clamp-2 mt-0.5">
                            {photo.caption}
                          </p>
                        )}
                        {photo.teamName && (
                          <p className="text-[10px] text-amber-400 font-medium mt-1 truncate">
                            {photo.teamName}
                          </p>
                        )}
                      </div>

                      <div className="pt-2 border-t border-white/5 flex items-center justify-between">
                        <span className="flex items-center gap-1 text-[11px] font-bold text-red-400">
                          <Heart className="w-3.5 h-3.5 fill-red-500 text-red-500" />
                          <span>{photo.likesCount || 0}</span>
                        </span>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              if (navigator.clipboard) {
                                navigator.clipboard.writeText(photo.imageUrl);
                                showToast('Enlace de la imagen copiado al portapapeles', 'success');
                              }
                            }}
                            className="p-1.5 rounded-lg neu-pressed text-slate-400 hover:text-white transition-colors cursor-pointer"
                            title="Copiar enlace de Storage"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setConfirmDeleteModal({
                                type: 'tournament_photo',
                                id: photo.id,
                                name: photo.title,
                                extraInfo: `Categoría: ${photo.category} • Fecha: ${photo.jornada || 'Oficial'}`
                              });
                            }}
                            className="p-1.5 rounded-lg bg-red-500/10 text-red-400 hover:bg-red-500/25 border border-red-500/20 transition-colors cursor-pointer"
                            title="Eliminar esta foto de la galería oficial"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

        </div>
      )}

        </div>
      )}

      {/* COMPANY SETTINGS & OFFICIAL LOGO MODAL */}
      {showConfigModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md overflow-y-auto">
          <div className="bg-[#151722] border border-[#D4AF37]/50 rounded-3xl p-6 sm:p-8 w-full max-w-lg space-y-5 text-white shadow-2xl my-8">
            <div className="flex items-center justify-between pb-3 border-b border-white/10">
              <h3 className="text-lg font-bold font-cinzel text-white flex items-center gap-2.5">
                <Settings className="w-5 h-5 text-[#D4AF37]" />
                <span>Ajustes de la Empresa & Logo</span>
              </h3>
              <button 
                onClick={() => setShowConfigModal(false)} 
                className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-slate-300 hover:text-white transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Logo Preview & Configuration */}
            <div className="p-4 rounded-2xl neu-pressed space-y-3 border border-[#D4AF37]/30">
              <label className="block text-xs font-black uppercase tracking-wider text-amber-300">
                Logo Oficial de EMILIATEX
              </label>
              
              <div className="flex items-center gap-4">
                <div className="h-28 sm:h-32 aspect-[894/1600] rounded-xl overflow-hidden p-0.5 bg-gradient-to-br from-[#FFF2B2] via-[#D4AF37] to-[#8c6710] shadow-[0_2px_15px_rgba(212,175,55,0.4)] shrink-0 flex items-center justify-center">
                  <div className="w-full h-full rounded-[10px] overflow-hidden bg-white flex items-center justify-center">
                    <img
                      src={logoConfigUrl || 'https://firebasestorage.googleapis.com/v0/b/potent-quest-cq6d2.firebasestorage.app/o/WhatsApp%20Image%202026-10-11%20at%202.13.47%20PM.jpeg?alt=media&token=0f9b47e3-b545-40e8-9e68-6164e112868d'}
                      alt="Logo Oficial"
                      className="w-full h-full object-contain"
                      onError={(e) => {
                        (e.target as HTMLImageElement).src = 'https://firebasestorage.googleapis.com/v0/b/potent-quest-cq6d2.firebasestorage.app/o/WhatsApp%20Image%202026-10-11%20at%202.13.47%20PM.jpeg?alt=media&token=0f9b47e3-b545-40e8-9e68-6164e112868d';
                      }}
                    />
                  </div>
                </div>

                <div className="flex-1 space-y-1.5">
                  <p className="text-[11px] text-slate-300 leading-relaxed">
                    Logo vertical oficial (894×1600 px) sincronizado en barra superior, inicio, pie de página y miniatura de WhatsApp.
                  </p>
                  <div className="flex flex-col sm:flex-row sm:items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setLogoConfigUrl('https://firebasestorage.googleapis.com/v0/b/potent-quest-cq6d2.firebasestorage.app/o/WhatsApp%20Image%202026-10-11%20at%202.13.47%20PM.jpeg?alt=media&token=0f9b47e3-b545-40e8-9e68-6164e112868d')}
                      className="text-[10px] font-bold text-amber-300 hover:text-white underline cursor-pointer text-left"
                    >
                      Restaurar Logo Oficial de Firebase
                    </button>
                    <a
                      href={logoConfigUrl || 'https://firebasestorage.googleapis.com/v0/b/potent-quest-cq6d2.firebasestorage.app/o/WhatsApp%20Image%202026-10-11%20at%202.13.47%20PM.jpeg?alt=media&token=0f9b47e3-b545-40e8-9e68-6164e112868d'}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[10px] text-amber-300/80 hover:text-amber-200 underline"
                    >
                      Ver en tamaño completo ↗
                    </a>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-400 mb-1">URL del Logo (Firebase Storage / Web):</label>
                <input
                  type="text"
                  value={logoConfigUrl}
                  onChange={e => setLogoConfigUrl(e.target.value)}
                  placeholder="https://firebasestorage.googleapis.com/..."
                  className="w-full px-3 py-2 rounded-xl bg-[#1c1f2e] border border-white/10 text-white text-xs focus:border-[#D4AF37] focus:outline-none"
                />
              </div>
            </div>

            {/* WhatsApp Number */}
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-slate-300">
                Número de WhatsApp receptor de pedidos y cotizaciones:
              </label>
              <input
                type="text"
                value={waConfigPhone}
                onChange={e => setWaConfigPhone(e.target.value)}
                placeholder="573124567890"
                className="w-full px-3 py-2 rounded-xl bg-[#1c1f2e] border border-white/10 text-white text-xs focus:border-[#D4AF37] focus:outline-none font-mono"
              />
              <p className="text-[10px] text-slate-400">
                Con indicativo de país sin signos (+) ni espacios (ej: <code>573124567890</code> o <code>584128901234</code>).
              </p>
            </div>

            {/* Company Name */}
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-slate-300">
                Razón Social / Nombre de la Marca:
              </label>
              <input
                type="text"
                value={companyNameConfig}
                onChange={e => setCompanyNameConfig(e.target.value)}
                placeholder="EMILIATEX Confecciones & Uniformes"
                className="w-full px-3 py-2 rounded-xl bg-[#1c1f2e] border border-white/10 text-white text-xs focus:border-[#D4AF37] focus:outline-none"
              />
            </div>

            {/* Email Contact */}
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-slate-300">
                Correo Electrónico Oficial:
              </label>
              <input
                type="email"
                value={emailConfig}
                onChange={e => setEmailConfig(e.target.value)}
                placeholder="emiliatexca81@gmail.com"
                className="w-full px-3 py-2 rounded-xl bg-[#1c1f2e] border border-white/10 text-white text-xs focus:border-[#D4AF37] focus:outline-none font-mono"
              />
            </div>

            {/* Address */}
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-slate-300">
                Dirección Física / Taller:
              </label>
              <textarea
                rows={2}
                value={addressConfig}
                onChange={e => setAddressConfig(e.target.value)}
                placeholder="Calle Principal de Santa Teresa Vereda 5 Galpón 4-179, San Cristóbal -Edo. Táchira Venezuela"
                className="w-full px-3 py-2 rounded-xl bg-[#1c1f2e] border border-white/10 text-white text-xs focus:border-[#D4AF37] focus:outline-none resize-none"
              />
            </div>

            {/* Modal Actions */}
            <div className="flex justify-end gap-2.5 pt-2 border-t border-white/10">
              <button
                onClick={() => setShowConfigModal(false)}
                className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-slate-300 transition-colors cursor-pointer"
              >
                Cancelar
              </button>
              <button
                onClick={handleSaveConfig}
                className="px-6 py-2.5 rounded-xl neu-btn-gold text-black font-extrabold text-xs tracking-wider uppercase transition-all cursor-pointer shadow-lg hover:brightness-110 active:scale-95"
              >
                Guardar Ajustes & Logo
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MATCH LINEUP AND EVENTS MODAL */}
      {lineupModalMatch && (
        <MatchLineupModal
          isOpen={true}
          match={lineupModalMatch}
          academies={academies}
          players={players}
          onClose={() => setLineupModalMatch(null)}
          onSave={handleSaveLineupsFromModal}
        />
      )}

      {/* MODAL OFICIAL PARA EXPORTAR HISTORIAL Y CRUCES EN PDF */}
      <ExportPdfModal
        isOpen={isExportPdfOpen}
        onClose={() => setIsExportPdfOpen(false)}
        matches={matches}
        academies={academies}
        defaultCategory={adminMatchCategoryFilter !== 'all' ? adminMatchCategoryFilter : 'all'}
        onToast={showToast}
      />

      {/* MODAL OFICIAL PARA EXPORTAR PLANILLA DE CANCHA Y JORNADA EN PDF */}
      <ExportMatchdayPdfModal
        isOpen={isExportMatchdayPdfOpen}
        onClose={() => setIsExportMatchdayPdfOpen(false)}
        matches={matches}
        academies={academies}
        players={players}
        defaultJornada={exportMatchdayDefaultJornada}
        defaultCategory={adminMatchCategoryFilter !== 'all' ? adminMatchCategoryFilter : 'all'}
        onToast={showToast}
      />

      {/* CONFIRM DELETE MODAL (In-app modal replacing unreliable native confirm) */}
      {confirmDeleteModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-150">
          <div className="bg-[#151722] border border-red-500/40 rounded-2xl p-6 w-full max-w-md space-y-4 text-white shadow-2xl animate-in zoom-in-95 duration-150">
            <div className="flex items-center gap-3 text-red-400">
              <div className="w-10 h-10 rounded-xl bg-red-500/10 border border-red-500/30 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5 text-red-400" />
              </div>
              <div>
                <h3 className="text-base font-bold text-white">¿Confirmar Eliminación?</h3>
                <p className="text-xs text-red-400 font-semibold uppercase tracking-wider">
                  Esta acción no se puede deshacer
                </p>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-[#1c1f2e] border border-white/5 space-y-1">
              <p className="text-xs text-slate-400">Elemento a eliminar:</p>
              <p className="text-sm font-bold text-white break-words">{confirmDeleteModal.name}</p>
              {confirmDeleteModal.extraInfo && (
                <p className="text-xs text-slate-400">{confirmDeleteModal.extraInfo}</p>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={isDeletingItem}
                onClick={() => setConfirmDeleteModal(null)}
                className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-slate-300 font-semibold text-xs transition-all cursor-pointer disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isDeletingItem}
                onClick={handleExecuteDelete}
                className="px-5 py-2 rounded-xl bg-red-500 hover:bg-red-600 text-white font-bold text-xs uppercase tracking-wider transition-all cursor-pointer shadow-lg shadow-red-500/20 flex items-center gap-2 disabled:opacity-60"
              >
                {isDeletingItem ? (
                  <>
                    <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    <span>Eliminando de Firestore...</span>
                  </>
                ) : (
                  <span>Sí, Eliminar Definitivamente</span>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* QUINIELA DETAIL INSPECTION MODAL */}
      {inspectingQuiniela && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md overflow-y-auto">
          <div className="bg-[#151722] border border-[#D4AF37]/50 rounded-3xl p-6 sm:p-8 w-full max-w-2xl space-y-5 text-white shadow-2xl my-8">
            <div className="flex items-center justify-between pb-3 border-b border-white/10">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl neu-pressed-gold text-[#D4AF37] flex items-center justify-center shrink-0">
                  <Award className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-lg font-bold font-cinzel text-white">
                    Pronósticos de {inspectingQuiniela.userName}
                  </h3>
                  <p className="text-xs text-amber-300 font-mono">
                    {inspectingQuiniela.userPhone || 'Sin teléfono'} • {inspectingQuiniela.totalPoints} Pts Totales
                  </p>
                </div>
              </div>
              <button
                onClick={() => setInspectingQuiniela(null)}
                className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-slate-300 hover:text-white transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Stats Pills */}
            <div className="grid grid-cols-3 gap-3 text-center">
              <div className="p-3 rounded-2xl neu-pressed">
                <span className="block text-[10px] text-slate-400 font-bold uppercase">Puntos</span>
                <span className="text-2xl font-black font-cinzel text-amber-300">{inspectingQuiniela.totalPoints}</span>
              </div>
              <div className="p-3 rounded-2xl neu-pressed">
                <span className="block text-[10px] text-slate-400 font-bold uppercase">Exactos (+5)</span>
                <span className="text-2xl font-black text-emerald-400">{inspectingQuiniela.exactHitsCount}</span>
              </div>
              <div className="p-3 rounded-2xl neu-pressed">
                <span className="block text-[10px] text-slate-400 font-bold uppercase">Simples (+2)</span>
                <span className="text-2xl font-black text-amber-400">{inspectingQuiniela.outcomeHitsCount}</span>
              </div>
            </div>

            {/* List of Match Predictions */}
            <div className="space-y-3 max-h-[50vh] overflow-y-auto pr-1">
              {(() => {
                const validAdminPredEntries = (Object.entries(inspectingQuiniela.predictions || {}) as [string, MatchPredictionScore][])
                  .filter(([matchId]) => matches.some(m => m.id === matchId));

                return (
                  <>
                    <h4 className="text-xs font-bold text-slate-300 uppercase tracking-wider">
                      Desglose Partido por Partido ({validAdminPredEntries.length} pronósticos activos):
                    </h4>

                    {validAdminPredEntries.length === 0 ? (
                      <p className="text-xs text-slate-400 italic p-4 text-center">
                        Este participante no tiene pronósticos registrados para los partidos programados actualmente.
                      </p>
                    ) : (
                      validAdminPredEntries.map(([matchId, pred]) => {
                        const match = matches.find(m => m.id === matchId)!;
                        const evalResult = evaluateMatchPrediction(pred, match);

                        return (
                          <div key={matchId} className="p-4 rounded-2xl neu-card border border-white/5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2 text-[10px] text-amber-400 font-bold uppercase">
                                <span>{match.category || 'Torneo'}</span>
                                <span>•</span>
                                <span>{match.stage || 'Fase Regular'}</span>
                              </div>
                              <p className="text-sm font-black text-white mt-0.5 truncate">
                                {match.homeAcademyName || 'Equipo Local'} vs {match.awayAcademyName || 'Equipo Visitante'}
                              </p>
                              {match.status === 'finished' ? (
                                <p className="text-[11px] text-slate-400 mt-0.5">
                                  Resultado Real: <span className="text-white font-bold">{match.homeScore} - {match.awayScore}</span>
                                </p>
                              ) : (
                                <p className="text-[11px] text-blue-400 mt-0.5">
                                  Estado: {match.status === 'live' ? 'En Vivo' : 'Por Disputar'}
                                </p>
                              )}
                            </div>

                            <div className="flex items-center gap-3 shrink-0">
                              <div className="text-right">
                                <span className="block text-[10px] text-slate-400 uppercase font-bold">Pronóstico</span>
                                <span className="text-base font-black text-white font-mono">
                                  {pred.homeScore} - {pred.awayScore}
                                </span>
                              </div>

                              <div className="w-24 text-center">
                                {evalResult ? (
                                  <span className={`inline-block px-2.5 py-1 rounded-xl text-xs font-bold ${
                                    evalResult.exactHit
                                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                                      : evalResult.outcomeHit
                                      ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                                      : 'bg-white/5 text-slate-400'
                                  }`}>
                                    +{evalResult.points} pts
                                  </span>
                                ) : (
                                  <span className="text-[10px] text-slate-500">Pendiente</span>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </>
                );
              })()}
            </div>

            {/* Modal Footer Actions */}
            <div className="flex items-center justify-between pt-3 border-t border-white/10">
              <button
                type="button"
                onClick={() => {
                  const target = inspectingQuiniela;
                  setInspectingQuiniela(null);
                  setConfirmDeleteModal({
                    type: 'quiniela',
                    id: target.id,
                    name: target.userName,
                    extraInfo: `Teléfono: ${target.userPhone || 'N/A'} • Puntos: ${target.totalPoints}. Esta eliminación es definitiva e irreversible.`
                  });
                }}
                className="px-4 py-2.5 rounded-2xl bg-red-500/10 text-red-400 hover:bg-red-500/20 border border-red-500/30 text-xs font-bold cursor-pointer transition-all"
              >
                Eliminar Registro
              </button>

              <button
                type="button"
                onClick={() => setInspectingQuiniela(null)}
                className="px-5 py-2.5 rounded-2xl neu-btn-gold text-black text-xs font-black uppercase tracking-wider cursor-pointer"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* IN-APP TOAST NOTIFICATION */}
      {toast && (
        <div className="fixed bottom-6 right-6 z-50 max-w-md animate-in slide-in-from-bottom-5 duration-200">
          <div className={`p-4 rounded-xl shadow-2xl border flex items-center gap-3 backdrop-blur-md ${
            toast.type === 'success'
              ? 'bg-[#121f17]/95 border-emerald-500/50 text-emerald-200'
              : toast.type === 'error'
              ? 'bg-[#2a1315]/95 border-red-500/50 text-red-200'
              : 'bg-[#151928]/95 border-[#D4AF37]/50 text-amber-200'
          }`}>
            <div className="shrink-0">
              {toast.type === 'success' && <Check className="w-5 h-5 text-emerald-400" />}
              {toast.type === 'error' && <AlertCircle className="w-5 h-5 text-red-400" />}
              {toast.type === 'info' && <Sparkles className="w-5 h-5 text-amber-400" />}
            </div>
            <p className="text-xs font-semibold flex-1 leading-snug">{toast.message}</p>
            <button
              onClick={() => setToast(null)}
              className="text-slate-400 hover:text-white shrink-0 p-1 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

    </div>
  );
};
