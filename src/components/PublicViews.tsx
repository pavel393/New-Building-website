import React, { useMemo, useState } from 'react';
import {
  AmenityItem,
  FloorItem,
  PublicNavTab,
  SiteConfig,
  SuiteItem,
  SuiteStatus,
} from '../types';
import { BUILDING_PHOTOS } from '../data/seedData';
import { PacificBuilding3D } from './PacificBuilding3D';
import { GoogleMapsShell, PacificLocationMap } from './GoogleBuildingExplorer';
import {
  ArrowRight,
  ArrowUpRight,
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  FileText,
  Mail,
  MapPin,
  Phone,
  PhoneCall,
  Search,
} from 'lucide-react';

interface PublicViewsProps {
  activeTab: Exclude<PublicNavTab, 'portal'>;
  siteConfig: SiteConfig;
  floors: FloorItem[];
  suites: SuiteItem[];
  amenities: AmenityItem[];
  isDarkMode: boolean;
  onToggleDarkMode: () => void;
  onNavigate: (tab: PublicNavTab) => void;
  onOpenPortalTab: (portalTab: string) => void;
}

export const PublicViews: React.FC<PublicViewsProps> = ({
  activeTab,
  siteConfig,
  floors,
  suites,
  amenities,
  isDarkMode,
  onToggleDarkMode,
  onNavigate,
  onOpenPortalTab,
}) => {
  const [selectedFloorNumber, setSelectedFloorNumber] = useState<number>(2);
  const [statusFilter, setStatusFilter] = useState<'all' | SuiteStatus>('all');
  const [suiteSearch, setSuiteSearch] = useState('');
  const [inquirySuite, setInquirySuite] = useState('');

  // Contact form state
  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [contactSubject, setContactSubject] = useState('Office Leasing & Tour Inquiry');
  const [contactMessage, setContactMessage] = useState('');
  const [contactSubmitted, setContactSubmitted] = useState(false);

  const sortedFloors = useMemo(
    () => [...floors].sort((a, b) => a.floorNumber - b.floorNumber),
    [floors]
  );

  const availableSuitesCount = useMemo(
    () => suites.filter((s) => s.status === 'available').length,
    [suites]
  );
  const availableSqftTotal = useMemo(
    () =>
      suites
        .filter((s) => s.status === 'available')
        .reduce((sum, s) => sum + s.sqft, 0),
    [suites]
  );

  const jumpToFloorListings = (floorNumber: number) => {
    setSelectedFloorNumber(floorNumber);
    onNavigate('floors');
  };

  const handleInquireSuite = (suiteLabel: string) => {
    setInquirySuite(suiteLabel);
    setContactSubject(`Leasing Inquiry — ${suiteLabel}`);
    setContactMessage(
      `Hello Pacific Building Leasing Team,\n\nI would like to request current floor plans, availability, and tour times for ${suiteLabel} at 520 SW Yamhill Street.`
    );
    onNavigate('contact');
  };

  const renderContent = () => {
    if (activeTab === 'overview') {
      return (
      <div className="space-y-24 pb-20">
        {/* MODERN ARCHITECTURAL HERO: UNIFIED INTERACTIVE 3D BUILDING & ELEVATOR */}
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 lg:pt-12">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-end mb-7">
            <div className="lg:col-span-7 space-y-3">
              <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
                <span className="text-blue-600 dark:text-blue-400 font-semibold">
                  520 SW Yamhill, Portland
                </span>
                <span aria-hidden="true">·</span>
                <span>Pioneer Courthouse Square</span>
                <span aria-hidden="true">·</span>
                <span>Est. 1926</span>
              </div>

              <h1
                className="font-display text-3xl sm:text-4xl lg:text-[2.75rem] leading-[1.06] font-semibold tracking-[-0.03em] text-slate-950 dark:text-white"
                style={{ textWrap: 'balance' }}
              >
                {siteConfig.heroHeadline}
              </h1>

              <p className="text-sm sm:text-base leading-relaxed text-slate-600 dark:text-slate-400 max-w-2xl">
                {siteConfig.heroSubheadline}
              </p>
            </div>

            <div className="lg:col-span-5 flex flex-col lg:items-end justify-end gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => onNavigate('floors')}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-950 text-white dark:bg-white dark:text-slate-950 text-sm font-semibold hover:bg-slate-800 dark:hover:bg-slate-200 transition-colors whitespace-nowrap"
                >
                  Explore Available Floors
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('contact')}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 text-sm font-medium text-slate-700 dark:text-slate-200 hover:border-slate-300 hover:bg-slate-50 dark:hover:border-slate-700 dark:hover:bg-white/[0.03] transition-colors whitespace-nowrap"
                >
                  Schedule a Tour
                </button>
              </div>
              <button
                type="button"
                onClick={() => onOpenPortalTab('register')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
              >
                New Tenant? Register with Office PIN
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <PacificBuilding3D
            floors={sortedFloors}
            suites={suites}
            selectedFloorNumber={selectedFloorNumber}
            onSelectFloor={setSelectedFloorNumber}
            isDarkMode={isDarkMode}
            onToggleDarkMode={onToggleDarkMode}
            onInspectFloorSuites={jumpToFloorListings}
            onInquireSuite={handleInquireSuite}
            onOpenPortalTab={onOpenPortalTab}
          />

          {/* ARCHITECTURAL METRICS STRIP (CLEAN HAIRLINES, ZERO BOX CLUTTER) */}
          <div className="mt-16 grid grid-cols-2 lg:grid-cols-4 border-y border-slate-200/80 dark:border-white/[0.08] divide-y lg:divide-y-0 lg:divide-x divide-slate-200/80 dark:divide-white/[0.08]">
            <div className="py-7 lg:pr-8">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Structure</p>
              <p className="mt-2 font-display text-2xl sm:text-3xl font-semibold tabular-nums text-slate-950 dark:text-white">
                11 Levels
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Lobby, Floors 2–10 & Roof Garden
              </p>
            </div>
            <div className="py-7 lg:px-8">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Floor Plate</p>
              <p className="mt-2 font-display text-2xl sm:text-3xl font-semibold tabular-nums text-slate-950 dark:text-white">
                151,762 SF
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                ~13,796 SF typical full floor
              </p>
            </div>
            <div className="py-7 lg:px-8">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Availability</p>
              <p className="mt-2 font-display text-2xl sm:text-3xl font-semibold tabular-nums text-blue-600 dark:text-blue-400">
                {availableSuitesCount} Suites
              </p>
              <p className="mt-1 text-xs font-mono-tabular text-slate-500 dark:text-slate-400">
                {availableSqftTotal.toLocaleString()} SF · 3–10 yr terms
              </p>
            </div>
            <div className="py-7 lg:pl-8">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Transit Access</p>
              <p className="mt-2 font-display text-2xl sm:text-3xl font-semibold text-slate-950 dark:text-white">
                MAX at Door
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Pioneer Square South Blue & Red
              </p>
            </div>
          </div>
        </section>

        {/* ASYMMETRIC MODERN ARCHITECTURAL BENTO GALLERY */}
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="space-y-2 max-w-xl">
              <p className="text-xs font-semibold text-blue-600 dark:text-blue-400">
                A.E. Doyle & Associates · LEED Certified
              </p>
              <h2 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-slate-950 dark:text-white">
                Historic Architecture, Modern Workspace
              </h2>
            </div>
            <a
              href={BUILDING_PHOTOS.historicArchivePdf}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.04] transition-colors whitespace-nowrap"
            >
              <FileText className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              1927 & 1991 OHS Record (PDF)
            </a>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Lead Wide Architectural Frame */}
            <article className="group lg:col-span-7 relative rounded-2xl overflow-hidden bg-slate-100 dark:bg-[#10141D] min-h-[340px] lg:min-h-[460px]">
              <img
                src={isDarkMode ? BUILDING_PHOTOS.nightYamhill : BUILDING_PHOTOS.pioneerSquareMax}
                alt="The Pacific Building along SW Yamhill and Pioneer Square South MAX station"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.02]"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/25 to-transparent" />
              <div className="absolute bottom-0 left-0 right-0 p-6 sm:p-8 text-white space-y-1.5">
                <p className="text-xs font-medium text-blue-300">
                  SW Yamhill Transit Corridor
                </p>
                <h3 className="font-display text-2xl font-semibold">
                  Pioneer Square South MAX
                </h3>
                <p className="text-sm text-slate-200 max-w-md">
                  Direct Blue and Red Line light rail right outside the main entrance, steps from downtown dining and waterfront paths.
                </p>
              </div>
            </article>

            {/* Stacked Right Column */}
            <div className="lg:col-span-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-5">
              <article className="group relative rounded-2xl overflow-hidden bg-slate-100 dark:bg-[#10141D] aspect-[16/10] lg:aspect-auto lg:h-[220px]">
                <img
                  src={BUILDING_PHOTOS.entranceBrass}
                  alt="Warm brass entrance doors at 520 SW Yamhill Street"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03]"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/25 to-transparent" />
                <div className="absolute bottom-0 left-0 right-0 p-5 text-white space-y-1">
                  <p className="text-xs font-medium text-blue-300">520 Entrance</p>
                  <h3 className="font-display text-lg font-semibold">
                    Restored Bronze & Marble Lobby
                  </h3>
                  <p className="text-xs text-slate-200">
                    Vaulted travertine lobby, brass directory, and daytime security officer.
                  </p>
                </div>
              </article>

              <article className="group relative rounded-2xl overflow-hidden bg-slate-100 dark:bg-[#10141D] aspect-[16/10] lg:aspect-auto lg:h-[220px]">
                <img
                  src={BUILDING_PHOTOS.roofGardenSouth}
                  alt="Landscaped 11th floor Roof Garden overlooking downtown Portland"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03]"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/25 to-transparent" />
                <div className="absolute bottom-0 left-0 right-0 p-5 text-white space-y-1">
                  <p className="text-xs font-medium text-blue-300">11th Floor & Amenities</p>
                  <h3 className="font-display text-lg font-semibold">
                    Roof Garden & Mt. Hood Views
                  </h3>
                  <p className="text-xs text-slate-200">
                    Landscaped terrace with grilling stations, 24/7 tenant gym, and bike vault.
                  </p>
                </div>
              </article>
            </div>
          </div>
        </section>

        {/* NUMBERED BUILDING PORTALS & DISPATCH SECTION */}
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
          <div className="space-y-2 max-w-xl">
            <p className="text-xs font-semibold text-blue-600 dark:text-blue-400">
              Connected Building Operations
            </p>
            <h2 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-slate-950 dark:text-white">
              One Platform for Tenants, Staff & Dispatch
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="rounded-2xl border border-slate-200/80 dark:border-white/[0.08] bg-slate-50/50 dark:bg-[#10141D] p-7 flex flex-col justify-between gap-6 hover:border-slate-300 dark:hover:border-slate-700 transition-colors">
              <div className="space-y-2.5">
                <p className="font-mono-tabular text-xs font-semibold text-blue-600 dark:text-blue-400">
                  01. Tenant Portal
                </p>
                <h3 className="font-display text-xl font-semibold text-slate-950 dark:text-white">
                  Handbook, Boardroom & Service
                </h3>
                <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                  Reserve the 2nd floor Pacific Boardroom on Google Calendar, review building rules, or submit maintenance tickets.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => onOpenPortalTab('tenant-conference')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-950 text-white dark:bg-white dark:text-slate-950 text-xs font-semibold hover:opacity-90 whitespace-nowrap"
                >
                  <Calendar className="w-3.5 h-3.5" />
                  Reserve Room
                </button>
                <button
                  type="button"
                  onClick={() => onOpenPortalTab('register')}
                  className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
                >
                  Register with PIN →
                </button>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200/80 dark:border-white/[0.08] bg-slate-50/50 dark:bg-[#10141D] p-7 flex flex-col justify-between gap-6 hover:border-slate-300 dark:hover:border-slate-700 transition-colors">
              <div className="space-y-2.5">
                <p className="font-mono-tabular text-xs font-semibold text-blue-600 dark:text-blue-400">
                  02. Staff & Management
                </p>
                <h3 className="font-display text-xl font-semibold text-slate-950 dark:text-white">
                  Time Clock, Queue & Blueprints
                </h3>
                <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                  Multi-department shift clock-in, synced service@ email queue, scheduled reports, and Google Docs floor blueprints.
                </p>
              </div>
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => onNavigate('portal')}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-white hover:text-blue-600 dark:hover:text-blue-400 transition-colors whitespace-nowrap"
                >
                  Open Employee & Admin Portals
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200/80 dark:border-white/[0.08] bg-slate-50/50 dark:bg-[#10141D] p-7 flex flex-col justify-between gap-6 hover:border-slate-300 dark:hover:border-slate-700 transition-colors">
              <div className="space-y-2.5">
                <p className="font-mono-tabular text-xs font-semibold text-red-600 dark:text-red-400">
                  03. 24/7 Emergency Dispatch
                </p>
                <h3 className="font-display text-xl font-semibold text-slate-950 dark:text-white">
                  On-Call Google Voice Group
                </h3>
                <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                  Immediate building response for leaks, power issues, elevators, or after-hours security dispatch.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3 pt-2">
                <a
                  href={`tel:+1${siteConfig.emergencyPhone.replace(/[^0-9]/g, '')}`}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-red-600 text-white text-xs font-semibold font-mono-tabular hover:bg-red-700 transition-colors whitespace-nowrap"
                >
                  <PhoneCall className="w-3.5 h-3.5" />
                  {siteConfig.emergencyPhone}
                </a>
                <button
                  type="button"
                  onClick={() => onNavigate('contact')}
                  className="text-xs font-medium text-slate-600 dark:text-slate-300 hover:underline whitespace-nowrap"
                >
                  Hours & Contact
                </button>
              </div>
            </div>
          </div>
        </section>
      </div>
    );
  }

  if (activeTab === 'floors') {
    const activeFloor =
      sortedFloors.find((f) => f.floorNumber === selectedFloorNumber) ?? sortedFloors[0];
    const floorSuites = suites.filter((s) => {
      if (activeFloor && s.floorNumber !== activeFloor.floorNumber) return false;
      if (statusFilter !== 'all' && s.status !== statusFilter) return false;
      if (suiteSearch.trim()) {
        const q = suiteSearch.toLowerCase();
        return (
          s.suiteNumber.toLowerCase().includes(q) ||
          s.description.toLowerCase().includes(q) ||
          s.exposure.toLowerCase().includes(q)
        );
      }
      return true;
    });

    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-10">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200/80 dark:border-white/[0.08] pb-6">
          <div className="space-y-1">
            <p className="text-xs font-semibold text-blue-600 dark:text-blue-400">
              520 SW Yamhill Street · Leasing Directory
            </p>
            <h1 className="font-display text-3xl sm:text-4xl font-semibold text-slate-950 dark:text-white">
              Listings by Floor
            </h1>
          </div>

          {/* Search & Status Segmented Controls */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={suiteSearch}
                onChange={(e) => setSuiteSearch(e.target.value)}
                placeholder="Search suite or exposure..."
                className="pl-10 pr-3.5 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#10141D] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#10141D] border border-slate-200/80 dark:border-white/[0.08]">
              {(['all', 'available', 'pending', 'leased'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg capitalize transition-colors whitespace-nowrap ${
                    statusFilter === st
                      ? 'bg-white dark:bg-slate-800 text-slate-950 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-950 dark:hover:text-white'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Interactive Vertical Architectural Floor Selector */}
          <aside className="lg:col-span-4 rounded-2xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#10141D] overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200/80 dark:border-white/[0.08] flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
              <span>Building Stack (Top to Ground)</span>
              <span className="font-mono-tabular font-semibold text-blue-600 dark:text-blue-400">
                {availableSuitesCount} Open
              </span>
            </div>
            <div className="divide-y divide-slate-200/70 dark:divide-white/[0.06]">
              {[...sortedFloors].reverse().map((floor) => {
                const count = suites.filter(
                  (s) => s.floorNumber === floor.floorNumber && s.status === 'available'
                ).length;
                const isSelected = activeFloor?.floorNumber === floor.floorNumber;
                return (
                  <button
                    key={floor.id}
                    type="button"
                    onClick={() => setSelectedFloorNumber(floor.floorNumber)}
                    className={`w-full text-left px-5 py-3.5 flex items-center justify-between gap-3 transition-colors ${
                      isSelected
                        ? 'bg-slate-950 text-white dark:bg-white dark:text-slate-950'
                        : 'hover:bg-slate-50 dark:hover:bg-white/[0.03] text-slate-900 dark:text-slate-100'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={`font-mono-tabular text-xs font-semibold w-12 shrink-0 ${
                          isSelected
                            ? 'text-blue-400 dark:text-blue-600'
                            : 'text-blue-600 dark:text-blue-400'
                        }`}
                      >
                        {floor.code}
                      </span>
                      <span className="text-sm font-medium truncate">{floor.name}</span>
                    </div>
                    <span
                      className={`text-xs font-mono-tabular whitespace-nowrap shrink-0 ${
                        isSelected
                          ? 'text-slate-300 dark:text-slate-700'
                          : count > 0
                          ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                          : 'text-slate-400'
                      }`}
                    >
                      {count > 0 ? `${count} avail` : 'Full'}
                    </span>
                  </button>
                );
              })}
            </div>
          </aside>

          {/* Selected Floor Detail & Suite Listings */}
          <div className="lg:col-span-8 space-y-6">
            {activeFloor && (
              <div className="rounded-2xl border border-slate-200/80 dark:border-white/[0.08] bg-slate-50/50 dark:bg-[#10141D] p-7 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-mono-tabular font-semibold text-blue-600 dark:text-blue-400">
                        Level {activeFloor.code}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tabular">
                        {activeFloor.totalSqft.toLocaleString()} SF Floor Plate
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>Ceiling {activeFloor.ceilingHeight}</span>
                    </div>
                    <h2 className="mt-1.5 font-display text-2xl font-semibold text-slate-950 dark:text-white">
                      {activeFloor.name}
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleInquireSuite(`Floor ${activeFloor.code}`)}
                    className="px-4 py-2.5 rounded-xl bg-slate-950 text-white dark:bg-white dark:text-slate-950 text-xs font-semibold hover:opacity-90 whitespace-nowrap"
                  >
                    Request Floor Plan
                  </button>
                </div>

                <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                  {activeFloor.description}
                </p>

                <div className="pt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                  {activeFloor.highlights.map((h, idx) => (
                    <React.Fragment key={h}>
                      {idx > 0 && <span aria-hidden="true">·</span>}
                      <span>{h}</span>
                    </React.Fragment>
                  ))}
                </div>
              </div>
            )}

            {/* Suite List */}
            {floorSuites.length === 0 ? (
              <div className="rounded-2xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#10141D] p-10 text-center">
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  No suites match your current filter on this floor.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setStatusFilter('all');
                    setSuiteSearch('');
                  }}
                  className="mt-4 px-4 py-2 text-xs font-medium rounded-xl border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.04]"
                >
                  Reset Filters
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                {floorSuites.map((suite) => (
                  <div
                    key={suite.id}
                    className="rounded-2xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#10141D] p-6 sm:p-7 flex flex-col sm:flex-row sm:items-center justify-between gap-6 hover:border-slate-300 dark:hover:border-slate-700 transition-colors"
                  >
                    <div className="space-y-2 max-w-xl">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <span
                          className={`font-semibold ${
                            suite.status === 'available'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : suite.status === 'pending'
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {suite.status === 'available'
                            ? 'Available Now'
                            : suite.status === 'pending'
                            ? 'Lease Pending'
                            : 'Currently Leased'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-tabular">
                          {suite.sqft.toLocaleString()} SF
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{suite.exposure}</span>
                      </div>
                      <h3 className="font-display text-xl font-semibold text-slate-950 dark:text-white">
                        {suite.suiteNumber}
                      </h3>
                      <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                        {suite.description}
                      </p>
                      <div className="pt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                        {suite.features.map((feat, idx) => (
                          <React.Fragment key={feat}>
                            {idx > 0 && <span aria-hidden="true">·</span>}
                            <span>{feat}</span>
                          </React.Fragment>
                        ))}
                      </div>
                    </div>

                    <div className="sm:text-right space-y-2 shrink-0">
                      <p className="text-base font-semibold font-mono-tabular text-slate-950 dark:text-white">
                        {suite.rateText}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {suite.leaseTerm}
                      </p>
                      {suite.status !== 'leased' && (
                        <button
                          type="button"
                          onClick={() => handleInquireSuite(suite.suiteNumber)}
                          className="mt-2 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-950 text-white dark:bg-white dark:text-slate-950 text-xs font-semibold hover:opacity-90 whitespace-nowrap"
                        >
                          Inquire / Tour
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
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
  }

  if (activeTab === 'amenities') {
    const sortedAmenities = [...amenities].sort((a, b) => a.sortOrder - b.sortOrder);
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-12">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200/80 dark:border-white/[0.08] pb-6">
          <div className="space-y-1">
            <p className="text-xs font-semibold text-blue-600 dark:text-blue-400">
              Tenant Exclusives · 520 SW Yamhill
            </p>
            <h1 className="font-display text-3xl sm:text-4xl font-semibold text-slate-950 dark:text-white">
              Building Amenities & Services
            </h1>
          </div>
          <button
            type="button"
            onClick={() => onOpenPortalTab('tenant-conference')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-950 text-white dark:bg-white dark:text-slate-950 text-xs font-semibold hover:opacity-90 whitespace-nowrap"
          >
            <Calendar className="w-4 h-4" />
            Book Conference Room
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-7">
          {sortedAmenities.map((item) => (
            <article
              key={item.id}
              className="group rounded-2xl overflow-hidden border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#10141D] flex flex-col hover:border-slate-300 dark:hover:border-slate-700 transition-colors"
            >
              <div className="aspect-[16/10] w-full overflow-hidden bg-slate-100 dark:bg-slate-900 relative">
                {item.imageUrl ? (
                  <img
                    src={item.imageUrl}
                    alt={item.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03]"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-slate-400">
                    <Building2 className="w-10 h-10" />
                  </div>
                )}
              </div>
              <div className="p-6 sm:p-7 flex-1 flex flex-col justify-between space-y-5">
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span className="text-blue-600 dark:text-blue-400 font-semibold">
                      {item.category}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{item.location}</span>
                    <span aria-hidden="true">·</span>
                    <span>{item.hours}</span>
                  </div>
                  <h2 className="font-display text-2xl font-semibold text-slate-950 dark:text-white">
                    {item.title}
                  </h2>
                  <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                    {item.description}
                  </p>
                </div>

                <div className="pt-4 border-t border-slate-200/70 dark:border-white/[0.06] flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                  {item.highlights.map((h, idx) => (
                    <React.Fragment key={h}>
                      {idx > 0 && <span aria-hidden="true">·</span>}
                      <span>{h}</span>
                    </React.Fragment>
                  ))}
                </div>
              </div>
            </article>
          ))}
        </div>

        {/* Roof Garden Top View Banner */}
        <div className="rounded-2xl overflow-hidden border border-slate-200/80 dark:border-white/[0.08] bg-slate-50/50 dark:bg-[#10141D] grid grid-cols-1 lg:grid-cols-12">
          <div className="lg:col-span-6 aspect-[16/10] lg:aspect-auto bg-slate-100 dark:bg-slate-900">
            <img
              src={BUILDING_PHOTOS.roofGardenTop}
              alt="Aerial view of the Roof Garden bistro courtyard at The Pacific Building"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
          <div className="lg:col-span-6 p-8 sm:p-10 flex flex-col justify-center space-y-4">
            <p className="text-xs font-semibold text-blue-600 dark:text-blue-400">
              On-Site Support & Operations
            </p>
            <h2 className="font-display text-3xl font-semibold text-slate-950 dark:text-white">
              Managed On-Site from Suite PH8
            </h2>
            <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              Our property management and building engineering teams operate directly out of the Roof Garden Penthouse level, ensuring rapid maintenance response, nightly janitorial care, and attentive tenant service.
            </p>
            <div className="flex flex-wrap gap-3 pt-2">
              <button
                type="button"
                onClick={() => onOpenPortalTab('tenant-handbook')}
                className="px-4 py-2.5 rounded-xl bg-slate-950 text-white dark:bg-white dark:text-slate-950 text-xs font-semibold hover:opacity-90 whitespace-nowrap"
              >
                Read Tenant Handbook
              </button>
              <button
                type="button"
                onClick={() => onOpenPortalTab('tenant-service')}
                className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-white dark:hover:bg-white/[0.04] whitespace-nowrap"
              >
                Submit Service Request
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Contact View
  const handleContactSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!contactName.trim() || !contactEmail.trim() || !contactMessage.trim()) return;
    setContactSubmitted(true);
  };

  const mailtoInquiryHref = `mailto:${encodeURIComponent(
    siteConfig.officeEmail
  )}?subject=${encodeURIComponent(contactSubject)}&body=${encodeURIComponent(
    `Name: ${contactName}\nEmail: ${contactEmail}\nPhone: ${contactPhone}\n\n${contactMessage}`
  )}`;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-12">
      <div className="border-b border-slate-200/80 dark:border-white/[0.08] pb-6 space-y-1">
        <p className="text-xs font-semibold text-blue-600 dark:text-blue-400">
          Property Management & Leasing Office
        </p>
        <h1 className="font-display text-3xl sm:text-4xl font-semibold text-slate-950 dark:text-white">
          Contact & Emergency Dispatch
        </h1>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Direct Contact & Emergency Google Voice Card */}
        <div className="lg:col-span-5 space-y-6">
          <div className="rounded-2xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#10141D] p-7 space-y-5">
            <h2 className="font-display text-xl font-semibold text-slate-950 dark:text-white">
              Building Directory & Hours
            </h2>

            <div className="space-y-4 text-sm">
              <div className="flex items-start gap-3">
                <MapPin className="w-4 h-4 text-blue-600 dark:text-blue-400 mt-1 shrink-0" />
                <div>
                  <p className="font-medium text-slate-950 dark:text-white">Address</p>
                  <p className="text-slate-600 dark:text-slate-400">{siteConfig.address}</p>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <Phone className="w-4 h-4 text-blue-600 dark:text-blue-400 mt-1 shrink-0" />
                <div>
                  <p className="font-medium text-slate-950 dark:text-white">
                    Management & Leasing Phone
                  </p>
                  <a
                    href={`tel:${siteConfig.leasingPhone.replace(/[^0-9+]/g, '')}`}
                    className="font-mono-tabular text-slate-700 dark:text-slate-300 hover:underline"
                  >
                    {siteConfig.leasingPhone}
                  </a>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <Mail className="w-4 h-4 text-blue-600 dark:text-blue-400 mt-1 shrink-0" />
                <div className="space-y-1">
                  <p className="font-medium text-slate-950 dark:text-white">Email Channels</p>
                  <p className="text-slate-600 dark:text-slate-400">
                    Office / Leasing:{' '}
                    <a
                      href={`mailto:${siteConfig.officeEmail}`}
                      className="text-slate-950 dark:text-white hover:underline"
                    >
                      {siteConfig.officeEmail}
                    </a>
                  </p>
                  <p className="text-slate-600 dark:text-slate-400">
                    Service Queue:{' '}
                    <a
                      href={`mailto:${siteConfig.serviceEmail}`}
                      className="text-slate-950 dark:text-white hover:underline"
                    >
                      {siteConfig.serviceEmail}
                    </a>
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <Clock className="w-4 h-4 text-blue-600 dark:text-blue-400 mt-1 shrink-0" />
                <div>
                  <p className="font-medium text-slate-950 dark:text-white">Hours</p>
                  <p className="text-slate-600 dark:text-slate-400">
                    Building: {siteConfig.buildingHours}
                  </p>
                  <p className="text-slate-600 dark:text-slate-400">
                    Management Office: {siteConfig.officeHours}
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* 24/7 Emergency Google Voice Call Group */}
          <div className="rounded-2xl border border-red-200 dark:border-red-900/50 bg-red-50/50 dark:bg-red-950/20 p-7 space-y-3">
            <p className="text-xs font-semibold text-red-600 dark:text-red-400">
              Priority Emergency Maintenance
            </p>
            <h3 className="font-display text-xl font-semibold text-slate-950 dark:text-white">
              24/7 Google Voice Call Group
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              For urgent building emergencies (water leaks, power loss, elevator issues, or after-hours lockouts), call our on-call engineering ring group immediately:
            </p>
            <div className="pt-2 flex flex-wrap items-center gap-3">
              <a
                href={`tel:+1${siteConfig.emergencyPhone.replace(/[^0-9]/g, '')}`}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-red-600 text-white text-sm font-semibold font-mono-tabular hover:bg-red-700 transition-colors whitespace-nowrap"
              >
                <PhoneCall className="w-4 h-4" />
                Call {siteConfig.emergencyPhone}
              </a>
              <button
                type="button"
                onClick={() => onOpenPortalTab('tenant-service')}
                className="px-4 py-2.5 rounded-xl border border-red-200 dark:border-red-900 text-xs font-medium text-red-700 dark:text-red-300 hover:bg-red-100/60 dark:hover:bg-red-950/40 whitespace-nowrap"
              >
                Log Priority Ticket
              </button>
            </div>
          </div>
        </div>

        {/* Leasing & Tour Inquiry Form */}
        <div className="lg:col-span-7 rounded-2xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#10141D] p-7 sm:p-8 space-y-6">
          <div>
            <h2 className="font-display text-2xl font-semibold text-slate-950 dark:text-white">
              Request a Tour or Leasing Proposal
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              {inquirySuite
                ? `Inquiring about ${inquirySuite}.`
                : 'Send an inquiry directly to our on-site management team in Suite PH8.'}
            </p>
          </div>

          {contactSubmitted ? (
            <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30 p-6 space-y-4">
              <div className="flex items-center gap-2 text-emerald-800 dark:text-emerald-300 font-medium">
                <CheckCircle2 className="w-5 h-5" />
                <span>Inquiry prepared for {siteConfig.officeEmail}</span>
              </div>
              <p className="text-sm text-slate-700 dark:text-slate-300">
                Click below to send via your email client, or call {siteConfig.leasingPhone} during office hours.
              </p>
              <div className="flex flex-wrap gap-3">
                <a
                  href={mailtoInquiryHref}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-950 text-white dark:bg-white dark:text-slate-950 text-xs font-semibold"
                >
                  <Mail className="w-4 h-4" />
                  Open in Email Client
                </a>
                <button
                  type="button"
                  onClick={() => setContactSubmitted(false)}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Edit Message
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleContactSubmit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Full Name
                  </label>
                  <input
                    type="text"
                    required
                    value={contactName}
                    onChange={(e) => setContactName(e.target.value)}
                    placeholder="Jordan Taylor"
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-[#090B10] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Email Address
                  </label>
                  <input
                    type="email"
                    required
                    value={contactEmail}
                    onChange={(e) => setContactEmail(e.target.value)}
                    placeholder="jordan@company.com"
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-[#090B10] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Phone Number
                  </label>
                  <input
                    type="tel"
                    value={contactPhone}
                    onChange={(e) => setContactPhone(e.target.value)}
                    placeholder="(503) 555-0148"
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-[#090B10] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Topic / Suite
                  </label>
                  <input
                    type="text"
                    required
                    value={contactSubject}
                    onChange={(e) => setContactSubject(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-[#090B10] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Message
                </label>
                <textarea
                  rows={4}
                  required
                  value={contactMessage}
                  onChange={(e) => setContactMessage(e.target.value)}
                  placeholder="Share preferred square footage, move-in timeline, or tour availability..."
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-[#090B10] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Existing tenants: submit maintenance tickets via the Tenant Portal.
                </span>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-slate-950 text-white dark:bg-white dark:text-slate-950 text-sm font-semibold hover:opacity-90 whitespace-nowrap"
                >
                  Prepare Inquiry
                </button>
              </div>
            </form>
          )}
        </div>
      </div>

      <PacificLocationMap address={siteConfig.address} isDarkMode={isDarkMode} />
    </div>
    );
  };

  return (
    <GoogleMapsShell addressQuery={siteConfig.address}>
      {renderContent()}
    </GoogleMapsShell>
  );
};
