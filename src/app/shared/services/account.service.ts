import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Router } from '@angular/router';
import { BehaviorSubject, Observable, catchError, map, of } from 'rxjs';
import { AuditLoggingService } from './audit-logging.service';
import { SecureTokenStorageService } from './secure-token-storage.service';
import { EnvironmentUrlService } from './environment-url.service';
import { environment as appEnv } from '../../_helpers/environment';

export interface Login {
  email: string;
  password: string;
  rememberMe?: boolean;
  serviceType?: string;
}

export class Employee {
  email!: string;
  firstName!: string;
  lastName!: string;
}

export interface LoginResponse {
  employee: Employee;
  token: string;
  errors: string;
}

export interface UserForRegistrationDto {
  firstName: string;
  lastName: string;
  tenantSchema?: string;
  email: string;
  password: string;
  confirmPassword: string;
}
export interface RegistrationResponseDto {
  isSuccessfulRegistration: boolean;
  errros: string[];
}

@Injectable({
  providedIn: 'root',
})
export class AccountService {
  private userSubject$ = new BehaviorSubject<any | null>(
    JSON.parse(sessionStorage.getItem('user') || 'null'),
  );
  public user$ = this.userSubject$.asObservable();
  private menuDataSubject = new BehaviorSubject<any[]>(
    JSON.parse(sessionStorage.getItem('menus') || '[]'),
  );
  public menuData$ = this.menuDataSubject.asObservable();
  private loginSubject$: BehaviorSubject<any | null>;
  public user: Observable<any | null>;
  private onboardingModeSubject = new BehaviorSubject<boolean>(false);
  public onboardingMode$ = this.onboardingModeSubject.asObservable();

  private activeOnboardingStepSubject = new BehaviorSubject<number>(0);
  public activeOnboardingStep$ =
    this.activeOnboardingStepSubject.asObservable();

  private onboardingHeaderModeSubject = new BehaviorSubject<boolean>(false);
  public onboardingHeaderMode$ =
    this.onboardingHeaderModeSubject.asObservable();
  constructor(
    private router: Router,
    private http: HttpClient,
    private auditLogger: AuditLoggingService,
    private secureTokenStorage: SecureTokenStorageService,
    public envUrl: EnvironmentUrlService,
  ) {
    this.loginSubject$ = new BehaviorSubject(
      JSON.parse(sessionStorage.getItem('user')!),
    );
    this.user = this.loginSubject$.asObservable();
  }

  environment = {
    production: true,
    urlAddress: appEnv.urlAddress,
    wmsAuthZUrlAddress: `${appEnv.domain}/Wmsauthz/sdapi`,
  };

  public get userValue() {
    return this.loginSubject$.value;
  }

  login(route: string, body: Login) {
    let url = this.createCompleteRoute(route, this.environment.urlAddress);
    return this.http.post<LoginResponse>(url, body).pipe(
      map((loginUser: any) => {
        // store user details and jwt token in local storage to keep user logged in between page refreshes
        if (loginUser != null && loginUser.employee != null) {
          sessionStorage.setItem('token', JSON.stringify(loginUser.token));
          sessionStorage.setItem(
            'tenantSchema',
            loginUser.employee.tenantSchema,
          );
          this.loginSubject$.next(loginUser);
        }
        return loginUser;
      }),
    );
  }

  public getEmployeesForAnnualComponent(payHeadIds: string[]): Observable<any> {
    const route = 'api/bankMaster/GetEmployeesForAnnualComponent';
    return this.http.post<any>(
      this.createCompleteRoute(route, this.environment.urlAddress),
      payHeadIds
    );
  }

  public getEmployeesAnnualComponentList(): Observable<any> {
    const route = 'api/AnnualComponent/GetAnnualComponents';
    return this.http.get<any>(
      this.createCompleteRoute(route, this.environment.urlAddress)
    );
  }

  public createAnnualComponent(payload: any): Observable<any> {
    const route = `${this.environment.urlAddress}/api/AnnualComponent/CreateAnnualComponent`;
    return this.http.post<any>(route, payload);
  }

  step(endpoint: string, params: any): Observable<any> {
    const baseUrl = endpoint.includes('InitialSetup/')
      ? this.envUrl.hrmsAuthZUrlAddress
      : this.environment.urlAddress;
    const url = `${baseUrl}/api/${endpoint}`;
    return this.http.get(url, { params });
  }

  logindetail(route: string) {
    let url = this.createCompleteRoute(route, this.environment.urlAddress);
    return this.http.get<any>(url).pipe(
      map((loginUser: any) => {
        // store user details and jwt token in local storage to keep user logged in between page refreshes
        if (loginUser != null) {
          sessionStorage.setItem('user', JSON.stringify(loginUser));
          // this.loginSubject$.next(loginUser);
          return loginUser;
        } else {
        }
      }),
    );
  }

  private createCompleteRoute = (route: string, envAddress: string) => {
    return `${envAddress}/${route}`;
  };

  public getEmployee = (route: any, params?: any) => {
    let baseUrl = route.includes('EmployeeBasicDetailList') ? this.envUrl.essUrlAddress : this.environment.urlAddress;
    return this.http.get<any[]>(
      this.createCompleteRoute(route, baseUrl),
      { params },
    );
  };

  public getDataWithBranchId<T>(
    route: string,
    options?: { headers?: HttpHeaders },
  ): Observable<T> {
    let url = this.createCompleteRoute(route, this.environment.urlAddress);
    return this.http.get<T>(url, options);
  }

  loginGroupTenant(payload: any) {
    const url = this.environment.urlAddress;
    return this.http.post(`${url}/api/Account/LoginGroupTenant`, payload);
  }

  public getCompany = (route: string, headers?: HttpHeaders) => {
    const baseUrl =
      route.includes('company-branch/') || route.includes('InitialSetup/') || route.includes('Tenants/')
        ? this.envUrl.hrmsAuthZUrlAddress
        : this.environment.urlAddress;
    const options = headers ? { headers } : {};
    return this.http.get<any[]>(
      this.createCompleteRoute(route, baseUrl),
      options,
    );
  };

  public update = (route: string, body: any) => {
    const baseUrl = this.envUrl.getBaseUrl(route);
    let url = this.createCompleteRoute(route, baseUrl);
    return this.http.put(url, body);
  };
  public post = (route: string, body: any, headers?: HttpHeaders) => {
    const baseUrl = this.envUrl.getBaseUrl(route);
    let url = this.createCompleteRoute(route, baseUrl);
    return this.http.post(url, body, { headers });
  };

  public get = (route: string) => {
    const baseUrl = this.envUrl.getBaseUrl(route);
    return this.http.get<any[]>(
      this.createCompleteRoute(route, baseUrl),
    );
  };

  public delete = (route: string) => {
    const baseUrl = this.envUrl.getBaseUrl(route);
    let url = this.createCompleteRoute(route, baseUrl);
    return this.http.delete(url);
  };

  public put(email: string, tenantSchema: string, companyName: string) {
    const url = this.environment.urlAddress;
    return this.http.put(
      `${url}/api/Account/UpdateTenantControl?EmailID=${encodeURIComponent(
        email,
      )}&tenantSchema=${encodeURIComponent(tenantSchema)}&companyName=${encodeURIComponent(companyName)}`,
      {},
      { responseType: 'text' as 'json' }, // Handle string response
    );
  }

  public registerUser = (
    route: string,
    body: UserForRegistrationDto,
    customHeaders?: { [key: string]: string },
    baseUrl?: string,
  ) => {
    const url = this.createCompleteRoute(route, baseUrl || this.environment.urlAddress);

    // Add custom headers if provided
    // Registration requests skip timeout entirely - they can take as long as needed
    let headersMap: { [key: string]: string } = {
      'X-Skip-Timeout': 'true', // Skip timeout interceptor for registration (can take very long)
      'X-Skip-Deduplication': 'true', // Skip request deduplication for registration
      'X-Skip-Retry': 'true', // Skip retry logic for registration (idempotency)
      'x-tenant-schema': 'dbo', // Use dbo as the default schema for registration
      ...customHeaders,
    };

    // Convert headers object to HttpHeaders
    let httpHeaders = new HttpHeaders();
    Object.keys(headersMap).forEach((key) => {
      httpHeaders = httpHeaders.set(key, headersMap[key]);
    });

    return this.http.post<RegistrationResponseDto>(url, body, {
      headers: httpHeaders,
    });
  };

  // ─── Single sign-on (company OIDC provider) ───
  ssoDiscover(email: string) {
    return this.http.post<{ available: boolean; required: boolean; displayName?: string }>(
      `${this.environment.urlAddress}/api/Sso/discover`, { email });
  }

  /** Full-page navigation target: the login service redirects on to the company's identity provider. */
  ssoStartUrl(email: string) {
    return `${this.environment.urlAddress}/api/Sso/start?client=web&email=${encodeURIComponent(email)}`;
  }

  /** Swaps the one-time code from the SSO redirect for the same response a password login returns. */
  ssoExchange(code: string) {
    return this.http.post<LoginResponse>(`${this.environment.urlAddress}/api/Sso/exchange`, { code }).pipe(
      map((loginUser: any) => {
        if (loginUser != null && loginUser.employee != null) {
          sessionStorage.setItem('token', JSON.stringify(loginUser.token));
          sessionStorage.setItem('tenantSchema', loginUser.employee.tenantSchema);
          this.loginSubject$.next(loginUser);
        }
        return loginUser;
      }),
    );
  }

  GoogleLogin(idToken: string) {
    const url = this.environment.urlAddress;
    return this.http.post(`${url}/api/Account/google-login`, { idToken });
  }

  setUser(user: any) {
    sessionStorage.setItem('user', JSON.stringify(user));
    this.userSubject$.next(user);
  }

  setMenuData(data: any[]) {
    // Create a new array reference to ensure change detection triggers
    let newMenuData = Array.isArray(data) ? [...data] : [];
    // Every publisher (login, login-inventory, Google login, reloads) goes through here, so an
    // alternate-login session can never put the full role menu into the shell, report hub or sessionStorage.
    const policy = this.getAlternateViewPolicy();
    if (policy.isAlternateMode) newMenuData = this.filterMenuTreeForAlternate(newMenuData, true, policy.profile);
    sessionStorage.setItem('menus', JSON.stringify(newMenuData));
    console.log(
      'setMenuData: Updating menu observable with',
      newMenuData.length,
      'menus',
    );
    this.menuDataSubject.next(newMenuData);
  }

  getEmployeeLoginDetail(email: string, tenantSchema: string): Observable<any> {
    const url = `${this.environment.urlAddress
      }/api/Account/GetEmployeeRoleDetail?email=${encodeURIComponent(email)}`;
    const headers = { 'x-tenant-schema': tenantSchema };

    return this.http.get(url, { headers });
  }

  getEmployeeAuthDetail(email: string, tenantSchema: string): Observable<any> {
    const rawToken = sessionStorage.getItem('token') || '';
    let token: string | null = null;
    try {
      token = rawToken ? JSON.parse(rawToken) : null;
    } catch {
      token = rawToken || null; // already a raw JWT string
    }
    const headers: { [key: string]: string } = { 'x-tenant-schema': tenantSchema };
    if (token) headers['Authorization'] = `Bearer ${token}`;
    const url = `${this.envUrl.hrmsAuthZUrlAddress}/api/Roles/GetEmployeeRoleDetail?email=${encodeURIComponent(email)}`;
    return this.http.get<any>(url, { headers });
  }

  getMenusForUser(email: string, tenantSchema: string): Observable<any[]> {
    // Authorization is added automatically by JwtInterceptor for every request -
    // this used to also build it manually via JSON.parse(sessionStorage.getItem
    // ('token')), which threw (the token isn't stored JSON-encoded) and made
    // every call to this method fail before the request was even sent, breaking
    // sidebar menu loading on every page load.
    const headers: { [key: string]: string } = {
      'x-tenant-schema': tenantSchema,
    };
    const url = `${this.envUrl.hrmsAuthZUrlAddress}/api/Roles/GetUserMenus?email=${encodeURIComponent(email)}`;
    return this.http.get<any[]>(url, { headers });
  }

  createWmsCompany(companyName: string, companyCode: string, tenantSchema: string, currency: string = 'INR'): Observable<any> {
    const url = `${this.envUrl.wmsAuthZUrlAddress}/api/Tenants/CreateCompany`;
    const body = { companyName, companyCode, tenantSchema, currency };
    return this.http.post<any>(url, body).pipe(
      catchError(() => of(null))
    );
  }

  getWmsPermissions(email: string, tenantSchema: string): Observable<any> {
    // See getMenusForUser above - Authorization is added automatically by
    // JwtInterceptor, the manual JSON.parse(sessionStorage...) here threw and
    // broke this call before the request was ever sent.
    const headers: { [key: string]: string } = {
      'x-tenant-schema': tenantSchema,
    };
    const url = `${this.envUrl.wmsAuthZUrlAddress}/api/Roles/GetPermissions?userEmail=${encodeURIComponent(email)}`;
    return this.http.get<any>(url, { headers }).pipe(
      catchError(() => of(null))
    );
  }

  // Get branches of the company for given tenant
  getBranchesForTenant(tenantSchema: string): Observable<any[]> {
    const url = `${this.envUrl.hrmsAuthZUrlAddress}/api/company-branch/GetCompanyBranch`;
    const headers = { 'x-tenant-schema': tenantSchema };
    return this.http.get<any[]>(url, { headers });
  }
  // Get company info for given tenant
  getCompanyInfoForTenant(tenantSchema: string): Observable<any> {
    const url = `${this.envUrl.hrmsAuthZUrlAddress}/api/company-branch/GetCompany`;
    const headers = { 'x-tenant-schema': tenantSchema };
    return this.http.get<any>(url, { headers });
  }

  private branchesSubject = new BehaviorSubject<any[]>([]);
  public branches$ = this.branchesSubject.asObservable();

  setBranches(branches: any[]) {
    sessionStorage.setItem('branches', JSON.stringify(branches));
    this.branchesSubject.next(branches);
  }

  private companySubject = new BehaviorSubject<any>(null);
  public company$ = this.companySubject.asObservable();

  setCompany(company: any) {
    sessionStorage.setItem('company', JSON.stringify(company));
    this.companySubject.next(company);
  }

  clearUser() {
    sessionStorage.removeItem('user');
    this.userSubject$.next(null);
  }

  clearMenus() {
    sessionStorage.removeItem('menus');
    this.menuDataSubject.next([]);
  }

  public forgotPassword = (route: any, body: any) => {
    return this.http.post<any[]>(
      this.createCompleteRoute(route, this.environment.urlAddress),
      body,
      { responseType: 'text' as 'json' },
    );
  };

  public resetPassword = (route: any, body: any) => {
    return this.http.post<any[]>(
      this.createCompleteRoute(route, this.environment.urlAddress),
      body,
      { responseType: 'text' as 'json' },
    );
  };

  // Get current menus sync (optional)
  getMenuData(): any[] {
    return this.menuDataSubject.getValue();
  }

  // Reload menu data from API and update observable.
  // email/tenantSchema can be passed explicitly (e.g. by WelcomeComponent,
  // which just fetched a specific target tenant's user and can't rely on
  // userValue - that's backed by loginSubject$, which only login()/logout()
  // update, so it stays stale after setUser() and would still hold whatever
  // was inherited into the tab at window.open() time). Omit them to keep the
  // original behavior of deriving both from the current session.
  reloadMenuData(email?: string, tenantSchema?: string): Observable<any[]> {
    if (!email) {
      const user = this.userValue;
      if (!user) {
        console.warn('Cannot reload menu data: user not found');
        return of([]);
      }

      // Try multiple email fields (same logic as app.component.ts)
      email =
        user.email ||
        user.employeeEmail ||
        user.loginEmail ||
        user.userEmail ||
        (user.employee && user.employee.email);
    }

    if (!email) {
      console.warn('Cannot reload menu data: user email not found in user object');
      return of([]);
    }

    tenantSchema = tenantSchema ?? (sessionStorage.getItem('tenantSchema') || '');

    return this.getMenusForUser(email, tenantSchema).pipe(
      map((menus: any[]) => {
        console.log('reloadMenuData: Received menus from HRMSAuthZ', menus?.length);
        const storedUser = this.safeSessionUser();
        const policy = this.getAlternateViewPolicy();
        const permittedMenus = this.filterMenusForAlternate(
          menus || [], !!(storedUser?.isAlternateMode || policy.isAlternateMode),
          storedUser?.alternateProfile || policy.profile
        );
        const processedMenus = this.processMenus(permittedMenus);
        this.setMenuData(processedMenus);
        return processedMenus;
      }),
      catchError((error) => {
        console.error('Error reloading menu data:', error);
        // Never fall back to an unfiltered cached menu tree for an alternate
        // session. The HRMSAuthZ request can fail during refresh/deployment;
        // keeping the regular user's cached menus would bypass the selected
        // alternate-view menu policy in the shell.
        const currentMenus = this.getMenuData();
        const policy = this.getAlternateViewPolicy();
        const filtered = policy.isAlternateMode
          ? this.filterMenuTreeForAlternate(currentMenus || [], true, policy.profile)
          : (currentMenus || []);
        if (policy.isAlternateMode) sessionStorage.setItem('menus', JSON.stringify(filtered));
        this.setMenuData(filtered);
        return of(filtered);
      }),
    );
  }

  /** Apply alternate-login menu policy every time menus are reloaded, not just at sign-in. */
  filterMenusForAlternate(menuRows: any[], isAlternateMode: boolean, profile: any): any[] {
    const policy = this.getAlternateViewPolicy();
    if (!isAlternateMode && !policy.isAlternateMode) return menuRows || [];
    profile = profile || policy.profile;
    const rows = Array.isArray(menuRows) ? menuRows : [];
    const allowed = new Set<string>((profile?.allowedMenuIds || []).map((id: any) => String(id).toLowerCase()));
    const rowId = (row: any) => String(row.menuID ?? row.menuId ?? '').toLowerCase();
    const byId = new Map<string, any>(rows.map((row: any) => [rowId(row), row]));
    const children = new Map<string, string[]>();
    rows.forEach((row: any) => {
      if (!row.menuParentId) return;
      const parentId = String(row.menuParentId).toLowerCase();
      if (!children.has(parentId)) children.set(parentId, []);
      children.get(parentId)!.push(rowId(row));
    });
    const descendants = (id: string): string[] => {
      const out: string[] = [];
      const stack = [...(children.get(id) || [])];
      const seen = new Set<string>();
      while (stack.length) {
        const next = stack.pop()!;
        if (seen.has(next)) continue;
        seen.add(next);
        out.push(next);
        stack.push(...(children.get(next) || []));
      }
      return out;
    };
    // A selected menu with none of its sub-menus selected means "the whole menu":
    // without this the parent showed up as an empty heading.
    Array.from(allowed).forEach(id => {
      const below = descendants(id);
      if (below.length && !below.some(d => allowed.has(d))) below.forEach(d => allowed.add(d));
    });
    const included = new Set<string>(allowed);
    // Preserve parent nodes only as containers when a selected child belongs to them.
    allowed.forEach(id => {
      let current = byId.get(id);
      const visited = new Set<string>();
      while (current?.menuParentId) {
        const parentId = String(current.menuParentId).toLowerCase();
        if (visited.has(parentId)) break;
        visited.add(parentId);
        included.add(parentId);
        current = byId.get(parentId);
      }
    });
    return rows
      .filter((row: any) => included.has(String(row.menuID ?? row.menuId ?? '').toLowerCase()))
      .map((row: any) => allowed.has(String(row.menuID ?? row.menuId ?? '').toLowerCase())
        ? row
        : { ...row, menuPath: '' });
  }

  filterMenuTreeForAlternate(menuTree: any[], isAlternateMode: boolean, profile: any): any[] {
    const policy = this.getAlternateViewPolicy();
    if (!isAlternateMode && !policy.isAlternateMode) return menuTree || [];
    const effectiveProfile = profile || policy.profile;
    const allowed = new Set<string>((effectiveProfile?.allowedMenuIds || []).map((id: any) => String(id).toLowerCase()));
    const visit = (items: any[]): any[] => (items || []).map((item: any) => {
      let children = visit(item.submenu || []);
      const id = String(item.menuID ?? item.menuId ?? '').toLowerCase();
      // Selected parent with no selected sub-menus = the whole menu.
      if (allowed.has(id) && children.length === 0 && (item.submenu || []).length) children = item.submenu;
      if (!allowed.has(id) && children.length === 0) return null;
      return { ...item, ...(allowed.has(id) ? {} : { menuPath: '' }), submenu: children };
    }).filter(Boolean);
    return visit(menuTree || []);
  }

  /**
   * Alternate-login sessions may only open screens behind their permitted menus. Typing or
   * bookmarking another module's URL used to open it, because the shell routes have no menu guard.
   * Allowed: sign-in pages, a permitted menu path or anything below it, other pages of the same
   * module (detail/edit screens reached from a permitted list), and the shell pages whose menu is permitted.
   * Returns the URL to send the user to instead, or null when the URL is fine.
   */
  alternateRedirectFor(url: string): string | null {
    const policy = this.getAlternateViewPolicy();
    if (!policy.isAlternateMode) return null;
    const path = (url || '').split('?')[0].split('#')[0].toLowerCase().replace(/\/+$/, '') || '/';
    const open = ['/', '/login', '/login-inventory', '/register', '/register-inventory', '/forgot-password',
      '/reset', '/welcome', '/authentication', '/__scope-reload'];
    if (open.some(p => path === p || path.startsWith(p + '/'))) return null;

    const granted: string[] = [];
    let firstPath: string | null = null;
    const collect = (items: any[]) => (items || []).forEach((m: any) => {
      const p = typeof m?.menuPath === 'string' ? m.menuPath.trim() : '';
      if (p) {
        granted.push(p.toLowerCase().replace(/\/+$/, ''));
        firstPath = firstPath || p;
      }
      collect(m?.submenu);
    });
    let menus: any[] = this.getMenuData();
    if (!menus?.length) { try { menus = JSON.parse(sessionStorage.getItem('menus') || '[]'); } catch { menus = []; } }
    collect(menus);
    // Menus not loaded yet (first navigation after sign-in): don't bounce; the check runs again on the next navigation.
    if (!granted.length) return null;

    const segment = (p: string) => p.split('/').filter(Boolean)[0] || '';
    const shellPages: Record<string, (g: string[]) => boolean> = {
      '/insights': g => g.includes('/salary/salarydashboard'),
      '/report-hub': g => g.some(p => p.includes('report')),
      // z135: open to everyone signed in; the API decides what each user sees (approver queue vs own requests).
      '/pending-approvals': () => true,
    };
    const shellRule = Object.keys(shellPages).find(p => path === p || path.startsWith(p + '/'));
    const allowed = shellRule
      ? shellPages[shellRule](granted)
      : granted.some(g => path === g || path.startsWith(g + '/') || (segment(g) !== '' && segment(g) === segment(path)));
    if (allowed) return null;
    return firstPath;
  }

  getAlternateViewPolicy(): { isAlternateMode: boolean; profile: any } {
    const user = this.safeSessionUser() || {};
    const claims = this.sessionTokenClaims();
    const claimIsAlternate = claims?.fv_alternate_mode === '1' || claims?.fv_alternate_mode === 1;
    const claimProfile: any = {};
    try {
      if (claims?.fv_alternate_allowed_menus) claimProfile.allowedMenuIds = JSON.parse(claims.fv_alternate_allowed_menus);
      if (claims?.fv_alternate_allowed_employees) claimProfile.allowedEmployeeIds = JSON.parse(claims.fv_alternate_allowed_employees);
      if (claims?.fv_alternate_hidden_fields) claimProfile.hiddenFieldsByMenu = JSON.parse(claims.fv_alternate_hidden_fields);
    } catch { /* malformed token policy fails closed at the corresponding screen */ }
    return {
      isAlternateMode: !!(user.isAlternateMode || claimIsAlternate),
      profile: user.alternateProfile || claimProfile
    };
  }

  /** z135 maker-checker flags from the session token: approver (MD / heads) and whether the company gates changes. */
  approvalFlags(): { approver: boolean; gated: boolean } {
    const c = this.sessionTokenClaims() || {};
    return { approver: String(c.fv_approver || '') === '1', gated: String(c.fv_approval_gate || '') === '1' };
  }

  private sessionTokenClaims(): any {
    try {
      const raw = sessionStorage.getItem('token') || '';
      let token = raw;
      try { token = JSON.parse(raw); } catch { /* token is already a string */ }
      const payload = String(token).split('.')[1];
      if (!payload) return null;
      const normalized = payload.replace(/-/g, '+').replace(/_/g, '/');
      return JSON.parse(decodeURIComponent(Array.from(atob(normalized)).map(c => `%${c.charCodeAt(0).toString(16).padStart(2, '0')}`).join('')));
    } catch { return null; }
  }

  private safeSessionUser(): any {
    try { return JSON.parse(sessionStorage.getItem('user') || 'null'); } catch { return null; }
  }

  // Process menus sorting root and submenus by srNo ascending (using DB srNo)
  private processMenus(menuData: any[]): any[] {
    if (!menuData || !Array.isArray(menuData) || menuData.length === 0) {
      console.warn('processMenus: Invalid or empty menu data', menuData);
      return [];
    }

    const menuMap = new Map<number, any>();

    // Filter only active menus (status === 1)
    // Handle both direct status and nested status (menuMaster.status)
    // Explicitly exclude status === 0 (inactive) or false
    const activeMenus = menuData.filter((menu: any) => {
      const status =
        menu.status ?? menu.menuMaster?.status ?? menu.menu?.status;

      // Convert status to number for consistent comparison
      let statusNum: number | null = null;
      if (typeof status === 'number') {
        statusNum = status;
      } else if (typeof status === 'boolean') {
        statusNum = status ? 1 : 0;
      } else if (typeof status === 'string') {
        statusNum =
          status === '1' || status.toLowerCase() === 'true'
            ? 1
            : status === '0' || status.toLowerCase() === 'false'
              ? 0
              : null;
      }

      // Explicitly exclude inactive menus (status === 0)
      if (statusNum === 0) {
        console.log(
          `❌ Filtering out INACTIVE menu: ${menu.menuName} (status: ${status}, converted: ${statusNum})`,
        );
        return false; // Explicitly inactive - exclude
      }

      // Only include if status is explicitly 1 or undefined (backend may have filtered)
      const isActive = statusNum === 1 || statusNum === null;

      if (!isActive && statusNum !== null) {
        console.log(
          `⚠️ Filtering out menu with unclear status: ${menu.menuName} (status: ${status}, converted: ${statusNum})`,
        );
      }

      return isActive;
    });

    console.log(
      `processMenus: Total menus: ${menuData.length}, Active menus: ${activeMenus.length}`,
    );

    if (activeMenus.length === 0 && menuData.length > 0) {
      console.warn(
        'processMenus: All menus filtered out. Sample menu structure:',
        menuData[0],
      );
    }

    // Log any menus that were filtered out for debugging
    const filteredOut = menuData.filter((menu: any) => {
      const status =
        menu.status ?? menu.menuMaster?.status ?? menu.menu?.status;
      return status === 0 || status === false || status === '0';
    });
    if (filteredOut.length > 0) {
      console.log(
        'processMenus: Filtered out inactive menus:',
        filteredOut.map((m: any) => m.menuName),
      );
    }

    // Collect root menus (menuParentId === null)
    // activeMenus already contains only active menus, so we can add them directly
    activeMenus.forEach((menu) => {
      if (!menu.menuParentId) {
        // Double-check status using same logic as filter
        const status =
          menu.status ?? menu.menuMaster?.status ?? menu.menu?.status;
        let statusNum: number | null = null;
        if (typeof status === 'number') {
          statusNum = status;
        } else if (typeof status === 'boolean') {
          statusNum = status ? 1 : 0;
        } else if (typeof status === 'string') {
          statusNum =
            status === '1' || status.toLowerCase() === 'true'
              ? 1
              : status === '0' || status.toLowerCase() === 'false'
                ? 0
                : null;
        }

        // Only add if status is 1 or null (activeMenus should already be filtered, but double-check)
        if (statusNum !== 0) {
          menuMap.set(menu.menuID, {
            menuID: menu.menuID,
            menuName: menu.menuName,
            menuDisplayName: menu.menuDisplayName,
            menuPath: menu.menuPath,
            menuParentId: menu.menuParentId,
            srNo: menu.srNo, // FROM DATABASE, not remapped
            submenu: [],
          });
        } else {
          console.log(
            `🚫 BLOCKED inactive root menu from being added: ${menu.menuName} (status: ${status})`,
          );
        }
      }
    });

    // Add submenus under their parent
    activeMenus.forEach((menu) => {
      if (menu.menuParentId) {
        // Double-check status using same logic as filter
        const status =
          menu.status ?? menu.menuMaster?.status ?? menu.menu?.status;
        let statusNum: number | null = null;
        if (typeof status === 'number') {
          statusNum = status;
        } else if (typeof status === 'boolean') {
          statusNum = status ? 1 : 0;
        } else if (typeof status === 'string') {
          statusNum =
            status === '1' || status.toLowerCase() === 'true'
              ? 1
              : status === '0' || status.toLowerCase() === 'false'
                ? 0
                : null;
        }

        // Only add if status is 1 or null
        if (statusNum !== 0) {
          const parentMenu = menuMap.get(menu.menuParentId);
          if (parentMenu) {
            parentMenu.submenu.push({
              menuID: menu.menuID,
              menuName: menu.menuName,
              menuDisplayName: menu.menuDisplayName,
              menuPath: menu.menuPath,
              menuParentId: menu.menuParentId,
              srNo: menu.srNo, // FROM DATABASE, not remapped
            });
          }
        } else {
          console.log(
            `🚫 BLOCKED inactive submenu from being added: ${menu.menuName} (status: ${status})`,
          );
        }
      }
    });

    // Final cleanup: Remove any parent menus that have no active children (orphaned parents)
    const menusToRemove: number[] = [];
    menuMap.forEach((menu, menuID) => {
      // If it's a parent with no children and no direct path, consider removing it
      // But keep it if it has a menuPath (it might be a standalone menu)
      if (menu.submenu.length === 0 && !menu.menuPath) {
        // This is an orphaned parent - remove it
        menusToRemove.push(menuID);
      }
    });
    menusToRemove.forEach((menuID) => {
      menuMap.delete(menuID);
      console.log(`Removed orphaned parent menu: ${menuID}`);
    });

    // Sort root menus by srNo ascending
    // Use a high number for null/undefined srNo to push them to the end, not the top
    const resultMenus = Array.from(menuMap.values());

    // First, separate menus with and without srNo
    const menusWithSrNo = resultMenus.filter(
      (m) => m.srNo != null && m.srNo !== undefined,
    );
    const menusWithoutSrNo = resultMenus.filter(
      (m) => m.srNo == null || m.srNo === undefined,
    );

    // Sort menus with srNo
    menusWithSrNo.sort((a, b) => {
      const srNoA = a.srNo ?? 999999;
      const srNoB = b.srNo ?? 999999;
      return srNoA - srNoB;
    });

    // Combine: menus with srNo first, then menus without srNo
    const sortedMenus = [...menusWithSrNo, ...menusWithoutSrNo];

    // Sort submenus by srNo ascending
    sortedMenus.forEach((menu) => {
      // FORCE OVERRIDE: Fix Help menu path if it's incorrect (check for 'help' or 'support')
      const isHelpMenu = (name: string) => name?.toLowerCase().includes('help') || name?.toLowerCase().includes('support');

      if (isHelpMenu(menu.menuName) || isHelpMenu(menu.menuDisplayName)) {
        console.log('AccountService: Forcing Help menu path to employeeSelfService/help');
        menu.menuPath = 'employeeSelfService/help';
      }

      if (menu.submenu && menu.submenu.length > 0) {
        const submenusWithSrNo = menu.submenu.filter(
          (s: any) => s.srNo != null && s.srNo !== undefined,
        );
        const submenusWithoutSrNo = menu.submenu.filter(
          (s: any) => s.srNo == null || s.srNo === undefined,
        );

        submenusWithSrNo.sort((a: any, b: any) => {
          const srNoA = a.srNo ?? 999999;
          const srNoB = b.srNo ?? 999999;
          return srNoA - srNoB;
        });

        menu.submenu = [...submenusWithSrNo, ...submenusWithoutSrNo];

        // Also check submenus for Help
        menu.submenu.forEach((sub: any) => {
          if (isHelpMenu(sub.menuName) || isHelpMenu(sub.menuDisplayName)) {
            console.log('AccountService: Forcing Help submenu path to employeeSelfService/help');
            sub.menuPath = 'employeeSelfService/help';
          }
        });
      }
    });

    console.log(
      'processMenus: Final menu order:',
      sortedMenus.map((m) => ({ name: m.menuName, srNo: m.srNo })),
    );
    console.log('processMenus: Total final menus:', sortedMenus.length);

    // Verify no inactive menus made it through - log for debugging
    const inactiveInSource = menuData.filter((m: any) => {
      const status = m.status ?? m.menuMaster?.status ?? m.menu?.status;
      let statusNum: number | null = null;
      if (typeof status === 'number') {
        statusNum = status;
      } else if (typeof status === 'boolean') {
        statusNum = status ? 1 : 0;
      } else if (typeof status === 'string') {
        statusNum =
          status === '1' || status.toLowerCase() === 'true'
            ? 1
            : status === '0' || status.toLowerCase() === 'false'
              ? 0
              : null;
      }
      return statusNum === 0;
    });

    if (inactiveInSource.length > 0) {
      console.log(
        `⚠️ processMenus: Found ${inactiveInSource.length} inactive menus in source:`,
        inactiveInSource.map((m: any) => ({
          name: m.menuName,
          status: m.status ?? m.menuMaster?.status ?? m.menu?.status,
        })),
      );
      console.log('✅ These should NOT appear in final result');
    }

    return sortedMenus;
  }

  /**
   * Drops everything that says "signed in": storage, secure token store and the in-memory user/menus.
   * The header's Sign out (AppComponent.logout) used to clear storage only, so userValue still held the
   * old user; the login page saw it, sent the browser straight back to the Salary Dashboard and left an
   * empty shell (no menus, "?" avatar) instead of the login screen.
   */
  clearSession() {
    this.auditLogger.logLogout();
    this.secureTokenStorage.clearAll();
    sessionStorage.clear();
    localStorage.removeItem('token');
    this.clearMenus();
    this.clearUser();
    this.loginSubject$.next(null);
    this.companySubject.next(null);
  }

  logout() {
    this.clearSession();

    // Ensure Shell knows we logged out
    if (window !== window.parent) {
      window.parent.postMessage({ type: 'LOGOUT' }, '*');
    }

    this.router.navigate(['/login']);
  }
}
