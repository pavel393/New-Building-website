/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useState } from 'react';
import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { deleteUser, User } from 'firebase/auth';
import {
  auth,
  clampString,
  db,
  getCachedAccessToken,
  handleFirestoreError,
  initFirebaseAuth,
  normalizePinCode,
  OperationType,
  registerWithEmailPassword,
  sanitizeEmailKey,
  sendTenantPasswordReset,
  signInWithEmailPassword,
  signInWithGoogleWorkspace,
  signOutUser,
} from './lib/firebase';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  BUILDING_PHOTOS,
  DEFAULT_AMENITIES,
  DEFAULT_DOCUMENTS,
  DEFAULT_FLOORS,
  DEFAULT_HANDBOOK,
  DEFAULT_SITE_CONFIG,
  DEFAULT_SUITES,
} from './data/seedData';
import {
  AmenityItem,
  BuildingDocument,
  ConferenceBooking,
  Department,
  FloorItem,
  HandbookSection,
  PortalViewTab,
  PublicNavTab,
  RoleGrant,
  ScheduledReport,
  ServiceRequest,
  SiteConfig,
  SuiteItem,
  TenantInvite,
  TimeEntry,
  UserProfile,
  UserRole,
} from './types';
import { ErrorBoundary } from './components/ErrorBoundary';
import { PacificLogo } from './components/PacificLogo';
import { PublicViews } from './components/PublicViews';
import { PortalWorkspace } from './components/PortalWorkspace';
import { Menu, Moon, PhoneCall, Sun, X } from 'lucide-react';

function sortByFloorNumber<T extends { floorNumber: number }>(items: T[]): T[] {
  return [...items].sort((a, b) => a.floorNumber - b.floorNumber);
}

function parseInitialRegistrationParams(): {
  isRegisterRoute: boolean;
  pin: string;
  suite: string;
} {
  try {
    const params = new URLSearchParams(window.location.search);
    const page = params.get('page');
    const pin = normalizePinCode(params.get('pin') || '');
    const suite = clampString(params.get('suite') || '', 32);
    return {
      isRegisterRoute: page === 'tenant-register' || Boolean(pin),
      pin,
      suite,
    };
  } catch {
    return { isRegisterRoute: false, pin: '', suite: '' };
  }
}

function formatFriendlyAuthError(err: unknown, fallback: string): string {
  const code = (err as { code?: string } | null)?.code;
  if (code === 'auth/operation-not-allowed') {
    return 'Email/Password sign-in is not yet enabled in Firebase Authentication Console. Use "Google + Office PIN" below, or enable Email/Password under Firebase Console -> Authentication -> Sign-in method.';
  }
  if (code === 'auth/email-already-in-use') {
    return 'An account with that email already exists. Switch to Portal Sign In to log in or reset your password.';
  }
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
    return 'Incorrect email address or password. Please verify your credentials or click Forgot password.';
  }
  if (code === 'auth/weak-password') {
    return 'Choose a stronger password (at least 8 characters).';
  }
  return err instanceof Error ? err.message : fallback;
}

function PacificBuildingApp() {
  const initialRoute = React.useMemo(() => parseInitialRegistrationParams(), []);
  const [activeNav, setActiveNav] = useState<PublicNavTab>(
    initialRoute.isRegisterRoute ? 'portal' : 'overview'
  );
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [portalInitialTrack, setPortalInitialTrack] = useState<UserRole>('tenant');
  const [requestedPortalTab, setRequestedPortalTab] = useState<PortalViewTab | null>(null);
  const [portalAuthMode, setPortalAuthMode] = useState<'signin' | 'register'>(
    initialRoute.isRegisterRoute ? 'register' : 'signin'
  );
  const [initialInvitePin, setInitialInvitePin] = useState<string>(initialRoute.pin);
  const [initialInviteSuite, setInitialInviteSuite] = useState<string>(initialRoute.suite);

  // Night Shift Dark Mode
  const [isDarkMode, setIsDarkMode] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('pacific_night_shift') === 'true';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDarkMode);
    try {
      window.localStorage.setItem('pacific_night_shift', String(isDarkMode));
    } catch {
      // Ignore storage error
    }
  }, [isDarkMode]);

  const toggleDarkMode = useCallback(() => {
    setIsDarkMode((prev) => !prev);
  }, []);

  // Auth & Profile State
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [hasWorkspaceToken, setHasWorkspaceToken] = useState<boolean>(false);
  const [authReady, setAuthReady] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);

  // Public CMS Collections (Seed fallback if Firestore not yet populated)
  const [siteConfig, setSiteConfig] = useState<SiteConfig>(DEFAULT_SITE_CONFIG);
  const [floors, setFloors] = useState<FloorItem[]>(DEFAULT_FLOORS);
  const [suites, setSuites] = useState<SuiteItem[]>(DEFAULT_SUITES);
  const [amenities, setAmenities] = useState<AmenityItem[]>(DEFAULT_AMENITIES);

  // Portal Authenticated Collections
  const [staffUids, setStaffUids] = useState<string[]>([]);
  const [managerUids, setManagerUids] = useState<string[]>([]);
  const [handbook, setHandbook] = useState<HandbookSection[]>(DEFAULT_HANDBOOK);
  const [documents, setDocuments] = useState<BuildingDocument[]>(DEFAULT_DOCUMENTS);
  const [bookings, setBookings] = useState<ConferenceBooking[]>([]);
  const [requests, setRequests] = useState<ServiceRequest[]>([]);
  const [timeEntries, setTimeEntries] = useState<TimeEntry[]>([]);
  const [scheduledReports, setScheduledReports] = useState<ScheduledReport[]>([]);
  const [roleGrants, setRoleGrants] = useState<RoleGrant[]>([]);
  const [tenantInvites, setTenantInvites] = useState<TenantInvite[]>([]);
  const [usersList, setUsersList] = useState<UserProfile[]>([]);

  // Seed helper (callable by bootstrapped admin or CMS button)
  const seedAllToFirestore = useCallback(async (adminUid: string) => {
    const staffDirRef = doc(db, 'staffDirectory', 'active');
    const dirSnap = await getDoc(staffDirRef);
    const existingStaff = dirSnap.exists() ? (dirSnap.data().staffUids as string[]) : [];
    const existingMgrs = dirSnap.exists() ? (dirSnap.data().managerUids as string[]) : [];
    const nextStaff = Array.from(new Set([...existingStaff, adminUid])).slice(0, 50);
    const nextMgrs = Array.from(new Set([...existingMgrs, adminUid])).slice(0, 25);

    await setDoc(staffDirRef, {
      staffUids: nextStaff,
      managerUids: nextMgrs,
      updatedAt: serverTimestamp(),
    });

    await setDoc(doc(db, 'siteConfig', 'main'), {
      ...DEFAULT_SITE_CONFIG,
      updatedByUid: adminUid,
      updatedAt: serverTimestamp(),
    });

    for (const f of DEFAULT_FLOORS) {
      await setDoc(doc(db, 'floors', f.id), {
        floorNumber: f.floorNumber,
        code: f.code,
        name: f.name,
        totalSqft: f.totalSqft,
        ceilingHeight: f.ceilingHeight,
        description: f.description,
        highlights: f.highlights,
        blueprintDocId: f.blueprintDocId,
        updatedAt: serverTimestamp(),
      });
    }

    for (const s of DEFAULT_SUITES) {
      await setDoc(doc(db, 'suites', s.id), {
        floorId: s.floorId,
        floorNumber: s.floorNumber,
        suiteNumber: s.suiteNumber,
        sqft: s.sqft,
        status: s.status,
        rateText: s.rateText,
        leaseTerm: s.leaseTerm,
        exposure: s.exposure,
        description: s.description,
        features: s.features,
        updatedAt: serverTimestamp(),
      });
    }

    for (const a of DEFAULT_AMENITIES) {
      await setDoc(doc(db, 'amenities', a.id), {
        title: a.title,
        category: a.category,
        location: a.location,
        hours: a.hours,
        description: a.description,
        imageUrl: a.imageUrl,
        highlights: a.highlights,
        sortOrder: a.sortOrder,
        updatedAt: serverTimestamp(),
      });
    }

    for (const h of DEFAULT_HANDBOOK) {
      await setDoc(doc(db, 'handbookSections', h.id), {
        sectionNumber: h.sectionNumber,
        title: h.title,
        category: h.category,
        content: h.content,
        portalVisibility: h.portalVisibility,
        sortOrder: h.sortOrder,
        updatedAt: serverTimestamp(),
      });
    }

    for (const d of DEFAULT_DOCUMENTS) {
      await setDoc(doc(db, 'buildingDocuments', d.id), {
        title: d.title,
        docType: d.docType,
        floorTag: d.floorTag,
        googleFileId: d.googleFileId,
        externalUrl: d.externalUrl,
        summary: d.summary,
        visibility: d.visibility,
        staffUids: nextStaff,
        updatedByUid: adminUid,
        updatedAt: serverTimestamp(),
      });
    }
  }, []);

  // Resolve or provision user profile on sign-in
  const resolveUserProfile = useCallback(
    async (user: User) => {
      const isPasswordProvider = user.providerData.some(
        (p) => p.providerId === 'password'
      );

      if (!user.email || (!user.emailVerified && !isPasswordProvider)) {
        setProfile(null);
        setAuthError('A verified Google email address or registered tenant account is required to access building portals.');
        return;
      }

      const emailLower = user.email.toLowerCase();
      const isBootAdmin =
        Boolean(user.emailVerified) &&
        emailLower === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();
      const userRef = doc(db, 'users', user.uid);
      const userSnap = await getDoc(userRef);

      let grantRole: UserRole | null = null;
      let grantDept: Department | null = null;
      let grantSuite: string | null = null;
      if (user.emailVerified) {
        try {
          const grantSnap = await getDoc(
            doc(db, 'roleGrants', sanitizeEmailKey(emailLower))
          );
          if (grantSnap.exists()) {
            const g = grantSnap.data();
            if (String(g.email).toLowerCase() === emailLower) {
              grantRole = g.role as UserRole;
              grantDept = g.department as Department;
              grantSuite = String(g.suiteNumber || '');
            }
          }
        } catch {
          // Ignore if user lacks grant read or none exists
        }
      }

      let currentManagerUids: string[] = [];
      try {
        const dirSnap = await getDoc(doc(db, 'staffDirectory', 'active'));
        if (dirSnap.exists()) {
          currentManagerUids = (dirSnap.data().managerUids as string[]) || [];
        }
      } catch {
        // Ignore
      }

      if (!userSnap.exists()) {
        if (!user.emailVerified) {
          setProfile(null);
          setAuthError('Your account does not have an active suite registration yet. Please register with your Office PIN.');
          return;
        }

        const assignedRole: UserRole = isBootAdmin
          ? 'admin'
          : grantRole ?? 'tenant';
        const assignedDept: Department = isBootAdmin
          ? 'Management'
          : grantDept ?? 'Tenant';
        const assignedSuite = isBootAdmin
          ? 'Suite PH8'
          : grantSuite || (assignedRole === 'tenant' ? 'Suite 300' : 'Building Staff');
        const mgrs = isBootAdmin
          ? Array.from(new Set([...currentManagerUids, user.uid])).slice(0, 25)
          : currentManagerUids.slice(0, 25);

        await setDoc(userRef, {
          uid: user.uid,
          email: clampString(user.email, 160),
          displayName: clampString(user.displayName || user.email.split('@')[0], 120),
          role: assignedRole,
          department: assignedDept,
          suiteNumber: clampString(assignedSuite, 32),
          phone: '',
          managerUids: mgrs,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        setProfile({
          uid: user.uid,
          email: user.email,
          displayName: user.displayName || user.email.split('@')[0],
          role: assignedRole,
          department: assignedDept,
          suiteNumber: assignedSuite,
          phone: '',
          managerUids: mgrs,
        });
      } else {
        const existing = userSnap.data() as UserProfile;
        if (
          user.emailVerified &&
          grantRole &&
          grantDept &&
          (existing.role !== grantRole || existing.department !== grantDept)
        ) {
          await updateDoc(userRef, {
            role: grantRole,
            department: grantDept,
            suiteNumber: clampString(grantSuite || existing.suiteNumber, 32),
            updatedAt: serverTimestamp(),
          });
          setProfile({
            ...existing,
            role: grantRole,
            department: grantDept,
            suiteNumber: grantSuite || existing.suiteNumber,
          });
        } else {
          setProfile(existing);
        }
      }

      // If bootstrapped admin signs in and siteConfig/main does not exist yet, auto-seed once
      if (isBootAdmin) {
        try {
          const cfgSnap = await getDoc(doc(db, 'siteConfig', 'main'));
          if (!cfgSnap.exists()) {
            await seedAllToFirestore(user.uid);
          }
        } catch (err) {
          console.error('Initial cloud seed error:', err);
        }
      }
    },
    [seedAllToFirestore]
  );

  // Firebase Auth listener
  useEffect(() => {
    const unsub = initFirebaseAuth(async (user, token) => {
      setFirebaseUser(user);
      setHasWorkspaceToken(Boolean(token ?? getCachedAccessToken()));
      if (user) {
        try {
          await resolveUserProfile(user);
        } catch (err) {
          console.error('Profile resolution error:', err);
        }
      } else {
        setProfile(null);
      }
      setAuthReady(true);
    });
    return () => unsub();
  }, [resolveUserProfile]);

  const handleSignIn = useCallback(async () => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      const { user, accessToken } = await signInWithGoogleWorkspace();
      setFirebaseUser(user);
      setHasWorkspaceToken(Boolean(accessToken));
      await resolveUserProfile(user);
      setActiveNav('portal');
    } catch (err) {
      setAuthError(
        formatFriendlyAuthError(err, 'Google Sign-In could not be completed.')
      );
    } finally {
      setAuthLoading(false);
    }
  }, [resolveUserProfile]);

  const handleEmailSignIn = useCallback(
    async (email: string, password: string) => {
      setAuthLoading(true);
      setAuthError(null);
      try {
        const user = await signInWithEmailPassword(email, password);
        setFirebaseUser(user);
        setHasWorkspaceToken(false);
        await resolveUserProfile(user);
        setActiveNav('portal');
      } catch (err) {
        setAuthError(
          formatFriendlyAuthError(err, 'Email sign-in could not be completed.')
        );
      } finally {
        setAuthLoading(false);
      }
    },
    [resolveUserProfile]
  );

  const handleRegisterWithPin = useCallback(
    async (params: {
      pin: string;
      suiteNumber: string;
      fullName: string;
      email: string;
      password: string;
      useGoogleInstead?: boolean;
    }) => {
      const cleanPin = normalizePinCode(params.pin);
      if (cleanPin.length < 4) {
        setAuthError('Enter a valid Office Registration PIN from building management.');
        return;
      }

      setAuthLoading(true);
      setAuthError(null);
      let createdPasswordUser: User | null = null;

      try {
        let user: User;
        let accessToken: string | null = null;

        if (params.useGoogleInstead) {
          const res = await signInWithGoogleWorkspace();
          user = res.user;
          accessToken = res.accessToken;
        } else {
          user = await registerWithEmailPassword(
            params.email,
            params.password,
            params.fullName
          );
          createdPasswordUser = user;
        }

        const inviteSnap = await getDoc(doc(db, 'tenantInvites', cleanPin));
        if (!inviteSnap.exists()) {
          if (createdPasswordUser) {
            await deleteUser(createdPasswordUser).catch(() => {});
          }
          setAuthError('That Office Registration PIN was not found. Double-check the PIN emailed by management.');
          return;
        }

        const invite = inviteSnap.data() as Omit<TenantInvite, 'id'>;
        const userEmailLower = (user.email || params.email || '').toLowerCase();

        if (!invite.active || invite.usesCount >= invite.maxUses) {
          if (createdPasswordUser) {
            await deleteUser(createdPasswordUser).catch(() => {});
          }
          setAuthError('This Office Registration PIN has already been used or paused by management.');
          return;
        }

        if (invite.boundEmail && invite.boundEmail.toLowerCase() !== userEmailLower) {
          if (createdPasswordUser) {
            await deleteUser(createdPasswordUser).catch(() => {});
          }
          setAuthError(`This Office PIN is restricted to ${invite.boundEmail}.`);
          return;
        }

        const userRef = doc(db, 'users', user.uid);
        const existingSnap = await getDoc(userRef);
        const targetSuite = clampString(
          params.suiteNumber || invite.suiteNumber || 'Suite 300',
          32
        );
        const targetName = clampString(
          params.fullName || user.displayName || invite.companyName || userEmailLower.split('@')[0],
          120
        );
        const mgrs = Array.isArray(invite.managerUids)
          ? invite.managerUids.slice(0, 25)
          : [];

        let shouldRedeemPin = true;

        if (!existingSnap.exists()) {
          // IMPORTANT: Create user profile BEFORE decrementing/deactivating single-use invite
          await setDoc(userRef, {
            uid: user.uid,
            email: clampString(user.email || params.email, 160),
            displayName: targetName,
            role: 'tenant',
            department: 'Tenant',
            suiteNumber: targetSuite,
            phone: '',
            managerUids: mgrs,
            invitePin: cleanPin,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });

          setProfile({
            uid: user.uid,
            email: user.email || params.email,
            displayName: targetName,
            role: 'tenant',
            department: 'Tenant',
            suiteNumber: targetSuite,
            phone: '',
            managerUids: mgrs,
            invitePin: cleanPin,
          });
        } else {
          const existing = existingSnap.data() as UserProfile;
          shouldRedeemPin = existing.invitePin !== cleanPin;
          if (existing.suiteNumber !== targetSuite) {
            await updateDoc(userRef, {
              displayName: targetName,
              suiteNumber: targetSuite,
              phone: existing.phone || '',
              updatedAt: serverTimestamp(),
            });
          }
          setProfile({
            ...existing,
            suiteNumber: targetSuite,
          });
        }

        if (shouldRedeemPin) {
          const nextUses = (invite.usesCount || 0) + 1;
          await updateDoc(doc(db, 'tenantInvites', cleanPin), {
            usesCount: nextUses,
            active: nextUses < invite.maxUses,
            lastUsedByUid: user.uid,
            updatedAt: serverTimestamp(),
          });
        }

        setFirebaseUser(user);
        setHasWorkspaceToken(Boolean(accessToken));
        setPortalAuthMode('signin');
        setInitialInvitePin('');
        setInitialInviteSuite('');
        setActiveNav('portal');
        try {
          if (window.location.search) {
            window.history.replaceState({}, '', window.location.pathname);
          }
        } catch {
          // Ignore history errors
        }
      } catch (err) {
        if (createdPasswordUser) {
          await deleteUser(createdPasswordUser).catch(() => {});
        }
        setAuthError(
          formatFriendlyAuthError(err, 'Unable to complete tenant registration.')
        );
      } finally {
        setAuthLoading(false);
      }
    },
    []
  );

  const handleResetPassword = useCallback(async (email: string) => {
    await sendTenantPasswordReset(email);
  }, []);

  const handleReconnectGoogle = useCallback(async () => {
    setAuthLoading(true);
    try {
      const { user, accessToken } = await signInWithGoogleWorkspace();
      setFirebaseUser(user);
      setHasWorkspaceToken(Boolean(accessToken));
    } finally {
      setAuthLoading(false);
    }
  }, []);

  const handleSignOut = useCallback(async () => {
    await signOutUser();
    setProfile(null);
    setHasWorkspaceToken(false);
    setBookings([]);
    setRequests([]);
    setTimeEntries([]);
    setScheduledReports([]);
    setRoleGrants([]);
    setTenantInvites([]);
    setUsersList([]);
  }, []);

  // =========================================================================
  // PUBLIC FIRESTORE SUBSCRIPTIONS
  // =========================================================================
  useEffect(() => {
    const unsubCfg = onSnapshot(
      doc(db, 'siteConfig', 'main'),
      (snap) => {
        if (snap.exists()) {
          setSiteConfig(snap.data() as SiteConfig);
        }
      },
      (err) => {
        console.error('siteConfig listener error:', err);
      }
    );

    const unsubFloors = onSnapshot(
      query(collection(db, 'floors'), where('floorNumber', '>=', 0)),
      (snap) => {
        if (!snap.empty) {
          const items = snap.docs.map((d) => ({
            ...(d.data() as Omit<FloorItem, 'id'>),
            id: d.id,
          }));
          setFloors(sortByFloorNumber(items));
        }
      },
      (err) => {
        console.error('floors listener error:', err);
      }
    );

    const unsubSuites = onSnapshot(
      query(collection(db, 'suites'), where('floorNumber', '>=', 0)),
      (snap) => {
        if (!snap.empty) {
          const items = snap.docs.map((d) => ({
            ...(d.data() as Omit<SuiteItem, 'id'>),
            id: d.id,
          }));
          setSuites(sortByFloorNumber(items));
        }
      },
      (err) => {
        console.error('suites listener error:', err);
      }
    );

    const unsubAmenities = onSnapshot(
      query(collection(db, 'amenities'), where('sortOrder', '>=', 0)),
      (snap) => {
        if (!snap.empty) {
          const items = snap.docs
            .map((d) => ({
              ...(d.data() as Omit<AmenityItem, 'id'>),
              id: d.id,
            }))
            .sort((a, b) => a.sortOrder - b.sortOrder);
          setAmenities(items);
        }
      },
      (err) => {
        console.error('amenities listener error:', err);
      }
    );

    return () => {
      unsubCfg();
      unsubFloors();
      unsubSuites();
      unsubAmenities();
    };
  }, []);

  // =========================================================================
  // AUTHENTICATED FIRESTORE SUBSCRIPTIONS (strictly gated & rule-aligned)
  // =========================================================================
  useEffect(() => {
    const isPasswordTenant = Boolean(
      firebaseUser?.providerData.some((p) => p.providerId === 'password') &&
        profile?.role === 'tenant'
    );
    if (!authReady || (!firebaseUser?.emailVerified && !isPasswordTenant) || !profile) {
      return;
    }

    const uid = profile.uid;
    const isBootAdmin =
      Boolean(firebaseUser?.emailVerified) &&
      (firebaseUser?.email || '').toLowerCase() ===
        BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();
    const isStaff =
      profile.role === 'employee' ||
      profile.role === 'management' ||
      profile.role === 'admin';
    const isMgr = profile.role === 'management' || profile.role === 'admin';

    const unsubs: (() => void)[] = [];

    // 1. Staff Directory
    unsubs.push(
      onSnapshot(
        doc(db, 'staffDirectory', 'active'),
        (snap) => {
          if (snap.exists()) {
            const d = snap.data();
            setStaffUids(Array.isArray(d.staffUids) ? d.staffUids : []);
            setManagerUids(Array.isArray(d.managerUids) ? d.managerUids : []);
          }
        },
        (err) => console.error('staffDirectory error:', err)
      )
    );

    // 2. Handbook Sections
    unsubs.push(
      onSnapshot(
        query(
          collection(db, 'handbookSections'),
          where('portalVisibility', 'in', ['tenant', 'all'])
        ),
        (snap) => {
          if (!snap.empty) {
            const list = snap.docs
              .map((d) => ({
                ...(d.data() as Omit<HandbookSection, 'id'>),
                id: d.id,
              }))
              .sort((a, b) => a.sortOrder - b.sortOrder);
            setHandbook(list);
          }
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'handbookSections')
      )
    );

    // 3. Conference Bookings
    const bookingsQuery = isBootAdmin
      ? collection(db, 'conferenceBookings')
      : query(
          collection(db, 'conferenceBookings'),
          where('status', '==', 'confirmed')
        );
    unsubs.push(
      onSnapshot(
        bookingsQuery,
        (snap) => {
          setBookings(
            snap.docs.map((d) => ({
              ...(d.data() as Omit<ConferenceBooking, 'id'>),
              id: d.id,
            }))
          );
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'conferenceBookings')
      )
    );

    // 4. Service Requests (merged own + staff queue so list rules always pass)
    const requestMap = new Map<string, ServiceRequest>();
    const syncRequestMap = () => setRequests(Array.from(requestMap.values()));

    if (isBootAdmin) {
      unsubs.push(
        onSnapshot(
          collection(db, 'serviceRequests'),
          (snap) => {
            requestMap.clear();
            snap.docs.forEach((d) =>
              requestMap.set(d.id, {
                ...(d.data() as Omit<ServiceRequest, 'id'>),
                id: d.id,
              })
            );
            syncRequestMap();
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'serviceRequests')
        )
      );
    } else {
      unsubs.push(
        onSnapshot(
          query(
            collection(db, 'serviceRequests'),
            where('submittedByUid', '==', uid)
          ),
          (snap) => {
            snap.docs.forEach((d) =>
              requestMap.set(d.id, {
                ...(d.data() as Omit<ServiceRequest, 'id'>),
                id: d.id,
              })
            );
            syncRequestMap();
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'serviceRequests')
        )
      );

      if (isStaff) {
        unsubs.push(
          onSnapshot(
            query(
              collection(db, 'serviceRequests'),
              where('staffUids', 'array-contains', uid)
            ),
            (snap) => {
              snap.docs.forEach((d) =>
                requestMap.set(d.id, {
                  ...(d.data() as Omit<ServiceRequest, 'id'>),
                  id: d.id,
                })
              );
              syncRequestMap();
            },
            (err) => handleFirestoreError(err, OperationType.LIST, 'serviceRequests')
          )
        );
      }
    }

    // 5. Time Entries
    if (isStaff) {
      const entryMap = new Map<string, TimeEntry>();
      const syncEntries = () => setTimeEntries(Array.from(entryMap.values()));

      if (isBootAdmin) {
        unsubs.push(
          onSnapshot(
            collection(db, 'timeEntries'),
            (snap) => {
              entryMap.clear();
              snap.docs.forEach((d) =>
                entryMap.set(d.id, {
                  ...(d.data() as Omit<TimeEntry, 'id'>),
                  id: d.id,
                })
              );
              syncEntries();
            },
            (err) => handleFirestoreError(err, OperationType.LIST, 'timeEntries')
          )
        );
      } else {
        unsubs.push(
          onSnapshot(
            query(collection(db, 'timeEntries'), where('employeeUid', '==', uid)),
            (snap) => {
              snap.docs.forEach((d) =>
                entryMap.set(d.id, {
                  ...(d.data() as Omit<TimeEntry, 'id'>),
                  id: d.id,
                })
              );
              syncEntries();
            },
            (err) => handleFirestoreError(err, OperationType.LIST, 'timeEntries')
          )
        );
        if (isMgr) {
          unsubs.push(
            onSnapshot(
              query(
                collection(db, 'timeEntries'),
                where('managerUids', 'array-contains', uid)
              ),
              (snap) => {
                snap.docs.forEach((d) =>
                  entryMap.set(d.id, {
                    ...(d.data() as Omit<TimeEntry, 'id'>),
                    id: d.id,
                  })
                );
                syncEntries();
              },
              (err) => handleFirestoreError(err, OperationType.LIST, 'timeEntries')
            )
          );
        }
      }
    }

    // 6. Scheduled Reports (Management/Admin)
    if (isMgr) {
      const schedQuery = isBootAdmin
        ? collection(db, 'scheduledReports')
        : query(
            collection(db, 'scheduledReports'),
            where('managerUids', 'array-contains', uid)
          );
      unsubs.push(
        onSnapshot(
          schedQuery,
          (snap) => {
            setScheduledReports(
              snap.docs.map((d) => ({
                ...(d.data() as Omit<ScheduledReport, 'id'>),
                id: d.id,
              }))
            );
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'scheduledReports')
        )
      );

      // Role grants
      if (isBootAdmin) {
        unsubs.push(
          onSnapshot(
            collection(db, 'roleGrants'),
            (snap) => {
              setRoleGrants(
                snap.docs.map((d) => ({
                  ...(d.data() as Omit<RoleGrant, 'id'>),
                  id: d.id,
                }))
              );
            },
            (err) => handleFirestoreError(err, OperationType.LIST, 'roleGrants')
          )
        );
        unsubs.push(
          onSnapshot(
            collection(db, 'users'),
            (snap) => {
              setUsersList(
                snap.docs.map((d) => ({
                  ...(d.data() as UserProfile),
                  uid: d.id,
                }))
              );
            },
            (err) => handleFirestoreError(err, OperationType.LIST, 'users')
          )
        );
      } else {
        unsubs.push(
          onSnapshot(
            query(collection(db, 'roleGrants'), where('grantedByUid', '==', uid)),
            (snap) => {
              setRoleGrants(
                snap.docs.map((d) => ({
                  ...(d.data() as Omit<RoleGrant, 'id'>),
                  id: d.id,
                }))
              );
            },
            (err) => handleFirestoreError(err, OperationType.LIST, 'roleGrants')
          )
        );
        unsubs.push(
          onSnapshot(
            query(
              collection(db, 'users'),
              where('managerUids', 'array-contains', uid)
            ),
            (snap) => {
              setUsersList(
                snap.docs.map((d) => ({
                  ...(d.data() as UserProfile),
                  uid: d.id,
                }))
              );
            },
            (err) => handleFirestoreError(err, OperationType.LIST, 'users')
          )
        );
      }

      // Tenant Invite PINs
      const invitesQuery = isBootAdmin
        ? collection(db, 'tenantInvites')
        : query(
            collection(db, 'tenantInvites'),
            where('managerUids', 'array-contains', uid)
          );
      unsubs.push(
        onSnapshot(
          invitesQuery,
          (snap) => {
            setTenantInvites(
              snap.docs.map((d) => ({
                ...(d.data() as Omit<TenantInvite, 'id'>),
                id: d.id,
              }))
            );
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'tenantInvites')
        )
      );
    }

    // 7. Building Documents
    if (isBootAdmin) {
      unsubs.push(
        onSnapshot(
          collection(db, 'buildingDocuments'),
          (snap) => {
            if (!snap.empty) {
              setDocuments(
                snap.docs.map((d) => ({
                  ...(d.data() as Omit<BuildingDocument, 'id'>),
                  id: d.id,
                }))
              );
            }
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'buildingDocuments')
        )
      );
    } else if (isStaff) {
      const docMap = new Map<string, BuildingDocument>();
      unsubs.push(
        onSnapshot(
          query(
            collection(db, 'buildingDocuments'),
            where('staffUids', 'array-contains', uid)
          ),
          (snap) => {
            snap.docs.forEach((d) =>
              docMap.set(d.id, {
                ...(d.data() as Omit<BuildingDocument, 'id'>),
                id: d.id,
              })
            );
            if (docMap.size > 0) setDocuments(Array.from(docMap.values()));
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'buildingDocuments')
        )
      );
    }

    return () => {
      unsubs.forEach((fn) => fn());
    };
  }, [authReady, firebaseUser, profile]);

  const handleNavigate = (tab: PublicNavTab) => {
    setActiveNav(tab);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenPortalTab = (portalTab: string) => {
    if (portalTab === 'register') {
      setPortalInitialTrack('tenant');
      setPortalAuthMode('register');
      setRequestedPortalTab(null);
      setActiveNav('portal');
      setMobileMenuOpen(false);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    setPortalAuthMode('signin');
    if (portalTab.startsWith('employee')) setPortalInitialTrack('employee');
    else if (portalTab.startsWith('management')) setPortalInitialTrack('management');
    else if (portalTab.startsWith('admin')) setPortalInitialTrack('admin');
    else setPortalInitialTrack('tenant');
    setRequestedPortalTab(portalTab as PortalViewTab);
    setActiveNav('portal');
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen flex flex-col bg-white text-slate-900 dark:bg-[#090B10] dark:text-slate-100 transition-colors">
      {/* STRICT 3-ZONE MODERN TOP BAR */}
      <header className="sticky top-0 z-40 h-16 bg-white/85 dark:bg-[#090B10]/85 backdrop-blur-xl border-b border-slate-200/80 dark:border-white/[0.08]">
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-8">
          {/* Zone 1: Official Brand Logo (Black in Daylight / White in Night Shift) */}
          <button
            type="button"
            onClick={() => handleNavigate('overview')}
            aria-label={siteConfig.buildingName}
            className="flex items-center shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded"
          >
            <PacificLogo alt={siteConfig.buildingName} size="header" />
          </button>

          {/* Zone 2: Single-line Nav Links */}
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-8 text-sm font-medium"
          >
            {(
              [
                ['overview', 'Overview'],
                ['floors', 'By Floor'],
                ['amenities', 'Amenities'],
                ['contact', 'Contact'],
                ['portal', 'Portals'],
              ] as [PublicNavTab, string][]
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => handleNavigate(id)}
                className={`relative py-1 whitespace-nowrap shrink-0 transition-colors ${
                  activeNav === id
                    ? 'text-slate-950 dark:text-white after:absolute after:left-0 after:right-0 after:-bottom-[21px] after:h-[2px] after:bg-blue-600 dark:after:bg-blue-400'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-950 dark:hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </nav>

          {/* Zone 3: 1 Primary Action + Mobile Menu Trigger */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => handleNavigate('portal')}
              className="px-4 py-2 rounded-lg bg-slate-950 text-white dark:bg-white dark:text-slate-950 text-xs font-semibold hover:bg-slate-800 dark:hover:bg-slate-200 transition-colors whitespace-nowrap shrink-0"
            >
              {profile ? 'Open Portal' : 'Sign In'}
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Toggle menu"
              className="md:hidden p-2 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200"
            >
              {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="md:hidden bg-white dark:bg-[#090B10] border-b border-slate-200 dark:border-white/[0.08] px-4 py-3 space-y-1">
            {(
              [
                ['overview', 'Overview'],
                ['floors', 'By Floor'],
                ['amenities', 'Amenities'],
                ['contact', 'Contact'],
                ['portal', 'Portals'],
              ] as [PublicNavTab, string][]
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => handleNavigate(id)}
                className={`block w-full text-left px-3.5 py-2.5 rounded-lg text-sm font-medium ${
                  activeNav === id
                    ? 'bg-slate-950 text-white dark:bg-white dark:text-slate-950'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </header>

      {/* MAIN CONTENT */}
      <main className="flex-1">
        {activeNav !== 'portal' ? (
          <PublicViews
            activeTab={activeNav}
            siteConfig={siteConfig}
            floors={floors}
            suites={suites}
            amenities={amenities}
            isDarkMode={isDarkMode}
            onToggleDarkMode={toggleDarkMode}
            onNavigate={handleNavigate}
            onOpenPortalTab={handleOpenPortalTab}
          />
        ) : (
          <PortalWorkspace
            profile={profile}
            authLoading={authLoading}
            authError={authError}
            hasWorkspaceToken={hasWorkspaceToken}
            onSignIn={() => handleSignIn()}
            onEmailSignIn={handleEmailSignIn}
            onRegisterWithPin={handleRegisterWithPin}
            onResetPassword={handleResetPassword}
            onReconnectGoogle={handleReconnectGoogle}
            onSignOut={handleSignOut}
            siteConfig={siteConfig}
            floors={floors}
            suites={suites}
            amenities={amenities}
            handbook={handbook}
            documents={documents}
            bookings={bookings}
            requests={requests}
            timeEntries={timeEntries}
            scheduledReports={scheduledReports}
            roleGrants={roleGrants}
            tenantInvites={tenantInvites}
            usersList={usersList}
            staffUids={staffUids}
            managerUids={managerUids}
            darkMode={isDarkMode}
            onToggleDarkMode={toggleDarkMode}
            onSeedAll={async () => {
              if (auth.currentUser?.uid) {
                await seedAllToFirestore(auth.currentUser.uid);
              }
            }}
            initialTrack={portalInitialTrack}
            requestedTab={requestedPortalTab}
            initialAuthMode={portalAuthMode}
            initialInvitePin={initialInvitePin}
            initialInviteSuite={initialInviteSuite}
          />
        )}
      </main>

      {/* QUIET ARCHITECTURAL FOOTER */}
      <footer className="border-t border-slate-200/80 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#0D1017] mt-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 grid grid-cols-1 md:grid-cols-4 gap-8 text-xs">
          <div className="space-y-3 md:col-span-2">
            <PacificLogo alt={siteConfig.buildingName} size="footer" />
            <p className="text-slate-600 dark:text-slate-400">{siteConfig.address}</p>
            <p className="text-slate-500 dark:text-slate-400">
              Building Hours: {siteConfig.buildingHours} · Office: {siteConfig.officeHours}
            </p>
          </div>

          <div className="space-y-2.5">
            <p className="font-semibold text-slate-900 dark:text-slate-100">
              Leasing & Dispatch
            </p>
            <p className="text-slate-600 dark:text-slate-300 font-mono-tabular">
              Leasing: {siteConfig.leasingPhone}
            </p>
            <p>
              <a
                href={`tel:+1${siteConfig.emergencyPhone.replace(/[^0-9]/g, '')}`}
                className="inline-flex items-center gap-1.5 text-red-600 dark:text-red-400 font-semibold font-mono-tabular hover:underline"
              >
                <PhoneCall className="w-3.5 h-3.5" />
                24/7 Emergency: {siteConfig.emergencyPhone}
              </a>
            </p>
            <p className="text-slate-500 dark:text-slate-400">{siteConfig.serviceEmail}</p>
          </div>

          <div className="space-y-3 flex flex-col items-start md:items-end justify-between">
            <button
              type="button"
              onClick={toggleDarkMode}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131823] text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-700 transition-colors"
            >
              {isDarkMode ? (
                <>
                  <Sun className="w-3.5 h-3.5 text-blue-400" />
                  Switch to Daylight Mode
                </>
              ) : (
                <>
                  <Moon className="w-3.5 h-3.5 text-blue-600" />
                  Night Shift Dark Mode
                </>
              )}
            </button>
            <a
              href={BUILDING_PHOTOS.historicArchivePdf}
              target="_blank"
              rel="noopener noreferrer"
              className="text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors"
            >
              1926 Historic Architectural Record (PDF)
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <PacificBuildingApp />
    </ErrorBoundary>
  );
}
