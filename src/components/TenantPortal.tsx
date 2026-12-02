import React, { useMemo, useState } from 'react';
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
  CalendarEventSummary,
  createConferenceCalendarEvent,
  deleteConferenceCalendarEvent,
  listUpcomingCalendarEvents,
} from '../lib/workspaceApi';
import { BUILDING_PHOTOS } from '../data/seedData';
import {
  ConferenceBooking,
  HandbookSection,
  ServiceCategory,
  ServicePriority,
  ServiceRequest,
  SiteConfig,
  UserProfile,
} from '../types';
import { ConfirmDialog } from './ConfirmDialog';
import {
  BookOpen,
  Calendar,
  CheckCircle2,
  ExternalLink,
  FileText,
  PhoneCall,
  RefreshCw,
  Search,
  Trash2,
  Wrench,
} from 'lucide-react';

interface TenantPortalProps {
  subTab: 'tenant-handbook' | 'tenant-conference' | 'tenant-service';
  profile: UserProfile;
  siteConfig: SiteConfig;
  handbook: HandbookSection[];
  bookings: ConferenceBooking[];
  requests: ServiceRequest[];
  staffUids: string[];
  hasWorkspaceToken: boolean;
  onReconnectGoogle: () => Promise<void>;
}

const CONFERENCE_ROOMS = [
  'Pacific Boardroom (2F · 20+ Seats · Smart TV & Mini-Kitchen)',
  'Roof Garden Terrace Pavilion (11F · Outdoor)',
];

export const TenantPortal: React.FC<TenantPortalProps> = ({
  subTab,
  profile,
  siteConfig,
  handbook,
  bookings,
  requests,
  staffUids,
  hasWorkspaceToken,
  onReconnectGoogle,
}) => {
  // Handbook search
  const [hbSearch, setHbSearch] = useState('');
  const [hbCategory, setHbCategory] = useState('All');

  // Conference Booking form
  const [roomName, setRoomName] = useState(CONFERENCE_ROOMS[0]);
  const [meetingTitle, setMeetingTitle] = useState('');
  const [bookingSuite, setBookingSuite] = useState(profile.suiteNumber || 'Suite 300');
  const [bookingDate, setBookingDate] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [startTime, setStartTime] = useState('10:00');
  const [endTime, setEndTime] = useState('11:00');
  const [attendeesCount, setAttendeesCount] = useState(8);
  const [syncToGoogleCal, setSyncToGoogleCal] = useState(true);
  const [bookingBusy, setBookingBusy] = useState(false);
  const [bookingMsg, setBookingMsg] = useState<string | null>(null);
  const [bookingErr, setBookingErr] = useState<string | null>(null);
  const [calendarEvents, setCalendarEvents] = useState<CalendarEventSummary[]>([]);
  const [loadingCal, setLoadingCal] = useState(false);

  // Confirm dialogs for Google Calendar mutations
  const [confirmCreateOpen, setConfirmCreateOpen] = useState(false);
  const [cancelTarget, setCancelTarget] = useState<ConferenceBooking | null>(null);

  // Service request form
  const [reqTitle, setReqTitle] = useState('');
  const [reqSuite, setReqSuite] = useState(profile.suiteNumber || 'Suite 300');
  const [reqCategory, setReqCategory] = useState<ServiceCategory>('General');
  const [reqPriority, setReqPriority] = useState<ServicePriority>('normal');
  const [reqDesc, setReqDesc] = useState('');
  const [reqBusy, setReqBusy] = useState(false);
  const [reqFeedback, setReqFeedback] = useState<string | null>(null);

  const hbCategories = useMemo(
    () => ['All', ...Array.from(new Set(handbook.map((h) => h.category)))],
    [handbook]
  );

  const filteredHandbook = useMemo(() => {
    return [...handbook]
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .filter((sec) => {
        if (hbCategory !== 'All' && sec.category !== hbCategory) return false;
        if (hbSearch.trim()) {
          const q = hbSearch.toLowerCase();
          return (
            sec.title.toLowerCase().includes(q) ||
            sec.content.toLowerCase().includes(q) ||
            sec.category.toLowerCase().includes(q)
          );
        }
        return true;
      });
  }, [handbook, hbCategory, hbSearch]);

  const activeBookings = useMemo(
    () =>
      [...bookings]
        .filter((b) => b.status === 'confirmed')
        .sort((a, b) => `${a.date} ${a.startTime}`.localeCompare(`${b.date} ${b.startTime}`)),
    [bookings]
  );

  const myRequests = useMemo(
    () =>
      [...requests]
        .filter((r) => r.submittedByUid === profile.uid)
        .sort((a, b) => (a.priority === 'emergency' ? -1 : b.priority === 'emergency' ? 1 : 0)),
    [requests, profile.uid]
  );

  const handleLoadCalendarEvents = async () => {
    setBookingErr(null);
    if (!hasWorkspaceToken) {
      await onReconnectGoogle();
      return;
    }
    setLoadingCal(true);
    try {
      const items = await listUpcomingCalendarEvents();
      setCalendarEvents(items);
    } catch (err) {
      setBookingErr(err instanceof Error ? err.message : 'Unable to read Google Calendar.');
    } finally {
      setLoadingCal(false);
    }
  };

  const executeBooking = async () => {
    setConfirmCreateOpen(false);
    setBookingErr(null);
    setBookingMsg(null);

    const conflict = activeBookings.find(
      (b) =>
        b.roomName === roomName &&
        b.date === bookingDate &&
        !(endTime <= b.startTime || startTime >= b.endTime)
    );
    if (conflict) {
      setBookingErr(
        `Time conflict with "${conflict.title}" (${conflict.startTime}–${conflict.endTime}).`
      );
      return;
    }

    setBookingBusy(true);
    try {
      let gcalId = '';
      if (syncToGoogleCal && hasWorkspaceToken) {
        const created = await createConferenceCalendarEvent({
          summary: `${meetingTitle.trim()} (${bookingSuite.trim()})`,
          description: `Pacific Building Conference Reservation\nRoom: ${roomName}\nSuite: ${bookingSuite}\nBooked by: ${profile.displayName} (${profile.email})`,
          location: `520 SW Yamhill St, Portland, OR — ${roomName}`,
          date: bookingDate,
          startTime,
          endTime,
        });
        gcalId = created.id;
      }

      const payload = {
        roomName: clampString(roomName, 100),
        title: clampString(meetingTitle, 140),
        suiteNumber: clampString(bookingSuite || 'Tenant', 32),
        date: clampString(bookingDate, 20),
        startTime: clampString(startTime, 16),
        endTime: clampString(endTime, 16),
        attendeesCount: Math.max(1, Math.min(60, Number(attendeesCount) || 1)),
        googleCalendarEventId: clampString(gcalId, 200),
        bookedByUid: profile.uid,
        bookedByName: clampString(profile.displayName || 'Tenant', 120),
        status: 'confirmed',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      await addDoc(collection(db, 'conferenceBookings'), payload);
      setMeetingTitle('');
      setBookingMsg(
        gcalId
          ? 'Conference room reserved and synced to your Google Calendar.'
          : 'Conference room reserved in the building schedule.'
      );
      if (syncToGoogleCal && hasWorkspaceToken) {
        void handleLoadCalendarEvents();
      }
    } catch (err) {
      if (err instanceof Error && err.message.includes('Missing or insufficient permissions')) {
        handleFirestoreError(err, OperationType.CREATE, 'conferenceBookings');
      }
      setBookingErr(err instanceof Error ? err.message : 'Reservation failed.');
    } finally {
      setBookingBusy(false);
    }
  };

  const executeCancelBooking = async () => {
    if (!cancelTarget) return;
    const target = cancelTarget;
    setCancelTarget(null);
    setBookingBusy(true);
    setBookingErr(null);
    try {
      if (target.googleCalendarEventId && hasWorkspaceToken) {
        await deleteConferenceCalendarEvent(target.googleCalendarEventId);
      }
      await updateDoc(doc(db, 'conferenceBookings', target.id), {
        status: 'cancelled',
        updatedAt: serverTimestamp(),
      });
      setBookingMsg('Reservation cancelled.');
    } catch (err) {
      if (err instanceof Error && err.message.includes('Missing or insufficient permissions')) {
        handleFirestoreError(err, OperationType.UPDATE, `conferenceBookings/${target.id}`);
      }
      setBookingErr(err instanceof Error ? err.message : 'Unable to cancel reservation.');
    } finally {
      setBookingBusy(false);
    }
  };

  const handleSubmitServiceRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reqTitle.trim() || !reqDesc.trim()) return;
    setReqBusy(true);
    setReqFeedback(null);

    try {
      await addDoc(collection(db, 'serviceRequests'), {
        title: clampString(reqTitle, 160),
        description: clampString(reqDesc, 2500),
        suiteNumber: clampString(reqSuite || 'Lobby', 32),
        category: reqCategory,
        priority: reqPriority,
        status: 'open',
        source: 'portal',
        gmailMessageId: '',
        submittedByUid: profile.uid,
        submittedByEmail: clampString(profile.email, 160),
        submittedByName: clampString(profile.displayName || profile.email, 120),
        assignedToName: '',
        emergencyDispatched: false,
        emergencyDispatchNote: '',
        staffNotes: '',
        staffUids: staffUids.slice(0, 50),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      setReqTitle('');
      setReqDesc('');
      setReqFeedback(
        reqPriority === 'emergency'
          ? `Emergency request logged! Please also call ${siteConfig.emergencyPhone} immediately to reach the Google Voice on-call group.`
          : 'Service request added to the building engineering queue.'
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'serviceRequests');
    } finally {
      setReqBusy(false);
    }
  };

  if (subTab === 'tenant-handbook') {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200/80 dark:border-white/[0.08] pb-4">
          <div>
            <h2 className="text-2xl font-semibold text-slate-950 dark:text-white flex items-center gap-2">
              <BookOpen className="w-5 h-5 text-blue-600 dark:text-blue-400" />
              Tenant Handbook & Building Rules
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Official operational guidelines for {siteConfig.buildingName} tenants.
            </p>
          </div>
          <a
            href={BUILDING_PHOTOS.historicArchivePdf}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.05] whitespace-nowrap"
          >
            <FileText className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
            Historic Building Record (PDF)
          </a>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={hbSearch}
              onChange={(e) => setHbSearch(e.target.value)}
              placeholder="Search handbook policies..."
              className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090B10] text-slate-950 dark:text-white"
            />
          </div>
          <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#090B10] border border-slate-200/80 dark:border-white/[0.08]">
            {hbCategories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setHbCategory(cat)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
                  hbCategory === cat
                    ? 'bg-white dark:bg-slate-800 text-zinc-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-4">
          {filteredHandbook.map((sec) => (
            <article
              key={sec.id}
              className="rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#10141D] p-6 space-y-2"
            >
              <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span className="font-mono-tabular font-semibold text-blue-600 dark:text-blue-400">
                  Section {sec.sectionNumber}
                </span>
                <span aria-hidden="true">·</span>
                <span>{sec.category}</span>
              </div>
              <h3 className="text-lg font-semibold text-slate-950 dark:text-white">
                {sec.title}
              </h3>
              <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                {sec.content}
              </p>
            </article>
          ))}
        </div>
      </div>
    );
  }

  if (subTab === 'tenant-conference') {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200/80 dark:border-white/[0.08] pb-4">
          <div>
            <h2 className="text-2xl font-semibold text-slate-950 dark:text-white flex items-center gap-2">
              <Calendar className="w-5 h-5 text-blue-600 dark:text-blue-400" />
              Conference Room Reservation (Google Calendar)
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Reserve the 2nd Floor Pacific Boardroom (20+ capacity, Smart TV & mini-kitchen) or Roof Garden Pavilion.
            </p>
          </div>
          <button
            type="button"
            onClick={handleLoadCalendarEvents}
            disabled={loadingCal}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.05] whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingCal ? 'animate-spin' : ''}`} />
            {hasWorkspaceToken ? 'Sync My Google Calendar' : 'Connect Google Calendar'}
          </button>
        </div>

        {bookingMsg && (
          <div className="rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/30 px-4 py-3 text-sm text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{bookingMsg}</span>
          </div>
        )}
        {bookingErr && (
          <div className="rounded-lg border border-red-200 dark:border-red-900 bg-red-50/70 dark:bg-red-950/30 px-4 py-3 text-sm text-red-800 dark:text-red-300">
            {bookingErr}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Reservation Form */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!meetingTitle.trim()) return;
              if (syncToGoogleCal) {
                setConfirmCreateOpen(true);
              } else {
                void executeBooking();
              }
            }}
            className="lg:col-span-5 rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#10141D] p-6 space-y-4"
          >
            <h3 className="text-lg font-semibold text-slate-950 dark:text-white">
              New Reservation
            </h3>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Room
              </label>
              <select
                value={roomName}
                onChange={(e) => setRoomName(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090B10] text-slate-950 dark:text-white"
              >
                {CONFERENCE_ROOMS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Meeting Title
              </label>
              <input
                type="text"
                required
                value={meetingTitle}
                onChange={(e) => setMeetingTitle(e.target.value)}
                placeholder="Quarterly Design Review"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090B10] text-slate-950 dark:text-white"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Tenant Suite
                </label>
                <input
                  type="text"
                  required
                  value={bookingSuite}
                  onChange={(e) => setBookingSuite(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090B10] text-slate-950 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Attendees
                </label>
                <input
                  type="number"
                  min={1}
                  max={60}
                  value={attendeesCount}
                  onChange={(e) => setAttendeesCount(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090B10] text-slate-950 dark:text-white font-mono-tabular"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Date
              </label>
              <input
                type="date"
                required
                value={bookingDate}
                onChange={(e) => setBookingDate(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090B10] text-slate-950 dark:text-white font-mono-tabular"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Start Time
                </label>
                <input
                  type="time"
                  required
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090B10] text-slate-950 dark:text-white font-mono-tabular"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  End Time
                </label>
                <input
                  type="time"
                  required
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090B10] text-slate-950 dark:text-white font-mono-tabular"
                />
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 pt-1">
              <input
                type="checkbox"
                checked={syncToGoogleCal}
                onChange={(e) => setSyncToGoogleCal(e.target.checked)}
                className="rounded accent-blue-600"
              />
              Create event on my Google Calendar
            </label>

            <button
              type="submit"
              disabled={bookingBusy}
              className="w-full py-2.5 rounded-lg bg-slate-950 text-white dark:bg-white dark:text-slate-950 text-sm font-medium hover:opacity-90 disabled:opacity-60"
            >
              {bookingBusy ? 'Booking...' : 'Reserve Conference Room'}
            </button>
          </form>

          {/* Building Schedule & Google Calendar Events */}
          <div className="lg:col-span-7 space-y-6">
            <div className="rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#10141D] p-6 space-y-4">
              <h3 className="text-lg font-semibold text-slate-950 dark:text-white">
                Confirmed Building Reservations
              </h3>
              {activeBookings.length === 0 ? (
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  No upcoming reservations yet. Use the form to book the Pacific Boardroom.
                </p>
              ) : (
                <div className="divide-y divide-slate-200/80 dark:divide-white/[0.06]">
                  {activeBookings.map((b) => {
                    const canCancel =
                      b.bookedByUid === profile.uid ||
                      profile.role === 'admin' ||
                      profile.role === 'management';
                    return (
                      <div
                        key={b.id}
                        className="py-3.5 flex flex-wrap items-center justify-between gap-3"
                      >
                        <div className="space-y-0.5">
                          <p className="text-sm font-semibold text-slate-950 dark:text-white">
                            {b.title}
                          </p>
                          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                            <span className="font-mono-tabular">{b.date}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono-tabular">
                              {b.startTime}–{b.endTime}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{b.suiteNumber}</span>
                            <span aria-hidden="true">·</span>
                            <span>{b.attendeesCount} guests</span>
                            {b.googleCalendarEventId && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-emerald-700 dark:text-emerald-400">
                                  Synced to Google Calendar
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                        {canCancel && (
                          <button
                            type="button"
                            onClick={() => setCancelTarget(b)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-800 text-xs text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Cancel
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Live Google Calendar Events Panel */}
            <div className="rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#10141D] p-6 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-semibold text-slate-950 dark:text-white">
                  Your Google Calendar Upcoming Schedule
                </h3>
                {!hasWorkspaceToken && (
                  <button
                    type="button"
                    onClick={onReconnectGoogle}
                    className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
                  >
                    Authorize Google Calendar
                  </button>
                )}
              </div>
              {calendarEvents.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Click "Sync My Google Calendar" above to view your live Google Calendar schedule alongside building reservations.
                </p>
              ) : (
                <div className="divide-y divide-slate-200/80 dark:divide-white/[0.06]">
                  {calendarEvents.map((ev) => (
                    <div key={ev.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                      <div className="min-w-0">
                        <p className="font-medium text-slate-950 dark:text-white truncate">
                          {ev.summary}
                        </p>
                        <p className="text-slate-500 dark:text-slate-400 font-mono-tabular">
                          {ev.start.slice(0, 16).replace('T', ' ')}
                        </p>
                      </div>
                      {ev.htmlLink && (
                        <a
                          href={ev.htmlLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:underline shrink-0"
                        >
                          Open
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        <ConfirmDialog
          open={confirmCreateOpen}
          title="Add Conference Reservation to Google Calendar?"
          description={`This will reserve "${roomName}" on ${bookingDate} from ${startTime} to ${endTime} and create an event "${meetingTitle}" on your Google Calendar.`}
          confirmLabel="Confirm & Add to Calendar"
          busy={bookingBusy}
          onConfirm={() => void executeBooking()}
          onCancel={() => setConfirmCreateOpen(false)}
        />

        <ConfirmDialog
          open={Boolean(cancelTarget)}
          title="Cancel Conference Room Reservation?"
          description={
            cancelTarget?.googleCalendarEventId
              ? `Cancel "${cancelTarget.title}" on ${cancelTarget.date} and delete the linked event from your Google Calendar?`
              : `Cancel "${cancelTarget?.title}" on ${cancelTarget?.date}?`
          }
          confirmLabel="Cancel Reservation"
          destructive
          busy={bookingBusy}
          onConfirm={() => void executeCancelBooking()}
          onCancel={() => setCancelTarget(null)}
        />
      </div>
    );
  }

  // Tenant Service Request & Emergency Tab
  return (
    <div className="space-y-6">
      <div className="border-b border-slate-200/80 dark:border-white/[0.08] pb-4">
        <h2 className="text-2xl font-semibold text-slate-950 dark:text-white flex items-center gap-2">
          <Wrench className="w-5 h-5 text-blue-600 dark:text-blue-400" />
          Service Request & Priority Dispatch
        </h2>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Submit maintenance requests directly to building staff, or email {siteConfig.serviceEmail}.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form
          onSubmit={handleSubmitServiceRequest}
          className="lg:col-span-5 rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#10141D] p-6 space-y-4"
        >
          <h3 className="text-lg font-semibold text-slate-950 dark:text-white">
            Submit New Ticket
          </h3>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Subject
            </label>
            <input
              type="text"
              required
              value={reqTitle}
              onChange={(e) => setReqTitle(e.target.value)}
              placeholder="Suite HVAC thermostat calibration"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090B10] text-slate-950 dark:text-white"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Suite / Location
              </label>
              <input
                type="text"
                required
                value={reqSuite}
                onChange={(e) => setReqSuite(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090B10] text-slate-950 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Category
              </label>
              <select
                value={reqCategory}
                onChange={(e) => setReqCategory(e.target.value as ServiceCategory)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090B10] text-slate-950 dark:text-white"
              >
                {(['HVAC', 'Electrical', 'Plumbing', 'Janitorial', 'Security & Access', 'General'] as ServiceCategory[]).map(
                  (c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  )
                )}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Priority Level
            </label>
            <div className="grid grid-cols-4 gap-1.5">
              {(['low', 'normal', 'high', 'emergency'] as ServicePriority[]).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setReqPriority(p)}
                  className={`py-2 text-xs font-medium rounded-lg capitalize border transition-colors ${
                    reqPriority === p
                      ? p === 'emergency'
                        ? 'bg-red-700 text-white border-red-700'
                        : 'bg-slate-950 text-white dark:bg-white dark:text-slate-950 border-transparent'
                      : 'border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>
          </div>

          {reqPriority === 'emergency' && (
            <div className="rounded-lg border border-red-300 dark:border-red-900 bg-red-50 dark:bg-red-950/40 p-4 space-y-2">
              <p className="text-xs font-semibold text-red-800 dark:text-red-300">
                Emergency Priority — Call Google Voice On-Call Group
              </p>
              <p className="text-xs text-red-700 dark:text-red-300">
                Submit this ticket AND immediately dial our emergency cell ring group:
              </p>
              <a
                href={`tel:+1${siteConfig.emergencyPhone.replace(/[^0-9]/g, '')}`}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-red-700 text-white text-xs font-semibold font-mono-tabular"
              >
                <PhoneCall className="w-3.5 h-3.5" />
                Call {siteConfig.emergencyPhone}
              </a>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Description
            </label>
            <textarea
              rows={4}
              required
              value={reqDesc}
              onChange={(e) => setReqDesc(e.target.value)}
              placeholder="Describe the issue and best access window..."
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090B10] text-slate-950 dark:text-white"
            />
          </div>

          {reqFeedback && (
            <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
              {reqFeedback}
            </p>
          )}

          <button
            type="submit"
            disabled={reqBusy}
            className="w-full py-2.5 rounded-lg bg-slate-950 text-white dark:bg-white dark:text-slate-950 text-sm font-medium hover:opacity-90 disabled:opacity-60"
          >
            {reqBusy ? 'Submitting...' : 'Submit Service Request'}
          </button>
        </form>

        <div className="lg:col-span-7 rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#10141D] p-6 space-y-4">
          <h3 className="text-lg font-semibold text-slate-950 dark:text-white">
            Your Submitted Requests
          </h3>
          {myRequests.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">
              No active service requests submitted from your account.
            </p>
          ) : (
            <div className="divide-y divide-slate-200/80 dark:divide-white/[0.06]">
              {myRequests.map((r) => (
                <div key={r.id} className="py-4 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-sm text-slate-950 dark:text-white">
                      {r.title}
                    </span>
                    <span
                      className={`text-xs font-semibold uppercase ${
                        r.priority === 'emergency'
                          ? 'text-red-700 dark:text-red-400'
                          : r.status === 'resolved' || r.status === 'closed'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-blue-600 dark:text-blue-400'
                      }`}
                    >
                      {r.priority} · {r.status.replace('_', ' ')}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300">{r.description}</p>
                  <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap gap-2">
                    <span>{r.suiteNumber}</span>
                    <span aria-hidden="true">·</span>
                    <span>{r.category}</span>
                    {r.assignedToName && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>Assigned: {r.assignedToName}</span>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
