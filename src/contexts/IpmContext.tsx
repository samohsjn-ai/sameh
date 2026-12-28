import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../services/firebase';
import {
  DEFAULT_EVAL_CRITERIA,
  type CapaRecord,
  type ContractorEvaluation,
  type ContractorProfile,
  type ControlledDocument,
  type EvaluationConfig,
  type FactoryMap,
  type ModuleKey,
  type NotificationItem,
  type PavlyTeamMember,
  type PestIncident,
  type PestStation,
  type QualityEngineer,
  type StationType,
  type TrapScanRecord,
  type UserProfile,
  type VisitRecord,
} from '../types/ipm';

export interface ToastMessage {
  id: string;
  kind: 'success' | 'error' | 'info';
  text: string;
}

interface IpmContextValue {
  authReady: boolean;
  firebaseUser: User | null;
  userProfile: UserProfile | null;
  authError: string | null;
  loginWithGoogle: () => Promise<void>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;

  activeModule: ModuleKey;
  navigate: (mod: ModuleKey) => void;
  goBack: () => void;
  focusedStationId: string | null;
  setFocusedStationId: (id: string | null) => void;
  globalSearch: string;
  setGlobalSearch: (q: string) => void;

  maps: FactoryMap[];
  stationTypes: StationType[];
  stations: PestStation[];
  trapScans: TrapScanRecord[];
  incidents: PestIncident[];
  contractor: ContractorProfile | null;
  pavlyTeam: PavlyTeamMember[];
  qualityEngineers: QualityEngineer[];
  visits: VisitRecord[];
  documents: ControlledDocument[];
  capas: CapaRecord[];
  evaluations: ContractorEvaluation[];
  notifications: NotificationItem[];
  evalConfig: EvaluationConfig;
  dataLoading: boolean;

  toasts: ToastMessage[];
  notify: (kind: ToastMessage['kind'], text: string) => void;
  dismissToast: (id: string) => void;

  unreadNotificationsCount: number;
  hasAnyDemoData: boolean;
  isDatabaseEmpty: boolean;
}

const IpmContext = createContext<IpmContextValue | null>(null);

const BOOTSTRAPPED_ADMIN_EMAIL = 'samoh.sjn@gmail.com';

export function IpmProvider({ children }: { children: React.ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  const [history, setHistory] = useState<ModuleKey[]>(['dashboard']);
  const [focusedStationId, setFocusedStationId] = useState<string | null>(null);
  const [globalSearch, setGlobalSearch] = useState('');

  const [maps, setMaps] = useState<FactoryMap[]>([]);
  const [stationTypes, setStationTypes] = useState<StationType[]>([]);
  const [stations, setStations] = useState<PestStation[]>([]);
  const [trapScans, setTrapScans] = useState<TrapScanRecord[]>([]);
  const [incidents, setIncidents] = useState<PestIncident[]>([]);
  const [contractor, setContractor] = useState<ContractorProfile | null>(null);
  const [pavlyTeam, setPavlyTeam] = useState<PavlyTeamMember[]>([]);
  const [qualityEngineers, setQualityEngineers] = useState<QualityEngineer[]>([]);
  const [visits, setVisits] = useState<VisitRecord[]>([]);
  const [documents, setDocuments] = useState<ControlledDocument[]>([]);
  const [capas, setCapas] = useState<CapaRecord[]>([]);
  const [evaluations, setEvaluations] = useState<ContractorEvaluation[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [evalConfig, setEvalConfig] = useState<EvaluationConfig>({
    passThreshold: 80,
    criteria: DEFAULT_EVAL_CRITERIA,
  });
  const [dataLoading, setDataLoading] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const activeModule = history[history.length - 1] || 'dashboard';

  const notify = useCallback((kind: ToastMessage['kind'], text: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-4), { id, kind, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4800);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const navigate = useCallback((mod: ModuleKey) => {
    setHistory((prev) => (prev[prev.length - 1] === mod ? prev : [...prev.slice(-12), mod]));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const goBack = useCallback(() => {
    setHistory((prev) => (prev.length > 1 ? prev.slice(0, -1) : ['dashboard']));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const loadOrCreateProfile = useCallback(async (user: User): Promise<UserProfile | null> => {
    const ref = doc(db, 'users', user.uid);
    try {
      const snap = await getDoc(ref);
      if (snap.exists()) {
        return snap.data() as UserProfile;
      }
      const isOwner = user.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL;
      const profilePayload: UserProfile = {
        uid: user.uid,
        displayName: (user.displayName || user.email?.split('@')[0] || 'مستخدم').slice(0, 140),
        email: (user.email || '').slice(0, 190),
        role: isOwner ? 'super_admin' : 'auditor',
        department: isOwner ? 'إدارة الجودة وسلامة الغذاء' : 'عام',
        jobTitle: isOwner ? 'مدير النظام' : 'مراجع',
        phone: '',
        assignedZones: [],
        active: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(ref, profilePayload);
      return { ...profilePayload, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
    } catch (error) {
      console.error('Failed to load/create user profile:', error);
      return null;
    }
  }, []);

  const refreshProfile = useCallback(async () => {
    if (!auth.currentUser) return;
    const p = await loadOrCreateProfile(auth.currentUser);
    if (p) setUserProfile(p);
  }, [loadOrCreateProfile]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      setAuthError(null);
      if (user) {
        const profile = await loadOrCreateProfile(user);
        setUserProfile(profile);
      } else {
        setUserProfile(null);
        setMaps([]);
        setStationTypes([]);
        setStations([]);
        setTrapScans([]);
        setIncidents([]);
        setContractor(null);
        setPavlyTeam([]);
        setQualityEngineers([]);
        setVisits([]);
        setDocuments([]);
        setCapas([]);
        setEvaluations([]);
        setNotifications([]);
      }
      setAuthReady(true);
    });
    return unsub;
  }, [loadOrCreateProfile]);

  // Attach bounded live listeners once authenticated and profile loaded
  const activeUid = userProfile?.uid;
  useEffect(() => {
    if (!authReady || !activeUid) return;
    setDataLoading(true);
    const unsubs: (() => void)[] = [];
    let resolvedOnce = false;
    const markLoaded = () => {
      if (!resolvedOnce) {
        resolvedOnce = true;
        setDataLoading(false);
      }
    };

    const bindCollection = <T extends { id: string }>(
      colName: string,
      maxDocs: number,
      setter: React.Dispatch<React.SetStateAction<T[]>>,
      first = false
    ) => {
      const q = query(collection(db, colName), limit(maxDocs));
      const u = onSnapshot(
        q,
        (snap) => {
          setter(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<T, 'id'>) } as T)));
          if (first) markLoaded();
        },
        (err) => {
          console.warn(`Listener error on ${colName}:`, err);
          if (first) markLoaded();
          handleFirestoreError(err, OperationType.LIST, colName);
        }
      );
      unsubs.push(u);
    };

    try {
      bindCollection<FactoryMap>('maps', 40, setMaps, true);
      bindCollection<StationType>('stationTypes', 30, setStationTypes);
      bindCollection<PestStation>('stations', 400, setStations);
      bindCollection<TrapScanRecord>('trapScans', 200, setTrapScans);
      bindCollection<PestIncident>('incidents', 250, setIncidents);
      bindCollection<PavlyTeamMember>('pavlyTeam', 120, setPavlyTeam);
      bindCollection<QualityEngineer>('qualityEngineers', 60, setQualityEngineers);
      bindCollection<VisitRecord>('visits', 200, setVisits);
      bindCollection<ControlledDocument>('documents', 250, setDocuments);
      bindCollection<CapaRecord>('capas', 200, setCapas);
      bindCollection<ContractorEvaluation>('evaluations', 80, setEvaluations);
      bindCollection<NotificationItem>('notifications', 100, setNotifications);

      unsubs.push(
        onSnapshot(
          doc(db, 'contractor', 'profile'),
          (snap) => setContractor(snap.exists() ? ({ id: snap.id, ...(snap.data() as ContractorProfile) }) : null),
          (err) => console.warn('Contractor profile read warning:', err)
        )
      );

      unsubs.push(
        onSnapshot(
          doc(db, 'settings', 'evaluationWeights'),
          (snap) => {
            if (snap.exists()) {
              const d = snap.data() as Partial<EvaluationConfig>;
              setEvalConfig({
                passThreshold: typeof d.passThreshold === 'number' ? d.passThreshold : 80,
                criteria: Array.isArray(d.criteria) && d.criteria.length > 0 ? d.criteria : DEFAULT_EVAL_CRITERIA,
              });
            }
          },
          (err) => console.warn('Settings read warning:', err)
        )
      );
    } catch (err) {
      console.error('Failed binding listeners', err);
      markLoaded();
    }

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [authReady, activeUid]);

  const loginWithGoogle = useCallback(async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
      notify('success', 'تم تسجيل الدخول بنجاح');
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'تعذر تسجيل الدخول عبر Google';
      setAuthError(msg);
      notify('error', msg);
    }
  }, [notify]);

  const logout = useCallback(async () => {
    await signOut(auth);
    setHistory(['dashboard']);
  }, []);

  const unreadNotificationsCount = useMemo(() => {
    if (!activeUid) return 0;
    return notifications.filter((n) => !(n.readByUids || []).includes(activeUid)).length;
  }, [notifications, activeUid]);

  const hasAnyDemoData = useMemo(() => {
    return (
      maps.some((m) => m.isDemo) ||
      stations.some((s) => s.isDemo) ||
      incidents.some((i) => i.isDemo) ||
      Boolean(contractor?.isDemo)
    );
  }, [maps, stations, incidents, contractor]);

  const isDatabaseEmpty = useMemo(() => {
    return maps.length === 0 && stations.length === 0 && incidents.length === 0 && visits.length === 0;
  }, [maps.length, stations.length, incidents.length, visits.length]);

  const value: IpmContextValue = {
    authReady,
    firebaseUser,
    userProfile,
    authError,
    loginWithGoogle,
    logout,
    refreshProfile,
    activeModule,
    navigate,
    goBack,
    focusedStationId,
    setFocusedStationId,
    globalSearch,
    setGlobalSearch,
    maps,
    stationTypes,
    stations,
    trapScans,
    incidents,
    contractor,
    pavlyTeam,
    qualityEngineers,
    visits,
    documents,
    capas,
    evaluations,
    notifications,
    evalConfig,
    dataLoading,
    toasts,
    notify,
    dismissToast,
    unreadNotificationsCount,
    hasAnyDemoData,
    isDatabaseEmpty,
  };

  return <IpmContext.Provider value={value}>{children}</IpmContext.Provider>;
}

export function useIpm() {
  const ctx = useContext(IpmContext);
  if (!ctx) throw new Error('useIpm must be used inside IpmProvider');
  return ctx;
}
