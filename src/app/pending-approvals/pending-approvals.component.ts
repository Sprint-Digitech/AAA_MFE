import { ChangeDetectorRef, Component, HostListener, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { forkJoin, of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import { BlockedRequest, PendingApprovalsService, PendingChange, PendingDetails } from './pending-approvals.service';
import { NotificationService } from '../shared/services/notification.service';

type Tab = 'Pending' | 'Approved' | 'Rejected' | 'Blocked' | 'All';

/** A request prepared once for display: every detail is shown in the list, no View dialog (z136). */
/** z137: a value with what it was before the request; changed = the request alters it. */
interface Cell { v: string; before: string | null; changed: boolean; }
interface Field { label: string; value: string; before: string | null; changed: boolean; }
interface Compare { title: string; items: { label: string; before: string; after: string; changed: boolean }[]; }
interface DetailView { fields: Field[]; cols: string[]; table: Cell[][]; compare: Compare[]; employees: string; beforeFrom: string; text: string; }

interface Row extends DetailView {
  c: PendingChange;
  key: string;
  type: string;
  error: string;
  actionable: boolean;
}

interface BlockedRow extends DetailView { b: BlockedRequest; key: string; type: string; }

/**
 * Approvals (z135 maker-checker, z136 single screen). Changes made by HR / admins in a gated company wait here
 * until an approver (MD / heads) approves them. Approvers see every request, can approve or reject many at once,
 * unblock requests that were rejected too often and set that limit. Everyone else sees and can cancel their own.
 */
@Component({
  selector: 'app-pending-approvals',
  standalone: true,
  imports: [CommonModule, FormsModule, MatIconModule, MatTooltipModule],
  templateUrl: './pending-approvals.component.html',
  styleUrls: ['./pending-approvals.component.scss'],
})
export class PendingApprovalsComponent implements OnInit {
  tabs: Tab[] = ['Pending', 'Approved', 'Rejected', 'All'];
  tab: Tab = 'Pending';
  type = '';
  types: string[] = [];
  search = '';
  isApprover = false;
  loading = false;
  failedSources: string[] = [];

  rows: Row[] = [];
  filtered: Row[] = [];
  blockedRows: BlockedRow[] = [];
  blockedFiltered: BlockedRow[] = [];

  selected = new Set<string>();
  busyKey = '';
  bulkBusy = false;

  maxAttempts = 2;
  maxAttemptsSaved = 2;
  savingMax = false;

  rejecting: Row[] | null = null;
  rejectReason = '';

  private names: Record<string, string> = {};

  constructor(
    private svc: PendingApprovalsService,
    private notify: NotificationService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    forkJoin({
      c: this.svc.count().pipe(catchError(() => of({ count: 0, isApprover: false }))),
      n: this.svc.employeeNames(),
    }).subscribe(({ c, n }) => {
      this.isApprover = c.isApprover;
      this.names = n || {};
      if (this.isApprover) {
        this.tabs = ['Pending', 'Approved', 'Rejected', 'Blocked', 'All'];
        this.svc.getMaxAttempts().subscribe((m) => { this.maxAttempts = this.maxAttemptsSaved = m; this.cdr.markForCheck(); });
      }
      this.load();
    });
  }

  /** A change was just sent for approval somewhere in the app: refresh the list. */
  @HostListener('window:fv-pending-approval')
  onNewPending(): void {
    if (!this.loading) this.load();
  }

  when(v?: string | null): Date | null {
    if (!v) return null;
    const s = /[zZ]|[+-]\d\d:?\d\d$/.test(v) ? v : v + 'Z';
    const d = new Date(s);
    return isNaN(d.getTime()) ? null : d;
  }

  setTab(t: Tab): void {
    if (this.tab === t) return;
    this.tab = t;
    this.type = '';
    this.selected.clear();
    this.load();
  }

  setType(t: string): void {
    this.type = this.type === t ? '' : t;
    this.applyFilter();
  }

  load(): void {
    this.loading = true;
    this.selected.clear();
    if (this.tab === 'Blocked') {
      this.svc.blocked().subscribe({
        next: (list) => {
          this.blockedRows = list.map((b) => ({ b, key: `${b.source}:${b.dedupeKey}`, type: this.typeOf(b.summary), ...this.view(b.details, b.employeeIds) }));
          this.rows = [];
          this.finishLoad([]);
        },
        error: () => this.finishLoad([]),
      });
      return;
    }
    const status = this.tab === 'All' ? '' : this.tab;
    this.svc.list(status).subscribe({
      next: (res) => {
        this.rows = res.rows.map((c) => this.toRow(c));
        this.blockedRows = [];
        this.finishLoad(res.failed);
      },
      error: () => this.finishLoad([]),
    });
  }

  private finishLoad(failed: string[]): void {
    this.failedSources = failed;
    this.loading = false;
    const all = this.tab === 'Blocked' ? this.blockedRows.map((r) => r.type) : this.rows.map((r) => r.type);
    this.types = Array.from(new Set(all)).sort();
    if (this.type && !this.types.includes(this.type)) this.type = '';
    this.applyFilter();
  }

  applyFilter(): void {
    const q = this.search.trim().toLowerCase();
    const hit = (type: string, text: string) => (!this.type || type === this.type) && (!q || text.toLowerCase().includes(q));
    this.filtered = this.rows.filter((r) => hit(r.type, [r.c.summary, r.c.makerEmail, r.c.source, r.text].join(' ')));
    this.blockedFiltered = this.blockedRows.filter((r) => hit(r.type, [r.b.summary, r.b.makerEmail, r.b.source, r.text].join(' ')));
    for (const k of Array.from(this.selected)) if (!this.filtered.some((r) => r.key === k && r.actionable)) this.selected.delete(k);
    this.cdr.markForCheck();
  }


  // ---------- display helpers (computed once per load, never in getters) ----------

  private typeOf(summary: string): string {
    const s = (summary || '').replace(/^bulk\s+(?!employee)/i, '').trim();
    const cut = s.split(/\s+[-–—:(]\s*|\s+for\s+\d/i)[0];
    return cut || s || 'Request';
  }

  private name(id: string): string {
    const k = (id || '').trim().toLowerCase();
    return this.names[k] || (k ? 'Employee' : '');
  }

  private view(d: PendingDetails | null | undefined, employeeIds: string): DetailView {
    // z155: the server sends names it resolved itself; the approver's own employee list can be scoped.
    for (const [k, v] of Object.entries(d?.names || {})) {
      const key = (k || '').trim().toLowerCase();
      if (key && v && !this.names[key]) this.names[key] = v;
    }
    const str = (x: any) => (x == null ? '' : String(x));
    const same = (x: string, y: string) => x.trim().toLowerCase() === y.trim().toLowerCase();
    const fields: Field[] = (d?.fields || [])
      .filter((f) => (f.value !== '' && f.value != null) || (f.before != null && f.before !== ''))
      .map((f) => {
        const before = f.before == null ? null : str(f.before);
        return { label: f.label, value: str(f.value), before, changed: before != null && !same(before, str(f.value)) };
      });
    const rows = d?.rows || [];
    const cols: string[] = [];
    let hasEmp = false;
    const add = (k: string) => { if (k !== 'employeeId' && k !== 'before' && !cols.includes(k)) cols.push(k); };
    for (const r of rows) {
      if (r['employeeId'] != null) hasEmp = true;
      for (const k of Object.keys(r)) add(k);
      const b = r['before'];
      if (b && typeof b === 'object') for (const k of Object.keys(b)) add(k);
    }
    // z143: employee upload rows already carry "Employee Name"; never add an id-based column.
    const named = cols.includes('Employee Name');
    if (named) hasEmp = false;
    const head = hasEmp ? ['Employee', ...cols] : cols;
    const table: Cell[][] = rows.map((r) => {
      const b = r['before'] && typeof r['before'] === 'object' ? r['before'] : null;
      const cells = cols.map((k): Cell => {
        const has = r[k] != null && r[k] !== '';
        const before = b && b[k] != null ? str(b[k]) : null;
        // No requested value but a known current one: that column is unchanged.
        const v = has ? str(r[k]) : before ?? '';
        return { v, before: has ? before : null, changed: has && before != null && !same(before, v) };
      });
      return hasEmp ? [{ v: this.name(str(r['employeeId'])), before: null, changed: false }, ...cells] : cells;
    });
    const compare: Compare[] = (d?.compare || []).map((c) => ({
      title: [c.employeeId ? this.name(c.employeeId) : '', c.title].filter((x) => !!x).join(' — '),
      items: (c.items || []).map((i) => ({ label: i.label, before: i.before || '—', after: i.after || '—', changed: !same(i.before || '', i.after || '') })),
    }));
    const ids = (employeeIds || '').split(/[,;\s]+/).filter((x) => !!x);
    const employees = hasEmp || named ? '' : ids.map((i) => this.name(i)).join(', ');
    const text = [
      employees,
      ...fields.map((f) => `${f.value} ${f.before ?? ''}`),
      ...table.map((r) => r.map((c) => `${c.v} ${c.before ?? ''}`).join(' ')),
      ...compare.map((c) => [c.title, ...c.items.map((i) => `${i.label} ${i.before} ${i.after}`)].join(' ')),
    ].join(' ');
    return { fields, cols: head, table, compare, employees, beforeFrom: d?.beforeFrom || '', text };
  }

  private toRow(c: PendingChange): Row {
    const v = this.view(c.details, c.employeeIds);
    const failed = c.status === 'Failed';
    let error = '';
    if (failed) {
      error = this.errorText(c.resultBody) || (c.resultStatus ? `The change could not be applied (HTTP ${c.resultStatus}).` : 'The change could not be applied.');
    }
    return {
      c, key: `${c.source}:${c.id}`, type: this.typeOf(c.summary), ...v, error,
      actionable: this.isApprover && (c.status === 'Pending' || failed),
    };
  }

  private errorText(body?: string | null): string {
    if (!body) return '';
    try {
      const j = JSON.parse(body);
      const m = j?.message || j?.Message || j?.title || j?.error || j?.detail;
      if (m) return String(m).slice(0, 300);
    } catch { /* not JSON */ }
    return body.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 300);
  }

  statusLabel(c: PendingChange): string {
    return c.status === 'Failed' ? 'Needs retry' : c.status === 'Processing' ? 'Applying' : c.status;
  }

  // ---------- selection ----------

  get actionableCount(): number {
    let n = 0;
    for (const r of this.filtered) if (r.actionable) n++;
    return n;
  }

  get allSelected(): boolean {
    const n = this.actionableCount;
    return n > 0 && this.selected.size === n;
  }

  toggle(r: Row): void {
    if (!r.actionable) return;
    if (this.selected.has(r.key)) this.selected.delete(r.key); else this.selected.add(r.key);
  }

  toggleAll(): void {
    if (this.allSelected) { this.selected.clear(); return; }
    for (const r of this.filtered) if (r.actionable) this.selected.add(r.key);
  }

  private selectedRows(): Row[] {
    return this.filtered.filter((r) => r.actionable && this.selected.has(r.key));
  }

  // ---------- actions ----------

  approve(r: Row): void {
    this.busyKey = r.key;
    this.svc.approve(r.c).subscribe({
      next: () => { this.notify.showSuccess(`${r.type} approved and applied.`); this.decided(); },
      error: (e) => { this.notify.showError(this.msg(e, 'Could not approve.'), 'Close', 7000); this.decided(); },
    });
  }

  approveSelected(): void {
    const list = this.selectedRows();
    if (!list.length) return;
    this.runBulk(list, (r) => this.svc.approve(r.c), 'approved');
  }

  openReject(list: Row[]): void {
    if (!list.length) return;
    this.rejecting = list;
    this.rejectReason = '';
  }

  rejectSelected(): void {
    this.openReject(this.selectedRows());
  }

  confirmReject(): void {
    const list = this.rejecting || [];
    const reason = this.rejectReason.trim();
    if (!reason) { this.notify.showError('Please give a reason for rejecting.', 'Close', 5000); return; }
    this.rejecting = null;
    if (list.length === 1) {
      const r = list[0];
      this.busyKey = r.key;
      this.svc.reject(r.c, reason).subscribe({
        next: () => { this.notify.showSuccess(`${r.type} rejected.`); this.decided(); },
        error: (e) => { this.notify.showError(this.msg(e, 'Could not reject.'), 'Close', 7000); this.decided(); },
      });
      return;
    }
    this.runBulk(list, (r) => this.svc.reject(r.c, reason), 'rejected');
  }

  /** Runs one call per request, one after another, so the services apply them in order. */
  private runBulk(list: Row[], call: (r: Row) => any, verb: string): void {
    this.bulkBusy = true;
    let ok = 0;
    const errors: string[] = [];
    const next = (i: number) => {
      if (i >= list.length) {
        this.bulkBusy = false;
        if (ok) this.notify.showSuccess(`${ok} request${ok === 1 ? '' : 's'} ${verb}.`);
        if (errors.length) this.notify.showError(`${errors.length} could not be ${verb}: ${errors.slice(0, 3).join('; ')}`, 'Close', 9000);
        this.decided();
        return;
      }
      const r = list[i];
      this.busyKey = r.key;
      call(r).subscribe({
        next: () => { ok++; next(i + 1); },
        error: (e: any) => { errors.push(`${r.type}: ${this.msg(e, 'failed')}`); next(i + 1); },
      });
    };
    next(0);
  }

  cancel(r: Row): void {
    this.busyKey = r.key;
    this.svc.cancel(r.c).subscribe({
      next: () => { this.notify.showSuccess('Request cancelled.'); this.decided(); },
      error: (e) => { this.notify.showError(this.msg(e, 'Could not cancel.'), 'Close', 7000); this.decided(); },
    });
  }

  unblock(r: BlockedRow): void {
    this.busyKey = r.key;
    this.svc.unblock(r.b).subscribe({
      next: () => { this.notify.showSuccess('Unblocked. The request can be sent again.'); this.decided(); },
      error: (e) => { this.notify.showError(this.msg(e, 'Could not unblock.'), 'Close', 7000); this.decided(); },
    });
  }

  saveMaxAttempts(): void {
    const n = Math.round(Number(this.maxAttempts));
    if (!(n >= 1 && n <= 10)) { this.notify.showError('Enter a number from 1 to 10.', 'Close', 5000); return; }
    this.savingMax = true;
    this.svc.setMaxAttempts(n).subscribe((res) => {
      this.savingMax = false;
      if (res.failed.length) this.notify.showError(`Not saved in: ${res.failed.join(', ')}`, 'Close', 7000);
      else { this.maxAttempts = this.maxAttemptsSaved = n; this.notify.showSuccess('Limit saved.'); }
      this.cdr.markForCheck();
    });
  }

  private decided(): void {
    this.busyKey = '';
    window.dispatchEvent(new CustomEvent('fv-pending-approval-decided'));
    this.load();
  }

  private msg(e: any, fallback: string): string {
    const b = e?.error;
    if (typeof b === 'string') return this.errorText(b) || fallback;
    return b?.message || b?.Message || b?.title || fallback;
  }

  trackRow = (_: number, r: Row) => r.key;
  trackBlocked = (_: number, r: BlockedRow) => r.key;
}
