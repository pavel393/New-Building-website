import React, { useEffect, useMemo, useState } from 'react';
import { PacificLogo } from './PacificLogo';
import { normalizePinCode } from '../lib/firebase';
import {
  AmenityItem,
  BuildingDocument,
  ConferenceBooking,
  FloorItem,
  HandbookSection,
  PortalViewTab,
  RoleGrant,
  ScheduledReport,
  ServiceRequest,
  SiteConfig,
  SuiteItem,
  TenantInvite,
  TimeEntry,
  UserProfile,
  UserRole,
} from '../types';
import { TenantPortal } from './TenantPortal';
import { StaffPortal } from './StaffPortal';
import { ManagementAdminPortal } from './ManagementAdminPortal';
import {
  BarChart3,
  BookOpen,
  Building2,
  Calendar,
  Clock,
  FileText,
  KeyRound,
  Lock,
  LogOut,
  Mail,
  Moon,
  PhoneCall,
  RefreshCw,
  Settings,
  ShieldCheck,
  Sun,
  UserPlus,
  Users,
  Wrench,
} from 'lucide-react';

interface PortalWorkspaceProps {
  profile: UserProfile | null;
  authLoading: boolean;
  authError: string | null;
  hasWorkspaceToken: boolean;
  onSignIn: (preferredPortal?: UserRole) => Promise<void>;
  onEmailSignIn: (email: string, password: string) => Promise<void>;
  onRegisterWithPin: (params: {
    pin: string;
    suiteNumber: string;
    fullName: string;
    email: string;
    password: string;
    useGoogleInstead?: boolean;
  }) => Promise<void>;
  onResetPassword: (email: string) => Promise<void>;
  onReconnectGoogle: () => Promise<void>;
  onSignOut: () => Promise<void>;
  siteConfig: SiteConfig;
  floors: FloorItem[];
  suites: SuiteItem[];
  amenities: AmenityItem[];
  handbook: HandbookSection[];
  documents: BuildingDocument[];
  bookings: ConferenceBooking[];
  requests: ServiceRequest[];
  timeEntries: TimeEntry[];
  scheduledReports: ScheduledReport[];
  roleGrants: RoleGrant[];
  tenantInvites: TenantInvite[];
  usersList: UserProfile[];
  staffUids: string[];
  managerUids: string[];
  darkMode: boolean;
  onToggleDarkMode: () => void;
  onSeedAll: () => Promise<void>;
  initialTrack?: UserRole;
  requestedTab?: PortalViewTab | null;
  initialAuthMode?: 'signin' | 'register';
  initialInvitePin?: string;
  initialInviteSuite?: string;
}

const PORTAL_TRACK_INFO: Record<
  UserRole,
  {
    title: string;
    subtitle: string;
    features: string[];
    icon: React.ComponentType<{ className?: string }>;
  }
> = {
  tenant: {
    title: 'Tenant Portal',
    subtitle: 'Suite occupants & office managers',
    features: [
      'Tenant Handbook & Building Rules',
      'Pacific Boardroom Google Calendar Booking',
      'Service Requests & 24/7 Emergency Dispatch',
    ],
    icon: Building2,
  },
  employee: {
    title: 'Employee Portal',
    subtitle: 'Engineering, Security, Janitorial & Concierge',
    features: [
      'Multi-Department Shift Time Clock',
      'Service Queue & service@ Email Sync',
      'Google Docs Blueprints & Night Shift Mode',
    ],
    icon: Wrench,
  },
  management: {
    title: 'Management Portal',
    subtitle: 'Property & operations managers',
    features: [
      'Time Clock Reports & Scheduled Gmail Dispatch',
      'Staff / Tenant Role Grants & Access',
      'Floor Listings, Suites & Handbook Updates',
    ],
    icon: Users,
  },
  admin: {
    title: 'Admin Portal',
    subtitle: 'Full website & building administration',
    features: [
      'Live Website CMS (Copy, Hours, Contacts)',
      'Full Floor, Suite, Amenity & Doc Control',
      'All Management, Employee & Tenant Tools',
    ],
    icon: ShieldCheck,
  },
};

export const PortalWorkspace: React.FC<PortalWorkspaceProps> = ({
  profile,
  authLoading,
  authError,
  hasWorkspaceToken,
  onSignIn,
  onEmailSignIn,
  onRegisterWithPin,
  onResetPassword,
  onReconnectGoogle,
  onSignOut,
  siteConfig,
  floors,
  suites,
  amenities,
  handbook,
  documents,
  bookings,
  requests,
  timeEntries,
  scheduledReports,
  roleGrants,
  tenantInvites,
  usersList,
  staffUids,
  managerUids,
  darkMode,
  onToggleDarkMode,
  onSeedAll,
  initialTrack = 'tenant',
  requestedTab = null,
  initialAuthMode = 'signin',
  initialInvitePin = '',
  initialInviteSuite = '',
}) => {
  const [selectedLoginTrack, setSelectedLoginTrack] = useState<UserRole>(initialTrack);
  const [authMode, setAuthMode] = useState<'signin' | 'register'>(initialAuthMode);

  // Email/Password Sign-in State
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [localAuthNotice, setLocalAuthNotice] = useState<string | null>(null);
  const [localAuthErr, setLocalAuthErr] = useState<string | null>(null);

  // New Tenant Registration with Office PIN State
  const [regPin, setRegPin] = useState(initialInvitePin);
  const [regSuite, setRegSuite] = useState(initialInviteSuite);
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regPasswordConfirm, setRegPasswordConfirm] = useState('');

  useEffect(() => {
    setSelectedLoginTrack(initialTrack);
  }, [initialTrack]);

  useEffect(() => {
    setAuthMode(initialAuthMode);
  }, [initialAuthMode]);

  useEffect(() => {
    if (initialInvitePin) setRegPin(normalizePinCode(initialInvitePin));
    if (initialInviteSuite) setRegSuite(initialInviteSuite);
  }, [initialInvitePin, initialInviteSuite]);

  const allowedTabs = useMemo(() => {
    const role = profile?.role ?? 'tenant';
    const tabs: {
      id: PortalViewTab;
      label: string;
      group: string;
      icon: React.ComponentType<{ className?: string }>;
    }[] = [
      {
        id: 'tenant-handbook',
        label: 'Tenant Handbook',
        group: 'Tenant',
        icon: BookOpen,
      },
      {
        id: 'tenant-conference',
        label: 'Conference Room',
        group: 'Tenant',
        icon: Calendar,
      },
      {
        id: 'tenant-service',
        label: 'Service Requests',
        group: 'Tenant',
        icon: Wrench,
      },
    ];

    if (role === 'employee' || role === 'management' || role === 'admin') {
      tabs.push(
        {
          id: 'employee-clock',
          label: 'Time Clock',
          group: 'Employee',
          icon: Clock,
        },
        {
          id: 'employee-queue',
          label: 'Work & Email Queue',
          group: 'Employee',
          icon: Wrench,
        },
        {
          id: 'employee-docs',
          label: 'Blueprints & Docs',
          group: 'Employee',
          icon: FileText,
        }
      );
    }

    if (role === 'management' || role === 'admin') {
      tabs.push(
        {
          id: 'management-reports',
          label: 'Reports & Scheduler',
          group: 'Management',
          icon: BarChart3,
        },
        {
          id: 'management-roles',
          label: 'Portal Roles',
          group: 'Management',
          icon: KeyRound,
        },
        {
          id: 'admin-cms',
          label: role === 'admin' ? 'Website CMS' : 'Suite & Docs CMS',
          group: role === 'admin' ? 'Admin' : 'Management',
          icon: Settings,
        }
      );
    }

    return tabs;
  }, [profile?.role]);

  const defaultTabForRole = (role: UserRole): PortalViewTab => {
    if (role === 'admin') return 'admin-cms';
    if (role === 'management') return 'management-reports';
    if (role === 'employee') return 'employee-clock';
    return 'tenant-conference';
  };

  const [activeTab, setActiveTab] = useState<PortalViewTab>(
    requestedTab || (profile ? defaultTabForRole(profile.role) : 'tenant-handbook')
  );
  const lastRequestedRef = React.useRef<PortalViewTab | null>(null);

  useEffect(() => {
    if (!profile) return;
    const validIds = new Set(allowedTabs.map((t) => t.id));
    if (requestedTab && requestedTab !== lastRequestedRef.current && validIds.has(requestedTab)) {
      lastRequestedRef.current = requestedTab;
      setActiveTab(requestedTab);
    } else if (!validIds.has(activeTab)) {
      setActiveTab(defaultTabForRole(profile.role));
    }
  }, [profile, allowedTabs, activeTab, requestedTab]);

  // =========================================================================
  // UNAUTHENTICATED PORTAL SIGN-IN & NEW TENANT PIN REGISTRATION HUB
  // =========================================================================
  if (!profile) {
    const chosen = PORTAL_TRACK_INFO[selectedLoginTrack];
    const displayedError = localAuthErr || authError;

    const handleEmailLoginSubmit = async (e: React.FormEvent) => {
      e.preventDefault();
      setLocalAuthErr(null);
      setLocalAuthNotice(null);
      if (!loginEmail.trim() || !loginPassword) {
        setLocalAuthErr('Enter both your email address and password.');
        return;
      }
      await onEmailSignIn(loginEmail.trim(), loginPassword);
    };

    const handleForgotPassword = async () => {
      setLocalAuthErr(null);
      setLocalAuthNotice(null);
      if (!loginEmail.trim()) {
        setLocalAuthErr('Enter your email address first, then click Forgot password.');
        return;
      }
      try {
        await onResetPassword(loginEmail.trim());
        setLocalAuthNotice(`Password reset link sent to ${loginEmail.trim()}.`);
      } catch (err) {
        setLocalAuthErr(err instanceof Error ? err.message : 'Unable to send reset email.');
      }
    };

    const handlePinRegisterSubmit = async (e: React.FormEvent) => {
      e.preventDefault();
      setLocalAuthErr(null);
      setLocalAuthNotice(null);
      const normalizedPin = normalizePinCode(regPin);
      if (normalizedPin.length < 4) {
        setLocalAuthErr('Enter the Office Registration PIN provided by building management.');
        return;
      }
      if (!regName.trim() || !regEmail.trim()) {
        setLocalAuthErr('Enter your full name and email address.');
        return;
      }
      if (regPassword.length < 8) {
        setLocalAuthErr('Choose a password with at least 8 characters.');
        return;
      }
      if (regPassword !== regPasswordConfirm) {
        setLocalAuthErr('Passwords do not match.');
        return;
      }
      await onRegisterWithPin({
        pin: normalizedPin,
        suiteNumber: regSuite.trim(),
        fullName: regName.trim(),
        email: regEmail.trim(),
        password: regPassword,
        useGoogleInstead: false,
      });
    };

    const handleGoogleWithPinRegister = async () => {
      setLocalAuthErr(null);
      setLocalAuthNotice(null);
      const normalizedPin = normalizePinCode(regPin);
      if (normalizedPin.length < 4) {
        setLocalAuthErr('Enter your Office Registration PIN before continuing with Google.');
        return;
      }
      await onRegisterWithPin({
        pin: normalizedPin,
        suiteNumber: regSuite.trim(),
        fullName: regName.trim(),
        email: regEmail.trim(),
        password: '',
        useGoogleInstead: true,
      });
    };

    return (
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200/80 dark:border-white/[0.08] pb-6">
          <div className="max-w-2xl space-y-2">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-blue-600 dark:text-blue-400">
              {authMode === 'register' ? 'Tenant Onboarding' : 'Unified Building Operations'}
            </p>
            <h1 className="font-display text-4xl sm:text-5xl font-medium text-slate-950 dark:text-white">
              {authMode === 'register'
                ? 'New Tenant Portal Registration'
                : `Sign In to ${siteConfig.buildingName}`}
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              {authMode === 'register'
                ? 'Enter the Office Registration PIN emailed by property management to activate your Tenant Portal account with any email and password, or continue with Google.'
                : 'Sign in with Email & Password or your Google Account. Staff and management accounts also unlock Calendar, Gmail queues, and Drive blueprints.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex p-1 rounded-lg bg-slate-100 dark:bg-[#10141D] border border-slate-200/80 dark:border-white/[0.08]">
              <button
                type="button"
                onClick={() => {
                  setAuthMode('signin');
                  setLocalAuthErr(null);
                }}
                className={`px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors ${
                  authMode === 'signin'
                    ? 'bg-white dark:bg-slate-800 text-zinc-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Portal Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthMode('register');
                  setLocalAuthErr(null);
                }}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors ${
                  authMode === 'register'
                    ? 'bg-white dark:bg-slate-800 text-zinc-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <KeyRound className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                Register with Office PIN
              </button>
            </div>

            <button
              type="button"
              onClick={onToggleDarkMode}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.05]"
            >
              {darkMode ? (
                <>
                  <Sun className="w-3.5 h-3.5 text-blue-400" />
                  Daylight
                </>
              ) : (
                <>
                  <Moon className="w-3.5 h-3.5 text-blue-600" />
                  Night Shift
                </>
              )}
            </button>
          </div>
        </div>

        {authMode === 'register' ? (
          /* ================================================================ */
          /* DEDICATED NEW TENANT REGISTRATION VIEW (?page=tenant-register)    */
          /* ================================================================ */
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <form
              onSubmit={handlePinRegisterSubmit}
              className="lg:col-span-7 rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#10141D] p-6 sm:p-8 space-y-5"
            >
              <div className="flex items-center justify-between gap-4 border-b border-slate-200/80 dark:border-white/[0.08] pb-4">
                <PacificLogo alt={siteConfig.buildingName} size="card" />
                <span className="text-xs font-medium text-blue-600 dark:text-blue-400">
                  Office PIN Required
                </span>
              </div>

              {displayedError && (
                <div className="rounded-lg border border-red-200 dark:border-red-900 bg-red-50/70 dark:bg-red-950/30 px-4 py-3 text-xs font-medium text-red-700 dark:text-red-300">
                  {displayedError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Office Registration PIN
                  </label>
                  <input
                    type="text"
                    required
                    value={regPin}
                    onChange={(e) => setRegPin(normalizePinCode(e.target.value))}
                    placeholder="PB-XXXXXX"
                    className="w-full px-3.5 py-2.5 text-sm font-mono-tabular uppercase rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090B10] text-slate-950 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Suite Number
                  </label>
                  <input
                    type="text"
                    value={regSuite}
                    onChange={(e) => setRegSuite(e.target.value)}
                    placeholder="Suite 414"
                    className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090B10] text-slate-950 dark:text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Full Name
                  </label>
                  <input
                    type="text"
                    required
                    value={regName}
                    onChange={(e) => setRegName(e.target.value)}
                    placeholder="Jordan Patel"
                    className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090B10] text-slate-950 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Work Email Address
                  </label>
                  <input
                    type="email"
                    required
                    value={regEmail}
                    onChange={(e) => setRegEmail(e.target.value)}
                    placeholder="jordan@company.com"
                    className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090B10] text-slate-950 dark:text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Create Password (8+ chars)
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={regPassword}
                    onChange={(e) => setRegPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090B10] text-slate-950 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Confirm Password
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={regPasswordConfirm}
                    onChange={(e) => setRegPasswordConfirm(e.target.value)}
                    placeholder="••••••••"
                    className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090B10] text-slate-950 dark:text-white"
                  />
                </div>
              </div>

              <div className="space-y-3 pt-2">
                <button
                  type="submit"
                  disabled={authLoading}
                  className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-lg bg-slate-950 text-white dark:bg-white dark:text-slate-950 text-sm font-semibold hover:opacity-90 disabled:opacity-60"
                >
                  <UserPlus className="w-4 h-4" />
                  {authLoading ? 'Activating Account...' : 'Create Tenant Portal Account'}
                </button>

                <div className="flex items-center gap-3 text-[11px] uppercase tracking-wider text-zinc-400">
                  <span className="flex-1 h-px bg-zinc-200 dark:bg-slate-800" />
                  or use Google with your PIN
                  <span className="flex-1 h-px bg-zinc-200 dark:bg-slate-800" />
                </div>

                <button
                  type="button"
                  disabled={authLoading}
                  onClick={() => void handleGoogleWithPinRegister()}
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg border border-slate-200 dark:border-slate-800 text-sm font-medium text-slate-800 dark:text-slate-200 hover:bg-zinc-50 dark:hover:bg-zinc-800/60"
                >
                  Register with Google + Office PIN
                </button>
              </div>

              <p className="text-xs text-slate-500 dark:text-slate-400 text-center pt-1">
                Already activated your suite?{' '}
                <button
                  type="button"
                  onClick={() => setAuthMode('signin')}
                  className="font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                >
                  Sign in here →
                </button>
              </p>
            </form>

            <div className="lg:col-span-5 rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#0D1017] p-6 sm:p-8 space-y-5">
              <div className="space-y-1">
                <p className="text-xs font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                  Included with Tenant Access
                </p>
                <h2 className="text-xl font-semibold text-slate-950 dark:text-white">
                  Welcome to {siteConfig.buildingName}
                </h2>
              </div>
              <ul className="space-y-3 text-sm text-slate-600 dark:text-slate-300">
                <li className="flex items-start gap-2.5">
                  <BookOpen className="w-4 h-4 mt-0.5 text-blue-600 dark:text-blue-400 shrink-0" />
                  <span>Full Tenant Handbook, move-in procedures, keycard rules, and HVAC schedules.</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <Calendar className="w-4 h-4 mt-0.5 text-blue-600 dark:text-blue-400 shrink-0" />
                  <span>Reserve the Pacific Boardroom conference room on the 2nd floor.</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <Wrench className="w-4 h-4 mt-0.5 text-blue-600 dark:text-blue-400 shrink-0" />
                  <span>Submit maintenance & service tickets straight to building engineering.</span>
                </li>
              </ul>
              <div className="border-t border-slate-200/80 dark:border-white/[0.08] pt-4 space-y-1.5 text-xs text-slate-500 dark:text-slate-400">
                <p>Need an Office PIN? Contact Management Office:</p>
                <p className="font-medium text-slate-800 dark:text-slate-200">
                  {siteConfig.officeEmail} · {siteConfig.leasingPhone}
                </p>
                <a
                  href={`tel:+1${siteConfig.emergencyPhone.replace(/[^0-9]/g, '')}`}
                  className="inline-flex items-center gap-1.5 pt-1 text-red-700 dark:text-red-400 font-semibold font-mono-tabular hover:underline"
                >
                  <PhoneCall className="w-3.5 h-3.5" />
                  24/7 Emergency Cell Group: {siteConfig.emergencyPhone}
                </a>
              </div>
            </div>
          </div>
        ) : (
          /* ================================================================ */
          /* UNIFIED PORTAL SIGN-IN (EMAIL/PASSWORD + 4-ROLE GOOGLE SIGN-IN)  */
          /* ================================================================ */
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {(['tenant', 'employee', 'management', 'admin'] as UserRole[]).map((role) => {
                const info = PORTAL_TRACK_INFO[role];
                const Icon = info.icon;
                const selected = selectedLoginTrack === role;
                return (
                  <button
                    key={role}
                    type="button"
                    onClick={() => setSelectedLoginTrack(role)}
                    className={`text-left rounded-xl border p-5 transition-all space-y-3 ${
                      selected
                        ? 'border-blue-600 dark:border-blue-400 bg-white dark:bg-[#10141D] shadow-sm'
                        : 'border-slate-200/80 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#0D1017] hover:border-zinc-400 dark:hover:border-zinc-600'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <Icon className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                      {selected && (
                        <span className="text-xs font-semibold uppercase text-blue-600 dark:text-blue-400">
                          Selected
                        </span>
                      )}
                    </div>
                    <div>
                      <h2 className="text-lg font-semibold text-slate-950 dark:text-white">
                        {info.title}
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400">{info.subtitle}</p>
                    </div>
                    <ul className="space-y-1 text-xs text-slate-600 dark:text-slate-300">
                      {info.features.map((f) => (
                        <li key={f}>· {f}</li>
                      ))}
                    </ul>
                  </button>
                );
              })}
            </div>

            {displayedError && (
              <div className="rounded-lg border border-red-200 dark:border-red-900 bg-red-50/70 dark:bg-red-950/30 px-4 py-3 text-xs font-medium text-red-700 dark:text-red-300">
                {displayedError}
              </div>
            )}
            {localAuthNotice && (
              <div className="rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/30 px-4 py-3 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                {localAuthNotice}
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
              {/* Left: Email & Password Sign-In (No Google Account Needed) */}
              <form
                onSubmit={handleEmailLoginSubmit}
                className="lg:col-span-6 rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#10141D] p-6 sm:p-7 space-y-4 flex flex-col justify-between"
              >
                <div className="space-y-4">
                  <div>
                    <h3 className="text-lg font-semibold text-slate-950 dark:text-white flex items-center gap-2">
                      <Lock className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                      Sign In with Email & Password
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      For registered tenants without a Google account.
                    </p>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Email Address
                    </label>
                    <input
                      type="email"
                      required
                      value={loginEmail}
                      onChange={(e) => setLoginEmail(e.target.value)}
                      placeholder="name@tenantcompany.com"
                      className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090B10] text-slate-950 dark:text-white"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                        Password
                      </label>
                      <button
                        type="button"
                        onClick={() => void handleForgotPassword()}
                        className="text-xs text-blue-600 dark:text-blue-400 hover:underline"
                      >
                        Forgot password?
                      </button>
                    </div>
                    <input
                      type="password"
                      required
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090B10] text-slate-950 dark:text-white"
                    />
                  </div>
                </div>

                <div className="space-y-3 pt-2">
                  <button
                    type="submit"
                    disabled={authLoading}
                    className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-slate-950 text-white dark:bg-white dark:text-slate-950 text-sm font-medium hover:opacity-90 disabled:opacity-60"
                  >
                    <Mail className="w-4 h-4" />
                    {authLoading ? 'Signing in...' : 'Sign In with Email'}
                  </button>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Have an Office Registration PIN?{' '}
                    <button
                      type="button"
                      onClick={() => setAuthMode('register')}
                      className="font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                    >
                      Register new tenant account →
                    </button>
                  </p>
                </div>
              </form>

              {/* Right: Google Sign-In for Tenants & Building Staff */}
              <div className="lg:col-span-6 rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#10141D] p-6 sm:p-7 flex flex-col justify-between gap-5">
                <div className="space-y-2">
                  <h3 className="text-lg font-semibold text-slate-950 dark:text-white">
                    Continue to {chosen.title} with Google
                  </h3>
                  <p className="text-sm text-slate-600 dark:text-slate-300">
                    Recommended for employees, management, admin, and tenants using Google Calendar, Gmail queues, and Drive blueprints.
                  </p>
                </div>

                <div className="space-y-3">
                  <button
                    type="button"
                    disabled={authLoading}
                    onClick={() => void onSignIn(selectedLoginTrack)}
                    className="gsi-material-button"
                  >
                    <div className="gsi-material-button-state" />
                    <div className="gsi-material-button-content-wrapper">
                      <div className="gsi-material-button-icon">
                        <svg
                          version="1.1"
                          xmlns="http://www.w3.org/2000/svg"
                          viewBox="0 0 48 48"
                          style={{ display: 'block' }}
                        >
                          <path
                            fill="#EA4335"
                            d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                          />
                          <path
                            fill="#4285F4"
                            d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                          />
                          <path
                            fill="#FBBC05"
                            d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                          />
                          <path
                            fill="#34A853"
                            d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                          />
                        </svg>
                      </div>
                      <span className="gsi-material-button-contents">
                        {authLoading ? 'Signing in...' : 'Sign in with Google'}
                      </span>
                    </div>
                  </button>

                  <div>
                    <a
                      href={`tel:+1${siteConfig.emergencyPhone.replace(/[^0-9]/g, '')}`}
                      className="inline-flex items-center gap-2 text-xs font-medium text-red-700 dark:text-red-400 hover:underline font-mono-tabular"
                    >
                      <PhoneCall className="w-3.5 h-3.5" />
                      24/7 Emergency Cell Group: {siteConfig.emergencyPhone}
                    </a>
                  </div>
                </div>
              </div>
            </div>
          </>
        )}
      </section>
    );
  }

  // =========================================================================
  // AUTHENTICATED PORTAL WORKSPACE
  // =========================================================================
  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Sidebar / Mobile Nav */}
        <aside className="lg:col-span-3 space-y-5 lg:sticky lg:top-24">
          <div className="rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#10141D] p-5 space-y-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                {profile.role} Portal · {profile.department}
              </p>
              <h2 className="text-lg font-semibold text-slate-950 dark:text-white mt-0.5 truncate">
                {profile.displayName}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {profile.email}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-200/80 dark:border-white/[0.08]">
              <button
                type="button"
                onClick={onToggleDarkMode}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.05]"
              >
                {darkMode ? (
                  <>
                    <Sun className="w-3.5 h-3.5 text-blue-400" />
                    Daylight
                  </>
                ) : (
                  <>
                    <Moon className="w-3.5 h-3.5 text-blue-600" />
                    Night Shift
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => void onSignOut()}
                className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.05]"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign Out
              </button>
            </div>

            {!hasWorkspaceToken && (
              <button
                type="button"
                onClick={() => void onReconnectGoogle()}
                className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-slate-50/70 dark:bg-[#090B10] border border-blue-600/40 dark:border-blue-400/40 text-xs font-medium text-blue-600 dark:text-blue-400"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Authorize Calendar / Gmail / Docs
              </button>
            )}
          </div>

          <nav
            aria-label="Portal sections"
            className="flex lg:flex-col gap-1 overflow-x-auto lg:overflow-visible pb-2 lg:pb-0"
          >
            {allowedTabs.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-slate-950 text-white dark:bg-white dark:text-slate-950'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.05]/70'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="w-4 h-4 shrink-0" />
                    {tab.label}
                  </span>
                  <span
                    className={`hidden lg:inline text-[10px] uppercase tracking-wider ${
                      active
                        ? 'text-zinc-300 dark:text-zinc-800'
                        : 'text-zinc-400 dark:text-zinc-500'
                    }`}
                  >
                    {tab.group}
                  </span>
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Active Portal View */}
        <div className="lg:col-span-9 min-w-0">
          {(activeTab === 'tenant-handbook' ||
            activeTab === 'tenant-conference' ||
            activeTab === 'tenant-service') && (
            <TenantPortal
              subTab={activeTab}
              profile={profile}
              siteConfig={siteConfig}
              handbook={handbook}
              bookings={bookings}
              requests={requests}
              staffUids={staffUids}
              hasWorkspaceToken={hasWorkspaceToken}
              onReconnectGoogle={onReconnectGoogle}
            />
          )}

          {(activeTab === 'employee-clock' ||
            activeTab === 'employee-queue' ||
            activeTab === 'employee-docs') && (
            <StaffPortal
              subTab={activeTab}
              profile={profile}
              siteConfig={siteConfig}
              requests={requests}
              timeEntries={timeEntries}
              documents={documents}
              staffUids={staffUids}
              managerUids={managerUids}
              hasWorkspaceToken={hasWorkspaceToken}
              onReconnectGoogle={onReconnectGoogle}
              darkMode={darkMode}
              onToggleDarkMode={onToggleDarkMode}
            />
          )}

          {(activeTab === 'management-reports' ||
            activeTab === 'management-roles' ||
            activeTab === 'admin-cms') && (
            <ManagementAdminPortal
              subTab={activeTab}
              profile={profile}
              siteConfig={siteConfig}
              floors={floors}
              suites={suites}
              amenities={amenities}
              handbook={handbook}
              documents={documents}
              requests={requests}
              timeEntries={timeEntries}
              scheduledReports={scheduledReports}
              roleGrants={roleGrants}
              tenantInvites={tenantInvites}
              usersList={usersList}
              staffUids={staffUids}
              managerUids={managerUids}
              hasWorkspaceToken={hasWorkspaceToken}
              onReconnectGoogle={onReconnectGoogle}
              onSeedAll={onSeedAll}
            />
          )}
        </div>
      </div>
    </section>
  );
};
