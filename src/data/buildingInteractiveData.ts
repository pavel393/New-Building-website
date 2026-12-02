import { BUILDING_PHOTOS } from './seedData';
import { FloorItem, SuiteItem } from '../types';

export type HotspotId =
  | 'lobby'
  | 'gym'
  | 'bike'
  | 'conference'
  | 'roof-garden'
  | 'transit';

export interface BuildingHotspotInfo {
  id: HotspotId;
  shortLabel: string;
  title: string;
  subtitle: string;
  floorLabel: string;
  hours: string;
  description: string;
  highlights: string[];
  primaryImage: string;
  galleryImages: { url: string; caption: string }[];
  actionLabel?: string;
  portalTarget?: string;
  anchor3D: [number, number, number];
}

export const BUILDING_HOTSPOTS: BuildingHotspotInfo[] = [
  {
    id: 'lobby',
    shortLabel: 'Historic Lobby',
    title: '1926 Vaulted Travertine Lobby & 520 Arched Entry',
    subtitle: 'Designed by A.E. Doyle & Associates with Pietro Belluschi',
    floorLabel: 'Ground Level · 520 SW Yamhill Entrance',
    hours: 'Open Mon–Fri 7:00 AM – 6:00 PM · 24/7 Keycard Entry',
    description:
      'Step beneath the semicircular arched fanlight and twin bronze lanterns into Portland’s celebrated 1926 travertine marble lobby, featuring the historic glass-and-brass tenant directory board, daytime security officer desk, and USPS mailroom.',
    highlights: [
      'Original 1926 Pietro Belluschi Travertine & Bronze Craftsmanship',
      'Daytime Lobby Security Officer & Package Coordination',
      '24/7 Electronic Keycard After-Hours Elevator Access',
      '522 SW Yamhill Retail Frontage (2,450 SF Available)',
    ],
    primaryImage: BUILDING_PHOTOS.entranceBrass,
    galleryImages: [
      { url: BUILDING_PHOTOS.entranceBrass, caption: '520 SW Yamhill Bronze Entry & Lanterns' },
      { url: BUILDING_PHOTOS.lobbyDirectory, caption: 'Historic Glass & Brass Lobby Directory' },
      { url: BUILDING_PHOTOS.nameplateBronze, caption: 'Pacific Building Bronze Facade Sign' },
    ],
    actionLabel: 'Inspect 1F & Retail Space',
    anchor3D: [2.1, 0.95, 3.85],
  },
  {
    id: 'conference',
    shortLabel: '2F Boardroom',
    title: 'Pacific Boardroom & Executive Conference Facility',
    subtitle: '2nd Floor Tenant Amenity · Complimentary for Active Tenants',
    floorLabel: '2nd Floor · Suite 205',
    hours: '24/7 via Tenant Portal & Google Calendar',
    description:
      'Seated behind the rusticated second-floor arched windows, our 20+ person conference facility hosts board meetings, depositions, and team town halls with wireless 4K Smart TV casting, whiteboard walls, and an adjacent catering mini-kitchen.',
    highlights: [
      '20+ Seat Executive Boardroom Table',
      '4K Smart TV & Wireless Presentation System',
      'Adjacent Mini-Kitchen & Catering Counter',
      'Direct Google Calendar Reservation Sync in Tenant Portal',
    ],
    primaryImage: BUILDING_PHOTOS.corridorWood,
    galleryImages: [
      { url: BUILDING_PHOTOS.corridorWood, caption: '2nd Floor Mahogany Corridor & Executive Wing' },
      { url: BUILDING_PHOTOS.mtHoodView, caption: 'East Skyline Views from Upper Windows' },
    ],
    actionLabel: 'Book Conference Room',
    portalTarget: 'tenant-conference',
    anchor3D: [-3.4, 1.65, 3.85],
  },
  {
    id: 'gym',
    shortLabel: '24/7 Gym',
    title: '24/7 Tenant Fitness Center & Private Shower Suites',
    subtitle: 'Lower Level Wellness & Commuter Locker Facility',
    floorLabel: 'Lower Level (Basement)',
    hours: '24/7 Tenant Keycard Access',
    description:
      'Exclusive to Pacific Building tenants around the clock. Equipped with commercial cardio machines, free weights, cable strength stations, and spotless private shower suites and commuter lockers.',
    highlights: [
      '24/7 Keycard Entry for All Building Tenants',
      'Cardio Treadmills, Bikes, Free Weights & Cable Machines',
      'Private Shower Suites & Full-Height Lockers',
      'Steps from Secure Basement Bicycle Storage',
    ],
    primaryImage: BUILDING_PHOTOS.bicycleParking,
    galleryImages: [
      { url: BUILDING_PHOTOS.bicycleParking, caption: 'Lower-Level Locker & Commuter Access' },
      { url: BUILDING_PHOTOS.corridorWood, caption: 'Direct Elevator Core to Shower Suites' },
    ],
    actionLabel: 'Open Tenant Handbook',
    portalTarget: 'tenant-handbook',
    anchor3D: [-5.6, 0.35, 3.85],
  },
  {
    id: 'bike',
    shortLabel: 'Bike Room',
    title: 'Secure Basement Bicycle Storage & Work Bench',
    subtitle: 'Keycard-Protected Indoor Commuter Vault',
    floorLabel: 'Basement Level',
    hours: '24/7 Tenant Keycard Access',
    description:
      'Roll directly in via keycard access to vertical steel bike racks, commuter gear lockers, and a maintenance bench just steps from the elevator core and private shower suites.',
    highlights: [
      '24/7 Keycard-Restricted Bike Vault',
      'Vertical Rack Storage & Gear Lockers',
      'Direct Elevator Connection to Showers & Offices',
    ],
    primaryImage: BUILDING_PHOTOS.bicycleParking,
    galleryImages: [
      { url: BUILDING_PHOTOS.bicycleParking, caption: 'Secure Vertical Bike Racks & Commuter Lockers' },
    ],
    actionLabel: 'View All Amenities',
    anchor3D: [-7.1, 0.55, -1.8],
  },
  {
    id: 'roof-garden',
    shortLabel: 'Roof Garden',
    title: '11th Level Roof Garden, Bistro Courtyard & Grill Terrace',
    subtitle: 'Historic A.E. Doyle Rooftop Loggia & Suite PH8 Management HQ',
    floorLabel: 'Level RG / PH (Roof Garden)',
    hours: 'Daily, 7:00 AM – 8:00 PM',
    description:
      'Set above the 10th-floor stone cornice, our iconic red-brick courtyard garden is framed by historic Italianate arches, dark green lattice trellises, lush planters, bistro tables, and a tenant outdoor grill with Mt. Hood views.',
    highlights: [
      'Brick Courtyard Terrace with Bistro Tables & Grill',
      'Mt. Hood & Downtown Portland Skyline Backdrop',
      'Steps from Suite RG1 (1,850 SF Available) & Management PH8',
      'Private Tenant Lunches & Group Gatherings',
    ],
    primaryImage: BUILDING_PHOTOS.roofGardenTop,
    galleryImages: [
      { url: BUILDING_PHOTOS.roofGardenTop, caption: 'Aerial View of Roof Garden Courtyard & Trellis' },
      { url: BUILDING_PHOTOS.roofGardenSouth, caption: 'South Loggia Arches, Bistro Tables & Planters' },
      { url: BUILDING_PHOTOS.mtHoodView, caption: 'Mt. Hood & East Portland Sightline' },
    ],
    actionLabel: 'Inspect Roof Level (RG1)',
    anchor3D: [0.0, 7.65, 0.2],
  },
  {
    id: 'transit',
    shortLabel: 'MAX Transit',
    title: 'Pioneer Courthouse Square & TriMet MAX at Your Door',
    subtitle: '520 SW Yamhill Street Transit Mall Corridor',
    floorLabel: 'SW Yamhill & SW 6th Ave Corner',
    hours: '24/7 Transit Corridor',
    description:
      'Located directly on Pioneer Square South Eastbound MAX Station (Blue & Red Lines) and the SW 5th/6th Bus Mall, connecting your team effortlessly across Portland and PDX Airport.',
    highlights: [
      'Eastbound MAX Blue & Red Lines Outside Main Doors',
      'SW 5th & SW 6th TriMet Bus Mall at Corner',
      'Multiple Monthly Parking Garages Within One Block',
    ],
    primaryImage: BUILDING_PHOTOS.pioneerSquareMax,
    galleryImages: [
      { url: BUILDING_PHOTOS.pioneerSquareMax, caption: 'Pioneer Square South MAX Stop at The Pacific Building' },
      { url: BUILDING_PHOTOS.nightYamhill, caption: 'Illuminated 520 SW Yamhill Entrance at Dusk' },
    ],
    anchor3D: [5.9, 0.65, 4.9],
  },
];

export interface FloorOccupancySummary {
  floor: FloorItem;
  suites: SuiteItem[];
  availableSuites: SuiteItem[];
  pendingSuites: SuiteItem[];
  leasedSuites: SuiteItem[];
  availableSqft: number;
  hasLeaseAvailability: boolean;
  isRestrictedTenantOnly: boolean;
  tenantNames: string[];
}

export function extractTenantName(suite: SuiteItem): string {
  const desc = suite.description.trim();
  const occupiedMatch = desc.match(/^Occupied by\s+(.+?)\.?$/i);
  if (occupiedMatch && occupiedMatch[1]) {
    return occupiedMatch[1].trim();
  }
  if (desc.toLowerCase().includes('property management')) {
    return 'Pac-Hill Property Management HQ';
  }
  return desc || `${suite.suiteNumber} Tenant`;
}

export function getFloorOccupancySummary(
  floorNumber: number,
  floors: FloorItem[],
  suites: SuiteItem[]
): FloorOccupancySummary | null {
  const floor = floors.find((f) => f.floorNumber === floorNumber);
  if (!floor) return null;

  const floorSuites = suites.filter((s) => s.floorNumber === floorNumber);
  const availableSuites = floorSuites.filter((s) => s.status === 'available');
  const pendingSuites = floorSuites.filter((s) => s.status === 'pending');
  const leasedSuites = floorSuites.filter((s) => s.status === 'leased');
  const availableSqft = availableSuites.reduce((sum, s) => sum + s.sqft, 0);

  const hasLeaseAvailability = availableSuites.length > 0;
  const isRestrictedTenantOnly =
    !hasLeaseAvailability && pendingSuites.length === 0 && leasedSuites.length > 0;

  const tenantNames = leasedSuites.map(extractTenantName);

  return {
    floor,
    suites: floorSuites,
    availableSuites,
    pendingSuites,
    leasedSuites,
    availableSqft,
    hasLeaseAvailability,
    isRestrictedTenantOnly,
    tenantNames,
  };
}
