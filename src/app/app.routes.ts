import { Routes } from '@angular/router';
import { productLoginGuard } from './shared/guards/product-login.guard';
import { authGuard } from './shared/guards/auth.guard';
import { environment } from './_helpers/environment';

export const routes: Routes = [
    // Empty hop used to re-create the current shell screen after a company / branch switch
    // (see AppComponent.reloadShellScreenForScope) so it reloads its data for the new scope.
    { path: '__scope-reload', children: [] },
    {
        path: '',
        canActivate: [productLoginGuard],
        loadComponent: () =>
            import('./login/login.component').then((m) => m.LoginComponent),
    },
    {
        path: 'login',
        canActivate: [productLoginGuard],
        loadComponent: () =>
            import('./login/login.component').then((m) => m.LoginComponent),
    },
    {
        path: 'login-inventory',
        loadComponent: () => import('./login-inventory/login-inventory.component').then((m) => m.LoginInventoryComponent)
    },
    {
        path: 'register',
        loadComponent: () =>
            import('./registration/register-form/register-form.component').then(
                (m) => m.RegisterFormComponent
            ),
    },
    {
        path: 'register-inventory',
        loadComponent: () =>
            import('./registration/register-inventory/register-inventory.component').then(
                (m) => m.RegisterInventoryComponent
            ),
    },
    {
        path: 'welcome',
        loadComponent: () =>
            import('./registration/welcome/welcome.component').then(
                (m) => m.WelcomeComponent
            ),
    },
    {
        path: 'initial-setup',
        canActivate: [authGuard],
        loadComponent: () =>
            import('./registration/initial-setup/initial-setup.component').then(
                (m) => m.InitialSetupComponent
            ),
    },
    {
        // All granted reports grouped by module (shell-native). Not 'reports' - the Salary MFE matcher owns that prefix.
        path: 'report-hub',
        canActivate: [authGuard],
        loadComponent: () =>
            import('./report-hub/report-hub.component').then(
                (m) => m.ReportHubComponent
            ),
    },
    {
        // User-built reports (any fields from employee, attendance, salary, leave balance) - shell-native.
        path: 'custom-reports',
        canActivate: [authGuard],
        loadComponent: () =>
            import('./custom-reports/custom-reports.component').then(
                (m) => m.CustomReportsComponent
            ),
    },
    {
        // z135 maker-checker: changes waiting for MD / heads approval (shell-native, merges Employee/ALMS/CAB queues).
        path: 'pending-approvals',
        canActivate: [authGuard],
        loadComponent: () =>
            import('./pending-approvals/pending-approvals.component').then(
                (m) => m.PendingApprovalsComponent
            ),
    },
    {
        // Combined salary + attendance + Progress Tracker dashboard (shell-native, no iframe)
        path: 'insights',
        canActivate: [authGuard],
        loadComponent: () =>
            import('./insights/insights-dashboard.component').then(
                (m) => m.InsightsDashboardComponent
            ),
    },
    {
        path: 'forgot-password',
        loadComponent: () =>
            import('./registration/forgot-password/forgot-password.component').then(
                (m) => m.ForgotPasswordComponent
            ),
    },
    {
        path: 'reset',
        loadComponent: () =>
            import('./registration/reset-password/reset-password.component').then(
                (m) => m.ResetPasswordComponent
            ),
    },
    {
        path: 'company',
        children: [
            { path: 'companyGroup', loadComponent: () => import('./registration/admin-dashboard/admin-dashboard.component').then(m => m.AdminDashboardComponent) },
            { path: 'companyGroup/manage', loadComponent: () => import('./registration/company-group/company-group.component').then(m => m.CompanyGroupComponent) },
            { path: 'updateCompanyGroup/:id', loadComponent: () => import('./registration/company-group-add/company-group-add.component').then(m => m.CompanyGroupAddComponent) },
            { path: 'list', loadComponent: () => import('./registration/companies/companies.component').then(m => m.CompaniesComponent) },
            { path: 'add', loadComponent: () => import('./registration/add-company/add-company.component').then(m => m.AddCompanyComponent) },
            { path: 'update/:companyId', loadComponent: () => import('./registration/add-company/add-company.component').then(m => m.AddCompanyComponent) },
            { path: 'details/:companyId', loadComponent: () => import('./registration/company-details/company-details.component').then(m => m.CompanyDetailsComponent) },
            { path: 'addBranch/:companyId', loadComponent: () => import('./registration/add-branch/add-branch.component').then(m => m.AddBranchComponent) },
            { path: 'updateBranch/:companyId/:id', loadComponent: () => import('./registration/add-branch/add-branch.component').then(m => m.AddBranchComponent) },
            { path: 'branchDetails/:companyId/:id', loadComponent: () => import('./registration/branch-details/branch-details.component').then(m => m.BranchDetailsComponent) },
            { path: 'workspace', loadComponent: () => import('./registration/workspace/workspace.component').then(m => m.WorkspaceComponent) },
            { path: 'add-existing-company', loadComponent: () => import('./registration/add-existing-company/add-existing-company.component').then(m => m.AddExistingCompanyComponent) },
            { path: 'user-access-management', loadComponent: () => import('./registration/user-access-management/user-access-management.component').then(m => m.UserAccessManagementComponent) },
            { path: 'email-settings', loadComponent: () => import('./registration/email-settings/email-settings.component').then(m => m.EmailSettingsComponent) },
            { path: 'single-sign-on', loadComponent: () => import('./registration/sso-settings/sso-settings.component').then(m => m.SsoSettingsComponent) },
            { path: 'admin-dashboard', loadComponent: () => import('./registration/admin-dashboard/admin-dashboard.component').then(m => m.AdminDashboardComponent) },
            // "Start Tracing" menu (Settings) points here; the screen is ALMS's live field-employee tracking.
            { path: 'tracing-view', redirectTo: '/attendance/field-tracking', pathMatch: 'full' }
        ]
    },
    {
        path: 'MenuMaster',
        children: [
            { path: 'MenuMasterList', loadComponent: () => import('./registration/menu-master/menu-master.component').then(m => m.MenuMasterComponent) },
            { path: 'addMenuMaster', loadComponent: () => import('./registration/add-menu-master/add-menu-master.component').then(m => m.AddMenuMasterComponent) },
            { path: 'updateMenuMaster/:menuID', loadComponent: () => import('./registration/add-menu-master/add-menu-master.component').then(m => m.AddMenuMasterComponent) },
            { path: 'MenuRoleMapping', loadComponent: () => import('./registration/menu-role-mapping/menu-role-mapping.component').then(m => m.MenuRoleMappingComponent) },
            { path: 'addMenuRoleMapping', loadComponent: () => import('./registration/edit-menu-role-mapping/edit-menu-role-mapping.component').then(m => m.EditMenuRoleMappingComponent) },
            { path: 'editMenuRoleMapping/:roleID', loadComponent: () => import('./registration/edit-menu-role-mapping/edit-menu-role-mapping.component').then(m => m.EditMenuRoleMappingComponent) }
        ]
    },
    {
        path: 'userRolesAndPermissions',
        children: [
            { path: 'roles', loadComponent: () => import('./registration/roles/roles.component').then(m => m.RolesComponent) },
            { path: 'addRoles', loadComponent: () => import('./registration/roles-add/roles-add.component').then(m => m.RolesAddComponent) },
            { path: 'updateRoles/:roleID', loadComponent: () => import('./registration/roles-add/roles-add.component').then(m => m.RolesAddComponent) }
        ]
    },
    {
        path: 'responsibility',
        children: [
            { path: 'responsibility-list', loadComponent: () => import('./registration/responsibility-list/responsibility-list.component').then(m => m.ResponsibilityListComponent) },
            { path: 'addResponsibilityList', loadComponent: () => import('./registration/add-responsibility-list/add-responsibility-list.component').then(m => m.AddResponsibilityListComponent) },
            { path: 'updateResponsibilityList', loadComponent: () => import('./registration/add-responsibility-list/add-responsibility-list.component').then(m => m.AddResponsibilityListComponent) },
            { path: 'archResponsibilityMappingList', loadComponent: () => import('./registration/responsibility-arch-mapping-list/responsibility-arch-mapping-list.component').then(m => m.ResponsibilityArchMappingListComponent) },
            { path: 'addArchResponsibilityMappingList', loadComponent: () => import('./registration/add-responsibility-arch-mapping-list/add-responsibility-arch-mapping-list.component').then(m => m.AddResponsibilityArchMappingListComponent) },
            { path: 'updateArchResponsibilityMappingList', loadComponent: () => import('./registration/add-responsibility-arch-mapping-list/add-responsibility-arch-mapping-list.component').then(m => m.AddResponsibilityArchMappingListComponent) },
            { path: 'mappingResponsibilityList', loadComponent: () => import('./registration/responsibility-mapping-list/responsibility-mapping-list.component').then(m => m.ResponsibilityMappingListComponent) },
            { path: 'addMappingResponsibilityList', loadComponent: () => import('./registration/add-responsibility-mapping-list/add-responsibility-mapping-list.component').then(m => m.AddResponsibilityMappingListComponent) },
            { path: 'updateMappingResponsibilityList', loadComponent: () => import('./registration/add-responsibility-mapping-list/add-responsibility-mapping-list.component').then(m => m.AddResponsibilityMappingListComponent) }
        ]
    },
    {
        path: 'esiCalculationMonthLimit', loadComponent: () => import('./registration/esi-calculation-month-list/esi-calculation-month-list.component').then(m => m.EsiCalculationMonthListComponent)
    },
    {
        path: 'addEsiCalculationMonthLimit', loadComponent: () => import('./registration/add-esi-calculation-month-limit/add-esi-calculation-month-limit.component').then(m => m.AddEsiCalculationMonthLimitComponent)
    },
    {
        path: 'updateEsiCalculationMonthLimit/:id', loadComponent: () => import('./registration/add-esi-calculation-month-limit/add-esi-calculation-month-limit.component').then(m => m.AddEsiCalculationMonthLimitComponent)
    },
    {
        // Employee MFE payRoll routes (must come before salary matcher)
        path: 'payRoll/salaryreport',
        loadComponent: () => import('./mfe-container/mfe-container.component').then(m => m.MfeContainerComponent),
        data: { mfeUrl: environment.employeeMfeUrl, title: 'Employee Basic Details Report' }
    },
    {
        path: 'payRoll/extensionReport',
        loadComponent: () => import('./mfe-container/mfe-container.component').then(m => m.MfeContainerComponent),
        data: { mfeUrl: environment.employeeMfeUrl, title: 'Extension Report' }
    },
    {
        path: 'payRoll/manpowerReport',
        loadComponent: () => import('./mfe-container/mfe-container.component').then(m => m.MfeContainerComponent),
        data: { mfeUrl: environment.employeeMfeUrl, title: 'Manpower Report' }
    },
    {
        // Salary and Advance Disbursement Report was exposed in ESS (every employee's salary); removed
        path: 'employeeSelfService/salaryAdvance',
        redirectTo: '/employeeSelfService/dashboard',
        pathMatch: 'full'
    },
    {
        // Salary & Master Data MFE
        matcher: (url) => {
            if (url.length === 0) return null;
            const path = url[0].path.toLowerCase();
            const subPath = url.length > 1 ? url[1].path.toLowerCase() : '';

            // Paths that must go to Salary MFE
            const salaryModules = [
                'bonus', 'reimbursement', 'access', 'gratuity', 'arrear',
                'salary', 'loan', 'reports', 'master', 'utility',
                'payroll', 'settings', 'currency', 'department', 'location',
                'designation', 'welcome-user', 'home', 'tracing', 'tax',
                'tds', 'perquisites', 'investment'
            ];

            if (salaryModules.includes(path)) return { consumed: [url[0]] };

            // Specific sub-paths for Salary
            if (path === 'employee') {
                const salaryEmployeeSubPaths = [
                    'employeeannualbonus', 'employeectc', 'addemployeectc',
                    'updateemployeectc', 'employeectcdetails', 'ctcemployee',
                    'employeeattendance', 'addemployeeattendancebysheet',
                    'appraisel-letter', 'employeetdslist'
                ];
                if (salaryEmployeeSubPaths.includes(subPath)) return { consumed: [url[0], url[1]] };
            }

            if (path === 'attendance') {
                const salaryAttendanceSubPaths = ['holiday-master', 'add-holiday', 'edit-holiday', 'bulk-upload-holiday'];
                if (salaryAttendanceSubPaths.includes(subPath)) return { consumed: [url[0], url[1]] };
            }

            if (path === 'employeeselfservice' && (subPath === 'salary&tax' || subPath === 'tds' || subPath === 'loanapply')) return { consumed: [url[0], url[1]] };

            // Handle legacy 'ess' link if it maps to Salary
            if (path === 'ess') return { consumed: [url[0]] };

            return null;
        },
        children: [
            {
                path: '**',
                loadComponent: () => import('./mfe-container/mfe-container.component').then(m => m.MfeContainerComponent),
                data: { mfeUrl: environment.salaryMfeUrl, title: 'Salary & Master Data' }
            }
        ]
    },
    {
        // Redirect ESS Dashboard menu to User Access Management
        path: 'employeeSelfService/EssDashboard',
        redirectTo: '/company/user-access-management',
        pathMatch: 'full'
    },
    {
        // Employee MFE employeeSelfService routes (must come before ALMS matcher)
        path: 'employeeSelfService/directory',
        loadComponent: () => import('./mfe-container/mfe-container.component').then(m => m.MfeContainerComponent),
        data: { mfeUrl: environment.employeeMfeUrl, title: 'Employee Directory' }
    },
    {
        path: 'employeeSelfService/documents',
        loadComponent: () => import('./mfe-container/mfe-container.component').then(m => m.MfeContainerComponent),
        data: { mfeUrl: environment.employeeMfeUrl, title: 'Employee Documents' }
    },
    {
        path: 'employeeSelfService/addEmployeeProfileInfo',
        loadComponent: () => import('./mfe-container/mfe-container.component').then(m => m.MfeContainerComponent),
        data: { mfeUrl: environment.employeeMfeUrl, title: 'Employee Profile Info' }
    },
    {
        path: 'employeeSelfService/help',
        loadComponent: () => import('./mfe-container/mfe-container.component').then(m => m.MfeContainerComponent),
        data: { mfeUrl: environment.employeeMfeUrl, title: 'Help & Support' }
    },
    {
        path: 'employeeSelfService/supportAdmin',
        loadComponent: () => import('./mfe-container/mfe-container.component').then(m => m.MfeContainerComponent),
        data: { mfeUrl: environment.employeeMfeUrl, title: 'Support Administration' }
    },
    {
        // ALMS & ESS MFE
        matcher: (url) => {
            if (url.length === 0) return null;
            const path = url[0].path.toLowerCase();
            const subPath = url.length > 1 ? url[1].path.toLowerCase() : '';

            // ALMS handles 'alms', most 'attendance', and most 'employeeselfservice'
            if (path === 'alms' || path === 'attendance' || path === 'employeeselfservice') return { consumed: [url[0]] };

            // Specific employee routes for ALMS (Attendance)
            const almsEmployeeSubPaths = ['employeebiometric'];
            if (path === 'employee' && almsEmployeeSubPaths.includes(subPath)) return { consumed: [url[0], url[1]] };

            return null;
        },
        children: [
            {
                path: '**',
                loadComponent: () => import('./mfe-container/mfe-container.component').then(m => m.MfeContainerComponent),
                data: { mfeUrl: environment.almsMfeUrl, title: 'ALMS & ESS' }
            }
        ]
    },
    {
        // Progress Tracker MFE (tasks, projects, KPIs, goals, reviews) — menu paths /progress/...
        path: 'progress',
        canActivate: [authGuard],
        children: [
            {
                path: '**',
                loadComponent: () => import('./mfe-container/mfe-container.component').then(m => m.MfeContainerComponent),
                data: { mfeUrl: (environment as any).progressMfeUrl, title: 'Progress Tracker' }
            }
        ]
    },
    {
        // Employee Management MFE
        path: 'employee',
        children: [
            {
                path: '**',
                loadComponent: () => import('./mfe-container/mfe-container.component').then(m => m.MfeContainerComponent),
                data: { mfeUrl: environment.employeeMfeUrl, title: 'Employee Management' }
            }
        ]
    },
    // ✅ INVENTORY — Bas yeh add karo
    {
        matcher: (url) => {
            if (url.length === 0) return null;
            const path = url[0].path.toLowerCase();

            const inventoryModules = [
                'sku-management',
                'product-master',
                'bin-management',
                'grn',
                'pick-pack',
                'returns',
                'marketplace-mapping',
                'reports',
                'inventory-dashboard',
                'settings'
            ];

            if (inventoryModules.includes(path)) return { consumed: [url[0]] };
            return null;
        },
        children: [
            {
                path: '**',
                loadComponent: () => import('./mfe-container/mfe-container.component')
                    .then(m => m.MfeContainerComponent),
                data: {
                    mfeUrl: 'http://localhost:3000/',  // Local
                    // mfeUrl: 'https://inventory.company.com/', // Production
                    title: 'Inventory',
                    isExternalApp: true  // flag — Next.js hai
                }
            }
        ]
    },
];
