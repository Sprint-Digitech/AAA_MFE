import { Component, OnInit, OnDestroy, HostListener, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Subscription, debounceTime } from 'rxjs';
import {
  CompanySwitcherService,
  ActiveCompany
} from '../../services/company-switcher.service';
import {
  HrmsAuthzService,
  AccessibleCompanyDto
} from '../../services/hrms-authz.service';

@Component({
  standalone: true,
  selector: 'app-company-switcher',
  imports: [CommonModule, MatIconModule, MatTooltipModule],
  templateUrl: './company-switcher.component.html',
  styleUrls: ['./company-switcher.component.scss']
})
export class CompanySwitcherComponent implements OnInit, OnDestroy {

  companies: AccessibleCompanyDto[] = [];
  active: ActiveCompany | null = null;
  showDropdown = false;
  loading = false;

  private sub?: Subscription;

  constructor(
    private switcherSvc: CompanySwitcherService,
    private authzSvc: HrmsAuthzService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.sub = this.switcherSvc.active$.subscribe(a => {
      this.active = a;
      this.cdr.markForCheck();
    });
    // A company/branch/role save anywhere in the shell -> re-read the list (debounced: one
    // screen often saves several related records in a row).
    this.sub.add(this.switcherSvc.companiesChanged$.pipe(debounceTime(800)).subscribe(() => this.loadCompanies()));
    this.loadCompanies();
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }

  get displayName(): string {
    if (this.active?.hrmsCompanyId === '') return 'All Companies';
    return this.active?.companyName ?? 'Select Company';
  }

  get isAllSelected(): boolean {
    return this.active?.hrmsCompanyId === '';
  }

  selectAll(): void {
    if (!this.companies.length) return;
    const first = this.companies[0];
    const allBranches = this.companies.flatMap(c => c.branches.map(b => ({
      hrmsbranchId: b.hrmsBranchId,
      branchName: b.branchName,
      branchCode: b.branchCode
    })));
    const allCompany: ActiveCompany = {
      hrmsCompanyId: '',          // empty = "all companies" sentinel
      companyName: 'All Companies',
      companyLogo: first.companyLogo ?? null,   // header shows the first company's logo + the group name
      hrmsGroupId: first.hrmsGroupId,
      groupName: first.groupName,
      branches: allBranches,
      roleName: first.roleName,
      selectedBranchId: null,
      selectedBranchName: null,
    };
    this.switcherSvc.switchTo(allCompany);
    this.showDropdown = false;
    this.cdr.markForCheck();
  }

  get activeBranchLabel(): string | null {
    return this.active?.selectedBranchName ?? null;
  }

  /** True if the user can switch between companies. */
  get canSwitchCompany(): boolean {
    return this.companies.length > 1;
  }

  /** True if the active company has more than one branch (branch-level switching possible). */
  get canSwitchBranch(): boolean {
    return (this.active?.branches?.length ?? 0) > 1;
  }

  /** True if the dropdown should open at all. */
  get canOpenDropdown(): boolean {
    return this.canSwitchCompany || this.canSwitchBranch;
  }

  /** Used for the company-count badge. */
  get hasMultiple(): boolean {
    return this.canSwitchCompany;
  }

  toggleDropdown(event: Event): void {
    event.stopPropagation();
    if (!this.canOpenDropdown) return;
    this.showDropdown = !this.showDropdown;
  }

  selectCompany(co: AccessibleCompanyDto): void {
    const active: ActiveCompany = {
      hrmsCompanyId: co.hrmsCompanyId,
      companyName: co.companyName,
      companyCode: co.companyCode,
      companyLogo: co.companyLogo ?? null,
      hrmsGroupId: co.hrmsGroupId,
      groupName: co.groupName,
      branches: co.branches.map(b => ({
        hrmsbranchId: b.hrmsBranchId,
        branchName: b.branchName,
        branchCode: b.branchCode
      })),
      departmentIds: co.departmentIds,
      departmentNames: co.departmentNames,
      roleName: co.roleName,
      selectedBranchId: null,   // reset to all branches on company switch
      selectedBranchName: null
    };
    this.switcherSvc.switchTo(active);
    this.showDropdown = false;
    this.cdr.markForCheck();
  }

  selectBranch(branchId: string | null, branchName: string | null): void {
    this.switcherSvc.switchBranch(branchId, branchName);
    if (!this.canSwitchCompany) {
      this.showDropdown = false;
    }
    this.cdr.markForCheck();
  }

  isSelectedCompany(co: AccessibleCompanyDto): boolean {
    return !this.isAllSelected && this.active?.hrmsCompanyId === co.hrmsCompanyId;
  }

  isSelectedBranch(branchId: string | null): boolean {
    const sel = this.active?.selectedBranchId ?? null;
    return sel === branchId;
  }

  @HostListener('document:click')
  onDocumentClick(): void {
    if (this.showDropdown) {
      this.showDropdown = false;
      this.cdr.markForCheck();
    }
  }

  /**
   * A branch added to / removed from the selected company changes the data scope (the
   * X-Hrms-Branch-Ids header), so re-apply the selection - otherwise the new branch's data
   * stays hidden until the next login. Only when the branch set actually changed.
   */
  private syncActiveBranches(fresh: { hrmsBranchId: string; branchName: string; branchCode?: string | null }[]): void {
    const current = this.active;
    if (!current) return;
    const ids = (list: string[]) => [...list].map(x => (x || '').toLowerCase()).sort().join(',');
    if (ids(current.branches.map(b => b.hrmsbranchId)) === ids(fresh.map(b => b.hrmsBranchId))) return;
    const stillThere = current.selectedBranchId && fresh.some(b => b.hrmsBranchId === current.selectedBranchId);
    this.switcherSvc.switchTo({
      ...current,
      branches: fresh.map(b => ({ hrmsbranchId: b.hrmsBranchId, branchName: b.branchName, branchCode: b.branchCode ?? undefined })),
      selectedBranchId: stillThere ? current.selectedBranchId : null,
      selectedBranchName: stillThere ? current.selectedBranchName : null,
    });
  }

  private loadCompanies(): void {
    this.loading = true;
    this.authzSvc.getMyCompanies().subscribe({
      next: data => {
        this.companies = data;
        // Auto-select first company on fresh login if nothing is already active
        if (!this.active && data.length > 0) {
          this.selectCompany(data[0]);
        } else if (this.active) {
          // A selection restored from the session may predate a logo/name change (or the
          // logo field existing at all), so refresh what the header shows from the fresh list.
          const all = this.active.hrmsCompanyId === '';
          const co = all ? data[0] : data.find(c => c.hrmsCompanyId === this.active!.hrmsCompanyId);
          if (co) {
            this.switcherSvc.refreshBranding({
              companyName: all ? 'All Companies' : co.companyName,
              companyLogo: co.companyLogo ?? null,
              groupName: co.groupName,
            });
            this.syncActiveBranches(all ? data.flatMap(c => c.branches) : co.branches);
          }
        }
        this.loading = false;
        this.cdr.markForCheck();
      },
      error: () => { this.loading = false; this.cdr.markForCheck(); }
    });
  }
}
