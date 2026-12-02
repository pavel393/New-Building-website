export type UserRole = 'admin' | 'management' | 'employee' | 'tenant';

export type Department =
  | 'Engineering'
  | 'Security'
  | 'Janitorial'
  | 'Management'
  | 'Concierge'
  | 'Tenant';

export type StaffDepartment =
  | 'Engineering'
  | 'Security'
  | 'Janitorial'
  | 'Management'
  | 'Concierge';

export type SuiteStatus = 'available' | 'leased' | 'pending';

export type ServicePriority = 'low' | 'normal' | 'high' | 'emergency';

export type ServiceStatus = 'open' | 'in_progress' | 'resolved' | 'closed';

export type ServiceCategory =
  | 'HVAC'
  | 'Electrical'
  | 'Plumbing'
  | 'Janitorial'
  | 'Security & Access'
  | 'General'
  | 'Email Queue';

export interface SiteConfig {
  buildingName: string;
  tagline: string;
  address: string;
  leasingPhone: string;
  emergencyPhone: string;
  officeEmail: string;
  serviceEmail: string;
  buildingHours: string;
  officeHours: string;
  heroHeadline: string;
  heroSubheadline: string;
  announcement: string;
  updatedByUid: string;
  updatedAt?: unknown;
}

export interface FloorItem {
  id: string;
  floorNumber: number;
  code: string;
  name: string;
  totalSqft: number;
  ceilingHeight: string;
  description: string;
  highlights: string[];
  blueprintDocId: string;
  updatedAt?: unknown;
}

export interface SuiteItem {
  id: string;
  floorId: string;
  floorNumber: number;
  suiteNumber: string;
  sqft: number;
  status: SuiteStatus;
  rateText: string;
  leaseTerm: string;
  exposure: string;
  description: string;
  features: string[];
  updatedAt?: unknown;
}

export interface AmenityItem {
  id: string;
  title: string;
  category: string;
  location: string;
  hours: string;
  description: string;
  imageUrl: string;
  highlights: string[];
  sortOrder: number;
  updatedAt?: unknown;
}

export interface HandbookSection {
  id: string;
  sectionNumber: string;
  title: string;
  category: string;
  content: string;
  portalVisibility: 'tenant' | 'all';
  sortOrder: number;
  updatedAt?: unknown;
}

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  department: Department;
  suiteNumber: string;
  phone: string;
  managerUids: string[];
  invitePin?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface RoleGrant {
  id: string;
  email: string;
  displayName: string;
  role: UserRole;
  department: Department;
  suiteNumber: string;
  grantedByUid: string;
  updatedAt?: unknown;
}

export interface TenantInvite {
  id: string;
  pinCode: string;
  suiteNumber: string;
  companyName: string;
  boundEmail: string;
  maxUses: number;
  usesCount: number;
  active: boolean;
  createdByUid: string;
  managerUids: string[];
  lastUsedByUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ServiceRequest {
  id: string;
  title: string;
  description: string;
  suiteNumber: string;
  category: ServiceCategory;
  priority: ServicePriority;
  status: ServiceStatus;
  source: 'portal' | 'email_group' | 'front_desk';
  gmailMessageId: string;
  submittedByUid: string;
  submittedByEmail: string;
  submittedByName: string;
  assignedToName: string;
  emergencyDispatched: boolean;
  emergencyDispatchNote: string;
  staffNotes: string;
  staffUids: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ConferenceBooking {
  id: string;
  roomName: string;
  title: string;
  suiteNumber: string;
  date: string;
  startTime: string;
  endTime: string;
  attendeesCount: number;
  googleCalendarEventId: string;
  bookedByUid: string;
  bookedByName: string;
  status: 'confirmed' | 'cancelled';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TimeEntry {
  id: string;
  employeeUid: string;
  employeeName: string;
  employeeEmail: string;
  department: StaffDepartment;
  shiftType: 'day' | 'swing' | 'night';
  clockInIso: string;
  clockOutIso: string;
  totalHours: number;
  notes: string;
  status: 'active' | 'completed' | 'approved';
  managerUids: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ScheduledReport {
  id: string;
  title: string;
  reportType: 'timeclock_summary' | 'department_hours' | 'service_queue';
  departmentFilter: string;
  recipientEmail: string;
  scheduledDate: string;
  scheduledTime: string;
  frequency: 'once' | 'daily' | 'weekly' | 'monthly';
  status: 'scheduled' | 'sent' | 'paused';
  lastSentIso: string;
  createdByUid: string;
  managerUids: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface BuildingDocument {
  id: string;
  title: string;
  docType: 'Leasing Info' | 'Blueprint' | 'Contract' | 'Handbook';
  floorTag: string;
  googleFileId: string;
  externalUrl: string;
  summary: string;
  visibility: 'staff' | 'management' | 'tenant';
  staffUids: string[];
  updatedByUid: string;
  updatedAt?: unknown;
}

export type PublicNavTab = 'overview' | 'floors' | 'amenities' | 'contact' | 'portal';
export type PortalViewTab =
  | 'tenant-handbook'
  | 'tenant-conference'
  | 'tenant-service'
  | 'employee-clock'
  | 'employee-queue'
  | 'employee-docs'
  | 'management-reports'
  | 'management-roles'
  | 'admin-cms';
