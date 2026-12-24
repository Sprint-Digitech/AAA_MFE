import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import {
    FormBuilder,
    FormGroup,
    ReactiveFormsModule,
    Validators,
} from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { AccountService } from '../shared/services/account.service';
import { environment } from '../_helpers/environment';
import { NotificationService } from '../shared/services/notification.service';
import { BehaviorSubject, catchError, first, forkJoin, map, Observable, of } from 'rxjs';
import { LoaderService } from '../loader/loader.service';
import { Login } from '../shared/services/account.service';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import {
    SocialAuthService,
    GoogleLoginProvider,
    SocialUser,
    GoogleSigninButtonModule,
} from '@abacritt/angularx-social-login';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatNativeDateModule } from '@angular/material/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatRadioModule } from '@angular/material/radio';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatSelectModule } from '@angular/material/select';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatListModule } from '@angular/material/list';
import { MatDividerModule } from '@angular/material/divider';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { CommonModule } from '@angular/common';
import { RequiredNemoComponent } from 'required-nemo-fovestta';
import { PasswordNemoComponent } from 'password-nemo';
import { ThemeService } from '../shared/services/theme.service';
import { OrbitCodeComponent, OrbitCodeState } from '../shared/components/orbit-code/orbit-code.component';

@Component({
    selector: 'app-login',
    standalone: true,
    imports: [
        CommonModule,
        FormsModule,
        MatAutocompleteModule,
        ReactiveFormsModule,
        MatCardModule,
        MatFormFieldModule,
        MatInputModule,
        MatCheckboxModule,
        MatDatepickerModule,
        MatNativeDateModule,
        MatButtonModule,
        OrbitCodeComponent,
        MatRadioModule,
        MatIconModule,
        MatSlideToggleModule,
        MatSelectModule,
        MatListModule,
        MatDividerModule,
        GoogleSigninButtonModule,
        MatProgressSpinnerModule,
        MatSnackBarModule,
        RequiredNemoComponent,
        PasswordNemoComponent,
        RouterModule,
    ],
    templateUrl: './login.component.html',
    styleUrls: ['./login.component.scss'],
})
export class LoginComponent implements OnInit {
    loginForm: FormGroup;
    user: SocialUser | null = null;
    hidePassword = true;
    /** Visual sign-in progress: 1 = security check, 2 = authenticating, 3 = signed in. */
    authStage = 0;
    private authStartedAt = 0;
    private authSucceeded = false;
    private _loading = false;
    get loading(): boolean {
        return this._loading;
    }
    // Any path that stops loading without a successful sign-in resets the steps.
    set loading(value: boolean) {
        this._loading = value;
        if (!value && !this.authSucceeded) this.authStage = 0;
    }
    // Designed dark-glass page: keep the runtime dark-mode engine off it.
    private readonly releaseNative = (() => {
        const release = inject(ThemeService).claimNative();
        inject(DestroyRef).onDestroy(release);
        return release;
    })();
    backgroundImage: string =
        "linear-gradient(rgba(255, 255, 255, 0.8), rgba(255, 255, 255, 0.8)),url('assets/img/teamless.jpg')";
    submitted = false;
    returnUrl: string = '';
    error = '';
    login$ = new BehaviorSubject<boolean>(false);

    // 2FA state
    requiresTwoFactor = false;
    twoFactorEmail = '';
    twoFactorChallengeToken = '';
    otpCode = '';
    verifyingOtp = false;
    /** Drives the orbit code animation (success comes from authStage === 3). */
    otpVisualState: OrbitCodeState = 'idle';

    // Single sign-on: offered once the typed email belongs to a company that set it up.
    sso: { available: boolean; required: boolean; displayName?: string } | null = null;
    private ssoCheckedFor = '';

    constructor(
        private formBuilder: FormBuilder,
        private route: ActivatedRoute,
        private router: Router,
        private accountService: AccountService,
        private authService: SocialAuthService,
        private notificationService: NotificationService,
        private http: HttpClient,
        private _snackBar: MatSnackBar,
        private loaderService: LoaderService
    ) {
        if (this.accountService.userValue) {
            const user = this.accountService.userValue;
            const branchId = user.companyBranchId || user.branchID || '';
            if (branchId) {
                this.accountService.step('InitialSetup/GetStatus', { companyBranchId: branchId }).subscribe({
                    next: (res: any) => {
                        this.resolvePostLoginDestination(user, res).subscribe((dest) => {
                            this.router.navigate([dest], { replaceUrl: true });
                        });
                    },
                    error: () => {
                        // GetStatus 404s for any tenant that has no InitialSetupStatus row yet
                        // (e.g. brand-new tenants) - still route through the salary-processed
                        // check rather than defaulting straight past it.
                        this.resolvePostLoginDestination(user, null).subscribe((dest) => {
                            this.router.navigate([dest], { replaceUrl: true });
                        });
                    }
                });
            } else {
                this.router.navigate(['/login']);
            }
        }
        this.loginForm = this.formBuilder.group({
            email: ['', [Validators.required, Validators.email]],
            password: ['', [Validators.required]],
            rememberMe: [false],
        });
        // TC-005: "Remember me" fills in the User ID that was remembered at the last successful sign-in
        const rememberedId = this.readRememberedUserId();
        if (rememberedId) this.loginForm.patchValue({ email: rememberedId, rememberMe: true });
    }

    // TC-005: only the User ID (email) is kept, never the password; unticking Remember me forgets it.
    private static readonly REMEMBER_KEY = 'fv_remember_user_id';
    private readRememberedUserId(): string {
        try { return localStorage.getItem(LoginComponent.REMEMBER_KEY) || ''; } catch { return ''; }
    }
    private rememberUserId(email: string, remember: boolean): void {
        try {
            const id = (email || '').trim();
            if (remember && id) localStorage.setItem(LoginComponent.REMEMBER_KEY, id);
            else localStorage.removeItem(LoginComponent.REMEMBER_KEY);
        } catch { /* storage blocked: nothing to remember */ }
    }

    get f() {
        return this.loginForm.controls;
    }

    /** Called when the email field loses focus: asks whether this person's company uses SSO. */
    checkSso(): void {
        const email = (this.loginForm.value.email || '').trim().toLowerCase();
        if (!email || this.loginForm.get('email')?.invalid || email === this.ssoCheckedFor) return;
        this.ssoCheckedFor = email;
        this.accountService.ssoDiscover(email).pipe(first()).subscribe({
            next: (r) => (this.sso = r?.available ? r : null),
            error: () => (this.sso = null),
        });
    }

    signInWithSso(): void {
        const email = (this.loginForm.value.email || '').trim();
        if (!email) return;
        this.loading = true;
        // Identity providers refuse to load inside frames, so leave any shell iframe.
        const target = window.top && window.top !== window ? window.top : window;
        try {
            target.location.href = this.accountService.ssoStartUrl(email);
        } catch {
            window.location.href = this.accountService.ssoStartUrl(email);
        }
    }

    /** Back from the identity provider: #/login?sso_code=… or #/login?sso_error=… */
    private handleSsoReturn(): boolean {
        // main.ts stashes the SSO result before Angular starts (the query string can be lost to an early
        // redirect); the query params are the fallback.
        const stashed: { code?: string | null; error?: string | null } = (window as any).__fvSsoReturn || {};
        (window as any).__fvSsoReturn = undefined;
        const params = this.route.snapshot.queryParamMap;
        const code = stashed.code || params.get('sso_code');
        const ssoError = stashed.error || params.get('sso_error');
        if (!code && !ssoError) return false;
        // Drop the code from the address bar straight away. history.replaceState, not router.navigate: a router
        // navigation started here (inside the first navigation) recreated this component on prod, losing the error.
        try {
            window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search + '#/login');
        } catch { /* cosmetic only */ }
        if (ssoError) {
            this.error = ssoError;
            this.notificationService.showError(ssoError);
            return true;
        }
        this.loading = true;
        this.startAuthStages();
        this.accountService.ssoExchange(code!).pipe(first()).subscribe({
            next: (loginResponse) => this.completeLogin(loginResponse),
            error: (err) => {
                // Not handleError: it turns every 401 into "Invalid User ID or Password", which is wrong after SSO.
                const serverMsg = typeof err?.error?.errors === 'string' ? err.error.errors : '';
                const msg = serverMsg ? this.toSafeErrorMessage(serverMsg, 'Single sign-on failed. Please try again.')
                    : this.handleError(err, 'Single sign-on failed. Please try again.');
                this.error = msg;
                this.notificationService.showError(msg);
                this.loading = false;
            },
        });
        return true;
    }

    ngOnInit(): void {
        this.loaderService.forceHide(); // Ensure no blocking overlay
        this.handleSsoReturn();
        this.authService.authState.subscribe((user) => {
            if (user && user.idToken) {
                this.accountService.GoogleLogin(user.idToken).subscribe(
                    (response: any) => {
                        if (response) {
                            const email = user.email;
                            const tenantSchema = response?.employee?.tenantSchema || response?.tenantSchema || sessionStorage.getItem('tenantSchema');
                            const detail$ = tenantSchema
                                ? this.accountService.getEmployeeLoginDetail(email!, tenantSchema)
                                : this.accountService.logindetail(`api/Account/GetEmployeeRoleDetail?email=${email}`);
                            forkJoin({
                                userDetail: detail$.pipe(first()),
                                menus: tenantSchema
                                    ? this.accountService.getMenusForUser(email!, tenantSchema).pipe(first())
                                    : of([]),
                                companyInfo: tenantSchema
                                    ? this.accountService.getCompanyInfoForTenant(tenantSchema).pipe(first(), catchError(() => of(null)))
                                    : of(null),
                                branchInfo: tenantSchema
                                    ? this.accountService.getBranchesForTenant(tenantSchema).pipe(first(), catchError(() => of([])))
                                    : of([]),
                            }).subscribe(({ userDetail, menus, companyInfo, branchInfo }) => {
                                if (userDetail) {
                                    const company = companyInfo;
                                    const branches: any[] = branchInfo || [];

                                    const resolvedCompanyId =
                                        userDetail.companyId || userDetail.CompanyId ||
                                        company?.companyId || company?.id || '';

                                    if (!resolvedCompanyId) {
                                        this.router.navigate(['employee/employeeOnboarding']);
                                        return;
                                    }

                                    let branchId =
                                        userDetail.companyBranchId || userDetail.branchID ||
                                        userDetail.branchId || userDetail.BranchId || '';
                                    if (!branchId && branches.length === 1) {
                                        branchId = branches[0].companyBranchId || branches[0].id || '';
                                    }

                                    const companyName =
                                        userDetail.companyName || company?.companyName || company?.name || null;

                                    const branchName =
                                        userDetail.branchName ||
                                        (branchId
                                            ? branches.find((b: any) => (b.companyBranchId || b.id) === branchId)?.branchName
                                            : null) ||
                                        (branches.length === 1 ? branches[0].branchName || null : null) ||
                                        null;

                                    const finalUser = {
                                        ...userDetail,
                                        companyId: resolvedCompanyId,
                                        companyName: companyName,
                                        branchId: branchId,
                                        branchID: branchId,
                                        companyBranchId: branchId,
                                        branchName: branchName,
                                    };

                                    const processedMenus = this.processMenus(menus ?? []);

                                    sessionStorage.setItem('menus', JSON.stringify(processedMenus));
                                    this.accountService.setUser(finalUser);
                                    this.accountService.setMenuData(processedMenus);

                                    if (branchId) {
                                        this.callInitialSetupStatus(branchId).subscribe({
                                            next: (res: any) => {
                                                this.resolvePostLoginDestination(finalUser, res).subscribe((dest) => {
                                                    this.router.navigate([dest], { replaceUrl: true });
                                                });
                                            },
                                            error: () => {
                                                this.resolvePostLoginDestination(finalUser, null).subscribe((dest) => {
                                                    this.router.navigate([dest], { replaceUrl: true });
                                                });
                                            }
                                        });
                                    } else {
                                        this.router.navigate(['/login']);
                                    }
                                }
                            });
                        } else {
                            this.router.navigate(['/login']);
                        }
                    },
                    (error) => {
                        console.error('Login failed:', error);
                    }
                );
            }
        });
    }

    signInWithGoogle(): void {
        this.authService.signIn(GoogleLoginProvider.PROVIDER_ID);
    }

    submit(): void {
        console.log('--- LOGIN SUBMIT CALLED ---');
        console.log('--- Form Values:', this.loginForm.value);
        console.log('--- Form Valid:', this.loginForm.valid);
        console.log('--- Loading Status:', this.loading);

        this.loaderService.forceHide();
        if (this.loading) return; // already in progress
        this.submitted = true;
        this.error = '';
        if (this.loginForm.invalid) {
            console.warn('--- Login Form is INVALID ---');
            const emailValue = (this.loginForm.get('email')?.value || '').toString().trim();
            const passwordValue = (this.loginForm.get('password')?.value || '').toString();
            // A filled-in but malformed User ID is a wrong ID, not a missing field.
            this.notificationService.showError(
                !emailValue || !passwordValue
                    ? 'Please enter your User ID and Password.'
                    : 'Invalid User ID or Password.'
            );
            return;
        }
        const user: Login = {
            email: this.loginForm.value.email,
            password: this.loginForm.value.password,
            rememberMe: this.loginForm.value.rememberMe,
        };
        this.loading = true;
        this.startAuthStages();

        this.accountService
            .login('api/Account/Login', user)
            .pipe(first())
            .subscribe({
                next: (loginResponse) => {
                    this.rememberUserId(user.email, !!user.rememberMe);
                    this.completeLogin(loginResponse);
                },
                error: (loginError) => {
                    const msg = this.handleError(
                        loginError,
                        'Login failed. Please try again.'
                    );
                    this.error = msg;
                    this.notificationService.showError(msg);
                    this.loading = false;
                },
            });
    }

    /** Everything after the server accepted the sign-in (password or SSO): 2FA prompt, user details, menus, routing. */
    private completeLogin(loginResponse: any): void {
        // Handle 2FA — show OTP entry form
        if (loginResponse?.requiresTwoFactor) {
            this.loading = false;
            this.requiresTwoFactor = true;
            this.twoFactorEmail = this.loginForm.value.email;
            this.twoFactorChallengeToken = loginResponse?.twoFactorChallengeToken || '';
            this.notificationService.showSuccess('A verification code has been sent to your email.');
            return;
        }

        const loginPolicy = this.accountService.getAlternateViewPolicy();
        const isAlternateMode = !!(loginResponse?.isAlternateMode || loginResponse?.IsAlternateMode
            || loginResponse?.employee?.isAlternateMode || loginResponse?.employee?.IsAlternateMode
            || loginPolicy.isAlternateMode);

        const email = loginResponse?.employee?.email;
        const tenantSchema = loginResponse?.employee?.tenantSchema;

        const svcType = (loginResponse?.employee?.serviceType || 'HRMS_USER').toUpperCase();
        forkJoin({
            employeeLoginDetail: tenantSchema
                ? this.accountService.getEmployeeLoginDetail(email, tenantSchema).pipe(first())
                : this.accountService.logindetail(`api/Account/GetEmployeeRoleDetail?email=${email}`).pipe(first()),
            menus: (svcType !== 'WMS_USER' && tenantSchema)
                ? this.accountService.getMenusForUser(email, tenantSchema).pipe(first())
                : of([]),
            alternateProfile: isAlternateMode
                ? this.http.get<any>(`${environment.urlAddress}/api/AlternateLoginProfile/Me`).pipe(first(), catchError(() => of(null)))
                : of(null),
            wmsPermissions: (svcType === 'WMS_USER' || svcType === 'BOTH') && tenantSchema
                ? this.accountService.getWmsPermissions(email, tenantSchema).pipe(first())
                : of(null),
            companyInfo: tenantSchema
                ? this.accountService.getCompanyInfoForTenant(tenantSchema).pipe(first(), catchError(() => of(null)))
                : of(null),
            branchInfo: tenantSchema
                ? this.accountService.getBranchesForTenant(tenantSchema).pipe(first(), catchError(() => of([])))
                : of([]),
        }).subscribe({
            next: (results) => {
                    const alternateProfile = results.alternateProfile || this.accountService.getAlternateViewPolicy().profile;
                const userDetail = results.employeeLoginDetail;
                if (userDetail !== undefined) {
                    console.log('--- USER DETAIL RECEIVED FROM SERVER:', userDetail);

                    // GetCompany returns array of CompanyResponseFiledDto: { companyId, companyName, ... }
                    const companyList: any[] = Array.isArray(results.companyInfo) ? results.companyInfo : (results.companyInfo ? [results.companyInfo] : []);
                    // GetCompanyBranch returns array of CompanyBrachFildResponseDto: { id, companyBranchName, companyId, ... }
                    const branches: any[] = results.branchInfo || [];

                    // Extract branchId — fall back to company-branch API (field: id) if null/empty
                    let branchId =
                        userDetail.companyBranchId ||
                        userDetail.branchID ||
                        userDetail.branchId ||
                        userDetail.BranchId ||
                        '';
                    if (!branchId && branches.length === 1) {
                        branchId = branches[0].id || '';
                    }

                    // Extract companyId — branch DTO also has companyId as reliable fallback
                    const companyId =
                        userDetail.companyId ||
                        userDetail.CompanyId ||
                        companyList[0]?.companyId ||
                        branches[0]?.companyId ||
                        '';

                    // Resolve company and branch names
                    const companyName =
                        userDetail.companyName ||
                        companyList[0]?.companyName ||
                        null;

                    // Branch name field in DTO is: companyBranchName
                    const matchedBranch = branchId ? branches.find((b: any) => b.id === branchId) : null;
                    const branchName =
                        userDetail.branchName ||
                        matchedBranch?.companyBranchName ||
                        (branches.length === 1 ? branches[0].companyBranchName || null : null) ||
                        null;

                    const employeeId = userDetail.employeId ?? userDetail.employeeId ?? userDetail.EmployeeId ?? null;
                    const serviceType = (userDetail.serviceType || loginResponse?.employee?.serviceType || 'HRMS_USER').toUpperCase();
                    const isWmsOnly = serviceType === 'WMS_USER';
                    const menuRows = results.menus ?? [];
                    const selectedMenuRows = this.accountService.filterMenusForAlternate(
                        menuRows, isAlternateMode, alternateProfile
                    );
                    const processedMenus = isWmsOnly ? [] : this.processMenus(selectedMenuRows);

                    const finalUser = {
                        ...userDetail,
                        companyId: companyId,
                        companyName: companyName,
                        branchId: branchId,
                        branchID: branchId,
                        companyBranchId: branchId,
                        branchName: branchName,
                        employeId: employeeId,
                        isAlternateMode,
                        alternateProfile,
                    };

                    console.log('--- FINAL PROCESSED USER:', finalUser);

                    sessionStorage.setItem('menus', JSON.stringify(processedMenus));
                    sessionStorage.setItem('user', JSON.stringify(finalUser));
                    if (loginResponse?.employee?.tenantSchema) {
                        sessionStorage.setItem('tenantSchema', loginResponse.employee.tenantSchema);
                    }
                    this.accountService.setUser(finalUser);
                    this.accountService.setMenuData(processedMenus);

                    // WMS-only users: store WMS permissions and navigate to WMS app
                    if (isWmsOnly) {
                        if (results.wmsPermissions) {
                            sessionStorage.setItem('wmsPermissions', JSON.stringify(results.wmsPermissions));
                        }
                        if (window !== window.parent) {
                            window.parent.location.href = window.parent.location.origin + '/Gateway/dist/wms';
                        } else {
                            this.navigateAfterAuth(['/wms-dashboard'], { replaceUrl: true });
                        }
                        this.loading = false;
                        return;
                    }

                    // HRMS (or BOTH): store WMS permissions if present, then run initial-setup check
                    if (results.wmsPermissions) {
                        sessionStorage.setItem('wmsPermissions', JSON.stringify(results.wmsPermissions));
                    }

                    this.callInitialSetupStatus(branchId).subscribe({
                        next: (res: any) => {
                            if (Array.isArray(res)) {
                                // Admin user — no specific branch, GetStatus returned all statuses
                                this.navigateAfterAuth(['/company/admin-dashboard'], {
                                    replaceUrl: true,
                                });
                                this.loading = false;
                            } else {
                                this.resolvePostLoginDestination(finalUser, res).subscribe((dest) => {
                                    this.navigateAfterAuth([dest], { replaceUrl: true });
                                    this.loading = false;
                                });
                            }
                        },
                        error: () => {
                            console.error('Error fetching setup status - defaulting to dashboard');
                            if (window !== window.parent) {
                                window.parent.location.href = window.parent.location.origin + '/Gateway/dist/dashboard';
                                this.loading = false;
                            } else {
                                this.resolvePostLoginDestination(finalUser, null).subscribe((dest) => {
                                    this.navigateAfterAuth([dest], { replaceUrl: true });
                                    this.loading = false;
                                });
                            }
                        },
                    });
                } else {
                    const msg = 'Invalid credentials!';
                    this.error = msg;
                    this.notificationService.showError(msg);
                    this.loading = false;
                }
            },
            error: (detailError) => {
                const msg = this.handleError(
                    detailError,
                    'Failed to load user details.'
                );
                this.error = msg;
                this.notificationService.showError(msg);
                this.loading = false;
            },
        });
    }

    verifyOtp(): void {
        if (this.verifyingOtp) return;
        if (!this.otpCode || this.otpCode.trim().length === 0) {
            this.notificationService.showError('Please enter the verification code.');
            return;
        }
        this.verifyingOtp = true;
        this.otpVisualState = 'verifying';
        this.authSucceeded = false;
        this.authStartedAt = Date.now();
        this.authStage = 2;
        this.error = '';

        this.http.post<any>(
            `${this.accountService.environment.urlAddress}/api/Account/VerifyTwoFactor`,
            { email: this.twoFactorEmail, code: this.otpCode.trim(), twoFactorChallengeToken: this.twoFactorChallengeToken }
        ).pipe(first()).subscribe({
            next: (loginResponse) => {
                const email = loginResponse?.employee?.email;
                const tenantSchema = loginResponse?.employee?.tenantSchema;
                const svcType = (loginResponse?.employee?.serviceType || 'HRMS_USER').toUpperCase();

                // Store token BEFORE forkJoin so JWT interceptor can attach it
                // Use JSON.stringify to match how AccountService.login() stores the token
                const token = loginResponse?.token || loginResponse?.Token;
                if (token) {
                    sessionStorage.setItem('token', JSON.stringify(token));
                    sessionStorage.setItem('auth', token);
                }
                if (tenantSchema) {
                    sessionStorage.setItem('tenantSchema', tenantSchema);
                }

                const loginPolicy = this.accountService.getAlternateViewPolicy();
                const isAlternateMode = !!(loginResponse?.isAlternateMode || loginResponse?.IsAlternateMode
                    || loginResponse?.employee?.isAlternateMode || loginResponse?.employee?.IsAlternateMode
                    || loginPolicy.isAlternateMode);

                forkJoin({
                    employeeLoginDetail: tenantSchema
                        ? this.accountService.getEmployeeLoginDetail(email, tenantSchema).pipe(first())
                        : this.accountService.logindetail(`api/Account/GetEmployeeRoleDetail?email=${email}`).pipe(first()),
                    menus: (svcType !== 'WMS_USER' && tenantSchema)
                        ? this.accountService.getMenusForUser(email, tenantSchema).pipe(first())
                        : of([]),
                    alternateProfile: isAlternateMode
                        ? this.http.get<any>(`${environment.urlAddress}/api/AlternateLoginProfile/Me`).pipe(first(), catchError(() => of(null)))
                        : of(null),
                    wmsPermissions: of(null),
                    companyInfo: tenantSchema
                        ? this.accountService.getCompanyInfoForTenant(tenantSchema).pipe(first(), catchError(() => of(null)))
                        : of(null),
                    branchInfo: tenantSchema
                        ? this.accountService.getBranchesForTenant(tenantSchema).pipe(first(), catchError(() => of([])))
                        : of([]),
                }).subscribe({
                    next: (results) => {
                        const alternateProfile = results.alternateProfile || this.accountService.getAlternateViewPolicy().profile;
                        const userDetail = results.employeeLoginDetail;
                        if (userDetail) {
                            const menuRows = results.menus ?? [];
                            const selectedMenuRows = this.accountService.filterMenusForAlternate(
                                menuRows, isAlternateMode, alternateProfile
                            );
                            const processedMenus = this.processMenus(selectedMenuRows);
                            sessionStorage.setItem('menus', JSON.stringify(processedMenus));
                            const userToStore = { ...userDetail, token, tenantSchema, isAlternateMode, alternateProfile };
                            sessionStorage.setItem('user', JSON.stringify(userToStore));
                            this.accountService.setUser(userToStore);
                            this.accountService.setMenuData(processedMenus);
                            this.verifyingOtp = false;
                            const branchId = userDetail.companyBranchId || userDetail.branchID || userDetail.branchId || '';
                            if (branchId) {
                                this.callInitialSetupStatus(branchId).subscribe({
                                    next: (res: any) => {
                                        this.resolvePostLoginDestination(userDetail, res).subscribe((dest) => {
                                            this.navigateAfterAuth([dest], { replaceUrl: true });
                                        });
                                    },
                                    error: () => {
                                        this.resolvePostLoginDestination(userDetail, null).subscribe((dest) => {
                                            this.navigateAfterAuth([dest], { replaceUrl: true });
                                        });
                                    }
                                });
                            } else {
                                this.resolvePostLoginDestination(userDetail, null).subscribe((dest) => {
                                    this.navigateAfterAuth([dest], { replaceUrl: true });
                                });
                            }
                        } else {
                            this.error = 'Failed to load user details.';
                            this.verifyingOtp = false;
                            this.otpFailed();
                        }
                    },
                    error: (err) => {
                        console.error('verifyOtp forkJoin error:', err);
                        this.error = 'Failed to load user details after verification.';
                        this.verifyingOtp = false;
                        this.otpFailed();
                    }
                });
            },
            error: (err) => {
                const msg = err?.error?.errors || err?.error?.message || 'Invalid verification code.';
                this.error = typeof msg === 'string' ? msg : JSON.stringify(msg);
                this.notificationService.showError(this.error);
                this.verifyingOtp = false;
                this.otpFailed();
            }
        });
    }

    /** Wrong/expired code: red shake, then clear the boxes for a retry. */
    private otpFailed(): void {
        this.otpVisualState = 'error';
        setTimeout(() => {
            this.otpCode = '';
            this.otpVisualState = 'idle';
        }, 900);
    }

    private handleError(
        err: any,
        fallback: string = 'An error occurred'
    ): string {
        try {
            if (err?.status === 401) {
                return 'Invalid User ID or Password';
            }
            if (err?.status === 405) {
                return 'Login service rejected the request. Please contact support.';
            }

            if (err instanceof HttpErrorResponse) {
                if (err.status === 0 || !err.status) {
                    return 'Server is down. Please contact support.';
                }
            } else if (
                err?.status === 0 ||
                (!err?.status && err?.error === undefined)
            ) {
                return 'Server is down. Please contact support.';
            }

            if (err?.error?.errors) {
                return typeof err.error.errors === 'string'
                    ? this.toSafeErrorMessage(err.error.errors, fallback)
                    : fallback;
            }
            if (typeof err?.error === 'string') {
                return this.toSafeErrorMessage(err.error, fallback);
            }
            if (err?.error?.Error?.Message) {
                return this.toSafeErrorMessage(err.error.Error.Message, fallback);
            }
            if (err?.error?.message) {
                return this.toSafeErrorMessage(err.error.message, fallback);
            }
            if (err?.message) {
                return this.toSafeErrorMessage(err.message, fallback);
            }
        } catch { }
        return fallback;
    }

    private toSafeErrorMessage(value: string, fallback: string): string {
        if (!value) {
            return fallback;
        }
        const looksLikeHtml = /<\s*(html|head|body|style|div|h\d|!doctype)\b/i.test(value);
        if (looksLikeHtml) {
            return fallback;
        }
        return value.length > 300 ? `${value.slice(0, 300)}...` : value;
    }

    // employeeRoleLoginDtos[].roleName is the correct/actual field on the
    // logged-in user object app-wide (matches BranchFilterService.isAdmin()
    // in this app and in Salary_MFE).
    private isAdminOrHrUser(user: any): boolean {
        const rawRoles = user?.employeeRoleLoginDtos;
        const roles: any[] = Array.isArray(rawRoles) ? rawRoles : (rawRoles ? [rawRoles] : []);
        return roles.some((r: any) => {
            const name = (r?.roleName || '').toLowerCase();
            return name === 'admin' || name.includes('hr');
        });
    }

    // Admin/HR land on the company-wide Salary Dashboard after login instead
    // of the regular employee self-service dashboard.
    private postLoginDefaultRoute(user: any): string {
        return this.isAdminOrHrUser(user) ? '/salary/salaryDashboard' : '/employeeSelfService/dashboard';
    }

    private callInitialSetupStatus(branchId: string): Observable<any> {
        const params = { companyBranchId: branchId };
        return this.accountService.step('InitialSetup/GetStatus', params);
    }

    // Whether payroll has ever been run for this company - the Salary Dashboard
    // has nothing to show until at least one month has been processed, so admins/
    // HR should land on Initial Setup instead until then. Reuses the same
    // "net paid > 0" endpoint that already powers the dashboard's own period
    // filters, so this is consistent with what the dashboard would show.
    // Fails open (treated as "has data") on error so an unrelated API hiccup
    // never traps an otherwise-fully-set-up admin in the setup screen.
    private hasProcessedSalary(): Observable<boolean> {
        return this.http
            .get<any[]>(`${(environment as any).cnbUrlAddress}/api/SalaryDashboard/GetAvailablePeriods`)
            .pipe(
                map((periods) => Array.isArray(periods) && periods.length > 0),
                catchError(() => of(true)),
            );
    }

    // Combines the two independent signals that setup isn't finished yet:
    // the explicit InitialSetupStatus flag, and (new) whether any salary has
    // ever been processed. Only checked for admin/HR - regular employees
    // always go to their own ESS dashboard regardless of either signal.
    private shouldShowInitialSetup(user: any, statusRes: any): Observable<boolean> {
        if (!this.isAdminOrHrUser(user)) return of(false);
        const setupIncomplete = !!(statusRes && !Array.isArray(statusRes) && statusRes.isSetupComplete === false);
        if (setupIncomplete) return of(true);
        return this.hasProcessedSalary().pipe(map((hasSalary) => !hasSalary));
    }

    private resolvePostLoginDestination(user: any, statusRes: any): Observable<string> {
        return this.shouldShowInitialSetup(user, statusRes).pipe(
            map((showSetup) => (showSetup ? '/initial-setup' : this.postLoginDefaultRoute(user))),
        );
    }

    processMenus(menuData: any[]): any[] {
        const menuMap = new Map<number, any>();
        menuData.forEach((menu) => {
            if (!menu.menuParentId) {
                menuMap.set(menu.menuID, {
                    menuID: menu.menuID,
                    menuName: menu.menuName,
                    menuDisplayName: menu.menuDisplayName,
                    menuPath: menu.menuPath,
                    menuParentId: menu.menuParentId,
                    srNo: menu.srNo,
                    submenu: [],
                });
            }
        });

        menuData.forEach((menu) => {
            if (menu.menuParentId) {
                const parentMenu = menuMap.get(menu.menuParentId);
                if (parentMenu) {
                    parentMenu.submenu.push({
                        menuID: menu.menuID,
                        menuName: menu.menuName,
                        menuDisplayName: menu.menuDisplayName,
                        menuPath: menu.menuPath,
                        menuParentId: menu.menuParentId,
                        srNo: menu.srNo,
                    });
                }
            }
        });

        const resultMenus = Array.from(menuMap.values());
        resultMenus.sort((a, b) => (a.srNo ?? 0) - (b.srNo ?? 0));
        resultMenus.forEach((menu) => {
            if (menu.submenu && menu.submenu.length > 0) {
                menu.submenu.sort((a: any, b: any) => (a.srNo ?? 0) - (b.srNo ?? 0));
            }
        });
        return resultMenus;
    }

    private startAuthStages(): void {
        this.authSucceeded = false;
        this.authStartedAt = Date.now();
        this.authStage = 1;
        setTimeout(() => {
            if (this.loading && this.authStage === 1) this.authStage = 2;
        }, 800);
    }

    /**
     * Successful sign-in: let the security steps finish (Security check ✓, Authentication ✓,
     * lock → green check) before leaving the page, however fast the server answered.
     */
    private navigateAfterAuth(commands: any[], extras?: any): Promise<boolean> {
        this.authSucceeded = true;
        const wait = Math.max(0, 800 - (Date.now() - this.authStartedAt));
        return new Promise((resolve) => {
            setTimeout(() => {
                this.authStage = Math.max(this.authStage, 2);
                setTimeout(() => {
                    this.authStage = 3;
                    setTimeout(() => this.router.navigate(commands, extras).then(resolve), 700);
                }, 500);
            }, wait);
        });
    }
}
