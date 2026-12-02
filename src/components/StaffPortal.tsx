import React, { useEffect, useMemo, useState } from 'react';
import {
  addDoc,
  collection,
  doc,
  serverTimestamp,
  updateDoc,
} from 'firebase/firestore';
import {
  clampString,
  db,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import {
  DriveFileSummary,
  fetchGoogleDocContent,
  fetchServiceGroupEmails,
  searchDriveFiles,
} from '../lib/workspaceApi';
import { STAFF_DEPARTMENTS } from '../data/seedData';
import {
  BuildingDocument,
  ServicePriority,
  ServiceRequest,
  ServiceStatus,
  SiteConfig,
  StaffDepartment,
  TimeEntry,
  UserProfile,
} from '../types';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileText,
  FolderSearch,
  Mail,
  Moon,
  PhoneCall,
  Play,
  RefreshCw,
  Search,
  Square,
  Sun,
  Wrench,
  X,
} from 'lucide-react';

interface StaffPortalProps {
  subTab: 'employee-clock' | 'employee-queue' | 'employee-docs';
  profile: UserProfile;
  siteConfig: SiteConfig;
  requests: ServiceRequest[];
  timeEntries: TimeEntry[];
  documents: BuildingDocument[];
  staffUids: string[];
  managerUids: string[];
  hasWorkspaceToken: boolean;
  onReconnectGoogle: () => Promise<void>;
  darkMode: boolean;
  onToggleDarkMode: () => void;
}

function formatElapsed(clockInIso: string, nowMs: number): string {
  const startMs = Date.parse(clockInIso);
  if (Number.isNaN(startMs)) return '00:00:00';
  const diffSec = Math.max(0, Math.floor((nowMs - startMs) / 1000));
  const hrs = Math.floor(diffSec / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);
  const secs = diffSec % 60;
  return [hrs, mins, secs].map((n) => String(n).padStart(2, '0')).join(':');
}

export const StaffPortal: React.FC<StaffPortalProps> = ({
  subTab,
  profile,
  siteConfig,
  requests,
  timeEntries,
  documents,
  staffUids,
  managerUids,
  hasWorkspaceToken,
  onReconnectGoogle,
  darkMode,
  onToggleDarkMode,
}) => {
  // Time Clock State
  const defaultDept: StaffDepartment =
    STAFF_DEPARTMENTS.includes(profile.department as StaffDepartment)
      ? (profile.department as StaffDepartment)
      : 'Engineering';
  const [department, setDepartment] = useState<StaffDepartment>(defaultDept);
  const [shiftType, setShiftType] = useState<'day' | 'swing' | 'night'>(
    darkMode ? 'night' : 'day'
  );
  const [shiftNotes, setShiftNotes] = useState('');
  const [clockBusy, setClockBusy] = useState(false);
  const [clockMsg, setClockMsg] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Service Queue State
  const [queueFilter, setQueueFilter] = useState<
    'all' | 'emergency' | 'open' | 'in_progress' | 'resolved' | 'email_group'
  >('all');
  const [queueSearch, setQueueSearch] = useState('');
  const [syncingGmail, setSyncingGmail] = useState(false);
  const [queueNotice, setQueueNotice] = useState<string | null>(null);
  const [queueError, setQueueError] = useState<string | null>(null);
  const [editingTicketId, setEditingTicketId] = useState<string | null>(null);
  const [ticketDraftStatus, setTicketDraftStatus] = useState<ServiceStatus>('in_progress');
  const [ticketDraftPriority, setTicketDraftPriority] = useState<ServicePriority>('normal');
  const [ticketDraftAssignee, setTicketDraftAssignee] = useState('');
  const [ticketDraftNotes, setTicketDraftNotes] = useState('');
  const [savingTicket, setSavingTicket] = useState(false);

  // Documents / Drive / Docs State
  const [docTypeFilter, setDocTypeFilter] = useState<string>('All');
  const [driveQuery, setDriveQuery] = useState('Pacific Building');
  const [driveFiles, setDriveFiles] = useState<DriveFileSummary[]>([]);
  const [searchingDrive, setSearchingDrive] = useState(false);
  const [driveError, setDriveError] = useState<string | null>(null);
  const [docViewerTitle, setDocViewerTitle] = useState<string | null>(null);
  const [docViewerText, setDocViewerText] = useState<string>('');
  const [loadingDocText, setLoadingDocText] = useState(false);

  const activeShift = useMemo(
    () =>
      timeEntries.find(
        (entry) => entry.employeeUid === profile.uid && entry.status === 'active'
      ) ?? null,
    [timeEntries, profile.uid]
  );

  useEffect(() => {
    if (!activeShift || subTab !== 'employee-clock') return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [activeShift, subTab]);

  const myShiftHistory = useMemo(
    () =>
      [...timeEntries]
        .filter((e) => e.employeeUid === profile.uid)
        .sort((a, b) => b.clockInIso.localeCompare(a.clockInIso)),
    [timeEntries, profile.uid]
  );

  const handleClockIn = async () => {
    if (activeShift) return;
    setClockBusy(true);
    setClockMsg(null);
    try {
      const nowIso = new Date().toISOString();
      await addDoc(collection(db, 'timeEntries'), {
        employeeUid: profile.uid,
        employeeName: clampString(profile.displayName || profile.email, 120),
        employeeEmail: clampString(profile.email, 160),
        department,
        shiftType,
        clockInIso: nowIso,
        clockOutIso: '',
        totalHours: 0,
        notes: clampString(shiftNotes, 400),
        status: 'active',
        managerUids: managerUids.slice(0, 25),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setShiftNotes('');
      setClockMsg(`Clocked in to ${department} (${shiftType} shift).`);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'timeEntries');
    } finally {
      setClockBusy(false);
    }
  };

  const handleClockOut = async () => {
    if (!activeShift) return;
    setClockBusy(true);
    setClockMsg(null);
    try {
      const outDate = new Date();
      const startMs = Date.parse(activeShift.clockInIso);
      const rawHours = Number.isNaN(startMs)
        ? 0
        : (outDate.getTime() - startMs) / (1000 * 60 * 60);
      const totalHours = Math.max(0, Math.min(24, Number(rawHours.toFixed(2))));
      const combinedNotes = clampString(
        shiftNotes.trim()
          ? `${activeShift.notes ? `${activeShift.notes} · ` : ''}${shiftNotes.trim()}`
          : activeShift.notes,
        400
      );

      await updateDoc(doc(db, 'timeEntries', activeShift.id), {
        clockOutIso: outDate.toISOString(),
        totalHours,
        notes: combinedNotes,
        status: 'completed',
        updatedAt: serverTimestamp(),
      });
      setShiftNotes('');
      setClockMsg(`Clocked out cleanly. Recorded ${totalHours.toFixed(2)} hours.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `timeEntries/${activeShift.id}`);
    } finally {
      setClockBusy(false);
    }
  };

  const sortedRequests = useMemo(() => {
    const priorityRank: Record<ServicePriority, number> = {
      emergency: 0,
      high: 1,
      normal: 2,
      low: 3,
    };
    return [...requests]
      .filter((r) => {
        if (queueFilter === 'emergency') return r.priority === 'emergency';
        if (queueFilter === 'email_group') return r.source === 'email_group';
        if (queueFilter === 'open' || queueFilter === 'in_progress' || queueFilter === 'resolved') {
          return r.status === queueFilter;
        }
        return true;
      })
      .filter((r) => {
        if (!queueSearch.trim()) return true;
        const q = queueSearch.toLowerCase();
        return (
          r.title.toLowerCase().includes(q) ||
          r.description.toLowerCase().includes(q) ||
          r.suiteNumber.toLowerCase().includes(q) ||
          r.submittedByName.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const closedA = a.status === 'closed' || a.status === 'resolved' ? 1 : 0;
        const closedB = b.status === 'closed' || b.status === 'resolved' ? 1 : 0;
        if (closedA !== closedB) return closedA - closedB;
        return priorityRank[a.priority] - priorityRank[b.priority];
      });
  }, [requests, queueFilter, queueSearch]);

  const activeEmergencies = useMemo(
    () =>
      requests.filter(
        (r) =>
          r.priority === 'emergency' &&
          r.status !== 'resolved' &&
          r.status !== 'closed'
      ),
    [requests]
  );

  const handleSyncServiceEmails = async () => {
    setQueueError(null);
    setQueueNotice(null);
    if (!hasWorkspaceToken) {
      await onReconnectGoogle();
      return;
    }
    setSyncingGmail(true);
    try {
      const emails = await fetchServiceGroupEmails(siteConfig.serviceEmail);
      const existingIds = new Set(
        requests.map((r) => r.gmailMessageId).filter(Boolean)
      );
      let imported = 0;
      for (const msg of emails) {
        if (existingIds.has(msg.id)) continue;
        const senderMatch = msg.from.match(/^([^<]+)<([^>]+)>/);
        const senderName = clampString(
          (senderMatch ? senderMatch[1] : msg.from).trim() || 'Tenant Email',
          120
        );
        const senderEmail = clampString(
          (senderMatch ? senderMatch[2] : msg.from).trim() || siteConfig.serviceEmail,
          160
        );
        await addDoc(collection(db, 'serviceRequests'), {
          title: clampString(msg.subject || 'Service Email Inquiry', 160),
          description: clampString(
            msg.snippet || `Email received at ${siteConfig.serviceEmail} on ${msg.date}`,
            2500
          ),
          suiteNumber: 'Email Queue',
          category: 'Email Queue',
          priority: msg.isUrgent ? 'emergency' : 'normal',
          status: 'open',
          source: 'email_group',
          gmailMessageId: clampString(msg.id, 128),
          submittedByUid: profile.uid,
          submittedByEmail: senderEmail.length >= 3 ? senderEmail : siteConfig.serviceEmail,
          submittedByName: senderName.length >= 1 ? senderName : 'Email Sender',
          assignedToName: '',
          emergencyDispatched: false,
          emergencyDispatchNote: '',
          staffNotes: clampString(`Synced from ${siteConfig.serviceEmail} (${msg.date})`, 1000),
          staffUids: Array.from(new Set([...staffUids, profile.uid])).slice(0, 50),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        imported += 1;
      }
      setQueueNotice(
        imported > 0
          ? `Imported ${imported} new message${imported === 1 ? '' : 's'} from ${siteConfig.serviceEmail} into the queue.`
          : `Queue is up to date (${emails.length} recent ${siteConfig.serviceEmail} threads checked).`
      );
    } catch (err) {
      setQueueError(err instanceof Error ? err.message : 'Unable to sync Gmail queue.');
    } finally {
      setSyncingGmail(false);
    }
  };

  const openTicketEditor = (ticket: ServiceRequest) => {
    setEditingTicketId(ticket.id);
    setTicketDraftStatus(ticket.status);
    setTicketDraftPriority(ticket.priority);
    setTicketDraftAssignee(ticket.assignedToName || profile.displayName);
    setTicketDraftNotes(ticket.staffNotes);
  };

  const handleSaveTicket = async (ticket: ServiceRequest) => {
    setSavingTicket(true);
    try {
      await updateDoc(doc(db, 'serviceRequests', ticket.id), {
        status: ticketDraftStatus,
        priority: ticketDraftPriority,
        assignedToName: clampString(ticketDraftAssignee, 120),
        staffNotes: clampString(ticketDraftNotes, 1000),
        staffUids: Array.from(new Set([...staffUids, ...ticket.staffUids, profile.uid])).slice(0, 50),
        updatedAt: serverTimestamp(),
      });
      setEditingTicketId(null);
      setQueueNotice(`Updated ticket "${ticket.title}".`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `serviceRequests/${ticket.id}`);
    } finally {
      setSavingTicket(false);
    }
  };

  const handleDispatchEmergency = async (ticket: ServiceRequest) => {
    setSavingTicket(true);
    try {
      await updateDoc(doc(db, 'serviceRequests', ticket.id), {
        emergencyDispatched: true,
        emergencyDispatchNote: clampString(
          `Dispatched to ${siteConfig.emergencyPhone} Google Voice ring group by ${profile.displayName} at ${new Date().toLocaleTimeString()}`,
          300
        ),
        status: ticket.status === 'open' ? 'in_progress' : ticket.status,
        staffUids: Array.from(new Set([...staffUids, ...ticket.staffUids, profile.uid])).slice(0, 50),
        updatedAt: serverTimestamp(),
      });
      setQueueNotice(
        `Emergency dispatch logged for "${ticket.title}". Dial ${siteConfig.emergencyPhone} if immediate voice escalation is needed.`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `serviceRequests/${ticket.id}`);
    } finally {
      setSavingTicket(false);
    }
  };

  const handleSearchDrive = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setDriveError(null);
    if (!hasWorkspaceToken) {
      await onReconnectGoogle();
      return;
    }
    setSearchingDrive(true);
    try {
      const files = await searchDriveFiles(driveQuery);
      setDriveFiles(files);
    } catch (err) {
      setDriveError(err instanceof Error ? err.message : 'Unable to search Google Drive.');
    } finally {
      setSearchingDrive(false);
    }
  };

  const handleOpenGoogleDoc = async (docId: string, fallbackTitle: string) => {
    setDriveError(null);
    if (!hasWorkspaceToken) {
      await onReconnectGoogle();
      return;
    }
    setLoadingDocText(true);
    setDocViewerTitle(fallbackTitle);
    setDocViewerText('');
    try {
      const result = await fetchGoogleDocContent(docId);
      setDocViewerTitle(result.title);
      setDocViewerText(result.text);
    } catch (err) {
      setDocViewerTitle(null);
      setDriveError(err instanceof Error ? err.message : 'Unable to read Google Doc.');
    } finally {
      setLoadingDocText(false);
    }
  };

  // =========================================================================
  // 1. MULTI-DEPARTMENT TIME CLOCK
  // =========================================================================
  if (subTab === 'employee-clock') {
    const weeklyHours = myShiftHistory.reduce((acc, s) => acc + (s.totalHours || 0), 0);

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200/80 dark:border-white/[0.08] pb-4">
          <div>
            <h2 className="text-2xl font-semibold text-slate-950 dark:text-white flex items-center gap-2">
              <Clock className="w-5 h-5 text-blue-600 dark:text-blue-400" />
              Employee Multi-Department Time Clock
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Clock in across Engineering, Security, Janitorial, Management, or Concierge shifts.
            </p>
          </div>
          <button
            type="button"
            onClick={onToggleDarkMode}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.05] whitespace-nowrap"
          >
            {darkMode ? (
              <>
                <Sun className="w-3.5 h-3.5 text-blue-400" />
                Daylight Mode
              </>
            ) : (
              <>
                <Moon className="w-3.5 h-3.5 text-blue-600" />
                Night Shift Dark Mode
              </>
            )}
          </button>
        </div>

        {clockMsg && (
          <div className="rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/30 px-4 py-3 text-sm text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{clockMsg}</span>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Punch Card */}
          <div className="lg:col-span-5 rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#10141D] p-6 space-y-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Current Shift Status
              </span>
              <span
                className={`text-xs font-semibold uppercase ${
                  activeShift
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {activeShift ? `Clocked In · ${activeShift.department}` : 'Off Shift'}
              </span>
            </div>

            {activeShift ? (
              <div className="rounded-xl border border-emerald-300 dark:border-emerald-900 bg-emerald-50/60 dark:bg-emerald-950/25 p-5 space-y-2">
                <p className="text-xs text-emerald-800 dark:text-emerald-300">
                  {activeShift.department} · {activeShift.shiftType.toUpperCase()} SHIFT
                </p>
                <p className="text-4xl font-semibold font-mono-tabular text-slate-950 dark:text-white">
                  {formatElapsed(activeShift.clockInIso, nowMs)}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 font-mono-tabular">
                  Started {new Date(activeShift.clockInIso).toLocaleTimeString()}
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Department
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {STAFF_DEPARTMENTS.map((dept) => (
                      <button
                        key={dept}
                        type="button"
                        onClick={() => setDepartment(dept)}
                        className={`py-2 px-3 rounded-lg text-xs font-medium border transition-colors ${
                          department === dept
                            ? 'bg-slate-950 text-white dark:bg-white dark:text-slate-950 border-transparent'
                            : 'border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-zinc-50 dark:hover:bg-zinc-800/60'
                        }`}
                      >
                        {dept}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Shift Schedule
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {(['day', 'swing', 'night'] as const).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setShiftType(st)}
                        className={`py-2 rounded-lg text-xs font-medium capitalize border transition-colors ${
                          shiftType === st
                            ? 'bg-slate-950 text-white dark:bg-white dark:text-slate-950 border-transparent'
                            : 'border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {st} Shift
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Shift Handoff Notes (Optional)
              </label>
              <textarea
                rows={2}
                value={shiftNotes}
                onChange={(e) => setShiftNotes(e.target.value)}
                placeholder="Boiler check completed, lobby patrols, contractor access..."
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090B10] text-slate-950 dark:text-white"
              />
            </div>

            {activeShift ? (
              <button
                type="button"
                disabled={clockBusy}
                onClick={handleClockOut}
                className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-lg bg-red-700 hover:bg-red-800 text-white text-sm font-medium disabled:opacity-60"
              >
                <Square className="w-4 h-4" />
                {clockBusy ? 'Recording Clock Out...' : 'Clock Out of Shift'}
              </button>
            ) : (
              <button
                type="button"
                disabled={clockBusy}
                onClick={handleClockIn}
                className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-lg bg-slate-950 text-white dark:bg-white dark:text-slate-950 text-sm font-medium hover:opacity-90 disabled:opacity-60"
              >
                <Play className="w-4 h-4" />
                {clockBusy ? 'Clocking In...' : `Clock In (${department})`}
              </button>
            )}
          </div>

          {/* Shift History */}
          <div className="lg:col-span-7 rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#10141D] p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-lg font-semibold text-slate-950 dark:text-white">
                Your Recorded Shifts
              </h3>
              <span className="text-xs font-mono-tabular text-slate-500 dark:text-slate-400">
                Total Logged: {weeklyHours.toFixed(2)} hrs
              </span>
            </div>

            {myShiftHistory.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">
                No time entries recorded yet. Select a department and clock in to begin.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200/80 dark:border-white/[0.08] text-slate-500 dark:text-slate-400">
                    <tr>
                      <th className="py-2 pr-3 font-medium">Department</th>
                      <th className="py-2 pr-3 font-medium">Shift</th>
                      <th className="py-2 pr-3 font-medium">Clock In</th>
                      <th className="py-2 pr-3 font-medium">Clock Out</th>
                      <th className="py-2 pr-3 font-medium text-right">Hours</th>
                      <th className="py-2 font-medium text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/80 dark:divide-white/[0.06]">
                    {myShiftHistory.map((s) => (
                      <tr key={s.id}>
                        <td className="py-2.5 pr-3 font-medium text-slate-950 dark:text-white">
                          {s.department}
                        </td>
                        <td className="py-2.5 pr-3 capitalize text-slate-600 dark:text-slate-400">
                          {s.shiftType}
                        </td>
                        <td className="py-2.5 pr-3 font-mono-tabular text-slate-600 dark:text-slate-300">
                          {new Date(s.clockInIso).toLocaleString([], {
                            month: 'short',
                            day: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </td>
                        <td className="py-2.5 pr-3 font-mono-tabular text-slate-600 dark:text-slate-300">
                          {s.clockOutIso
                            ? new Date(s.clockOutIso).toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit',
                              })
                            : 'Active'}
                        </td>
                        <td className="py-2.5 pr-3 text-right font-mono-tabular text-slate-950 dark:text-white">
                          {s.totalHours.toFixed(2)}
                        </td>
                        <td className="py-2.5 text-right capitalize font-medium text-blue-600 dark:text-blue-400">
                          {s.status}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // 2. SERVICE QUEUE + GMAIL EMAIL GROUP + 971-225-0017 GOOGLE VOICE DISPATCH
  // =========================================================================
  if (subTab === 'employee-queue') {
    const emergencyTelHref = `tel:+1${siteConfig.emergencyPhone.replace(/[^0-9]/g, '')}`;

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200/80 dark:border-white/[0.08] pb-4">
          <div>
            <h2 className="text-2xl font-semibold text-slate-950 dark:text-white flex items-center gap-2">
              <Wrench className="w-5 h-5 text-blue-600 dark:text-blue-400" />
              Service Request & Email Queue
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Manage tenant work orders, import {siteConfig.serviceEmail} threads, and dispatch emergencies.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleSyncServiceEmails}
              disabled={syncingGmail}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-slate-950 text-white dark:bg-white dark:text-slate-950 text-xs font-medium hover:opacity-90 disabled:opacity-60 whitespace-nowrap"
            >
              <Mail className="w-3.5 h-3.5" />
              {syncingGmail
                ? 'Syncing Gmail...'
                : hasWorkspaceToken
                ? `Sync ${siteConfig.serviceEmail}`
                : 'Connect Gmail Queue'}
            </button>
            <a
              href={emergencyTelHref}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-red-700 hover:bg-red-800 text-white text-xs font-semibold font-mono-tabular whitespace-nowrap"
            >
              <PhoneCall className="w-3.5 h-3.5" />
              Call {siteConfig.emergencyPhone}
            </a>
          </div>
        </div>

        {activeEmergencies.length > 0 && (
          <div className="rounded-xl border border-red-300 dark:border-red-900 bg-red-50/90 dark:bg-red-950/35 p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-sm font-semibold text-red-800 dark:text-red-300">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                {activeEmergencies.length} Active Emergency Ticket
                {activeEmergencies.length === 1 ? '' : 's'} Requiring Priority Dispatch
              </div>
              <p className="text-xs text-red-700 dark:text-red-300">
                Ring the on-call cell group at {siteConfig.emergencyPhone} via Google Voice if not yet acknowledged.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <a
                href={emergencyTelHref}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-red-700 text-white text-xs font-semibold font-mono-tabular"
              >
                <PhoneCall className="w-3.5 h-3.5" />
                Dial {siteConfig.emergencyPhone}
              </a>
              <a
                href="https://voice.google.com/u/0/calls"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-red-300 dark:border-red-800 text-xs font-medium text-red-800 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-950/50"
              >
                Google Voice Web
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </div>
        )}

        {queueNotice && (
          <div className="rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/30 px-4 py-3 text-sm text-emerald-800 dark:text-emerald-300">
            {queueNotice}
          </div>
        )}
        {queueError && (
          <div className="rounded-lg border border-red-200 dark:border-red-900 bg-red-50/70 dark:bg-red-950/30 px-4 py-3 text-sm text-red-800 dark:text-red-300">
            {queueError}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={queueSearch}
              onChange={(e) => setQueueSearch(e.target.value)}
              placeholder="Search suite, subject, tenant..."
              className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090B10] text-slate-950 dark:text-white"
            />
          </div>
          <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#090B10] border border-slate-200/80 dark:border-white/[0.08]">
            {(
              [
                ['all', 'All'],
                ['emergency', 'Emergency'],
                ['open', 'Open'],
                ['in_progress', 'In Progress'],
                ['resolved', 'Resolved'],
                ['email_group', 'Email Queue'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setQueueFilter(key)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
                  queueFilter === key
                    ? 'bg-white dark:bg-slate-800 text-zinc-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-3">
          {sortedRequests.length === 0 ? (
            <div className="rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#10141D] p-8 text-center text-sm text-slate-500 dark:text-slate-400">
              No matching service requests in the queue.
            </div>
          ) : (
            sortedRequests.map((ticket) => {
              const isEditing = editingTicketId === ticket.id;
              const lockedClosed =
                ticket.status === 'closed' && profile.role !== 'admin';

              return (
                <article
                  key={ticket.id}
                  className={`rounded-xl border p-5 space-y-3 ${
                    ticket.priority === 'emergency' && ticket.status !== 'closed'
                      ? 'border-red-300 dark:border-red-900 bg-red-50/40 dark:bg-red-950/15'
                      : 'border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#10141D]'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span
                          className={`font-semibold uppercase ${
                            ticket.priority === 'emergency'
                              ? 'text-red-700 dark:text-red-400'
                              : ticket.priority === 'high'
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-blue-600 dark:text-blue-400'
                          }`}
                        >
                          {ticket.priority}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="uppercase text-slate-600 dark:text-slate-300 font-medium">
                          {ticket.status.replace('_', ' ')}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-tabular text-slate-500 dark:text-slate-400">
                          {ticket.suiteNumber}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="text-slate-500 dark:text-slate-400">
                          {ticket.source === 'email_group'
                            ? siteConfig.serviceEmail
                            : ticket.category}
                        </span>
                      </div>
                      <h3 className="text-base font-semibold text-slate-950 dark:text-white">
                        {ticket.title}
                      </h3>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {ticket.priority === 'emergency' && (
                        <>
                          <a
                            href={emergencyTelHref}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-700 text-white text-xs font-medium font-mono-tabular"
                          >
                            <PhoneCall className="w-3.5 h-3.5" />
                            Call {siteConfig.emergencyPhone}
                          </a>
                          {!ticket.emergencyDispatched && !lockedClosed && (
                            <button
                              type="button"
                              disabled={savingTicket}
                              onClick={() => void handleDispatchEmergency(ticket)}
                              className="px-3 py-1.5 rounded-lg border border-red-300 dark:border-red-800 text-xs font-medium text-red-700 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-950/40"
                            >
                              Log Voice Dispatch
                            </button>
                          )}
                        </>
                      )}
                      {!lockedClosed && (
                        <button
                          type="button"
                          onClick={() =>
                            isEditing
                              ? setEditingTicketId(null)
                              : openTicketEditor(ticket)
                          }
                          className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.05]"
                        >
                          {isEditing ? 'Close Editor' : 'Update Ticket'}
                        </button>
                      )}
                    </div>
                  </div>

                  <p className="text-sm text-slate-600 dark:text-slate-300">
                    {ticket.description}
                  </p>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                    <span>
                      From: {ticket.submittedByName} ({ticket.submittedByEmail})
                    </span>
                    {ticket.assignedToName && <span>Assigned: {ticket.assignedToName}</span>}
                    {ticket.emergencyDispatched && (
                      <span className="text-emerald-700 dark:text-emerald-400">
                        {ticket.emergencyDispatchNote || 'Emergency Google Voice dispatched'}
                      </span>
                    )}
                  </div>

                  {ticket.staffNotes && !isEditing && (
                    <div className="rounded-lg bg-slate-50/70 dark:bg-[#090B10] border border-slate-200/80 dark:border-white/[0.08] px-3.5 py-2 text-xs text-slate-700 dark:text-slate-300">
                      <span className="font-semibold">Staff Note:</span> {ticket.staffNotes}
                    </div>
                  )}

                  {isEditing && (
                    <div className="pt-3 border-t border-slate-200/80 dark:border-white/[0.08] grid grid-cols-1 md:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                          Status
                        </label>
                        <select
                          value={ticketDraftStatus}
                          onChange={(e) =>
                            setTicketDraftStatus(e.target.value as ServiceStatus)
                          }
                          className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090B10] text-slate-950 dark:text-white"
                        >
                          <option value="open">Open</option>
                          <option value="in_progress">In Progress</option>
                          <option value="resolved">Resolved</option>
                          <option value="closed">Closed</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                          Priority
                        </label>
                        <select
                          value={ticketDraftPriority}
                          onChange={(e) =>
                            setTicketDraftPriority(e.target.value as ServicePriority)
                          }
                          className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090B10] text-slate-950 dark:text-white"
                        >
                          <option value="low">Low</option>
                          <option value="normal">Normal</option>
                          <option value="high">High</option>
                          <option value="emergency">Emergency</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                          Assigned Staff
                        </label>
                        <input
                          type="text"
                          value={ticketDraftAssignee}
                          onChange={(e) => setTicketDraftAssignee(e.target.value)}
                          className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090B10] text-slate-950 dark:text-white"
                        />
                      </div>
                      <div className="md:col-span-3">
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                          Engineering / Shift Notes
                        </label>
                        <textarea
                          rows={2}
                          value={ticketDraftNotes}
                          onChange={(e) => setTicketDraftNotes(e.target.value)}
                          className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090B10] text-slate-950 dark:text-white"
                        />
                      </div>
                      <div className="md:col-span-3 flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingTicketId(null)}
                          className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={savingTicket}
                          onClick={() => void handleSaveTicket(ticket)}
                          className="px-4 py-1.5 rounded-lg bg-slate-950 text-white dark:bg-white dark:text-slate-950 text-xs font-medium"
                        >
                          {savingTicket ? 'Saving...' : 'Save Ticket Update'}
                        </button>
                      </div>
                    </div>
                  )}
                </article>
              );
            })
          )}
        </div>
      </div>
    );
  }

  // =========================================================================
  // 3. GOOGLE DOCS & DRIVE VIEWER (LEASING INFO, BLUEPRINTS, CONTRACTS)
  // =========================================================================
  const filteredDocs = documents.filter((d) =>
    docTypeFilter === 'All' ? true : d.docType === docTypeFilter
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200/80 dark:border-white/[0.08] pb-4">
        <div>
          <h2 className="text-2xl font-semibold text-slate-950 dark:text-white flex items-center gap-2">
            <FileText className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            Blueprints, Leasing Info & Contracts (Google Docs / Drive)
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Access building floor plans, active lease summaries, service contracts, and live Google Drive documents.
          </p>
        </div>
      </div>

      {driveError && (
        <div className="rounded-lg border border-red-200 dark:border-red-900 bg-red-50/70 dark:bg-red-950/30 px-4 py-3 text-sm text-red-800 dark:text-red-300">
          {driveError}
        </div>
      )}

      {/* Curated Building Vault */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-lg font-semibold text-slate-950 dark:text-white">
            Building Document Vault
          </h3>
          <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#090B10] border border-slate-200/80 dark:border-white/[0.08]">
            {['All', 'Leasing Info', 'Blueprint', 'Contract', 'Handbook'].map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setDocTypeFilter(cat)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
                  docTypeFilter === cat
                    ? 'bg-white dark:bg-slate-800 text-zinc-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredDocs.map((d) => (
            <div
              key={d.id}
              className="rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#10141D] p-5 flex flex-col justify-between gap-4"
            >
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span className="font-semibold text-blue-600 dark:text-blue-400">
                    {d.docType}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{d.floorTag}</span>
                  <span aria-hidden="true">·</span>
                  <span className="capitalize">{d.visibility}</span>
                </div>
                <h4 className="text-base font-semibold text-slate-950 dark:text-white">
                  {d.title}
                </h4>
                <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  {d.summary}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {d.googleFileId && (
                  <button
                    type="button"
                    onClick={() => void handleOpenGoogleDoc(d.googleFileId, d.title)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-950 text-white dark:bg-white dark:text-slate-950 text-xs font-medium"
                  >
                    Read Google Doc
                  </button>
                )}
                {d.externalUrl && (
                  <a
                    href={d.externalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.05]"
                  >
                    Open Attachment
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Live Google Drive Search */}
      <div className="rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#10141D] p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-lg font-semibold text-slate-950 dark:text-white flex items-center gap-2">
              <FolderSearch className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              Live Google Drive Search
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Search your connected Google Drive for blueprints, lease exhibits, and service contracts.
            </p>
          </div>
          {!hasWorkspaceToken && (
            <button
              type="button"
              onClick={onReconnectGoogle}
              className="px-3 py-1.5 rounded-lg bg-slate-950 text-white dark:bg-white dark:text-slate-950 text-xs font-medium"
            >
              Connect Google Drive
            </button>
          )}
        </div>

        <form onSubmit={handleSearchDrive} className="flex flex-wrap gap-2">
          <input
            type="text"
            value={driveQuery}
            onChange={(e) => setDriveQuery(e.target.value)}
            placeholder="Search blueprints, leasing, elevator contract..."
            className="flex-1 min-w-[220px] px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090B10] text-slate-950 dark:text-white"
          />
          <button
            type="submit"
            disabled={searchingDrive}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-950 text-white dark:bg-white dark:text-slate-950 text-xs font-medium hover:opacity-90"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${searchingDrive ? 'animate-spin' : ''}`} />
            {searchingDrive ? 'Searching...' : 'Search Drive'}
          </button>
        </form>

        {driveFiles.length > 0 && (
          <div className="divide-y divide-slate-200/80 dark:divide-white/[0.06]">
            {driveFiles.map((file) => {
              const isGoogleDoc =
                file.mimeType === 'application/vnd.google-apps.document';
              return (
                <div
                  key={file.id}
                  className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-medium text-slate-950 dark:text-white truncate">
                      {file.name}
                    </p>
                    <p className="text-slate-500 dark:text-slate-400">
                      {isGoogleDoc ? 'Google Doc' : file.mimeType.split('.').pop()}
                      {file.modifiedTime
                        ? ` · Modified ${new Date(file.modifiedTime).toLocaleDateString()}`
                        : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {isGoogleDoc && (
                      <button
                        type="button"
                        onClick={() => void handleOpenGoogleDoc(file.id, file.name)}
                        className="px-2.5 py-1 rounded bg-slate-950 text-white dark:bg-white dark:text-slate-950 font-medium"
                      >
                        Preview Doc
                      </button>
                    )}
                    {file.webViewLink && (
                      <a
                        href={file.webViewLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300"
                      >
                        Open
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Inline Google Docs Reader Modal */}
      {docViewerTitle && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-w-2xl w-full max-h-[82vh] flex flex-col rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#10141D] shadow-xl">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200/80 dark:border-white/[0.08]">
              <h3 className="text-lg font-semibold text-slate-950 dark:text-white truncate">
                {docViewerTitle}
              </h3>
              <button
                type="button"
                onClick={() => setDocViewerTitle(null)}
                className="p-1.5 rounded text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 overflow-y-auto text-sm leading-relaxed text-slate-700 dark:text-slate-300 whitespace-pre-wrap">
              {loadingDocText ? 'Loading Google Doc content...' : docViewerText}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
