import React, { useMemo, useState } from 'react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  clampString,
  db,
  handleFirestoreError,
  normalizePinCode,
  OperationType,
  sanitizeEmailKey,
  sanitizeId,
} from '../lib/firebase';
import { sendWorkspaceEmail } from '../lib/workspaceApi';
import { STAFF_DEPARTMENTS } from '../data/seedData';
import {
  AmenityItem,
  BuildingDocument,
  Department,
  FloorItem,
  HandbookSection,
  RoleGrant,
  ScheduledReport,
  ServiceRequest,
  SiteConfig,
  SuiteItem,
  SuiteStatus,
  TenantInvite,
  TimeEntry,
  UserProfile,
  UserRole,
} from '../types';
import { ConfirmDialog } from './ConfirmDialog';
import {
  BarChart3,
  CheckCircle2,
  Copy,
  Download,
  KeyRound,
  Mail,
  Plus,
  RefreshCw,
  Save,
  Send,
  Settings,
  ShieldCheck,
  Trash2,
} from 'lucide-react';

function generateRandomPin(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const buf = new Uint32Array(6);
  crypto.getRandomValues(buf);
  return 'PB-' + Array.from(buf, (v) => chars[v % chars.length]).join('');
}

interface ManagementAdminPortalProps {
  subTab: 'management-reports' | 'management-roles' | 'admin-cms';
  profile: UserProfile;
  siteConfig: SiteConfig;
  floors: FloorItem[];
  suites: SuiteItem[];
  amenities: AmenityItem[];
  handbook: HandbookSection[];
  documents: BuildingDocument[];
  requests: ServiceRequest[];
  timeEntries: TimeEntry[];
  scheduledReports: ScheduledReport[];
  roleGrants: RoleGrant[];
  tenantInvites: TenantInvite[];
  usersList: UserProfile[];
  staffUids: string[];
  managerUids: string[];
  hasWorkspaceToken: boolean;
  onReconnectGoogle: () => Promise<void>;
  onSeedAll: () => Promise<void>;
}

export const ManagementAdminPortal: React.FC<ManagementAdminPortalProps> = ({
  subTab,
  profile,
  siteConfig,
  floors,
  suites,
  amenities,
  handbook,
  documents,
  requests,
  timeEntries,
  scheduledReports,
  roleGrants,
  tenantInvites,
  usersList,
  staffUids,
  managerUids,
  hasWorkspaceToken,
  onReconnectGoogle,
  onSeedAll,
}) => {
  const isAdmin = profile.role === 'admin';

  // =========================================================================
  // REPORTS & SCHEDULER STATE
  // =========================================================================
  const [deptFilter, setDeptFilter] = useState<string>('All');
  const [dateFrom, setDateFrom] = useState<string>('');
  const [dateTo, setDateTo] = useState<string>('');
  const [reportType, setReportType] = useState<
    'timeclock_summary' | 'department_hours' | 'service_queue'
  >('timeclock_summary');
  const [emailTo, setEmailTo] = useState<string>(siteConfig.officeEmail || profile.email);
  const [schedTitle, setSchedTitle] = useState<string>('Weekly Department Hours Summary');
  const [schedDate, setSchedDate] = useState<string>(
    new Date().toISOString().slice(0, 10)
  );
  const [schedTime, setSchedTime] = useState<string>('08:00');
  const [schedFreq, setSchedFreq] = useState<'once' | 'daily' | 'weekly' | 'monthly'>('weekly');
  const [reportBusy, setReportBusy] = useState(false);
  const [reportMsg, setReportMsg] = useState<string | null>(null);
  const [reportErr, setReportErr] = useState<string | null>(null);
  const [confirmEmailPayload, setConfirmEmailPayload] = useState<{
    to: string;
    subject: string;
    bodyText: string;
    scheduleToMark?: ScheduledReport;
  } | null>(null);

  // =========================================================================
  // ROLE GRANTS & TENANT INVITE PIN STATE
  // =========================================================================
  const [grantEmail, setGrantEmail] = useState('');
  const [grantName, setGrantName] = useState('');
  const [grantRole, setGrantRole] = useState<UserRole>('employee');
  const [grantDept, setGrantDept] = useState<Department>('Engineering');
  const [grantSuite, setGrantSuite] = useState('Building Staff');
  const [roleBusy, setRoleBusy] = useState(false);
  const [roleMsg, setRoleMsg] = useState<string | null>(null);
  const [roleErr, setRoleErr] = useState<string | null>(null);

  const [inviteSuite, setInviteSuite] = useState('Suite 300');
  const [inviteCompany, setInviteCompany] = useState('');
  const [invitePin, setInvitePin] = useState<string>(() => generateRandomPin());
  const [inviteBoundEmail, setInviteBoundEmail] = useState('');
  const [inviteMaxUses, setInviteMaxUses] = useState<number>(1);
  const [inviteBusy, setInviteBusy] = useState(false);
  const [copiedPin, setCopiedPin] = useState<string | null>(null);
  const [inviteEmailTarget, setInviteEmailTarget] = useState<{
    invite: TenantInvite;
    recipient: string;
  } | null>(null);
  const [confirmInviteSend, setConfirmInviteSend] = useState<{
    invite: TenantInvite;
    recipient: string;
    link: string;
  } | null>(null);

  // =========================================================================
  // CMS EDITOR STATE
  // =========================================================================
  const [cmsSection, setCmsSection] = useState<
    'site' | 'floors' | 'suites' | 'amenities' | 'handbook' | 'docs'
  >(isAdmin ? 'site' : 'suites');
  const [cfgDraft, setCfgDraft] = useState<SiteConfig>(siteConfig);
  const [cmsBusy, setCmsBusy] = useState(false);
  const [cmsMsg, setCmsMsg] = useState<string | null>(null);
  const [seedingCloud, setSeedingCloud] = useState(false);

  // New/Edit Suite form
  const [newSuiteFloorId, setNewSuiteFloorId] = useState(floors[0]?.id || 'floor-02');
  const [newSuiteNum, setNewSuiteNum] = useState('');
  const [newSuiteSqft, setNewSuiteSqft] = useState(1800);
  const [newSuiteStatus, setNewSuiteStatus] = useState<SuiteStatus>('available');
  const [newSuiteRate, setNewSuiteRate] = useState('$32.00 / SF / Yr');
  const [newSuiteTerm, setNewSuiteTerm] = useState('3 - 5 Years');
  const [newSuiteExposure, setNewSuiteExposure] = useState('Pioneer Square View');
  const [newSuiteDesc, setNewSuiteDesc] = useState('');

  // New Handbook Section form
  const [hbSecNum, setHbSecNum] = useState('8.0');
  const [hbTitle, setHbTitle] = useState('');
  const [hbCat, setHbCat] = useState('Building Operations');
  const [hbContent, setHbContent] = useState('');

  // New Document Vault item form
  const [docTitle, setDocTitle] = useState('');
  const [docType, setDocType] = useState<'Leasing Info' | 'Blueprint' | 'Contract' | 'Handbook'>('Blueprint');
  const [docFloorTag, setDocFloorTag] = useState('All Floors');
  const [docGoogleId, setDocGoogleId] = useState('');
  const [docExtUrl, setDocExtUrl] = useState('');
  const [docSummary, setDocSummary] = useState('');
  const [docVis, setDocVis] = useState<'staff' | 'management' | 'tenant'>('staff');

  const filteredEntries = useMemo(() => {
    return timeEntries
      .filter((e) => (deptFilter === 'All' ? true : e.department === deptFilter))
      .filter((e) => {
        const d = e.clockInIso.slice(0, 10);
        if (dateFrom && d < dateFrom) return false;
        if (dateTo && d > dateTo) return false;
        return true;
      })
      .sort((a, b) => b.clockInIso.localeCompare(a.clockInIso));
  }, [timeEntries, deptFilter, dateFrom, dateTo]);

  const departmentBreakdown = useMemo(() => {
    const map = new Map<string, { hours: number; shifts: number; active: number }>();
    for (const dept of STAFF_DEPARTMENTS) {
      map.set(dept, { hours: 0, shifts: 0, active: 0 });
    }
    for (const entry of filteredEntries) {
      const cur = map.get(entry.department) ?? { hours: 0, shifts: 0, active: 0 };
      cur.hours += entry.totalHours || 0;
      cur.shifts += 1;
      if (entry.status === 'active') cur.active += 1;
      map.set(entry.department, cur);
    }
    return Array.from(map.entries());
  }, [filteredEntries]);

  const buildReportBodyText = (
    type: 'timeclock_summary' | 'department_hours' | 'service_queue',
    filterDept: string
  ) => {
    const targetEntries = timeEntries.filter((e) =>
      filterDept === 'All' ? true : e.department === filterDept
    );
    const totalHrs = targetEntries.reduce((sum, e) => sum + (e.totalHours || 0), 0);

    if (type === 'service_queue') {
      const openCount = requests.filter((r) => r.status === 'open').length;
      const inProgCount = requests.filter((r) => r.status === 'in_progress').length;
      const emergencyList = requests.filter((r) => r.priority === 'emergency');
      return [
        `${siteConfig.buildingName} — Operations & Service Queue Report`,
        `Generated: ${new Date().toLocaleString()}`,
        `Open Tickets: ${openCount}`,
        `In Progress: ${inProgCount}`,
        `Emergency Priority Tickets: ${emergencyList.length}`,
        '',
        'Recent Service Queue Items:',
        ...requests
          .slice(0, 20)
          .map(
            (r) =>
              `- [${r.priority.toUpperCase()} / ${r.status}] ${r.suiteNumber}: ${r.title} (Submitted by ${r.submittedByName})`
          ),
      ].join('\n');
    }

    const byDeptLines = STAFF_DEPARTMENTS.map((dept) => {
      const subset = targetEntries.filter((e) => e.department === dept);
      const hrs = subset.reduce((s, e) => s + (e.totalHours || 0), 0);
      return `- ${dept}: ${hrs.toFixed(2)} hrs (${subset.length} shifts)`;
    });

    return [
      `${siteConfig.buildingName} — ${type === 'department_hours' ? 'Department Hours Breakdown' : 'Employee Time-Clock Summary'}`,
      `Department Filter: ${filterDept}`,
      `Date Range: ${dateFrom || 'All dates'} to ${dateTo || 'Present'}`,
      `Total Logged Hours: ${totalHrs.toFixed(2)} hrs across ${targetEntries.length} shifts`,
      '',
      'Department Totals:',
      ...byDeptLines,
      '',
      'Individual Shift Entries:',
      ...targetEntries.slice(0, 40).map(
        (e) =>
          `- ${e.employeeName} | ${e.department} (${e.shiftType}) | In: ${e.clockInIso.slice(0, 16).replace('T', ' ')} | Hours: ${e.totalHours.toFixed(2)} | Status: ${e.status}`
      ),
    ].join('\n');
  };

  const handleDownloadCsv = () => {
    const header = ['Employee', 'Email', 'Department', 'Shift', 'Clock In', 'Clock Out', 'Hours', 'Status', 'Notes'];
    const rows = filteredEntries.map((e) => [
      e.employeeName,
      e.employeeEmail,
      e.department,
      e.shiftType,
      e.clockInIso,
      e.clockOutIso,
      e.totalHours.toFixed(2),
      e.status,
      e.notes.replace(/"/g, '""'),
    ]);
    const csv = [header, ...rows]
      .map((row) => row.map((cell) => `"${String(cell)}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `pacific-building-timeclock-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleApproveEntry = async (entry: TimeEntry) => {
    try {
      await updateDoc(doc(db, 'timeEntries', entry.id), {
        status: 'approved',
        managerUids: Array.from(new Set([...managerUids, ...entry.managerUids, profile.uid])).slice(0, 25),
        updatedAt: serverTimestamp(),
      });
      setReportMsg(`Approved shift for ${entry.employeeName}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `timeEntries/${entry.id}`);
    }
  };

  const handleCreateSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!schedTitle.trim() || !emailTo.trim()) return;
    setReportBusy(true);
    setReportErr(null);
    setReportMsg(null);
    try {
      await addDoc(collection(db, 'scheduledReports'), {
        title: clampString(schedTitle, 140),
        reportType,
        departmentFilter: deptFilter,
        recipientEmail: clampString(emailTo, 160),
        scheduledDate: clampString(schedDate, 20),
        scheduledTime: clampString(schedTime, 16),
        frequency: schedFreq,
        status: 'scheduled',
        lastSentIso: '',
        createdByUid: profile.uid,
        managerUids: Array.from(new Set([...managerUids, profile.uid])).slice(0, 25),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setReportMsg(`Scheduled "${schedTitle}" to email ${emailTo} (${schedFreq} at ${schedTime}).`);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'scheduledReports');
    } finally {
      setReportBusy(false);
    }
  };

  const executeSendEmailReport = async () => {
    if (!confirmEmailPayload) return;
    const payload = confirmEmailPayload;
    setConfirmEmailPayload(null);

    if (!hasWorkspaceToken) {
      await onReconnectGoogle();
      return;
    }

    setReportBusy(true);
    setReportErr(null);
    setReportMsg(null);
    try {
      await sendWorkspaceEmail({
        to: payload.to,
        subject: payload.subject,
        bodyText: payload.bodyText,
      });

      if (payload.scheduleToMark) {
        const s = payload.scheduleToMark;
        await updateDoc(doc(db, 'scheduledReports', s.id), {
          lastSentIso: new Date().toISOString(),
          status: s.frequency === 'once' ? 'sent' : 'scheduled',
          managerUids: Array.from(new Set([...managerUids, ...s.managerUids, profile.uid])).slice(0, 25),
          updatedAt: serverTimestamp(),
        });
      }
      setReportMsg(`Report emailed via Gmail to ${payload.to}.`);
    } catch (err) {
      setReportErr(err instanceof Error ? err.message : 'Unable to send email report.');
    } finally {
      setReportBusy(false);
    }
  };

  // =========================================================================
  // ROLE GRANTS HANDLER
  // =========================================================================
  const handleSaveRoleGrant = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = clampString(grantEmail.toLowerCase(), 160);
    if (!cleanEmail || !grantName.trim()) return;
    setRoleBusy(true);
    setRoleMsg(null);
    try {
      const grantId = sanitizeEmailKey(cleanEmail);
      const effectiveDept: Department =
        grantRole === 'tenant' ? 'Tenant' : grantDept === 'Tenant' ? 'Management' : grantDept;

      await setDoc(doc(db, 'roleGrants', grantId), {
        email: cleanEmail,
        displayName: clampString(grantName, 120),
        role: grantRole,
        department: effectiveDept,
        suiteNumber: clampString(grantSuite || (grantRole === 'tenant' ? 'Suite' : 'Staff'), 32),
        grantedByUid: profile.uid,
        updatedAt: serverTimestamp(),
      });

      // If this user already has a profile in `users`, update it & staffDirectory
      const existingUser = usersList.find(
        (u) => u.email.toLowerCase() === cleanEmail
      );
      if (existingUser && (isAdmin || existingUser.role !== 'admin')) {
        await updateDoc(doc(db, 'users', existingUser.uid), {
          role: grantRole,
          department: effectiveDept,
          suiteNumber: clampString(grantSuite || existingUser.suiteNumber, 32),
          managerUids: Array.from(new Set([...managerUids, profile.uid])).slice(0, 25),
          updatedAt: serverTimestamp(),
        });

        const nextStaff = new Set(staffUids);
        const nextManagers = new Set(managerUids);
        if (grantRole === 'admin' || grantRole === 'management') {
          nextStaff.add(existingUser.uid);
          nextManagers.add(existingUser.uid);
        } else if (grantRole === 'employee') {
          nextStaff.add(existingUser.uid);
          nextManagers.delete(existingUser.uid);
        } else {
          nextStaff.delete(existingUser.uid);
          nextManagers.delete(existingUser.uid);
        }
        await setDoc(doc(db, 'staffDirectory', 'active'), {
          staffUids: Array.from(nextStaff).slice(0, 50),
          managerUids: Array.from(nextManagers).slice(0, 25),
          updatedAt: serverTimestamp(),
        });
      }

      setGrantEmail('');
      setGrantName('');
      setRoleMsg(
        `Role assignment saved for ${cleanEmail} (${grantRole.toUpperCase()} · ${effectiveDept}). Takes effect automatically on their sign-in.`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'roleGrants');
    } finally {
      setRoleBusy(false);
    }
  };

  const buildInviteRegistrationUrl = (inv: Pick<TenantInvite, 'pinCode' | 'suiteNumber'>) => {
    const base = typeof window !== 'undefined' ? window.location.origin : 'https://thepacificbuilding.com';
    return `${base}/?page=tenant-register&pin=${encodeURIComponent(inv.pinCode)}&suite=${encodeURIComponent(inv.suiteNumber)}`;
  };

  const handleCreateTenantInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanPin = normalizePinCode(invitePin);
    if (cleanPin.length < 4 || !inviteSuite.trim() || !inviteCompany.trim()) {
      setRoleErr('Enter a suite, company name, and a PIN at least 4 characters long (letters/numbers/hyphens).');
      return;
    }
    setInviteBusy(true);
    setRoleErr(null);
    setRoleMsg(null);
    try {
      await setDoc(doc(db, 'tenantInvites', cleanPin), {
        pinCode: cleanPin,
        suiteNumber: clampString(inviteSuite, 32),
        companyName: clampString(inviteCompany, 120),
        boundEmail: clampString(inviteBoundEmail.toLowerCase(), 160),
        maxUses: Math.max(1, Math.min(50, Number(inviteMaxUses) || 1)),
        usesCount: 0,
        active: true,
        createdByUid: profile.uid,
        managerUids: Array.from(new Set([...managerUids, profile.uid])).slice(0, 25),
        lastUsedByUid: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setRoleMsg(
        `Created Office Registration PIN ${cleanPin} for ${inviteCompany.trim()} (${inviteSuite.trim()}).`
      );
      setInviteCompany('');
      setInviteBoundEmail('');
      setInvitePin(generateRandomPin());
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `tenantInvites/${cleanPin}`);
    } finally {
      setInviteBusy(false);
    }
  };

  const handleToggleInviteActive = async (inv: TenantInvite) => {
    setRoleErr(null);
    try {
      await updateDoc(doc(db, 'tenantInvites', inv.pinCode), {
        active: !inv.active,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `tenantInvites/${inv.pinCode}`);
    }
  };

  const handleCopyInviteLink = async (inv: TenantInvite) => {
    const link = buildInviteRegistrationUrl(inv);
    try {
      await navigator.clipboard.writeText(link);
      setCopiedPin(inv.pinCode);
      setTimeout(() => setCopiedPin((cur) => (cur === inv.pinCode ? null : cur)), 2500);
    } catch {
      setRoleMsg(`Copy this link to email to the tenant: ${link}`);
    }
  };

  const executeSendInviteEmail = async () => {
    if (!confirmInviteSend) return;
    const payload = confirmInviteSend;
    setConfirmInviteSend(null);

    if (!hasWorkspaceToken) {
      await onReconnectGoogle();
      return;
    }

    setInviteBusy(true);
    setRoleErr(null);
    setRoleMsg(null);
    try {
      const bodyLines = [
        `Welcome to ${siteConfig.buildingName} (${siteConfig.address}).`,
        '',
        `You have been invited to register for the ${siteConfig.buildingName} Tenant Portal for ${payload.invite.companyName} (${payload.invite.suiteNumber}).`,
        '',
        `1. Open your personal registration link:`,
        payload.link,
        '',
        `2. Enter or confirm your Office Registration PIN: ${payload.invite.pinCode}`,
        `3. Choose Email & Password sign-in (no Google account required) or Google Sign-In.`,
        '',
        'Inside the Tenant Portal you can review the Tenant Handbook, reserve the Pacific Boardroom conference room, and submit building service requests.',
        '',
        `Management Office: ${siteConfig.officeEmail} · ${siteConfig.leasingPhone}`,
        `24/7 Emergency Cell Group: ${siteConfig.emergencyPhone}`,
      ].join('\n');

      await sendWorkspaceEmail({
        to: payload.recipient,
        subject: `${siteConfig.buildingName} — Tenant Portal Registration (${payload.invite.suiteNumber})`,
        bodyText: bodyLines,
      });

      setInviteEmailTarget(null);
      setRoleMsg(`Tenant portal registration link & PIN ${payload.invite.pinCode} emailed to ${payload.recipient}.`);
    } catch (err) {
      setRoleErr(err instanceof Error ? err.message : 'Unable to send tenant invite email.');
    } finally {
      setInviteBusy(false);
    }
  };

  // =========================================================================
  // CMS HANDLERS
  // =========================================================================
  const handleSaveSiteConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    setCmsBusy(true);
    setCmsMsg(null);
    try {
      await setDoc(doc(db, 'siteConfig', 'main'), {
        buildingName: clampString(cfgDraft.buildingName, 120),
        tagline: clampString(cfgDraft.tagline, 200),
        address: clampString(cfgDraft.address, 200),
        leasingPhone: clampString(cfgDraft.leasingPhone, 30),
        emergencyPhone: clampString(cfgDraft.emergencyPhone, 30),
        officeEmail: clampString(cfgDraft.officeEmail, 120),
        serviceEmail: clampString(cfgDraft.serviceEmail, 120),
        buildingHours: clampString(cfgDraft.buildingHours, 100),
        officeHours: clampString(cfgDraft.officeHours, 100),
        heroHeadline: clampString(cfgDraft.heroHeadline, 180),
        heroSubheadline: clampString(cfgDraft.heroSubheadline, 500),
        announcement: clampString(cfgDraft.announcement, 300),
        updatedByUid: profile.uid,
        updatedAt: serverTimestamp(),
      });
      setCmsMsg('Website configuration saved and published live.');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'siteConfig/main');
    } finally {
      setCmsBusy(false);
    }
  };

  const handleToggleSuiteStatus = async (suite: SuiteItem, nextStatus: SuiteStatus) => {
    try {
      await updateDoc(doc(db, 'suites', suite.id), {
        floorId: suite.floorId,
        floorNumber: suite.floorNumber,
        suiteNumber: suite.suiteNumber,
        sqft: suite.sqft,
        status: nextStatus,
        rateText: suite.rateText,
        leaseTerm: suite.leaseTerm,
        exposure: suite.exposure,
        description: suite.description,
        features: suite.features,
        updatedAt: serverTimestamp(),
      });
      setCmsMsg(`Suite ${suite.suiteNumber} marked as ${nextStatus}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `suites/${suite.id}`);
    }
  };

  const handleCreateSuite = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetFloor = floors.find((f) => f.id === newSuiteFloorId);
    if (!targetFloor || !newSuiteNum.trim() || !newSuiteDesc.trim()) return;
    setCmsBusy(true);
    setCmsMsg(null);
    try {
      const id = sanitizeId(`suite-${newSuiteNum.toLowerCase()}`);
      await setDoc(doc(db, 'suites', id), {
        floorId: targetFloor.id,
        floorNumber: targetFloor.floorNumber,
        suiteNumber: clampString(newSuiteNum, 32),
        sqft: Math.max(50, Math.min(50000, Number(newSuiteSqft) || 1000)),
        status: newSuiteStatus,
        rateText: clampString(newSuiteRate || 'Contact for Rate', 64),
        leaseTerm: clampString(newSuiteTerm || '3 - 5 Years', 64),
        exposure: clampString(newSuiteExposure || 'SW Yamhill St', 80),
        description: clampString(newSuiteDesc, 600),
        features: ['High Ceilings', '24/7 Access', 'Fiber Ready'],
        updatedAt: serverTimestamp(),
      });
      setNewSuiteNum('');
      setNewSuiteDesc('');
      setCmsMsg(`Added ${newSuiteNum} to ${targetFloor.name}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'suites');
    } finally {
      setCmsBusy(false);
    }
  };

  const handleCreateHandbookSection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hbTitle.trim() || !hbContent.trim()) return;
    setCmsBusy(true);
    setCmsMsg(null);
    try {
      const id = sanitizeId(`hb-${hbSecNum}-${hbTitle.slice(0, 20)}`);
      await setDoc(doc(db, 'handbookSections', id), {
        sectionNumber: clampString(hbSecNum || '1.0', 16),
        title: clampString(hbTitle, 140),
        category: clampString(hbCat, 60),
        content: clampString(hbContent, 3000),
        portalVisibility: 'tenant',
        sortOrder: handbook.length + 1,
        updatedAt: serverTimestamp(),
      });
      setHbTitle('');
      setHbContent('');
      setCmsMsg(`Published handbook section "${hbTitle}".`);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'handbookSections');
    } finally {
      setCmsBusy(false);
    }
  };

  const handleCreateDocumentRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!docTitle.trim() || !docSummary.trim()) return;
    setCmsBusy(true);
    setCmsMsg(null);
    try {
      const id = sanitizeId(`doc-${docType.toLowerCase()}-${docTitle.slice(0, 20)}`);
      await setDoc(doc(db, 'buildingDocuments', id), {
        title: clampString(docTitle, 160),
        docType,
        floorTag: clampString(docFloorTag || 'All Floors', 40),
        googleFileId: clampString(docGoogleId, 200),
        externalUrl: clampString(docExtUrl, 400),
        summary: clampString(docSummary, 500),
        visibility: docVis,
        staffUids: Array.from(new Set([...staffUids, profile.uid])).slice(0, 50),
        updatedByUid: profile.uid,
        updatedAt: serverTimestamp(),
      });
      setDocTitle('');
      setDocGoogleId('');
      setDocExtUrl('');
      setDocSummary('');
      setCmsMsg(`Added "${docTitle}" to the Building Document Vault.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'buildingDocuments');
    } finally {
      setCmsBusy(false);
    }
  };

  // =========================================================================
  // VIEW 1: MANAGEMENT REPORTS & EMAIL SCHEDULER
  // =========================================================================
  if (subTab === 'management-reports') {
    const totalFilteredHours = filteredEntries.reduce(
      (s, e) => s + (e.totalHours || 0),
      0
    );
    const activeShiftCount = filteredEntries.filter((e) => e.status === 'active').length;
    const todayStr = new Date().toISOString().slice(0, 10);

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200/80 dark:border-white/[0.08] pb-4">
          <div>
            <h2 className="text-2xl font-semibold text-slate-950 dark:text-white flex items-center gap-2">
              <BarChart3 className="w-5 h-5 text-blue-600 dark:text-blue-400" />
              Shift Reports & Scheduled Email Dispatch
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Run time-clock and service reports across departments, export CSV, or schedule recurring Gmail delivery.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadCsv}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.05]"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>
            <button
              type="button"
              onClick={() =>
                setConfirmEmailPayload({
                  to: emailTo,
                  subject: `${siteConfig.buildingName} — ${schedTitle || 'Operations Report'}`,
                  bodyText: buildReportBodyText(reportType, deptFilter),
                })
              }
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-slate-950 text-white dark:bg-white dark:text-slate-950 text-xs font-medium hover:opacity-90"
            >
              <Send className="w-3.5 h-3.5" />
              Email Report Now
            </button>
          </div>
        </div>

        {reportMsg && (
          <div className="rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/30 px-4 py-3 text-sm text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{reportMsg}</span>
          </div>
        )}
        {reportErr && (
          <div className="rounded-lg border border-red-200 dark:border-red-900 bg-red-50/70 dark:bg-red-950/30 px-4 py-3 text-sm text-red-800 dark:text-red-300">
            {reportErr}
          </div>
        )}

        {/* Filters */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#10141D] p-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Department
            </label>
            <select
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value)}
              className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090B10] text-slate-950 dark:text-white"
            >
              <option value="All">All Departments</option>
              {STAFF_DEPARTMENTS.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              From Date
            </label>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090B10] text-slate-950 dark:text-white font-mono-tabular"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              To Date
            </label>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090B10] text-slate-950 dark:text-white font-mono-tabular"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Report Type
            </label>
            <select
              value={reportType}
              onChange={(e) =>
                setReportType(
                  e.target.value as
                    | 'timeclock_summary'
                    | 'department_hours'
                    | 'service_queue'
                )
              }
              className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090B10] text-slate-950 dark:text-white"
            >
              <option value="timeclock_summary">Time Clock Summary</option>
              <option value="department_hours">Department Hours Breakdown</option>
              <option value="service_queue">Service Queue Summary</option>
            </select>
          </div>
        </div>

        {/* Summary KPIs */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#10141D] p-4">
            <p className="text-xs text-slate-500 dark:text-slate-400">Logged Hours</p>
            <p className="text-2xl font-semibold font-mono-tabular text-slate-950 dark:text-white mt-1">
              {totalFilteredHours.toFixed(2)}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#10141D] p-4">
            <p className="text-xs text-slate-500 dark:text-slate-400">Active On-Duty</p>
            <p className="text-2xl font-semibold font-mono-tabular text-emerald-700 dark:text-emerald-400 mt-1">
              {activeShiftCount}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#10141D] p-4">
            <p className="text-xs text-slate-500 dark:text-slate-400">Open Work Orders</p>
            <p className="text-2xl font-semibold font-mono-tabular text-blue-600 dark:text-blue-400 mt-1">
              {requests.filter((r) => r.status === 'open' || r.status === 'in_progress').length}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#10141D] p-4">
            <p className="text-xs text-slate-500 dark:text-slate-400">Active Emergencies</p>
            <p className="text-2xl font-semibold font-mono-tabular text-red-700 dark:text-red-400 mt-1">
              {
                requests.filter(
                  (r) =>
                    r.priority === 'emergency' &&
                    r.status !== 'resolved' &&
                    r.status !== 'closed'
                ).length
              }
            </p>
          </div>
        </div>

        {/* Department Breakdown + Schedule Form */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-6 rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#10141D] p-6 space-y-4">
            <h3 className="text-base font-semibold text-slate-950 dark:text-white">
              Hours by Department
            </h3>
            <div className="divide-y divide-slate-200/80 dark:divide-white/[0.06] text-xs">
              {departmentBreakdown.map(([dept, stats]) => (
                <div key={dept} className="py-2.5 flex items-center justify-between">
                  <span className="font-medium text-slate-950 dark:text-white">{dept}</span>
                  <div className="flex items-center gap-4 font-mono-tabular text-slate-600 dark:text-slate-300">
                    <span>{stats.shifts} shifts</span>
                    <span className="font-semibold text-slate-950 dark:text-white">
                      {stats.hours.toFixed(2)} hrs
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <form
            onSubmit={handleCreateSchedule}
            className="lg:col-span-6 rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#10141D] p-6 space-y-3"
          >
            <h3 className="text-base font-semibold text-slate-950 dark:text-white flex items-center gap-2">
              <Mail className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              Schedule Email Report Delivery
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Schedule Title
                </label>
                <input
                  type="text"
                  required
                  value={schedTitle}
                  onChange={(e) => setSchedTitle(e.target.value)}
                  className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090B10] text-slate-950 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Recipient Email
                </label>
                <input
                  type="email"
                  required
                  value={emailTo}
                  onChange={(e) => setEmailTo(e.target.value)}
                  className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090B10] text-slate-950 dark:text-white"
                />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Date
                </label>
                <input
                  type="date"
                  required
                  value={schedDate}
                  onChange={(e) => setSchedDate(e.target.value)}
                  className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090B10] text-slate-950 dark:text-white font-mono-tabular"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Time
                </label>
                <input
                  type="time"
                  required
                  value={schedTime}
                  onChange={(e) => setSchedTime(e.target.value)}
                  className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090B10] text-slate-950 dark:text-white font-mono-tabular"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Frequency
                </label>
                <select
                  value={schedFreq}
                  onChange={(e) =>
                    setSchedFreq(
                      e.target.value as 'once' | 'daily' | 'weekly' | 'monthly'
                    )
                  }
                  className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090B10] text-slate-950 dark:text-white"
                >
                  <option value="once">Once</option>
                  <option value="daily">Daily</option>
                  <option value="weekly">Weekly</option>
                  <option value="monthly">Monthly</option>
                </select>
              </div>
            </div>
            <button
              type="submit"
              disabled={reportBusy}
              className="w-full py-2 rounded-lg bg-slate-950 text-white dark:bg-white dark:text-slate-950 text-xs font-medium hover:opacity-90"
            >
              Save Scheduled Email Report
            </button>
          </form>
        </div>

        {/* Scheduled Reports List */}
        <div className="rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#10141D] p-6 space-y-3">
          <h3 className="text-base font-semibold text-slate-950 dark:text-white">
            Configured Report Schedules
          </h3>
          {scheduledReports.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              No scheduled reports saved yet. Use the scheduler form to configure automated date/time dispatches.
            </p>
          ) : (
            <div className="divide-y divide-slate-200/80 dark:divide-white/[0.06]">
              {scheduledReports.map((s) => {
                const isDue = s.status === 'scheduled' && s.scheduledDate <= todayStr;
                return (
                  <div
                    key={s.id}
                    className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
                  >
                    <div className="space-y-0.5">
                      <p className="font-semibold text-slate-950 dark:text-white">
                        {s.title}
                        {isDue && (
                          <span className="ml-2 text-amber-700 dark:text-amber-400 font-medium">
                            (Due for dispatch)
                          </span>
                        )}
                      </p>
                      <p className="text-slate-500 dark:text-slate-400 font-mono-tabular">
                        To: {s.recipientEmail} · {s.scheduledDate} {s.scheduledTime} ·{' '}
                        {s.frequency} · Dept: {s.departmentFilter} · Status: {s.status}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmEmailPayload({
                            to: s.recipientEmail,
                            subject: `${siteConfig.buildingName} — ${s.title}`,
                            bodyText: buildReportBodyText(
                              s.reportType,
                              s.departmentFilter
                            ),
                            scheduleToMark: s,
                          })
                        }
                        className="px-3 py-1.5 rounded-lg bg-slate-950 text-white dark:bg-white dark:text-slate-950 font-medium"
                      >
                        Run & Email
                      </button>
                      <button
                        type="button"
                        onClick={() => void deleteDoc(doc(db, 'scheduledReports', s.id))}
                        className="p-1.5 rounded border border-slate-200 dark:border-slate-800 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                        title="Delete schedule"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* All Employee Shifts Table */}
        <div className="rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#10141D] p-6 space-y-3">
          <h3 className="text-base font-semibold text-slate-950 dark:text-white">
            All Employee Time Entries ({filteredEntries.length})
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200/80 dark:border-white/[0.08] text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="py-2 pr-3 font-medium">Employee</th>
                  <th className="py-2 pr-3 font-medium">Department</th>
                  <th className="py-2 pr-3 font-medium">Shift</th>
                  <th className="py-2 pr-3 font-medium">Clock In</th>
                  <th className="py-2 pr-3 font-medium text-right">Hours</th>
                  <th className="py-2 pr-3 font-medium">Status</th>
                  <th className="py-2 text-right font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80 dark:divide-white/[0.06]">
                {filteredEntries.slice(0, 40).map((entry) => (
                  <tr key={entry.id}>
                    <td className="py-2.5 pr-3 font-medium text-slate-950 dark:text-white">
                      {entry.employeeName}
                    </td>
                    <td className="py-2.5 pr-3 text-slate-600 dark:text-slate-300">
                      {entry.department}
                    </td>
                    <td className="py-2.5 pr-3 capitalize text-slate-600 dark:text-slate-300">
                      {entry.shiftType}
                    </td>
                    <td className="py-2.5 pr-3 font-mono-tabular text-slate-600 dark:text-slate-300">
                      {new Date(entry.clockInIso).toLocaleString([], {
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono-tabular text-slate-950 dark:text-white">
                      {entry.totalHours.toFixed(2)}
                    </td>
                    <td className="py-2.5 pr-3 capitalize text-blue-600 dark:text-blue-400 font-medium">
                      {entry.status}
                    </td>
                    <td className="py-2.5 text-right">
                      {entry.status === 'completed' ? (
                        <button
                          type="button"
                          onClick={() => void handleApproveEntry(entry)}
                          className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-white/[0.05] font-medium"
                        >
                          Approve
                        </button>
                      ) : (
                        <span className="text-zinc-400">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <ConfirmDialog
          open={Boolean(confirmEmailPayload)}
          title="Send Operations Report via Gmail?"
          description={`Send "${confirmEmailPayload?.subject}" to ${confirmEmailPayload?.to} using your connected Google Workspace Gmail account?`}
          confirmLabel="Send Email"
          busy={reportBusy}
          onConfirm={() => void executeSendEmailReport()}
          onCancel={() => setConfirmEmailPayload(null)}
        />
      </div>
    );
  }

  // =========================================================================
  // VIEW 2: STAFF & TENANT ROLE ASSIGNMENTS
  // =========================================================================
  if (subTab === 'management-roles') {
    return (
      <div className="space-y-6">
        <div className="border-b border-slate-200/80 dark:border-white/[0.08] pb-4">
          <h2 className="text-2xl font-semibold text-slate-950 dark:text-white flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            Portal Access & Role Assignments
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Grant Admin, Management, Employee, or Tenant roles by Google account email. Pre-assigned users receive their role automatically on sign-in.
          </p>
        </div>

        {roleMsg && (
          <div className="rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/30 px-4 py-3 text-sm text-emerald-800 dark:text-emerald-300">
            {roleMsg}
          </div>
        )}
        {roleErr && (
          <div className="rounded-lg border border-red-200 dark:border-red-900 bg-red-50/70 dark:bg-red-950/30 px-4 py-3 text-sm text-red-800 dark:text-red-300">
            {roleErr}
          </div>
        )}

        {/* NEW TENANT PORTAL INVITES & OFFICE PIN GENERATOR */}
        <div className="rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#10141D] p-6 space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200/80 dark:border-white/[0.08] pb-4">
            <div>
              <h3 className="text-lg font-semibold text-slate-950 dark:text-white flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                New Tenant Registration Invites & Office PINs
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                Generate a pre-approved Office PIN and shareable registration page link to email to new tenants. Tenants can register with any email & password (no Google account needed).
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <form onSubmit={handleCreateTenantInvite} className="lg:col-span-5 space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Suite Number
                  </label>
                  <input
                    type="text"
                    required
                    value={inviteSuite}
                    onChange={(e) => setInviteSuite(e.target.value)}
                    placeholder="Suite 414"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090B10] text-slate-950 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Max Registrations
                  </label>
                  <select
                    value={inviteMaxUses}
                    onChange={(e) => setInviteMaxUses(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090B10] text-slate-950 dark:text-white"
                  >
                    <option value={1}>1 Person (Single Use)</option>
                    <option value={3}>Up to 3 Staff</option>
                    <option value={5}>Up to 5 Staff</option>
                    <option value={10}>Up to 10 Staff</option>
                    <option value={25}>Up to 25 Staff</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Company / Tenant Name
                </label>
                <input
                  type="text"
                  required
                  value={inviteCompany}
                  onChange={(e) => setInviteCompany(e.target.value)}
                  placeholder="Cascadia Advisory LLP"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090B10] text-slate-950 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Office Registration PIN
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    required
                    value={invitePin}
                    onChange={(e) => setInvitePin(normalizePinCode(e.target.value))}
                    placeholder="PB-414X9K"
                    className="flex-1 px-3 py-2 text-sm font-mono-tabular uppercase rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090B10] text-slate-950 dark:text-white"
                  />
                  <button
                    type="button"
                    onClick={() => setInvitePin(generateRandomPin())}
                    className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.05] whitespace-nowrap"
                  >
                    Generate PIN
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Restrict to Email (optional)
                </label>
                <input
                  type="email"
                  value={inviteBoundEmail}
                  onChange={(e) => setInviteBoundEmail(e.target.value)}
                  placeholder="office@tenantfirm.com (leave blank for any)"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090B10] text-slate-950 dark:text-white"
                />
              </div>

              <button
                type="submit"
                disabled={inviteBusy}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-lg bg-slate-950 text-white dark:bg-white dark:text-slate-950 text-sm font-medium hover:opacity-90"
              >
                <Plus className="w-4 h-4" />
                {inviteBusy ? 'Creating PIN...' : 'Create Tenant Invite & PIN'}
              </button>
            </form>

            <div className="lg:col-span-7 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-semibold text-slate-950 dark:text-white">
                  Issued Office PINs ({tenantInvites.length})
                </h4>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Link opens ?page=tenant-register
                </span>
              </div>

              {tenantInvites.length === 0 ? (
                <div className="rounded-lg border border-dashed border-slate-200 dark:border-slate-800 p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                  No Office Registration PINs issued yet. Create one on the left to generate a link you can email to incoming tenants.
                </div>
              ) : (
                <div className="divide-y divide-slate-200/80 dark:divide-white/[0.06]">
                  {tenantInvites.map((inv) => {
                    const exhausted = inv.usesCount >= inv.maxUses;
                    const isPromptingEmail = inviteEmailTarget?.invite.pinCode === inv.pinCode;
                    return (
                      <div key={inv.pinCode} className="py-3.5 space-y-2.5 text-xs">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="space-y-0.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono-tabular font-bold text-sm text-blue-600 dark:text-blue-400">
                                {inv.pinCode}
                              </span>
                              <span className="font-semibold text-slate-950 dark:text-white">
                                {inv.companyName} · {inv.suiteNumber}
                              </span>
                              <span
                                className={`font-medium ${
                                  inv.active && !exhausted
                                    ? 'text-emerald-700 dark:text-emerald-400'
                                    : 'text-slate-500 dark:text-slate-400'
                                }`}
                              >
                                {exhausted ? 'Used' : inv.active ? 'Active' : 'Paused'} ({inv.usesCount}/{inv.maxUses})
                              </span>
                            </div>
                            {inv.boundEmail && (
                              <p className="text-slate-500 dark:text-slate-400">
                                Locked to: {inv.boundEmail}
                              </p>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => void handleCopyInviteLink(inv)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.05] font-medium"
                            >
                              {copiedPin === inv.pinCode ? (
                                <>
                                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                                  Copied
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3.5 h-3.5" />
                                  Copy Link
                                </>
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                if (inv.boundEmail) {
                                  setConfirmInviteSend({
                                    invite: inv,
                                    recipient: inv.boundEmail,
                                    link: buildInviteRegistrationUrl(inv),
                                  });
                                } else {
                                  setInviteEmailTarget({
                                    invite: inv,
                                    recipient: '',
                                  });
                                }
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-950 text-white dark:bg-white dark:text-slate-950 font-medium hover:opacity-90"
                            >
                              <Mail className="w-3.5 h-3.5" />
                              Email Link
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleToggleInviteActive(inv)}
                              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.05]"
                            >
                              {inv.active ? 'Pause' : 'Enable'}
                            </button>
                            <button
                              type="button"
                              onClick={() => void deleteDoc(doc(db, 'tenantInvites', inv.pinCode))}
                              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-800 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                              title="Delete invite PIN"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        {isPromptingEmail && (
                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            <input
                              type="email"
                              value={inviteEmailTarget.recipient}
                              onChange={(e) =>
                                setInviteEmailTarget({
                                  invite: inv,
                                  recipient: e.target.value,
                                })
                              }
                              placeholder="Enter tenant email to send registration link..."
                              className="flex-1 min-w-[220px] px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090B10] text-slate-950 dark:text-white"
                            />
                            <button
                              type="button"
                              disabled={!inviteEmailTarget.recipient.trim()}
                              onClick={() =>
                                setConfirmInviteSend({
                                  invite: inv,
                                  recipient: inviteEmailTarget.recipient.trim(),
                                  link: buildInviteRegistrationUrl(inv),
                                })
                              }
                              className="px-3 py-1.5 rounded-lg bg-slate-950 text-white dark:bg-white dark:text-slate-950 font-medium disabled:opacity-50"
                            >
                              Review & Email
                            </button>
                            <button
                              type="button"
                              onClick={() => setInviteEmailTarget(null)}
                              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400"
                            >
                              Cancel
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleSaveRoleGrant}
            className="lg:col-span-5 rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#10141D] p-6 space-y-4"
          >
            <h3 className="text-lg font-semibold text-slate-950 dark:text-white">
              Assign User Role
            </h3>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Google Account Email
              </label>
              <input
                type="email"
                required
                value={grantEmail}
                onChange={(e) => setGrantEmail(e.target.value)}
                placeholder="engineer@thepacificbuilding.com"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090B10] text-slate-950 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Full Name
              </label>
              <input
                type="text"
                required
                value={grantName}
                onChange={(e) => setGrantName(e.target.value)}
                placeholder="Alex Rivera"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090B10] text-slate-950 dark:text-white"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Portal Role
                </label>
                <select
                  value={grantRole}
                  onChange={(e) => setGrantRole(e.target.value as UserRole)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090B10] text-slate-950 dark:text-white"
                >
                  <option value="tenant">Tenant</option>
                  <option value="employee">Employee</option>
                  <option value="management">Management</option>
                  {isAdmin && <option value="admin">Admin</option>}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Department
                </label>
                <select
                  value={grantRole === 'tenant' ? 'Tenant' : grantDept}
                  disabled={grantRole === 'tenant'}
                  onChange={(e) => setGrantDept(e.target.value as Department)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090B10] text-slate-950 dark:text-white"
                >
                  {STAFF_DEPARTMENTS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                  <option value="Tenant">Tenant</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Suite / Assignment Label
              </label>
              <input
                type="text"
                value={grantSuite}
                onChange={(e) => setGrantSuite(e.target.value)}
                placeholder="Suite 414 or Night Security"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090B10] text-slate-950 dark:text-white"
              />
            </div>
            <button
              type="submit"
              disabled={roleBusy}
              className="w-full py-2.5 rounded-lg bg-slate-950 text-white dark:bg-white dark:text-slate-950 text-sm font-medium hover:opacity-90"
            >
              {roleBusy ? 'Saving...' : 'Grant Portal Access'}
            </button>
          </form>

          <div className="lg:col-span-7 space-y-6">
            <div className="rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#10141D] p-6 space-y-3">
              <h3 className="text-base font-semibold text-slate-950 dark:text-white">
                Active Role Grants ({roleGrants.length})
              </h3>
              {roleGrants.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  No custom role grants yet. Any verified user signing in defaults to Tenant unless assigned Employee, Management, or Admin here.
                </p>
              ) : (
                <div className="divide-y divide-slate-200/80 dark:divide-white/[0.06] text-xs">
                  {roleGrants.map((g) => (
                    <div key={g.id} className="py-3 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-semibold text-slate-950 dark:text-white">
                          {g.displayName} ({g.email})
                        </p>
                        <p className="text-slate-500 dark:text-slate-400">
                          Role: <span className="uppercase font-medium text-blue-600 dark:text-blue-400">{g.role}</span> · {g.department} · {g.suiteNumber}
                        </p>
                      </div>
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() => void deleteDoc(doc(db, 'roleGrants', g.id))}
                          className="p-1.5 rounded border border-slate-200 dark:border-slate-800 text-red-600 dark:text-red-400"
                          title="Revoke grant"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#10141D] p-6 space-y-3">
              <h3 className="text-base font-semibold text-slate-950 dark:text-white">
                Registered Portal Accounts ({usersList.length})
              </h3>
              <div className="divide-y divide-slate-200/80 dark:divide-white/[0.06] text-xs">
                {usersList.map((u) => (
                  <div key={u.uid} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-semibold text-slate-950 dark:text-white">
                        {u.displayName}
                      </p>
                      <p className="text-slate-500 dark:text-slate-400">{u.email}</p>
                    </div>
                    <span className="uppercase font-medium text-blue-600 dark:text-blue-400">
                      {u.role} · {u.department}{u.suiteNumber ? ` · ${u.suiteNumber}` : ''}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        <ConfirmDialog
          open={Boolean(confirmInviteSend)}
          title="Email Tenant Portal Registration Invite?"
          description={`Send the registration link and Office PIN (${confirmInviteSend?.invite.pinCode}) for ${confirmInviteSend?.invite.suiteNumber} to ${confirmInviteSend?.recipient} via Gmail?`}
          confirmLabel="Send Invite Email"
          busy={inviteBusy}
          onConfirm={() => void executeSendInviteEmail()}
          onCancel={() => setConfirmInviteSend(null)}
        />
      </div>
    );
  }

  // =========================================================================
  // VIEW 3: WEBSITE & BUILDING CMS EDITOR
  // =========================================================================
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200/80 dark:border-white/[0.08] pb-4">
        <div>
          <h2 className="text-2xl font-semibold text-slate-950 dark:text-white flex items-center gap-2">
            <Settings className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            Website & Building Content Editor (CMS)
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Update live website copy, hours, emergency contacts, floor suites, tenant handbook sections, and building documents.
          </p>
        </div>
        {isAdmin && (
          <button
            type="button"
            disabled={seedingCloud}
            onClick={async () => {
              setSeedingCloud(true);
              try {
                await onSeedAll();
                setCmsMsg('Default building floors, suites, amenities, handbook, and site config synced to Firestore.');
              } finally {
                setSeedingCloud(false);
              }
            }}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.05]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${seedingCloud ? 'animate-spin' : ''}`} />
            Sync Default Data to Cloud
          </button>
        )}
      </div>

      {cmsMsg && (
        <div className="rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/30 px-4 py-3 text-sm text-emerald-800 dark:text-emerald-300">
          {cmsMsg}
        </div>
      )}

      {/* CMS Sub-navigation */}
      <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#090B10] border border-slate-200/80 dark:border-white/[0.08] w-fit">
        {(
          [
            ...(isAdmin ? [['site', 'Site Settings & Copy']] : []),
            ['suites', 'Suites & Availability'],
            ['floors', 'Floors'],
            ['amenities', 'Amenities'],
            ['handbook', 'Handbook'],
            ['docs', 'Google Docs / Blueprints'],
          ] as [typeof cmsSection, string][]
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setCmsSection(key)}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
              cmsSection === key
                ? 'bg-white dark:bg-slate-800 text-zinc-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {cmsSection === 'site' && isAdmin && (
        <form
          onSubmit={handleSaveSiteConfig}
          className="rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#10141D] p-6 space-y-4"
        >
          <h3 className="text-lg font-semibold text-slate-950 dark:text-white">
            Public Website Copy, Contact & Dispatch Numbers
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Building Name
              </label>
              <input
                type="text"
                required
                value={cfgDraft.buildingName}
                onChange={(e) => setCfgDraft({ ...cfgDraft, buildingName: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090B10] text-slate-950 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Address
              </label>
              <input
                type="text"
                required
                value={cfgDraft.address}
                onChange={(e) => setCfgDraft({ ...cfgDraft, address: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090B10] text-slate-950 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Leasing Phone
              </label>
              <input
                type="text"
                required
                value={cfgDraft.leasingPhone}
                onChange={(e) => setCfgDraft({ ...cfgDraft, leasingPhone: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090B10] text-slate-950 dark:text-white font-mono-tabular"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Emergency Cell / Google Voice Group
              </label>
              <input
                type="text"
                required
                value={cfgDraft.emergencyPhone}
                onChange={(e) => setCfgDraft({ ...cfgDraft, emergencyPhone: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090B10] text-slate-950 dark:text-white font-mono-tabular"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Management / Leasing Email
              </label>
              <input
                type="email"
                required
                value={cfgDraft.officeEmail}
                onChange={(e) => setCfgDraft({ ...cfgDraft, officeEmail: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090B10] text-slate-950 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Service Request Queue Email
              </label>
              <input
                type="email"
                required
                value={cfgDraft.serviceEmail}
                onChange={(e) => setCfgDraft({ ...cfgDraft, serviceEmail: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090B10] text-slate-950 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Building Hours
              </label>
              <input
                type="text"
                required
                value={cfgDraft.buildingHours}
                onChange={(e) => setCfgDraft({ ...cfgDraft, buildingHours: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090B10] text-slate-950 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Management Office Hours
              </label>
              <input
                type="text"
                required
                value={cfgDraft.officeHours}
                onChange={(e) => setCfgDraft({ ...cfgDraft, officeHours: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090B10] text-slate-950 dark:text-white"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Hero Headline
            </label>
            <input
              type="text"
              required
              value={cfgDraft.heroHeadline}
              onChange={(e) => setCfgDraft({ ...cfgDraft, heroHeadline: e.target.value })}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090B10] text-slate-950 dark:text-white"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Hero Subheadline
            </label>
            <textarea
              rows={2}
              required
              value={cfgDraft.heroSubheadline}
              onChange={(e) => setCfgDraft({ ...cfgDraft, heroSubheadline: e.target.value })}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090B10] text-slate-950 dark:text-white"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Top Announcement Banner
            </label>
            <input
              type="text"
              value={cfgDraft.announcement}
              onChange={(e) => setCfgDraft({ ...cfgDraft, announcement: e.target.value })}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090B10] text-slate-950 dark:text-white"
            />
          </div>

          <button
            type="submit"
            disabled={cmsBusy}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-slate-950 text-white dark:bg-white dark:text-slate-950 text-sm font-medium hover:opacity-90"
          >
            <Save className="w-4 h-4" />
            {cmsBusy ? 'Saving...' : 'Save Website Settings'}
          </button>
        </form>
      )}

      {cmsSection === 'suites' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleCreateSuite}
            className="lg:col-span-4 rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#10141D] p-6 space-y-3"
          >
            <h3 className="text-base font-semibold text-slate-950 dark:text-white flex items-center gap-1.5">
              <Plus className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              Add Floor Suite Listing
            </h3>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Floor
              </label>
              <select
                value={newSuiteFloorId}
                onChange={(e) => setNewSuiteFloorId(e.target.value)}
                className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090B10] text-slate-950 dark:text-white"
              >
                {floors.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.code} — {f.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Suite #
                </label>
                <input
                  type="text"
                  required
                  value={newSuiteNum}
                  onChange={(e) => setNewSuiteNum(e.target.value)}
                  placeholder="Suite 610"
                  className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090B10] text-slate-950 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Sq Ft
                </label>
                <input
                  type="number"
                  min={50}
                  max={50000}
                  value={newSuiteSqft}
                  onChange={(e) => setNewSuiteSqft(Number(e.target.value))}
                  className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090B10] text-slate-950 dark:text-white font-mono-tabular"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Status
                </label>
                <select
                  value={newSuiteStatus}
                  onChange={(e) => setNewSuiteStatus(e.target.value as SuiteStatus)}
                  className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090B10] text-slate-950 dark:text-white"
                >
                  <option value="available">Available</option>
                  <option value="pending">Pending</option>
                  <option value="leased">Leased</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Rate
                </label>
                <input
                  type="text"
                  value={newSuiteRate}
                  onChange={(e) => setNewSuiteRate(e.target.value)}
                  className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090B10] text-slate-950 dark:text-white"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Lease Term & Exposure
              </label>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={newSuiteTerm}
                  onChange={(e) => setNewSuiteTerm(e.target.value)}
                  placeholder="Term"
                  className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090B10] text-slate-950 dark:text-white"
                />
                <input
                  type="text"
                  value={newSuiteExposure}
                  onChange={(e) => setNewSuiteExposure(e.target.value)}
                  placeholder="Exposure"
                  className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090B10] text-slate-950 dark:text-white"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Suite Description
              </label>
              <textarea
                rows={3}
                required
                value={newSuiteDesc}
                onChange={(e) => setNewSuiteDesc(e.target.value)}
                placeholder="Turnkey suite with glass conference room and Pioneer Square exposure."
                className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090B10] text-slate-950 dark:text-white"
              />
            </div>
            <button
              type="submit"
              disabled={cmsBusy}
              className="w-full py-2 rounded-lg bg-slate-950 text-white dark:bg-white dark:text-slate-950 text-xs font-medium"
            >
              Publish Suite Listing
            </button>
          </form>

          <div className="lg:col-span-8 rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#10141D] p-6 space-y-3">
            <h3 className="text-base font-semibold text-slate-950 dark:text-white">
              Manage Suites ({suites.length})
            </h3>
            <div className="divide-y divide-slate-200/80 dark:divide-white/[0.06] text-xs">
              {suites
                .slice()
                .sort((a, b) => a.floorNumber - b.floorNumber)
                .map((s) => (
                  <div
                    key={s.id}
                    className="py-3 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div>
                      <p className="font-semibold text-slate-950 dark:text-white">
                        {s.suiteNumber} · Floor {s.floorNumber} · {s.sqft.toLocaleString()} SF
                      </p>
                      <p className="text-slate-500 dark:text-slate-400">
                        {s.rateText} · {s.exposure}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <select
                        value={s.status}
                        onChange={(e) =>
                          void handleToggleSuiteStatus(s, e.target.value as SuiteStatus)
                        }
                        className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090B10] text-slate-950 dark:text-white capitalize"
                      >
                        <option value="available">Available</option>
                        <option value="pending">Pending</option>
                        <option value="leased">Leased</option>
                      </select>
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() => void deleteDoc(doc(db, 'suites', s.id))}
                          className="p-1.5 rounded border border-slate-200 dark:border-slate-800 text-red-600 dark:text-red-400"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
            </div>
          </div>
        </div>
      )}

      {cmsSection === 'floors' && (
        <div className="rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#10141D] p-6 space-y-3">
          <h3 className="text-base font-semibold text-slate-950 dark:text-white">
            Building Floors ({floors.length})
          </h3>
          <div className="divide-y divide-slate-200/80 dark:divide-white/[0.06] text-xs">
            {floors.map((f) => (
              <div key={f.id} className="py-3 space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-semibold text-slate-950 dark:text-white">
                    {f.code} — {f.name}
                  </p>
                  <span className="font-mono-tabular text-slate-500 dark:text-slate-400">
                    {f.totalSqft.toLocaleString()} SF · {f.ceilingHeight}
                  </span>
                </div>
                <p className="text-slate-600 dark:text-slate-300">{f.description}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {cmsSection === 'amenities' && (
        <div className="rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#10141D] p-6 space-y-3">
          <h3 className="text-base font-semibold text-slate-950 dark:text-white">
            Building Amenities ({amenities.length})
          </h3>
          <div className="divide-y divide-slate-200/80 dark:divide-white/[0.06] text-xs">
            {amenities.map((a) => (
              <div key={a.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="font-semibold text-slate-950 dark:text-white">{a.title}</p>
                  <p className="text-slate-500 dark:text-slate-400">
                    {a.location} · {a.hours}
                  </p>
                </div>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => void deleteDoc(doc(db, 'amenities', a.id))}
                    className="p-1.5 rounded border border-slate-200 dark:border-slate-800 text-red-600 dark:text-red-400"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {cmsSection === 'handbook' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleCreateHandbookSection}
            className="lg:col-span-5 rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#10141D] p-6 space-y-3"
          >
            <h3 className="text-base font-semibold text-slate-950 dark:text-white">
              Add Handbook Policy Section
            </h3>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                required
                value={hbSecNum}
                onChange={(e) => setHbSecNum(e.target.value)}
                placeholder="8.0"
                className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090B10] text-slate-950 dark:text-white"
              />
              <input
                type="text"
                required
                value={hbCat}
                onChange={(e) => setHbCat(e.target.value)}
                placeholder="Category"
                className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090B10] text-slate-950 dark:text-white"
              />
            </div>
            <input
              type="text"
              required
              value={hbTitle}
              onChange={(e) => setHbTitle(e.target.value)}
              placeholder="Section Title"
              className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090B10] text-slate-950 dark:text-white"
            />
            <textarea
              rows={4}
              required
              value={hbContent}
              onChange={(e) => setHbContent(e.target.value)}
              placeholder="Policy details for tenants..."
              className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090B10] text-slate-950 dark:text-white"
            />
            <button
              type="submit"
              disabled={cmsBusy}
              className="w-full py-2 rounded-lg bg-slate-950 text-white dark:bg-white dark:text-slate-950 text-xs font-medium"
            >
              Add Handbook Section
            </button>
          </form>

          <div className="lg:col-span-7 rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#10141D] p-6 space-y-3">
            <h3 className="text-base font-semibold text-slate-950 dark:text-white">
              Published Handbook Sections ({handbook.length})
            </h3>
            <div className="divide-y divide-slate-200/80 dark:divide-white/[0.06] text-xs">
              {handbook.map((h) => (
                <div key={h.id} className="py-3 flex items-start justify-between gap-3">
                  <div>
                    <p className="font-semibold text-slate-950 dark:text-white">
                      Section {h.sectionNumber}: {h.title}
                    </p>
                    <p className="text-slate-500 dark:text-slate-400">{h.category}</p>
                  </div>
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => void deleteDoc(doc(db, 'handbookSections', h.id))}
                      className="p-1.5 rounded border border-slate-200 dark:border-slate-800 text-red-600 dark:text-red-400"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {cmsSection === 'docs' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleCreateDocumentRecord}
            className="lg:col-span-5 rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#10141D] p-6 space-y-3"
          >
            <h3 className="text-base font-semibold text-slate-950 dark:text-white">
              Link Google Doc / Blueprint / Contract
            </h3>
            <input
              type="text"
              required
              value={docTitle}
              onChange={(e) => setDocTitle(e.target.value)}
              placeholder="Document Title (e.g., 4th Floor CAD Blueprint)"
              className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090B10] text-slate-950 dark:text-white"
            />
            <div className="grid grid-cols-2 gap-2">
              <select
                value={docType}
                onChange={(e) => setDocType(e.target.value as typeof docType)}
                className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090B10] text-slate-950 dark:text-white"
              >
                <option value="Blueprint">Blueprint</option>
                <option value="Leasing Info">Leasing Info</option>
                <option value="Contract">Contract</option>
                <option value="Handbook">Handbook</option>
              </select>
              <select
                value={docVis}
                onChange={(e) => setDocVis(e.target.value as typeof docVis)}
                className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090B10] text-slate-950 dark:text-white"
              >
                <option value="staff">Staff Only</option>
                <option value="management">Management</option>
                <option value="tenant">All Verified</option>
              </select>
            </div>
            <input
              type="text"
              value={docFloorTag}
              onChange={(e) => setDocFloorTag(e.target.value)}
              placeholder="Floor Tag (e.g., 4F or All Floors)"
              className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090B10] text-slate-950 dark:text-white"
            />
            <input
              type="text"
              value={docGoogleId}
              onChange={(e) => setDocGoogleId(e.target.value)}
              placeholder="Google Docs Document ID (optional)"
              className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090B10] text-slate-950 dark:text-white font-mono-tabular"
            />
            <input
              type="url"
              value={docExtUrl}
              onChange={(e) => setDocExtUrl(e.target.value)}
              placeholder="External Drive / PDF URL (optional)"
              className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090B10] text-slate-950 dark:text-white"
            />
            <textarea
              rows={3}
              required
              value={docSummary}
              onChange={(e) => setDocSummary(e.target.value)}
              placeholder="Document description..."
              className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090B10] text-slate-950 dark:text-white"
            />
            <button
              type="submit"
              disabled={cmsBusy}
              className="w-full py-2 rounded-lg bg-slate-950 text-white dark:bg-white dark:text-slate-950 text-xs font-medium"
            >
              Add to Building Vault
            </button>
          </form>

          <div className="lg:col-span-7 rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#10141D] p-6 space-y-3">
            <h3 className="text-base font-semibold text-slate-950 dark:text-white">
              Vault Records ({documents.length})
            </h3>
            <div className="divide-y divide-slate-200/80 dark:divide-white/[0.06] text-xs">
              {documents.map((d) => (
                <div key={d.id} className="py-3 flex items-start justify-between gap-3">
                  <div>
                    <p className="font-semibold text-slate-950 dark:text-white">{d.title}</p>
                    <p className="text-slate-500 dark:text-slate-400">
                      {d.docType} · {d.floorTag} · {d.visibility}
                    </p>
                  </div>
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => void deleteDoc(doc(db, 'buildingDocuments', d.id))}
                      className="p-1.5 rounded border border-slate-200 dark:border-slate-800 text-red-600 dark:text-red-400"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
