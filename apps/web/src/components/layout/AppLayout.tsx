import { EmployeeRole } from '@tour/domain';
import { Button, Card, PageShell } from '@tour/ui';
import { type ComponentType, useCallback, useEffect, useState } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../features/auth/context';

interface NavChild {
  path: string;
  label: string;
}

type NavIcon = ComponentType<{ className?: string }>;

interface NavItem {
  catalogGroup?: boolean;
  path: string;
  search?: string;
  label: string;
  icon: NavIcon;
  children?: NavChild[];
  /** 사이드바 섹션 헤더 (직전 항목과 다를 때 렌더) */
  section?: string;
  sectionBadge?: string;
}

const DatasetIcon: NavIcon = ({ className }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}>
    <ellipse cx="12" cy="6" rx="8" ry="3" />
    <path strokeLinecap="round" strokeLinejoin="round" d="M4 6v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6" />
    <path strokeLinecap="round" strokeLinejoin="round" d="M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6" />
  </svg>
);

const ItineraryIcon: NavIcon = ({ className }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}>
    <path strokeLinecap="round" strokeLinejoin="round" d="M8 3v3M16 3v3M4 9h16M5 5h14a1 1 0 0 1 1 1v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a1 1 0 0 1 1-1Z" />
  </svg>
);

const PipelineIcon: NavIcon = ({ className }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}>
    <path strokeLinecap="round" strokeLinejoin="round" d="M4 18h4V10H4v8Zm6 0h4V6h-4v12Zm6 0h4v-5h-4v5Z" />
  </svg>
);

const ContractReviewIcon: NavIcon = ({ className }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}>
    <path strokeLinecap="round" strokeLinejoin="round" d="M8 4h8l2 4v12a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V8l2-4Z" />
    <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6M9 16h4" />
  </svg>
);

const PaymentReviewIcon: NavIcon = ({ className }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}>
    <rect x="2" y="5" width="20" height="14" rx="2" strokeLinecap="round" strokeLinejoin="round" />
    <path strokeLinecap="round" strokeLinejoin="round" d="M2 10h20" />
    <path strokeLinecap="round" strokeLinejoin="round" d="M6 15h2" />
  </svg>
);

const OutreachIcon: NavIcon = ({ className }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}>
    <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16v12H4z" />
    <path strokeLinecap="round" strokeLinejoin="round" d="m4 7 8 6 8-6" />
  </svg>
);

const TodoIcon: NavIcon = ({ className }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}>
    <path strokeLinecap="round" strokeLinejoin="round" d="M9 6h11M9 12h11M9 18h11" />
    <path strokeLinecap="round" strokeLinejoin="round" d="m4 6 1.5 1.5L7.5 5.5" />
    <path strokeLinecap="round" strokeLinejoin="round" d="m4 12 1.5 1.5L7.5 11.5" />
    <path strokeLinecap="round" strokeLinejoin="round" d="m4 18 1.5 1.5L7.5 17.5" />
  </svg>
);

const CustomerIcon: NavIcon = ({ className }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}>
    <path strokeLinecap="round" strokeLinejoin="round" d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M16 3.1a4 4 0 0 1 0 7.8M22 21v-2a4 4 0 0 0-3-3.9M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z" />
  </svg>
);

const TemplateIcon: NavIcon = ({ className }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}>
    <path strokeLinecap="round" strokeLinejoin="round" d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01" />
  </svg>
);

const LocationIcon: NavIcon = ({ className }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}>
    <path strokeLinecap="round" strokeLinejoin="round" d="M12 21s7-5.7 7-11a7 7 0 1 0-14 0c0 5.3 7 11 7 11Z" />
    <circle cx="12" cy="10" r="2.5" />
  </svg>
);

const ConnectionIcon: NavIcon = ({ className }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}>
    <path strokeLinecap="round" strokeLinejoin="round" d="M8 7h8M8 17h8" />
    <path strokeLinecap="round" strokeLinejoin="round" d="m13 4 3 3-3 3M11 14l-3 3 3 3" />
  </svg>
);

const MultiDayBlockIcon: NavIcon = ({ className }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}>
    <rect x="4" y="5" width="16" height="4" rx="1.5" />
    <rect x="4" y="11" width="16" height="4" rx="1.5" />
    <rect x="4" y="17" width="16" height="2" rx="1" />
  </svg>
);

const RegionIcon: NavIcon = ({ className }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}>
    <circle cx="12" cy="12" r="9" />
    <path strokeLinecap="round" strokeLinejoin="round" d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" />
  </svg>
);

const EventIcon: NavIcon = ({ className }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}>
    <path strokeLinecap="round" strokeLinejoin="round" d="m12 3 2.1 4.6 4.9.4-3.7 3.4 1.1 4.8L12 13.8 7.6 16.2l1.1-4.8L5 8l4.9-.4L12 3Z" />
  </svg>
);

const AdminIcon: NavIcon = ({ className }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}>
    <path strokeLinecap="round" strokeLinejoin="round" d="M12 3l7 4v5c0 4.2-2.9 8-7 9-4.1-1-7-4.8-7-9V7l7-4Z" />
    <path strokeLinecap="round" strokeLinejoin="round" d="M9.5 12.5 11 14l3.5-3.5" />
  </svg>
);

const SettingsIcon: NavIcon = ({ className }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}>
    <circle cx="12" cy="12" r="3" />
    <path strokeLinecap="round" strokeLinejoin="round" d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 0 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.6V21a2 2 0 0 1-4 0v-.1a1.7 1.7 0 0 0-1-1.6 1.7 1.7 0 0 0-1.9.3l-.1.1A2 2 0 0 1 4.2 17l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.6-1H3a2 2 0 0 1 0-4h.1a1.7 1.7 0 0 0 1.6-1 1.7 1.7 0 0 0-.3-1.9L4.3 7A2 2 0 0 1 7 4.2l.1.1a1.7 1.7 0 0 0 1.9.3h.1a1.7 1.7 0 0 0 .9-1.5V3a2 2 0 0 1 4 0v.1a1.7 1.7 0 0 0 1 1.6 1.7 1.7 0 0 0 1.9-.3l.1-.1A2 2 0 0 1 19.8 7l-.1.1a1.7 1.7 0 0 0-.3 1.9v.1a1.7 1.7 0 0 0 1.5.9h.1a2 2 0 0 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z" />
  </svg>
);

const PricingIcon: NavIcon = ({ className }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}>
    <g transform="translate(0 2)">
      <path strokeLinecap="round" strokeLinejoin="round" d="M2 12V4a2 2 0 0 1 2-2h8l10 10-8 8L2 12Z" />
      <circle cx="7.5" cy="7.5" r="1.5" fill="currentColor" stroke="none" />
    </g>
  </svg>
);

const TourListIcon: NavIcon = ({ className }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}>
    <path strokeLinecap="round" strokeLinejoin="round" d="M9 6h11M9 12h11M9 18h11" />
    <circle cx="5" cy="6" r="1.5" fill="currentColor" stroke="none" />
    <circle cx="5" cy="12" r="1.5" fill="currentColor" stroke="none" />
    <circle cx="5" cy="18" r="1.5" fill="currentColor" stroke="none" />
  </svg>
);

const StampIcon: NavIcon = ({ className }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}>
    <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6l1.5 6h-9L9 12Z" />
    <path strokeLinecap="round" strokeLinejoin="round" d="M8 18h8a3 3 0 0 1 3 3H5a3 3 0 0 1 3-3Z" />
    <path strokeLinecap="round" strokeLinejoin="round" d="M9 12a4 4 0 1 1 6 0" />
    <path strokeLinecap="round" strokeLinejoin="round" d="M10 21h4" />
  </svg>
);

const GuideIcon: NavIcon = ({ className }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}>
    <path strokeLinecap="round" strokeLinejoin="round" d="M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z" />
    <path strokeLinecap="round" strokeLinejoin="round" d="M6 21v-1a6 6 0 0 1 12 0v1" />
  </svg>
);

const DriverIcon: NavIcon = ({ className }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}>
    <path strokeLinecap="round" strokeLinejoin="round" d="M5 17h14M7 9l2-4h6l2 4" />
    <rect x="3" y="9" width="18" height="8" rx="2" strokeLinecap="round" strokeLinejoin="round" />
    <circle cx="7.5" cy="17" r="2" />
    <circle cx="16.5" cy="17" r="2" />
  </svg>
);

const AccommodationIcon: NavIcon = ({ className }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}>
    <path strokeLinecap="round" strokeLinejoin="round" d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
    <polyline strokeLinecap="round" strokeLinejoin="round" points="9 22 9 12 15 12 15 22" />
  </svg>
);

const EquipmentIcon: NavIcon = ({ className }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}>
    <rect x="3" y="4" width="18" height="16" rx="2" strokeLinecap="round" strokeLinejoin="round" />
    <path strokeLinecap="round" strokeLinejoin="round" d="M8 2v4M16 2v4M3 10h18" />
    <path strokeLinecap="round" strokeLinejoin="round" d="m9 15 2 2 4-4" />
  </svg>
);

function buildResourceNavItems(includeGuideMatching: boolean): NavItem[] {
  return [
    {
      path: '/guides',
      label: '가이드',
      icon: GuideIcon,
      children: [
        { path: '/guides', label: '가이드 목록' },
        { path: '/guides/locations', label: '가이드 위치' },
        ...(includeGuideMatching
          ? [{ path: '/guides/leadersteps-matching', label: '가이드 계정 매칭' }]
          : []),
      ],
    },
    { path: '/drivers', label: '기사', icon: DriverIcon },
    { path: '/accommodations', label: '숙소', icon: AccommodationIcon },
  ];
}

const baseNavItems: NavItem[] = [
  { path: '/itinerary-builder', label: '일정 빌더', icon: ItineraryIcon },
  { path: '/confirmation-builder', label: '확정서 빌더', icon: StampIcon },
  { path: '/confirmed-trips', label: '투어 리스트', icon: TourListIcon },
  { path: '/confirmed-trips', search: 'view=calendar', label: '장비 재고확인', icon: EquipmentIcon },
  { path: '/deal-pipeline', label: '딜 파이프라인 ( 준비중 )', icon: PipelineIcon },
  {
    path: '/contracts/review',
    label: '계약서 관리',
    icon: ContractReviewIcon,
  },
  {
    path: '/contracts/payments',
    label: '입금내역 관리',
    icon: PaymentReviewIcon,
  },
  { path: '/outreach/leads', label: '카페 리드 ( 준비중 )', icon: OutreachIcon },
  { path: '/todos/list', label: 'TODO', icon: TodoIcon },
  {
    path: '/customers',
    label: '고객',
    icon: CustomerIcon,
    children: [
      { path: '/customers', label: '고객 목록' },
      { path: '/customers/create', label: '고객 생성' },
    ],
  },
  {
    path: '/dataset/places', search: 'tab=places', label: '장소·지역', icon: DatasetIcon,
    section: '일정 데이터 관리', catalogGroup: true,
    children: [
      { path: '/dataset/places?tab=places', label: '장소 목록' },
      { path: '/dataset/places?tab=regions', label: '지역·권역' },
    ],
  },
  {
    path: '/dataset/telemetry', search: 'screen=visits', label: '방문·이동 기록', icon: TourListIcon,
    section: '일정 데이터 관리', catalogGroup: true,
    children: [
      { path: '/dataset/telemetry?screen=visits', label: '방문 장소 확인' },
      { path: '/dataset/telemetry/routes', label: '이동 기록 찾기' },
    ],
  },
  {
    path: '/dataset/elements',
    label: '일정요소',
    icon: TemplateIcon,
    section: '일정 데이터 관리',
    sectionBadge: '신규',
  },
  {
    path: '/dataset/blocks',
    label: '일정 블록',
    icon: MultiDayBlockIcon,
    section: '일정 데이터 관리',
    sectionBadge: '신규',
  },
  {
    path: '/dataset/workspace',
    label: '버전 작업공간',
    icon: TemplateIcon,
    section: '일정 데이터 관리',
    sectionBadge: '신규',
  },
  {
    path: '/dataset/versions',
    label: '저장 버전 조회',
    icon: TemplateIcon,
    section: '일정 데이터 관리',
    sectionBadge: '신규',
  },
  {
    path: '/dataset/templates',
    label: '여정 템플릿',
    icon: ItineraryIcon,
    section: '일정 데이터 관리',
    sectionBadge: '신규',
  },
  {
    path: '/itinerary-templates',
    label: '일정 템플릿',
    icon: TemplateIcon,
    section: '기존 운영 메뉴',
    children: [
      { path: '/itinerary-templates', label: '템플릿 목록' },
      { path: '/itinerary-templates/new', label: '템플릿 생성' },
    ],
  },
  {
    path: '/regions',
    label: '지역',
    icon: RegionIcon,
    section: '기존 운영 메뉴',
    children: [
      { path: '/regions/list', label: '지역 목록' },
      { path: '/regions/create', label: '지역 생성' },
      { path: '/regions/sets', label: '지역 세트' },
      { path: '/regions/lodgings', label: '지역 숙소' },
      { path: '/settings/special-meal-destination-rules', label: '특식 여행지 규칙' },
    ],
  },
  {
    path: '/locations',
    label: '목적지',
    icon: LocationIcon,
    section: '기존 운영 메뉴',
    children: [
      { path: '/locations/list', label: '목적지 목록' },
      { path: '/locations/create', label: '목적지 생성' },
      { path: '/location-guides', label: '여행지 안내사항' },
    ],
  },
  {
    path: '/connections',
    label: '연결',
    icon: ConnectionIcon,
    section: '기존 운영 메뉴',
    children: [
      { path: '/connections/list', label: '연결 목록' },
      { path: '/connections/create', label: '연결 생성' },
    ],
  },
  {
    path: '/multi-day-blocks',
    label: '연속 일정 블록',
    icon: MultiDayBlockIcon,
    section: '기존 운영 메뉴',
    children: [
      { path: '/multi-day-blocks/list', label: '블록 목록' },
      { path: '/multi-day-blocks/create', label: '블록 생성' },
    ],
  },
  {
    path: '/events',
    label: '이벤트',
    icon: EventIcon,
    section: '기존 운영 메뉴',
    children: [
      { path: '/events/list', label: '이벤트 목록' },
      { path: '/events/create', label: '이벤트 생성' },
    ],
  },
  {
    path: '/settings',
    label: '설정',
    icon: SettingsIcon,
    section: '기존 운영 메뉴',
    children: [
      { path: '/settings', label: '설정 메뉴' },
      { path: '/settings/movement-intensity', label: '이동강도' },
      { path: '/settings/flight-times', label: '항공 시간' },
      { path: '/settings/rental-items', label: '물품대여' },
      { path: '/settings/tour-list-rental-stock', label: '투어리스트 장비 재고' },
    ],
  },
];

const sidebarCollapsedStorageKey = 'tour-erp:sidebar-collapsed';
const hiddenNavPaths = new Set(['/deal-pipeline', '/outreach/leads', '/todos/list']);

function roleLabel(role: EmployeeRole): string {
  if (role === EmployeeRole.ADMIN) return '관리자';
  if (role === EmployeeRole.OPS_STAFF) return '운영 담당';
  return '일반';
}

export function AppLayout(): JSX.Element {
  const location = useLocation();
  const navigate = useNavigate();
  const { employee, logout } = useAuth();
  const [hideLogo, setHideLogo] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(() => {
    if (typeof window === 'undefined') {
      return true;
    }

    const savedValue = window.localStorage.getItem(sidebarCollapsedStorageKey);

    if (savedValue === null) {
      return true;
    }

    return savedValue === 'true';
  });
  const navItems = ((): NavItem[] => {
    const isAdmin = employee?.role === EmployeeRole.ADMIN;
    const resourceNavItems = buildResourceNavItems(isAdmin);

    if (isAdmin) {
      return [
        ...baseNavItems,
        { path: '/admin/pricing-policies', label: '가격 정책', icon: PricingIcon },
        ...resourceNavItems,
        { path: '/admin/employees', label: '직원 관리', icon: AdminIcon },
      ];
    }
    if (employee?.role === EmployeeRole.OPS_STAFF) {
      // 투어리스트·장비 재고확인·가이드·기사·숙소만 표시
      const tripItems = baseNavItems.filter((item) => item.path === '/confirmed-trips');
      return [...tripItems, ...resourceNavItems];
    }
    return [...baseNavItems, ...resourceNavItems];
  })().filter((item) => !hiddenNavPaths.has(item.path));

  const matchesPath = (path: string): boolean =>
    location.pathname === path || location.pathname.startsWith(`${path}/`);
  const isConfirmationBuilderPage = /^\/confirmed-trips\/[^/]+\/confirmation-builder$/.test(location.pathname);
  const isConfirmationBuilderHomePage = matchesPath('/confirmation-builder');
  const isFullBleedPage =
    matchesPath('/itinerary-builder') ||
    matchesPath('/deal-pipeline') ||
    isConfirmationBuilderPage;
  const isPricingAdminPage = matchesPath('/admin/pricing-policies');
  const isWideLocationProfilePage =
    location.pathname === '/locations/create' ||
    location.pathname === '/connections/create' ||
    /^\/locations\/[^/]+\/versions\/[^/]+\/edit$/.test(location.pathname);
  const isWideMultiDayBlockCreatePage = location.pathname === '/multi-day-blocks/create';
  const isWideConnectionListPage = location.pathname === '/connections/list';
  const isConfirmedTripsPage = matchesPath('/confirmed-trips');
  const isCustomersPage = matchesPath('/customers');
  const isTodoListPage = matchesPath('/todos/list');
  const isPlanVersionDetailPage = /^\/plans\/[^/]+\/versions\/[^/]+$/.test(location.pathname);
  const isLocationGuidePage = location.pathname === '/location-guides';
  const isGuideLocationMapPage = location.pathname === '/guides/locations';
  const isDatasetPage = matchesPath('/dataset');
  const pageShellClassName = isFullBleedPage
    ? 'max-w-none px-0 py-0'
    : isConfirmedTripsPage
      ? 'max-w-none px-2 py-3 md:px-6 md:py-6'
      : isWideConnectionListPage ||
          isPricingAdminPage ||
          isConfirmationBuilderHomePage ||
          isCustomersPage ||
          isTodoListPage ||
          isPlanVersionDetailPage ||
          isLocationGuidePage ||
          isGuideLocationMapPage ||
          isDatasetPage
        ? 'max-w-none'
        : isWideLocationProfilePage || isWideMultiDayBlockCreatePage
          ? 'max-w-[1800px]'
          : undefined;
  const isCompactSidebar = isSidebarCollapsed;

  const catalogActivePath = (() => {
    const path = location.pathname;
    const params = new URLSearchParams(location.search);
    if (path.startsWith('/dataset/telemetry')) {
      const screen = params.get('screen');
      return (screen ? screen === 'routes' : path.endsWith('/routes'))
        ? '/dataset/telemetry/routes' : '/dataset/telemetry?screen=visits';
    }
    if (path === '/dataset/places/visit-links' || path === '/dataset/places/from-samples' || path === '/dataset/places/from-project') return '/dataset/telemetry?screen=visits';
    if (path === '/dataset/places/route-observations' || path.startsWith('/dataset/places/routes/')) return '/dataset/telemetry/routes';
    if (path === '/dataset/places' && params.get('tab') === 'regions') return '/dataset/places?tab=regions';
    if (path.startsWith('/dataset/places')) return '/dataset/places?tab=places';
    return null;
  })();
  const isNavItemActive = (item: NavItem): boolean => {
    if (item.catalogGroup) return !!item.children?.some(child => child.path === catalogActivePath);
    const { path, search, children } = item;
    if (!matchesPath(path)) {
      if (!children || children.length === 0) return false;
      return children.some((child) => matchesPath(child.path));
    }

    // 동일 path를 공유하는 항목이 search로 구분되는 경우
    const siblingWithSearch = navItems.some((n) => n.path === path && n.search);
    if (search) {
      // search가 있는 항목: 쿼리가 정확히 일치해야 활성
      const params = new URLSearchParams(location.search);
      const itemParams = new URLSearchParams(search);
      for (const [k, v] of itemParams.entries()) {
        if (params.get(k) !== v) return false;
      }
      return true;
    }
    if (siblingWithSearch) {
      // search가 없는 항목: sibling의 search 조건과 겹치면 비활성
      const params = new URLSearchParams(location.search);
      const sibling = navItems.find((n) => n.path === path && n.search);
      if (sibling) {
        const sibParams = new URLSearchParams(sibling.search);
        const allMatch = [...sibParams.entries()].every(([k, v]) => params.get(k) === v);
        if (allMatch) return false;
      }
    }

    if (children && children.length > 0) {
      return children.some((child) => matchesPath(child.path));
    }
    return true;
  };

  const getActiveChildPath = (children: NavChild[]): string | null => {
    if (children.some(child => child.path === catalogActivePath)) return catalogActivePath;
    const matchedChildren = children
      .filter((child) => matchesPath(child.path))
      .sort((left, right) => right.path.length - left.path.length);

    return matchedChildren[0]?.path ?? null;
  };

  const activeExpandablePath =
    navItems.find((item) => item.children && item.children.some((child) => matchesPath(child.path)))?.path ?? null;

  const [openNavPath, setOpenNavPath] = useState<string | null>(activeExpandablePath);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const [logoutPending, setLogoutPending] = useState(false);

  const openLogoutConfirm = useCallback(() => {
    setLogoutConfirmOpen(true);
  }, []);

  const closeLogoutConfirm = useCallback(() => {
    if (logoutPending) {
      return;
    }

    setLogoutConfirmOpen(false);
  }, [logoutPending]);

  const confirmLogout = useCallback(async () => {
    if (logoutPending) {
      return;
    }

    setLogoutPending(true);
    try {
      await logout();
      navigate('/login', { replace: true });
    } finally {
      setLogoutPending(false);
      setLogoutConfirmOpen(false);
    }
  }, [logout, logoutPending, navigate]);

  useEffect(() => {
    if (activeExpandablePath) {
      setOpenNavPath(activeExpandablePath);
    }
  }, [activeExpandablePath]);

  useEffect(() => {
    if (isConfirmationBuilderPage) {
      setIsSidebarCollapsed(true);
    }
  }, [isConfirmationBuilderPage]);

  useEffect(() => {
    window.localStorage.setItem(sidebarCollapsedStorageKey, String(isSidebarCollapsed));
  }, [isSidebarCollapsed]);

  useEffect(() => {
    if (!logoutConfirmOpen) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        closeLogoutConfirm();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [closeLogoutConfirm, logoutConfirmOpen]);

  return (
    <div className={`min-h-screen bg-slate-50 lg:grid ${isCompactSidebar ? 'lg:grid-cols-[88px_minmax(0,1fr)]' : 'lg:grid-cols-[240px_minmax(0,1fr)]'}`}>
      <aside className="hidden border-r border-slate-200 bg-white/95 backdrop-blur lg:flex lg:flex-col">
        <div className="sticky top-0 flex h-screen flex-col">
          <div className={`border-b border-slate-200 ${isCompactSidebar ? 'px-3 py-5' : 'px-5 py-6'}`}>
            <div className={`grid h-[152px] ${isCompactSidebar ? 'grid-rows-[40px_1fr]' : 'grid-rows-[48px_1fr]'} gap-4`}>
              <div className={`flex items-center ${isCompactSidebar ? 'justify-center' : 'justify-between gap-3'}`}>
                <div className={`flex h-12 items-center overflow-hidden ${isCompactSidebar ? 'w-0 opacity-0' : 'w-auto opacity-100'}`}>
                  <Link to="/itinerary-builder" className="flex h-12 items-center" title="일정 빌더" aria-hidden={isCompactSidebar}>
                    {!hideLogo ? (
                      <img
                        src="/text-logo.png"
                        alt="로고"
                        className="h-12 w-auto object-contain"
                        onError={() => setHideLogo(true)}
                      />
                    ) : (
                      <span className="text-base font-semibold text-slate-700">Tour ERP</span>
                    )}
                  </Link>
                </div>
                <button
                  type="button"
                  title={isCompactSidebar ? '사이드바 펼치기' : '사이드바 접기'}
                  aria-label={isCompactSidebar ? '사이드바 펼치기' : '사이드바 접기'}
                  className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
                  onClick={() => setIsSidebarCollapsed((current) => !current)}
                >
                  <span className="text-sm font-semibold tracking-tight">{isCompactSidebar ? '>>' : '<<'}</span>
                </button>
              </div>

              <div className={`min-h-0 ${isCompactSidebar ? 'flex flex-col items-center justify-center gap-3' : ''}`}>
                {isCompactSidebar ? (
                  <>
                    <div
                      className="flex h-11 w-11 items-center justify-center rounded-2xl bg-slate-900 text-sm font-semibold text-white"
                      title={`${employee?.name ?? '직원'} · ${employee?.email ?? '-'}`}
                    >
                      {(employee?.name ?? '직원').slice(0, 1)}
                    </div>
                    <span className="rounded-full border border-slate-200 px-2 py-0.5 text-[11px] text-slate-500">
                      {employee ? roleLabel(employee.role) : '-'}
                    </span>
                  </>
                ) : (
                  <div className="rounded-2xl bg-slate-900 px-4 py-3 text-white">
                    <p className="text-xs uppercase tracking-[0.22em] text-slate-300">Signed In</p>
                    <p className="mt-2 text-sm font-semibold">{employee?.name ?? '직원'}</p>
                    <p className="mt-1 text-xs text-slate-300">{employee?.email ?? '-'}</p>
                    <div className="mt-3 flex items-center justify-between gap-2">
                      <span className="rounded-full border border-white/20 px-2 py-0.5 text-[11px] text-slate-200">
                        {employee ? roleLabel(employee.role) : '-'}
                      </span>
                      <button
                        type="button"
                        onClick={openLogoutConfirm}
                        className="rounded-lg border border-white/20 px-2 py-0.5 text-[11px] text-slate-200 transition hover:bg-white/10"
                      >
                        로그아웃
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          <nav className={`flex-1 overflow-y-auto ${isCompactSidebar ? 'px-2 py-4' : 'px-4 py-5'}`}>
            <ul className="space-y-2">
              {navItems.map((item, index) => {
                const itemActive = isNavItemActive(item);
                const activeChildPath = item.children ? getActiveChildPath(item.children) : null;
                const previousSection = index > 0 ? navItems[index - 1]?.section : undefined;
                const showSectionHeader = Boolean(item.section && item.section !== previousSection);
                const showDividerAbove =
                  (!item.section && (item.path === '/customers' || item.path === '/guides' || item.path === '/admin/employees')) ||
                  showSectionHeader;
                const isDatasetSection = item.section === '일정 데이터 관리';
                const ItemIcon = item.icon;
                const linkTarget = item.search ? `${item.path}?${item.search}` : item.path;
                const activeClass = isDatasetSection
                  ? 'bg-[#5B4BD6] text-white'
                  : 'bg-slate-900 text-white';
                const inactiveClass = isDatasetSection
                  ? 'text-slate-700 hover:bg-[#F3F0FF] hover:text-[#5B4BD6]'
                  : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900';
                const compactItemClassName = `flex items-center justify-center rounded-2xl px-3 py-3 transition-colors ${
                  itemActive ? activeClass : inactiveClass
                }`;

                return (
                  <li key={`${item.path}${item.search ?? ''}`} className={`space-y-1 ${showDividerAbove ? 'mt-3 border-t border-slate-200 pt-3' : ''}`}>
                    {showSectionHeader && !isCompactSidebar ? (
                      <div className="mb-2 flex items-center gap-2 px-1">
                        <p
                          className={`text-[11px] font-semibold tracking-[0.04em] ${
                            isDatasetSection ? 'text-[#5B4BD6]' : 'uppercase tracking-[0.14em] text-slate-400'
                          }`}
                        >
                          {item.section}
                        </p>
                        {item.sectionBadge ? (
                          <span
                            className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                              isDatasetSection ? 'bg-[#5B4BD6] text-white' : 'bg-violet-100 text-violet-700'
                            }`}
                          >
                            {item.sectionBadge}
                          </span>
                        ) : null}
                      </div>
                    ) : null}
                    {isCompactSidebar ? (
                      <Link to={linkTarget} title={item.label} aria-label={item.label} className={compactItemClassName}>
                        <ItemIcon className="h-5 w-5 flex-none" />
                      </Link>
                    ) : item.catalogGroup ? (
                      <p className="px-3 pt-3 pb-1 text-xs font-semibold text-slate-500">{item.label}</p>
                    ) : item.children && item.children.length > 0 ? (
                      <button
                        type="button"
                        onClick={() => setOpenNavPath((currentPath) => (currentPath === item.path ? null : item.path))}
                        className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-sm font-medium transition-colors ${
                          itemActive ? activeClass : inactiveClass
                        }`}
                      >
                        <span className="flex items-center gap-2">
                          <ItemIcon className="h-4 w-4 flex-none" />
                          <span>{item.label}</span>
                        </span>
                        <span className="text-xs">{openNavPath === item.path ? '▾' : '▸'}</span>
                      </button>
                    ) : (
                      <Link
                        to={linkTarget}
                        className={`flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium transition-colors ${
                          itemActive ? activeClass : inactiveClass
                        }`}
                      >
                        <ItemIcon className="h-4 w-4 flex-none" />
                        {item.label}
                      </Link>
                    )}

                    {!isCompactSidebar && item.children && item.children.length > 0 && (item.catalogGroup || openNavPath === item.path) ? (
                      <ul className="space-y-1 pl-3">
                        {item.children.map((child) => {
                          const childActive = activeChildPath === child.path;

                          return (
                            <li key={child.path}>
                              <Link
                                to={child.path}
                                aria-current={childActive ? 'page' : undefined}
                                className={`block rounded-lg px-3 py-1.5 text-sm transition-colors ${
                                  childActive
                                    ? (item.catalogGroup ? 'bg-violet-100 font-semibold text-violet-800' : 'bg-slate-200 font-medium text-slate-900')
                                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                                }`}
                              >
                                {child.label}
                              </Link>
                            </li>
                          );
                        })}
                      </ul>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </nav>
        </div>
      </aside>

      <div className="min-w-0">
        <div className="border-b border-slate-200 bg-white px-4 py-3 lg:hidden no-print">
          <div className="mb-3 flex items-center justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-slate-900">{employee?.name ?? '직원'}</p>
              <p className="text-xs text-slate-500">
                {employee?.email ?? '-'} · {employee ? roleLabel(employee.role) : '-'}
              </p>
            </div>
            <Button variant="outline" className="h-8 px-3 text-xs" onClick={openLogoutConfirm}>
              로그아웃
            </Button>
          </div>
          <nav className="flex gap-2 overflow-x-auto pb-1">
            {navItems.map((item) => {
              if (item.catalogGroup) return item.children?.map(child => <Link key={child.path} to={child.path} aria-current={catalogActivePath === child.path ? 'page' : undefined} className={'inline-flex items-center whitespace-nowrap rounded-xl border px-3 py-1.5 text-sm ' + (catalogActivePath === child.path ? 'border-violet-200 bg-violet-100 font-semibold text-violet-800' : 'border-slate-200 text-slate-600')}>{child.label}</Link>);
              const itemActive = isNavItemActive(item);
              const ItemIcon = item.icon;
              const linkTarget = item.search ? `${item.path}?${item.search}` : item.path;

              return (
                <Link
                  key={`${item.path}${item.search ?? ''}`}
                  to={linkTarget}
                  className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border px-3 py-1.5 text-sm transition-colors ${
                    itemActive
                      ? 'border-slate-900 bg-slate-900 text-white'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <ItemIcon className="h-3.5 w-3.5 flex-none" />
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>

        <main>
          <PageShell className={pageShellClassName}>
            <Outlet />
          </PageShell>
        </main>
      </div>

      {logoutConfirmOpen ? (
        <>
          <div
            className="fixed inset-0 z-50 bg-slate-900/20 backdrop-blur-[1px]"
            onClick={closeLogoutConfirm}
            aria-hidden="true"
          />
          <div className="fixed inset-0 z-50 flex items-center justify-center px-4">
            <Card className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl" role="dialog" aria-modal="true">
              <h2 className="text-lg font-semibold text-slate-900">로그아웃</h2>
              <p className="mt-3 text-sm text-slate-600">현재 계정에서 로그아웃하시겠어요?</p>
              <div className="mt-6 flex justify-end gap-3">
                <Button type="button" variant="outline" onClick={closeLogoutConfirm} disabled={logoutPending}>
                  취소
                </Button>
                <Button type="button" variant="primary" onClick={confirmLogout} disabled={logoutPending}>
                  {logoutPending ? '로그아웃 중...' : '로그아웃'}
                </Button>
              </div>
            </Card>
          </div>
        </>
      ) : null}
    </div>
  );
}
