import { Component, OnInit, OnDestroy, HostListener, ChangeDetectorRef, ViewChild, ElementRef } from '@angular/core';
import { RouterOutlet, RouterLink, Router, NavigationEnd, RouterLinkActive } from '@angular/router';
import { CommonModule } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import { HttpClient } from '@angular/common/http';
import { lastValueFrom, Subscription } from 'rxjs';
import { filter } from 'rxjs/operators';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { MatInputModule } from '@angular/material/input';
import { GlobalSearchService } from './shared/services/global-search.service';
import { EmployeeService } from './shared/services/employee.service';
import { AccountService } from './shared/services/account.service';
import { collectReportLinks, groupReportLinks, isReportsMenu, ReportGroup } from './shared/report-catalog';
import { LoaderComponent } from './loader/loader/loader.component';
import { MatMenuModule } from '@angular/material/menu';
import { MatButtonModule } from '@angular/material/button';
import { MatTooltipModule } from '@angular/material/tooltip';
import { AiAgentComponent } from './ai-agent/ai-agent.component';
import { CompanySwitcherComponent } from './shared/components/company-switcher/company-switcher.component';
import { CompanySwitcherService, ActiveCompany } from './shared/services/company-switcher.service';
import { RepositoryService } from './shared/services/repository.service';
import { NotificationBellComponent } from './shared/components/notification-bell/notification-bell.component';
import { ScreenGuideComponent } from './shared/components/screen-guide/screen-guide.component';
import { GROUP_ICONS } from './shared/screen-guide.data';
import { ChatIconComponent, ChatWidgetConfig, EmployeeContact } from '@fovestta2/chat-widget-fovestta';
import { EnvironmentUrlService } from './shared/services/environment-url.service';
import { SecureTokenStorageService } from './shared/services/secure-token-storage.service';
import { ThemeService } from './shared/services/theme.service';
import { UploadFxService } from './shared/services/upload-fx.service';
import { TableFilterService } from './shared/services/table-filter.service';
import { PendingApprovalsService } from './pending-approvals/pending-approvals.service';

interface NavLink {
  label: string;
  path: string;
  external?: boolean;
  /** Menu path the user must already be granted (defaults to path). */
  requires?: string;
}

// Dashboards surfaced in the top navbar - each only shows when the user's role menus
// already grant that path, so the navbar never exposes a screen the sidebar wouldn't.
const NAV_DASHBOARDS: NavLink[] = [
  { label: 'Salary', path: '/salary/salaryDashboard' },
  { label: 'Attendance', path: '/attendance/team-dashboard' },
  { label: 'TDS', path: '/TDS/insights', requires: '/TDS/dashboard' },
];


@Component({
  selector: 'app-root',
  standalone: true,
  imports: [
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    CommonModule,
    MatIconModule,
    ReactiveFormsModule,
    FormsModule,
    MatInputModule,
    LoaderComponent,
    MatMenuModule,
    MatButtonModule,
    MatTooltipModule,
    AiAgentComponent,
    CompanySwitcherComponent,
    NotificationBellComponent,
    ScreenGuideComponent,
    ChatIconComponent
  ],
  templateUrl: './app.component.html',
  styleUrl: './app.component.scss'
})
export class AppComponent implements OnInit, OnDestroy {
  private menuSub?: Subscription;
  private activeCompanySub?: Subscription;
  // Set once the company switcher has an active company: from then on the header name / logo
  // follow the selection, and the tenant-level fallbacks (GetCompany's first company, the
  // user's own company) no longer overwrite them.
  private brandNameFromSwitcher = false;
  private brandLogoFromSwitcher = false;
  title = 'login';
  isLoginPage = true;
  isExpanded = true;
  isSidebarCollapsed = false; // Add compatibility for my existing toggle if needed
  openSubmenus: Set<string> = new Set();
  menus: any[] = [];
  // Reports flyout sections - cached here (not a getter) so change detection never sees fresh arrays.
  reportGroups: ReportGroup[] = [];
  user: any = null;
  currentSubmenuTop = 0;
  companies: string = '';
  companyName: any;
  readonly defaultSidebarLogo = 'assets/img/fovesta1.png';
  // Search functionality
  globalSearchTerm = '';
  isGlobalSearchOpen = false;
  globalEmployeeResults: any[] = [];
  isSearchingEmployees = false;

  // User dropdown
  showUserDropdown = false;
  signoutHover = false;

  // Change password
  showChangePassword = false;
  changePasswordLoading = false;
  changePasswordError = '';
  changePasswordSuccess = '';
  cpForm = { currentPassword: '', newPassword: '', confirmPassword: '' };

  // User details
  private readonly emptyUserDetails = {
    name: '',
    email: '',
    role: '',
    department: '',
    designation: '',
  };
  userDetails = { ...this.emptyUserDetails };

  // Chat widget - see ChatWidgetConfig in @fovestta2/chat-widget-fovestta for why
  // this is plain callbacks rather than passing our own services into the lib.
  chatConfig: ChatWidgetConfig | null = null;
  chatContacts: EmployeeContact[] = [];


  // Top navbar
  @ViewChild('globalSearchInput') globalSearchInput?: ElementRef<HTMLInputElement>;
  isSearchExpanded = false;
  navLinks: NavLink[] = [];
  // The Insights dashboard shows company-wide salary data; the SalaryDashboard API itself
  // only checks for a logged-in user, so gate it on the same menu grant as the Salary
  // Dashboard screen.
  canSeeInsights = false;
  // z135 maker-checker: sidebar entry + pending count (approvers see the queue size, makers their own).
  canSeeApprovals = false;
  pendingApprovalCount = 0;
  private approvalsSub?: Subscription;
  private readonly onApprovalsChanged = () => this.loadApprovalCount();

  menuIcons: { [key: string]: string } = {
    Employee: 'badge',
    Reports: 'add_chart',
    Settings: 'settings',
    Loan: 'account_balance_wallet',
    Loans: 'account_balance_wallet',
    Salary: 'currency_rupee',
    Reimbursement: 'savings',
    ALMS: 'calendar_month',
    Bonus: 'emoji_events',
    Master: 'grid_view',
    'ESS Portal': 'man_4',
    Gratuity: 'work_history',
    Arrear: 'history',
    Dashboard: 'dashboard',
    'Go to Progress': 'speed',
    'Progress Tracker': 'insights',
    // z51 group names (same file that names the menus) - the old names above stay for companies that
    // have not run the menu clean-up SQL yet.
    ...GROUP_ICONS,
  };

  constructor(private router: Router,
    private themeService: ThemeService,
    private uploadFx: UploadFxService,
    private tableFilter: TableFilterService,
    private cdr: ChangeDetectorRef,
    private globalSearchService: GlobalSearchService,
    private employeeService: EmployeeService,
    private CompanyData: RepositoryService,
    private accountService: AccountService,
    private http: HttpClient,
    private companySwitcherService: CompanySwitcherService,
    private environmentUrlService: EnvironmentUrlService,
    private secureTokenStorageService: SecureTokenStorageService,
    private pendingApprovals: PendingApprovalsService
  ) {
    this.router.events.pipe(
      filter(event => event instanceof NavigationEnd)
    ).subscribe((event: any) => {
      const url = event.urlAfterRedirects || event.url;
      console.log('AppComponent: URL Changed to', url);
      this.isLoginPage = url === '/login' || url === '/' || url === '' || url === '/register' || url.includes('forgot-password') || url.includes('login-inventory') || url === '/register-inventory' || url.includes('sku-management') ||
        url.includes('product-master') ||
        url.includes('bin-management') ||
        url.includes('grn') ||
        url.includes('pick-pack') ||
        url.includes('returns') ||
        url.includes('marketplace-mapping') ||
        url.includes('inventory-dashboard') ||
        url.includes('reports') || url.includes('settings');
      console.log('AppComponent: isLoginPage =', this.isLoginPage);
      const authPaths = ['/login-inventory', '/login', '/register', '/forgot-password', '/reset', '/welcome', '/authentication'];
      const isAuthRoute = authPaths.some(p => url === p || url.startsWith(p + '?') || url.startsWith(p + '/')) || url === '/' || url === '';

      // Hide internal nav if it's a login page OR if we are inside the Shell iframe
      this.isLoginPage = isAuthRoute || (window !== window.parent);

      console.log('AppComponent: isLoginPage =', this.isLoginPage, '(Auth Route:', isAuthRoute, 'Inside Iframe:', window !== window.parent, ')');

      // Keep shell URL perfectly in sync to fix refresh redirects
      if (window !== window.parent) {
        window.parent.postMessage({ type: 'ROUTER_NAVIGATED', url: url }, '*');
      }
      this.loadUserData();

      // Alternate (second-password) sessions: block screens outside the permitted menus. Shell only -
      // MFE iframes post their route here, so the shell sees every navigation.
      if (window === window.parent && !isAuthRoute) {
        const redirect = this.accountService.alternateRedirectFor(url);
        if (redirect && redirect.toLowerCase() !== url.toLowerCase()) {
          this.router.navigateByUrl(redirect, { replaceUrl: true });
          return;
        }
      }

      this.globalSearchTerm = '';
      this.isGlobalSearchOpen = false;
      this.globalEmployeeResults = [];
      this.globalSearchService.emit('');
    });
  }

  ngOnInit() {
    // Animated file pill / Uploading… / Completed states on every upload screen.
    this.uploadFx.start();
    window.addEventListener('fv-pending-approval', this.onApprovalsChanged);
    window.addEventListener('fv-pending-approval-decided', this.onApprovalsChanged);
    this.tableFilter.start();
    // Listen for messages from parent shell (sync token/user)
    window.addEventListener('message', (event) => {
      if (!event.data) return;

      if (event.data.type === 'SET_TOKEN') {
        const { token, user, tenantSchema } = event.data;
        if (token) {
          console.log('[LOGIN_MFE] Received token from parent shell');
          sessionStorage.setItem('token', typeof token === 'string' ? token : JSON.stringify(token));
        }
        if (user) {
          sessionStorage.setItem('user', typeof user === 'string' ? user : JSON.stringify(user));
        }
        if (tenantSchema) {
          sessionStorage.setItem('tenantSchema', tenantSchema);
        }
        this.loadUserData();
        this.cdr.detectChanges();
      }

      if (event.data.type === 'DOCUMENT_CLICKED') {
        console.log('[LOGIN_MFE] Received DOCUMENT_CLICKED from iframe');
        this.closeSubmenus();
        this.showUserDropdown = false;
        this.isGlobalSearchOpen = false;
        this.cdr.detectChanges();
      }

      if (event.data.type === 'GLOBAL_SEARCH') {
        console.log('[LOGIN_MFE] Received GLOBAL_SEARCH:', event.data.term);
        this.globalSearchService.emit(event.data.term);
        this.cdr.detectChanges();
      }

      if (event.data.type === 'COMPANY_SWITCHED' && event.data.company) {
        console.log('[LOGIN_MFE] Received COMPANY_SWITCHED:', event.data.company);
        this.companySwitcherService.applyExternal(event.data.company);
        this.cdr.detectChanges();
      }

      if (event.data.type === 'REQUEST_ACTIVE_COMPANY') {
        const active = this.companySwitcherService.active;
        if (active && event.source) {
          (event.source as Window).postMessage({ type: 'COMPANY_SWITCHED', company: active }, '*' as any);
        }
      }

      // Embedded MFEs (Employee_MFE etc.) navigate internally via their own hash router without
      // ever changing this shell's URL, so this.router.events (NavigationEnd) never fires for
      // those transitions and the header search box was left showing the last-typed term no
      // matter how far the user navigated inside the iframe. Each MFE already posts
      // ROUTER_NAVIGATED on its own route changes (see Employee_MFE's app.component.ts) — piggyback
      // on that to clear the search here too, same as the shell's own NavigationEnd handler does.
      // Lets one embedded MFE open a screen that lives in another MFE (e.g. Employee_MFE's offer
      // page opening Salary_MFE's CTC screen). Same-origin frames only, and only app-relative paths.
      if (event.data.type === 'SHELL_NAVIGATE' && event.origin === window.location.origin
          && typeof event.data.url === 'string' && event.data.url.startsWith('/') && !event.data.url.startsWith('//')) {
        this.router.navigateByUrl(event.data.url);
        return;
      }

      // Progress Tracker opens some screens from inside its iframe (e.g. Create Task). Keep the shell's address on
      // that screen so a browser refresh reopens it instead of the dashboard. replaceUrl: no extra history entry;
      // mfeRouteSync tells MfeContainer the iframe already shows the page, so it is not reloaded.
      if (event.data.type === 'PROGRESS_NAVIGATED' && event.origin === window.location.origin
          && typeof event.data.url === 'string' && event.data.url.startsWith('/progress/') && !event.data.url.startsWith('//')) {
        if (this.router.url !== event.data.url) {
          this.router.navigateByUrl(event.data.url, { replaceUrl: true, state: { mfeRouteSync: true } });
        }
        return;
      }

      if (event.data.type === 'ROUTER_NAVIGATED') {
        // Onboarding opens plans from inside the Employee iframe (list -> plan -> new plan). Same as Progress above:
        // keep the shell's address on that screen, otherwise the address stays on the list and clicking the
        // "Onboarding Plans" menu changes nothing, leaving the previously opened/saved plan on screen.
        // Recruitment works the same way (requisitions -> job board -> candidate): without this a browser refresh
        // reopened the first recruitment screen instead of the candidate / board on screen (TC-019).
        const url = event.data.url;
        if (event.origin === window.location.origin && typeof url === 'string'
            && (url.startsWith('/employee/onboardingHub/') || url.startsWith('/employee/recruitment/'))
            && this.router.url !== url) {
          this.router.navigateByUrl(url, { replaceUrl: true, state: { mfeRouteSync: true } });
        }
        this.globalSearchTerm = '';
        this.isGlobalSearchOpen = false;
        this.globalEmployeeResults = [];
        this.globalSearchService.emit('');
        this.cdr.markForCheck();
      }
    });

    // Request token from parent on load if in an iframe
    if (window !== window.parent) {
      window.parent.postMessage({ type: 'REQUEST_TOKEN' }, '*');
    }

    this.loadUserData();
    this.hydrateUserDetailsFromSession();
    this.initChatWidget();
    // Restore cached logo immediately so there's no flash on page refresh
    const cachedLogo = sessionStorage.getItem('companyLogo');
    if (cachedLogo) { this.companies = cachedLogo; }
    this.activeCompanySub = this.companySwitcherService.active$.subscribe(a => this.applyActiveCompanyBranding(a));
    this.getCompanies();

    // Subscribe to menu data so sidebar updates whenever menus change
    this.menuSub = this.accountService.menuData$.subscribe((menus) => {
      const policy = this.accountService.getAlternateViewPolicy();
      this.menus = this.accountService.filterMenuTreeForAlternate(
        menus || [], policy.isAlternateMode, policy.profile
      );
      if (policy.isAlternateMode) sessionStorage.setItem('menus', JSON.stringify(this.menus));
      this.refreshNavLinks();
      this.cdr.markForCheck();
    });

    // Re-fetch menus from API on startup so stale sessionStorage doesn't persist after role changes
    this.accountService.reloadMenuData().subscribe();

    if (window !== window.parent) {
      document.body.classList.add('is-iframe');
    }

    window.addEventListener('message', (event) => {
      if (event.data && event.data.type === 'LOGOUT') {
        this.logout(false);
      }
    });
  }

  ngOnDestroy() {
    this.menuSub?.unsubscribe();
    this.activeCompanySub?.unsubscribe();
    this.approvalsSub?.unsubscribe();
    window.removeEventListener('fv-pending-approval', this.onApprovalsChanged);
    window.removeEventListener('fv-pending-approval-decided', this.onApprovalsChanged);
  }

  /** z137: the "Approvals" group from the menu tables (matched by path, the name can be renamed). */
  isApprovalsGroup(item: any): boolean {
    return !item?.menuParentId && String(item?.menuPath || '').trim().toLowerCase() === '/employee/workplace/approvals';
  }

  /** True when the sidebar already has the Approvals group, so the gate screen sits inside it instead of a second menu. */
  hasApprovalsGroup(): boolean {
    const m = this.menus || [];
    for (let i = 0; i < m.length; i++) if (this.isApprovalsGroup(m[i]) && this.hasSubmenu(m[i])) return true;
    return false;
  }

  /** Shows Pending Approvals only where the company gates changes (or for an approver), with a live count. */
  private loadApprovalCount(): void {
    const f = this.accountService.approvalFlags();
    this.canSeeApprovals = f.approver || f.gated;
    if (!this.canSeeApprovals) { this.pendingApprovalCount = 0; return; }
    this.approvalsSub?.unsubscribe();
    this.approvalsSub = this.pendingApprovals.count().subscribe((c) => {
      this.pendingApprovalCount = c.count;
      this.cdr.markForCheck();
    });
  }


  loadUserData() {
    const storedMenus = sessionStorage.getItem('menus');
    const storedUser = sessionStorage.getItem('user');
    if (storedMenus) {
      const cachedMenus = JSON.parse(storedMenus);
      const policy = this.accountService.getAlternateViewPolicy();
      this.menus = this.accountService.filterMenuTreeForAlternate(
        cachedMenus || [], policy.isAlternateMode, policy.profile
      );
      if (policy.isAlternateMode) sessionStorage.setItem('menus', JSON.stringify(this.menus));
    }

    if (storedUser) {
      this.user = JSON.parse(storedUser);
      this.setUserDetails(this.user);
      this.syncCompanyBrandingFromUser(this.user);
    }
    this.refreshNavLinks();
  }

  private refreshNavLinks(): void {
    const granted = new Set<string>();
    const collect = (items: any[] | null | undefined) => {
      (items || []).forEach((m: any) => {
        if (typeof m?.menuPath === 'string' && m.menuPath) granted.add(m.menuPath.toLowerCase());
        collect(m?.submenu);
      });
    };
    collect(this.menus);
    this.reportGroups = groupReportLinks(collectReportLinks((this.menus || []).filter(isReportsMenu)));

    this.canSeeInsights = granted.has('/salary/salarydashboard');
    this.loadApprovalCount();
    const links: NavLink[] = [];
    if (granted.has('/initial-setup')) links.push({ label: 'Overview', path: '/initial-setup' });
    if (this.canSeeInsights) links.push({ label: 'Insights', path: '/insights' });
    NAV_DASHBOARDS.forEach((l) => {
      if (granted.has((l.requires || l.path).toLowerCase())) links.push(l);
    });
    // Progress Tracker now comes from the user's HRMSAuthZ menus (/progress/...) and opens inside the shell.
    if ([...granted].some((p) => p.startsWith('/progress'))) {
      links.push({ label: 'Progress', path: '/progress/dashboard/employee' });
    }
    this.navLinks = links;
  }

  // Theme
  get isDarkTheme(): boolean {
    return this.themeService.isDark;
  }

  toggleTheme(event: Event): void {
    event.stopPropagation();
    this.themeService.toggle();
  }

  // Expanding navbar search
  expandSearch(event: Event): void {
    event.stopPropagation();
    this.isSearchExpanded = true;
    setTimeout(() => this.globalSearchInput?.nativeElement.focus(), 0);
  }

  collapseSearch(): void {
    this.isSearchExpanded = false;
    this.globalSearchInput?.nativeElement.blur();
  }

  onSearchBlur(): void {
    if (!this.globalSearchTerm) this.isSearchExpanded = false;
  }

  @HostListener('document:keydown', ['$event'])
  onGlobalKeydown(event: KeyboardEvent): void {
    if ((event.ctrlKey || event.metaKey) && event.key?.toLowerCase() === 'k' && !this.isLoginPage) {
      event.preventDefault();
      this.isSearchExpanded = true;
      setTimeout(() => this.globalSearchInput?.nativeElement.focus(), 0);
    }
  }

  // Flyout sits just right of the edge-docked rail (rail width + 8px gap).
  get submenuLeft(): number {
    return this.isExpanded ? 204 : 72;
  }
  get userInitials(): string {
    const source = (this.userDetails.name || '').trim();
    if (!source) {
      return '?';
    }
    const parts = source.split(/\s+/).filter(Boolean);
    if (!parts.length) {
      return '?';
    }
    const firstInitial = parts[0]?.charAt(0) ?? '';
    const lastInitial = parts.length > 1 ? parts[parts.length - 1]?.charAt(0) ?? '' : '';
    const initials = `${firstInitial}${lastInitial}`.trim() || firstInitial;
    return initials.toUpperCase() || '?';
  }

  // Search functionality
  async onGlobalSearch(): Promise<void> {
    return; // ← bas yahi rakho
  }
  onHeaderInput(value: string): void {
    this.globalSearchTerm = value;
    const term = value.trim();
    this.globalSearchService.emit(term);

    // Send search to all MFE iframes
    document.querySelectorAll('iframe').forEach((iframe: HTMLIFrameElement) => {
      iframe.contentWindow?.postMessage({ type: 'GLOBAL_SEARCH', term }, '*');
    });

    this.isGlobalSearchOpen = false;
    this.globalEmployeeResults = [];
    this.isSearchingEmployees = false;
    this.cdr.markForCheck();
  }

  openGlobalSearchResults(): void {
    return; // ← bas yahi rakho
  }

  closeGlobalSearch(): void {
    this.isGlobalSearchOpen = false;
  }

  clearGlobalSearch(): void {
    this.globalSearchTerm = '';
    this.globalEmployeeResults = [];
    this.isGlobalSearchOpen = false;
    this.globalSearchService.emit('');

    // Also clear the search inside embedded MFE iframes, otherwise their
    // filtered dataset stays stuck on the last typed term.
    document.querySelectorAll('iframe').forEach((iframe: HTMLIFrameElement) => {
      iframe.contentWindow?.postMessage({ type: 'GLOBAL_SEARCH', term: '' }, '*');
    });
  }

  navigateToEmployee(employee: any): void {
    if (!employee) return;

    const normalized = this.normalizeEmployee(employee);
    const employeeId = normalized.employeeId;

    if (employeeId) {
      this.router.navigate(['/employee/employee-profile', employeeId], {
        queryParams: { search: this.globalSearchTerm.trim() },
      });
    }

    this.isGlobalSearchOpen = false;
    this.globalEmployeeResults = [];
    this.globalSearchTerm = '';
    this.globalSearchService.emit('');
    document.querySelectorAll('iframe').forEach((iframe: HTMLIFrameElement) => {
      iframe.contentWindow?.postMessage({ type: 'GLOBAL_SEARCH', term: '' }, '*');
    });
    this.cdr.markForCheck();
  }

  // The chat service isn't deployed on every server. Probe it once per browser session: if it
  // isn't there (IIS 404 / unreachable), skip the widget entirely - otherwise it polled a missing
  // endpoint every minute and downloaded the full employee list on every load for nothing.
  // A deployed service answers 400 (no employeeId) or 401, never 404, for this probe.
  private initChatWidget(): void {
    const cacheKey = 'fv_chat_available';
    const cached = sessionStorage.getItem(cacheKey);
    if (cached === '0') return;
    if (cached === '1') { this.startChatWidget(); return; }
    const base = this.environmentUrlService.chatUrlAddress;
    if (!base) { sessionStorage.setItem(cacheKey, '0'); return; }
    this.http.get(`${base}/api/Chat/GetMyConversations`, { observe: 'response' }).subscribe({
      next: () => { sessionStorage.setItem(cacheKey, '1'); this.startChatWidget(); },
      error: (err) => {
        const status = err?.status ?? 0;
        const available = status !== 0 && status !== 404 && status !== 502 && status !== 503;
        sessionStorage.setItem(cacheKey, available ? '1' : '0');
        if (available) this.startChatWidget();
      },
    });
  }

  private startChatWidget(): void {
    this.chatConfig = {
      chatBaseUrl: this.environmentUrlService.chatUrlAddress,
      getAccessToken: () => this.secureTokenStorageService.getToken(),
      getTenantSchema: () => sessionStorage.getItem('tenantSchema') || 'dbo',
      getCurrentEmployeeId: () => this.resolveChatEmployeeId(),
    };

    // Best-effort "start new chat" contact list - a failed/slow fetch shouldn't
    // block chat from working for existing conversations, only the picker.
    // Hits Employee_Services directly (essUrlAddress), not RepositoryService.getCompany
    // - that helper only knows how to route Auth/HRMSAuthZ routes, not EmployeeMaster.
    const employeeListUrl = `${this.environmentUrlService.essUrlAddress}/api/EmployeeMaster/GetAllEmployeebasicdetails`;
    this.http.get<any[]>(employeeListUrl).subscribe({
      next: (data: any) => {
        const list = Array.isArray(data) ? data : [];
        this.chatContacts = list.map((item: any) => {
          const normalized = this.normalizeEmployee(item);
          return {
            employeeId: normalized.employeeId,
            firstName: normalized.employeeFirstName,
            lastName: normalized.employeeLastName,
          } as EmployeeContact;
        }).filter((c: EmployeeContact) => !!c.employeeId);
      },
      error: (error) => console.error('Error fetching employee contacts for chat:', error),
    });
  }

  private resolveChatEmployeeId(): string | null {
    try {
      const storedUser = sessionStorage.getItem('user');
      if (!storedUser) return null;
      const parsed = JSON.parse(storedUser);
      return parsed?.id || parsed?.employeeId || parsed?.employeId || null;
    } catch {
      return null;
    }
  }

  private normalizeEmployee(employee: any) {
    if (!employee || typeof employee !== 'object') {
      return {};
    }

    const employeeId =
      employee.employeeId ||
      employee.EmployeeId ||
      employee.id ||
      employee.employeId ||
      employee.employeeid ||
      '';

    const employeeCode =
      employee.employeeCode ||
      employee.EmployeeCode ||
      employee.code ||
      '';

    const firstName =
      employee.employeeFirstName || employee.firstName || employee.name || '';

    const middleName =
      employee.employeeMiddleName || employee.middleName || '';

    const lastName =
      employee.employeeLastName || employee.lastName || '';

    const department =
      employee.departmentName || employee.department || '';

    const designation =
      employee.designationName || employee.designation || '';

    return {
      ...employee,
      employeeId,
      employeeCode,
      employeeFirstName: firstName,
      employeeMiddleName: middleName,
      employeeLastName: lastName,
      departmentName: department,
      designationName: designation,
    };
  }

  // User dropdown functionality
  onUserClick(event: Event): void {
    event.stopPropagation();
    this.showUserDropdown = !this.showUserDropdown;
  }

  onSignoutHover(hover: boolean): void {
    this.signoutHover = hover;
    this.cdr.markForCheck();
  }

  onChangePasswordClick(): void {
    this.showChangePassword = !this.showChangePassword;
    this.changePasswordError = '';
    this.changePasswordSuccess = '';
    this.cpForm = { currentPassword: '', newPassword: '', confirmPassword: '' };
  }

  cancelChangePassword(): void {
    this.showChangePassword = false;
    this.changePasswordError = '';
    this.changePasswordSuccess = '';
    this.cpForm = { currentPassword: '', newPassword: '', confirmPassword: '' };
  }

  submitChangePassword(): void {
    this.changePasswordError = '';
    this.changePasswordSuccess = '';

    const { currentPassword, newPassword, confirmPassword } = this.cpForm;
    if (!currentPassword || !newPassword || !confirmPassword) {
      this.changePasswordError = 'All fields are required.';
      return;
    }
    if (newPassword !== confirmPassword) {
      this.changePasswordError = 'New passwords do not match.';
      return;
    }
    if (newPassword.length < 6) {
      this.changePasswordError = 'New password must be at least 6 characters.';
      return;
    }

    this.changePasswordLoading = true;
    const email = this.userDetails.email;
    const url = `${this.accountService.environment.urlAddress}/api/Account/ChangePassword`;
    this.http.post(url, { email, currentPassword, newPassword }, { responseType: 'text' }).subscribe({
      next: () => {
        this.changePasswordLoading = false;
        this.changePasswordSuccess = 'Password changed successfully.';
        this.cpForm = { currentPassword: '', newPassword: '', confirmPassword: '' };
        setTimeout(() => {
          this.showChangePassword = false;
          this.changePasswordSuccess = '';
        }, 2000);
      },
      error: (err: any) => {
        this.changePasswordLoading = false;
        const msg = err?.error || err?.message || 'Failed to change password.';
        this.changePasswordError = typeof msg === 'string' ? msg : 'Failed to change password.';
      }
    });
  }

  logout(propagate: boolean = true): void {
    console.log('Login MFE: Logout requested');

    // Close the dropdown first
    this.showUserDropdown = false;

    // Clear ALL storage + the in-memory session (AccountService.userValue). Without the latter the
    // login page still saw the old user and bounced straight back to the Salary Dashboard as an empty shell.
    this.accountService.clearSession();
    this.companySwitcherService.clear();
    sessionStorage.clear();
    // TC-005: keep the Remember-me User ID across logout (like the theme below)
    const rememberedUserId = localStorage.getItem('fv_remember_user_id');
    localStorage.clear();
    if (rememberedUserId) localStorage.setItem('fv_remember_user_id', rememberedUserId);
    // Theme is a device preference, not session data - keep it across logout.
    this.themeService.persist();

    // Reset all state
    this.setUserDetails(null);
    this.user = null;
    this.menus = [];
    this.globalSearchTerm = '';
    this.isGlobalSearchOpen = false;
    this.globalEmployeeResults = [];
    this.isLoginPage = true;

    // Force immediate UI update
    this.cdr.detectChanges();

    if (propagate && window !== window.parent) {
      window.parent.postMessage({ type: 'LOGOUT' }, '*');
    }

    // Always navigate to login locally as well
    this.router.navigate(['/login']);
  }
  // User details management
  private hydrateUserDetailsFromSession(): void {
    const storedUser = sessionStorage.getItem('user');
    if (!storedUser) {
      this.setUserDetails(null);
      return;
    }
    try {
      const parsedUser = JSON.parse(storedUser);
      this.setUserDetails(parsedUser);
    } catch (error) {
      console.warn('Failed to parse user from sessionStorage', error);
      this.setUserDetails(null);
    }
  }

  private setUserDetails(userData: any | null | undefined): void {
    if (!userData || typeof userData !== 'object') {
      this.userDetails = { ...this.emptyUserDetails };
      this.cdr.markForCheck();
      return;
    }

    const displayName = this.getDisplayName(userData);
    // Show every assigned role (e.g. "Director, Employee"), not only the first one.
    const role = this.extractAllRoles(userData) || this.extractPrimaryRole(userData);
    const email = userData.email || userData.employeeEmail || userData.loginEmail || userData.userEmail || '';
    const department = userData.departmentName || userData.department || '';
    const designation = userData.designationName || userData.designation || '';

    this.userDetails = {
      name: displayName,
      email: typeof email === 'string' ? email.trim() : '',
      role: role,
      department: department,
      designation: designation,
    };

    this.syncCompanyBrandingFromUser(userData);
    this.cdr.markForCheck();
  }

  private syncCompanyBrandingFromUser(userData: any | null | undefined): void {
    if (!userData || typeof userData !== 'object' || this.brandNameFromSwitcher) {
      return;
    }

    const companyName = this.extractCompanyName(userData);
    if (companyName) {
      this.companyName = companyName;
    }
  }

  private extractCompanyName(userData: any): string {
    const candidates = [
      userData.companyName,
      userData.CompanyName,
      userData.company?.companyName,
      userData.company?.CompanyName,
      userData.employee?.companyName,
      userData.employee?.CompanyName,
      userData.employee?.company?.companyName,
      userData.employee?.company?.CompanyName,
    ];

    const companyName = candidates.find((value: unknown) => typeof value === 'string' && value.trim());
    return typeof companyName === 'string' ? companyName.trim() : '';
  }

  private getDisplayName(userData: any): string {
    const nameParts = [
      userData.firstName || userData.employeeFirstName || userData.employeeName || '',
      userData.middleName || userData.employeeMiddleName || '',
      userData.lastName || userData.employeeLastName || '',
    ]
      .map((part: string) => (typeof part === 'string' ? part.trim() : ''))
      .filter(Boolean);

    if (nameParts.length) {
      return nameParts.join(' ');
    }

    const fallback = userData.displayName || userData.userName || userData.email || userData.loginname || '';
    return typeof fallback === 'string' ? fallback.trim() : '';
  }

  private extractAllRoles(userData: any): string {
    const roles = Array.isArray(userData?.employeeRoleLoginDtos) ? userData.employeeRoleLoginDtos : [];
    const names = roles
      .map((r: any) => r?.roleDisplayName || r?.roleName || r?.roleDescription || r?.name)
      .filter((n: any) => typeof n === 'string' && n.trim())
      .map((n: string) => n.trim());
    return [...new Set(names)].join(', ');
  }

  private extractPrimaryRole(userData: any): string {
    const roles = Array.isArray(userData?.employeeRoleLoginDtos) ? userData.employeeRoleLoginDtos : [];
    const primaryRole = roles.find((role: any) => role?.isPrimary) || roles[0] || null;
    const roleName = primaryRole?.roleName || primaryRole?.roleDescription || primaryRole?.name || userData.roleName || userData.role || '';
    return typeof roleName === 'string' ? roleName.trim() : '';
  }

  // A submenu whose path is the start of a sibling's path (Gratuity "Calculation" = /gratuity vs
  // "Rules" = /gratuity/GratuityRule) must only be active on its own page - otherwise both were
  // highlighted on the sibling's page. Others keep prefix matching so their child pages stay active.
  isParentPathOfSibling(sub: any, siblings: any[]): boolean {
    const norm = (p: any) => String(p || '').split('?')[0].replace(/\/+$/, '').toLowerCase();
    const own = norm(sub?.menuPath);
    if (!own) return false;
    return (siblings || []).some((s: any) => s !== sub && norm(s?.menuPath).startsWith(own + '/'));
  }

  toggleSidebar() {
    this.isExpanded = !this.isExpanded;
    this.isSidebarCollapsed = !this.isExpanded;
    if (!this.isExpanded) {
      this.openSubmenus.clear();
    }
  }

  onMenuClick(event: Event, menu: any) {
    event.stopPropagation();
    // A collapsed rail stays collapsed - menus with children open their flyout beside it.

    if (menu.menuDisplayName === 'Go to Progress') {
      this.openProgress(event);
      return;
    }

    if (menu.submenu && menu.submenu.length > 0) {
      event.preventDefault();
      const menuId = menu.menuDisplayName;

      const wasOpen = this.isSubmenuOpen(menuId);
      this.openSubmenus.clear();
      if (!wasOpen) {
        this.openSubmenus.add(menuId);

        const target = event.currentTarget as HTMLElement;
        const rect = target.getBoundingClientRect();

        // Align with the clicked item, then keep the whole flyout inside the window:
        // long menus (e.g. Reports) opened near the bottom used to run off-screen.
        this.currentSubmenuTop = rect.top - 12;
        setTimeout(() => this.fitSubmenu(), 0);
      }
    } else {
      this.openSubmenus.clear();
    }
  }

  /** Legacy entry point: Progress Tracker is embedded in the shell (route /progress/...), never opened in a new tab with the token in the URL. */
  openProgress(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    this.closeSubmenus();
    this.router.navigate(['/progress/dashboard/employee']);
  }

  onMainContainerClick(): void {
    this.closeSubmenus();
    this.showUserDropdown = false;
  }

  private fitSubmenu(): void {
    const panel = document.querySelector('.sidebar .submenu') as HTMLElement | null;
    if (!panel) return;
    const margin = 12;
    const height = Math.min(panel.scrollHeight, window.innerHeight - margin * 2);
    const maxTop = window.innerHeight - height - margin;
    this.currentSubmenuTop = Math.max(margin, Math.min(this.currentSubmenuTop, maxTop));
    this.cdr.detectChanges();
  }

  closeSubmenus() {
    this.openSubmenus.clear();
  }

  // Close submenu on outside click
  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent) {
    const target = event.target as HTMLElement;
    if (!target.closest('.menu-item') && !target.closest('.submenu')) {
      this.openSubmenus.clear();
    }
    // Close search results
    if (!target.closest('.search-box')) {
      this.closeGlobalSearch();
    }
    // Close user dropdown if clicking outside
    if (!target.closest('.user-profile') && !target.closest('.user-profile-dropdown')) {
      this.showUserDropdown = false;
      this.showChangePassword = false;
    }
  }

  isSubmenuOpen(menuId: string): boolean {
    return this.openSubmenus.has(menuId);
  }

  isReportsMenu(menu: any): boolean {
    return isReportsMenu(menu);
  }

  hasSubmenu(menu: any): boolean {
    return menu.submenu && menu.submenu.length > 0;
  }

  getIcon(menuName: string): string {
    return this.menuIcons[menuName] || 'list';
  }
  // Company Logo Methods
  get sidebarLogo(): string {
    return this.companies || this.defaultSidebarLogo;
  }

  get sidebarLogoAlt(): string {
    return this.companyName ? `${this.companyName} logo` : 'Fovesta Logo';
  }
  // TC-014: Company Update saved (logo changed or removed) -> reload the header logo
  @HostListener('window:company-logo-changed')
  onCompanyLogoChanged(): void {
    this.getCompanies();
  }

  getCompanies = () => {
    // GetCompany with no id returns every company in the tenant's group so this can
    // pick the first one - previously expensive (~1.7MB/5-9s) because Companylogo held
    // a full base64 blob per company; briefly routed through the my-companies endpoint
    // instead to work around that, but that only returns companies a user has an
    // explicit role assignment for, so it silently broke the header logo for ordinary
    // employees without one. Now that Companylogo is a short URL (HRMSAuthZ backfilled
    // + writes files instead of embedding blobs), GetCompany is cheap again and works
    // for every logged-in user, admin or not - reverted to it.
    this.CompanyData.getCompany('api/company-branch/GetCompany').subscribe({
      next: (data: any) => {
        // Fallback only, for users without a company switcher selection (no role assignment).
        if (this.brandNameFromSwitcher && this.brandLogoFromSwitcher) return;
        const companyRecord = Array.isArray(data)
          ? data.find((item: any) => item?.companyName || item?.CompanyName || item?.companylogo || item?.CompanyLogo)
          : null;
        const logo = companyRecord?.companyLogo || companyRecord?.companylogo || companyRecord?.CompanyLogo;
        this.companies = this.resolveCompanyLogo(logo);
        // Cache so next page load shows the right logo immediately without a flash
        if (this.companies) { sessionStorage.setItem('companyLogo', this.companies); }
        else { sessionStorage.removeItem('companyLogo'); } // TC-014: logo removed -> drop the stale cached one
        this.companyName =
          companyRecord?.companyName ||
          companyRecord?.CompanyName ||
          this.extractCompanyName(this.user) ||
          this.companyName;
        this.cdr.markForCheck();
      },
      error: (error) => {
        console.error('Error fetching company data:', error);
      }
    });
  };

  /**
   * Header name + logo follow the company switcher: a single company shows its own name and
   * logo; "All Companies" shows the group name with the first company's logo. A company with no
   * logo shows the default Fovestta logo rather than another company's.
   */
  private lastScopeKey: string | null = null;

  /**
   * After a company / branch switch, re-create the current screen if it is one of the shell's
   * own (Insights, Report Hub, Company pages...) so it reloads its data for the new scope.
   * Screens hosted in an MFE iframe are skipped: each MFE reloads itself on COMPANY_SWITCHED.
   */
  private reloadShellScreenForScope(active: ActiveCompany): void {
    const key = `${active.hrmsCompanyId}|${active.selectedBranchId ?? ''}`;
    const previous = this.lastScopeKey;
    this.lastScopeKey = key;
    if (previous === null || previous === key || window !== window.parent) return;

    let leaf = this.router.routerState.snapshot.root;
    while (leaf.firstChild) leaf = leaf.firstChild;
    if (leaf.data?.['mfeUrl']) return;
    const url = this.router.url;
    if (!url || url === '/' || url.startsWith('/login')) return;
    this.router.navigateByUrl('/__scope-reload', { skipLocationChange: true })
      .then(() => this.router.navigateByUrl(url));
  }

  private applyActiveCompanyBranding(active: ActiveCompany | null): void {
    if (!active) return;
    this.reloadShellScreenForScope(active);
    const all = active.hrmsCompanyId === '';
    const name = all ? (active.groupName || 'All Companies') : active.companyName;
    if (name) {
      this.companyName = name;
      this.brandNameFromSwitcher = true;
    }
    // undefined = a selection saved before logos were carried in it; leave the current logo
    // until the switcher refreshes it from the company list.
    if (active.companyLogo !== undefined) {
      this.companies = this.resolveCompanyLogo(active.companyLogo);
      this.brandLogoFromSwitcher = true;
      if (this.companies) sessionStorage.setItem('companyLogo', this.companies);
      else sessionStorage.removeItem('companyLogo');
    }
    this.cdr.markForCheck();
  }

  private resolveCompanyLogo(logo: string | null | undefined): string {
    if (!logo || typeof logo !== 'string') {
      return '';
    }
    const trimmed = logo.trim();
    if (!trimmed) {
      return '';
    }
    const lower = trimmed.toLowerCase();
    if (lower.startsWith('data:') || lower.startsWith('http') || lower.startsWith('/')) {
      return trimmed;
    }
    return `data:image/png;base64,${trimmed}`;
  }

  onImageError(event: Event): void {
    const img = event.target as HTMLImageElement;
    // Prevent infinite loop by checking if already set to default
    if (img.src && !img.src.includes('fovesta1.png')) {
      img.src = 'assets/img/fovesta1.png';
    } else {
      // If default also fails, hide the image
      img.style.display = 'none';
    }
  }
}
