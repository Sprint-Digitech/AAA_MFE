import { ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { forkJoin, Observable, of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import { BranchOption, CustomReportDef, CustomReportsService } from './custom-reports.service';
import { minutesToHm } from '../shared/utils/hours.util';
import {
  FieldDef, fieldFromKey, fullName, leaveBalanceFields, leaveDaysField, MONTHLY_SOURCES, payHeadField,
  SourceKey, SOURCE_LABEL, STATIC_FIELDS,
} from './custom-report-fields';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

interface FieldGroup { name: string; fields: FieldDef[]; }
interface Col { key: string; label: string; kind: string; }

/**
 * Custom Reports: users build any number of their own reports by picking fields from employee details,
 * monthly attendance, monthly salary (incl. every pay head) and leave balances. Reports are saved for the
 * whole company; data comes from the existing report APIs, so each user sees only what those already allow.
 */
@Component({
  selector: 'app-custom-reports',
  standalone: true,
  imports: [CommonModule, FormsModule, MatIconModule, MatTooltipModule],
  templateUrl: './custom-reports.component.html',
  styleUrl: './custom-reports.component.scss',
})
export class CustomReportsComponent implements OnInit {
  reports: CustomReportDef[] = [];
  selected: CustomReportDef | null = null;
  loadingList = true;
  listError = '';

  // field catalog
  private allFields: FieldDef[] = [...STATIC_FIELDS];
  private fieldMap = new Map<string, FieldDef>();
  groups: FieldGroup[] = [];
  fieldSearch = '';

  // editor
  editing = false;
  draft: CustomReportDef | null = null;
  draftFields: FieldDef[] = [];
  draftSet = new Set<string>();
  saving = false;
  editorError = '';

  // run
  branches: BranchOption[] = [];
  branchId = '';
  monthOptions: { label: string; month: string; year: string }[] = [];
  period = '';
  needsMonth = false;
  running = false;
  runError = '';
  warnings: string[] = [];
  columns: Col[] = [];
  private allRows: any[][] = [];
  rows: any[][] = [];
  rowSearch = '';
  sortIndex = -1;
  sortDesc = false;
  ranFor = '';

  constructor(private api: CustomReportsService, private cdr: ChangeDetectorRef, private route: ActivatedRoute, private router: Router) {}

  ngOnInit(): void {
    const now = new Date();
    for (let i = 0; i < 24; i++) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      this.monthOptions.push({ label: `${MONTHS[d.getMonth()]} ${d.getFullYear()}`, month: MONTHS[d.getMonth()], year: String(d.getFullYear()) });
    }
    this.period = this.monthOptions[1].label; // last month: usually the one being checked / paid

    forkJoin({
      branches: this.api.branches(),
      leaveTypes: this.api.leaveTypes(),
      payHeads: this.api.payHeads(),
    }).subscribe(({ branches, leaveTypes, payHeads }) => {
      this.branches = branches;
      this.allFields = [
        ...STATIC_FIELDS,
        ...payHeads.map((p) => payHeadField(p.name, p.display, p.type)),
        ...leaveTypes.map((t) => leaveDaysField(t)),
        ...leaveTypes.flatMap((t) => leaveBalanceFields(t)),
      ];
      this.rebuildCatalog();
    });
    this.rebuildCatalog();
    this.loadReports();
  }

  // ---------- list ----------
  loadReports(selectId?: string): void {
    this.loadingList = true;
    this.api.list().subscribe({
      next: (list) => {
        this.reports = list;
        this.loadingList = false;
        this.listError = '';
        const id = selectId ?? this.route.snapshot.queryParamMap.get('id') ?? this.selected?.id;
        const pick = list.find((r) => r.id === id) ?? null;
        if (pick) this.select(pick); else if (this.selected && !pick) this.selected = null;
        this.cdr.markForCheck();
      },
      error: () => {
        this.loadingList = false;
        this.listError = 'Could not load saved reports.';
      },
    });
  }

  select(r: CustomReportDef): void {
    if (this.editing) return;
    if (this.selected?.id !== r.id) this.clearResults();
    this.selected = r;
    this.needsMonth = this.sourcesOf(r.fields).some((s) => MONTHLY_SOURCES.includes(s));
    this.router.navigate([], { queryParams: { id: r.id }, replaceUrl: true });
  }

  // ---------- catalog ----------
  private rebuildCatalog(): void {
    this.fieldMap = new Map(this.allFields.map((f) => [f.key, f]));
    this.filterCatalog();
    if (this.draft) this.draftFields = this.draft.fields.map((k) => this.field(k)).filter((f): f is FieldDef => !!f);
  }

  field(key: string): FieldDef | null {
    return this.fieldMap.get(key) ?? fieldFromKey(key);
  }

  filterCatalog(): void {
    const q = this.fieldSearch.trim().toLowerCase();
    const byGroup = new Map<string, FieldDef[]>();
    for (const f of this.allFields) {
      if (q && !f.label.toLowerCase().includes(q) && !f.group.toLowerCase().includes(q)) continue;
      if (!byGroup.has(f.group)) byGroup.set(f.group, []);
      byGroup.get(f.group)!.push(f);
    }
    this.groups = [...byGroup.entries()].map(([name, fields]) => ({ name, fields }));
  }

  // ---------- editor ----------
  newReport(): void {
    const n = this.reports.length + 1;
    let name = `Custom Report ${n}`;
    for (let i = n; this.reports.some((r) => r.name === name); i++) name = `Custom Report ${i + 1}`;
    this.startEdit({ id: newId(), name, fields: ['core.code', 'core.name', 'core.department', 'core.designation'] });
  }

  edit(): void {
    if (this.selected) this.startEdit({ ...this.selected, fields: [...this.selected.fields] });
  }

  duplicate(): void {
    if (!this.selected) return;
    this.startEdit({ ...this.selected, id: newId(), name: `${this.selected.name} (copy)`, fields: [...this.selected.fields], createdBy: undefined });
  }

  private startEdit(def: CustomReportDef): void {
    this.draft = def;
    this.draftSet = new Set(def.fields);
    this.draftFields = def.fields.map((k) => this.field(k)).filter((f): f is FieldDef => !!f);
    this.editing = true;
    this.editorError = '';
    this.fieldSearch = '';
    this.filterCatalog();
  }

  toggleField(f: FieldDef): void {
    if (this.draftSet.has(f.key)) this.removeField(f.key);
    else {
      this.draftSet.add(f.key);
      this.draftFields = [...this.draftFields, f];
    }
  }

  addGroup(g: FieldGroup): void {
    const add = g.fields.filter((f) => !this.draftSet.has(f.key));
    add.forEach((f) => this.draftSet.add(f.key));
    this.draftFields = [...this.draftFields, ...add];
  }

  removeField(key: string): void {
    this.draftSet.delete(key);
    this.draftFields = this.draftFields.filter((f) => f.key !== key);
  }

  move(i: number, dir: -1 | 1): void {
    const j = i + dir;
    if (j < 0 || j >= this.draftFields.length) return;
    const next = [...this.draftFields];
    [next[i], next[j]] = [next[j], next[i]];
    this.draftFields = next;
  }

  cancelEdit(): void {
    this.editing = false;
    this.draft = null;
  }

  save(): void {
    if (!this.draft) return;
    const name = (this.draft.name || '').trim();
    if (!name) { this.editorError = 'Give the report a name.'; return; }
    if (!this.draftFields.length) { this.editorError = 'Pick at least one field.'; return; }
    if (this.reports.some((r) => r.id !== this.draft!.id && r.name.trim().toLowerCase() === name.toLowerCase())) {
      this.editorError = 'Another report already has this name.'; return;
    }
    const user = currentUser();
    const def: CustomReportDef = {
      ...this.draft,
      name,
      description: (this.draft.description || '').trim() || undefined,
      fields: this.draftFields.map((f) => f.key),
      createdBy: this.draft.createdBy || user,
      modifiedBy: user,
      modifiedOn: new Date().toISOString(),
    };
    this.saving = true;
    this.api.upsert(def).subscribe({
      next: (list) => {
        this.saving = false;
        this.editing = false;
        this.draft = null;
        this.reports = list;
        this.clearResults();
        this.selected = null;
        this.select(list.find((r) => r.id === def.id) ?? def);
      },
      error: () => { this.saving = false; this.editorError = 'Could not save the report. Try again.'; },
    });
  }

  remove(): void {
    if (!this.selected || !confirm(`Delete "${this.selected.name}" for everyone in the company?`)) return;
    const id = this.selected.id;
    this.api.remove(id).subscribe({
      next: (list) => { this.reports = list; this.selected = null; this.clearResults(); this.router.navigate([], { queryParams: {}, replaceUrl: true }); },
      error: () => alert('Could not delete the report. Try again.'),
    });
  }

  // ---------- run ----------
  private sourcesOf(keys: string[]): SourceKey[] {
    const s = new Set<SourceKey>();
    keys.forEach((k) => { const f = this.field(k); if (f) s.add(f.source); });
    return [...s];
  }

  run(): void {
    const r = this.selected;
    if (!r) return;
    const fields = r.fields.map((k) => this.field(k)).filter((f): f is FieldDef => !!f);
    let sources = this.sourcesOf(r.fields).filter((s) => s !== 'core');
    if (!sources.length) sources = ['employee']; // only basic fields: list every employee
    const p = this.monthOptions.find((m) => m.label === this.period) ?? this.monthOptions[1];
    const branchIds = this.branchId ? [this.branchId] : this.branches.map((b) => b.id);

    this.running = true;
    this.runError = '';
    this.warnings = [];
    const safe = (src: SourceKey, obs: Observable<any[]>) => obs.pipe(catchError((e) => {
      this.warnings.push(`${SOURCE_LABEL[src]} could not be loaded${e?.status === 403 ? ' (no access)' : ''} - those columns are empty.`);
      return of([] as any[]);
    }));
    const calls: Record<string, Observable<any[]>> = {};
    if (sources.includes('employee')) calls['employee'] = safe('employee', this.api.employees(this.branchId));
    if (sources.includes('attendance')) calls['attendance'] = safe('attendance', this.api.attendance(branchIds, p.month, p.year));
    if (sources.includes('salary')) calls['salary'] = safe('salary', this.api.salary(branchIds, p.month, p.year));
    if (sources.includes('leave')) calls['leave'] = safe('leave', this.api.leaveBalances(this.branchId));

    forkJoin(calls).pipe(map((data) => this.join(data, fields))).subscribe({
      next: (rows) => {
        this.columns = fields.map((f) => ({ key: f.key, label: f.label, kind: f.kind || 'text' }));
        this.allRows = rows;
        this.sortIndex = -1;
        this.applyView();
        const branch = this.branches.find((b) => b.id === this.branchId)?.companyBranchName || 'All branches';
        this.ranFor = this.needsMonth ? `${branch} · ${p.label}` : branch;
        this.running = false;
        this.cdr.markForCheck();
      },
      error: () => { this.running = false; this.runError = 'Could not run the report.'; },
    });
  }

  /** Joins every loaded source by employee and reads each column. */
  private join(data: Record<string, any[]>, fields: FieldDef[]): any[][] {
    interface Bucket { core: any; employee?: any; attendance?: any; salary?: any; leave: any[]; }
    const buckets = new Map<string, Bucket>();
    const bucket = (id: any): Bucket | null => {
      if (!id) return null;
      const k = String(id).toLowerCase();
      if (!buckets.has(k)) buckets.set(k, { core: {}, leave: [] });
      return buckets.get(k)!;
    };
    const fill = (core: any, v: Record<string, any>) => Object.entries(v).forEach(([k, x]) => {
      if ((core[k] === undefined || core[k] === null || core[k] === '') && x !== undefined && x !== null && x !== '') core[k] = x;
    });

    for (const r of data['employee'] || []) {
      const e = r.employeeBasicDetail ?? {};
      const bk = bucket(r.employeeId || e.employeeId); if (!bk) continue;
      bk.employee = r;
      fill(bk.core, { code: e.employeeCode, name: fullName(e), department: e.departmentName, designation: e.designationName, branch: e.companyBranchName, doj: e.dateOfJoining, manager: e.managerName });
    }
    for (const r of data['salary'] || []) {
      const e = r.employeeBasicDetail ?? {};
      const bk = bucket(r.employeeId || e.employeeId); if (!bk) continue;
      bk.salary = mergeSalary(bk.salary, r);
      fill(bk.core, { code: e.employeeCode, name: fullName(e), department: e.departmentName, designation: e.designationName, branch: e.companyBranchName, doj: e.dateOfJoining, manager: e.managerName });
    }
    for (const r of data['attendance'] || []) {
      const bk = bucket(r.employeeId); if (!bk) continue;
      bk.attendance = r;
      fill(bk.core, { code: r.employeeCode, name: r.employeeName, department: r.departmentName, designation: r.designationName, doj: r.dateOfJoining, manager: r.managerName });
    }
    for (const r of data['leave'] || []) {
      const bk = bucket(r.employeeId); if (!bk) continue;
      bk.leave.push(r);
      fill(bk.core, { code: r.employeeCode, name: r.employeeName, department: r.departmentName, designation: r.designationName, branch: r.branchName });
    }
    const branchName = this.branches.find((b) => b.id === this.branchId)?.companyBranchName;
    const out: any[][] = [];
    for (const bk of buckets.values()) {
      if (!bk.core.branch && branchName) bk.core.branch = branchName;
      out.push(fields.map((f) => {
        const src = f.source === 'core' ? bk.core : f.source === 'leave' ? bk.leave : (bk as any)[f.source];
        if (src === undefined) return null;
        try { return format(f.get(src), f.kind); } catch { return null; }
      }));
    }
    const codeCol = fields.findIndex((f) => f.key === 'core.code');
    if (codeCol >= 0) out.sort((a, c) => String(a[codeCol] ?? '').localeCompare(String(c[codeCol] ?? ''), undefined, { numeric: true }));
    return out;
  }

  sort(i: number): void {
    if (this.sortIndex === i) this.sortDesc = !this.sortDesc; else { this.sortIndex = i; this.sortDesc = false; }
    this.applyView();
  }

  applyView(): void {
    const q = this.rowSearch.trim().toLowerCase();
    let rows = q ? this.allRows.filter((r) => r.some((v) => v !== null && String(v).toLowerCase().includes(q))) : [...this.allRows];
    if (this.sortIndex >= 0) {
      const i = this.sortIndex, dir = this.sortDesc ? -1 : 1;
      rows = rows.sort((a, c) => {
        const x = a[i], y = c[i];
        if (x === null || x === undefined || x === '') return 1;
        if (y === null || y === undefined || y === '') return -1;
        return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true })) * dir;
      });
    }
    this.rows = rows;
    this.totalRow = this.totals();
  }

  /** Column totals of the visible rows (number columns only); kept in a field, not a template getter. */
  totalRow: (number | string | null)[] = [];
  hasTotals(): boolean { return this.totalRow.some((x) => x !== null); }

  private totals(): (number | string | null)[] {
    return this.columns.map((c, i) => {
      if (c.kind === 'hours') {
        // cells are H:MM text: sum them in minutes
        const mins = this.rows.reduce((s, r) => {
          const m = /^(-?)(\d+):(\d{2})$/.exec(String(r[i] ?? ''));
          return s + (m ? (m[1] ? -1 : 1) * (+m[2] * 60 + +m[3]) : 0);
        }, 0);
        return minutesToHm(mins);
      }
      return c.kind === 'number' && !c.key.startsWith('core.')
        ? Math.round(this.rows.reduce((s, r) => s + (typeof r[i] === 'number' ? r[i] : 0), 0) * 100) / 100
        : null;
    });
  }

  private clearResults(): void {
    this.columns = []; this.allRows = []; this.rows = []; this.totalRow = []; this.warnings = []; this.runError = ''; this.ranFor = ''; this.rowSearch = '';
  }

  // ---------- export ----------
  async exportExcel(): Promise<void> {
    if (!this.selected || !this.columns.length) return;
    const ExcelJS: any = (await import('exceljs')).default ?? (await import('exceljs'));
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet(safeSheet(this.selected.name));
    ws.addRow([this.selected.name]).font = { bold: true, size: 13 };
    ws.addRow([this.ranFor]).font = { italic: true, color: { argb: 'FF666666' } };
    ws.addRow([]);
    const head = ws.addRow(this.columns.map((c) => c.label));
    head.font = { bold: true };
    head.eachCell((cell: any) => { cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE8EEF7' } }; });
    this.rows.forEach((r) => ws.addRow(r));
    const t = this.totalRow;
    if (t.some((x) => x !== null)) ws.addRow(t.map((x, i) => (i === 0 && x === null ? 'Total' : x))).font = { bold: true };
    ws.views = [{ state: 'frozen', ySplit: 4 }];
    ws.autoFilter = { from: { row: 4, column: 1 }, to: { row: 4, column: this.columns.length } };
    this.columns.forEach((c, i) => {
      const width = Math.min(40, Math.max(c.label.length, ...this.rows.slice(0, 200).map((r) => String(r[i] ?? '').length)) + 2);
      ws.getColumn(i + 1).width = width;
    });
    const buf = await wb.xlsx.writeBuffer();
    download(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `${fileName(this.selected.name, this.ranFor)}.xlsx`);
  }

  exportCsv(): void {
    if (!this.selected || !this.columns.length) return;
    const esc = (v: any) => { const s = v === null || v === undefined ? '' : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    const lines = [this.columns.map((c) => esc(c.label)).join(','), ...this.rows.map((r) => r.map(esc).join(','))];
    download(new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }), `${fileName(this.selected.name, this.ranFor)}.csv`);
  }

  sourceSummary(r: CustomReportDef): string {
    return this.sourcesOf(r.fields).filter((s) => s !== 'core').map((s) => SOURCE_LABEL[s]).join(', ') || SOURCE_LABEL.core;
  }

  trackByKey = (_: number, f: FieldDef) => f.key;
  trackById = (_: number, r: CustomReportDef) => r.id;
  trackByIndex = (i: number) => i;
}

// ---------- helpers ----------
function mergeSalary(prev: any, r: any): any {
  const heads: Record<string, number> = { ...(prev?.__payHeads || {}) };
  let earnings = prev?.__earnings || 0, deductions = prev?.__deductions || 0;
  for (const d of r.salaryDetailFieldDtos || []) {
    const ph = d.payHead || {};
    const name = String(ph.payHeadName || '').trim().toLowerCase();
    if (!name) continue;
    const amount = Number(d.amount || 0);
    heads[name] = Math.round(((heads[name] || 0) + amount) * 100) / 100;
    // Totals as the salary slip shows them: only pay heads shown on the slip (PF employer share etc. are not).
    if (String(ph.includeInSalarySlip ?? 'true').toLowerCase() !== 'true') continue;
    if (/^earning/i.test(ph.payHeadType || '')) earnings += amount;
    else if (/^deduction/i.test(ph.payHeadType || '')) deductions += amount;
  }
  const base = prev ?? r;
  return {
    ...base,
    __payHeads: heads,
    __earnings: Math.round(earnings * 100) / 100,
    __deductions: Math.round(deductions * 100) / 100,
    __net: Math.round((earnings - deductions) * 100) / 100,
  };
}

function format(v: any, kind?: string): any {
  if (v === undefined || v === null || v === '') return null;
  if (kind === 'number') { const n = Number(v); return isNaN(n) ? v : Math.round(n * 100) / 100; }
  if (kind === 'hours') { const n = Number(v); return isNaN(n) ? v : minutesToHm(n); }
  if (kind === 'date') {
    const s = String(v);
    if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
      const d = new Date(s.slice(0, 10) + 'T00:00:00');
      if (!isNaN(d.getTime()) && d.getFullYear() > 1900) return `${String(d.getDate()).padStart(2, '0')}-${MONTHS[d.getMonth()].slice(0, 3)}-${d.getFullYear()}`;
      return null;
    }
    return s;
  }
  return typeof v === 'string' ? v.trim() : v;
}

function newId(): string {
  return (crypto as any)?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function currentUser(): string {
  try {
    const u = JSON.parse(sessionStorage.getItem('user') || '{}');
    return u.name || u.userName || u.email || u.Email || '';
  } catch { return ''; }
}

function safeSheet(name: string): string {
  return (name.replace(/[\\/?*[\]:]/g, ' ').trim() || 'Report').slice(0, 31);
}

function fileName(name: string, suffix: string): string {
  return `${name} ${suffix}`.replace(/[\\/:*?"<>|·]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function download(blob: Blob, name: string): void {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
