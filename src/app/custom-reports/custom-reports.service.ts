import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { Observable, forkJoin, of } from 'rxjs';
import { catchError, map, switchMap } from 'rxjs/operators';
import { EnvironmentUrlService } from '../shared/services/environment-url.service';

export interface CustomReportDef {
  id: string;
  name: string;
  description?: string;
  fields: string[];
  createdBy?: string;
  modifiedBy?: string;
  modifiedOn?: string;
}

export interface BranchOption {
  id: string;
  companyBranchName: string;
}

/** CAB's per-company report preference store; one entry per report (JSON), after a version marker. */
const STORE_KEY = 'CustomReports';
const MARKER = '__customReports_v1';

@Injectable({ providedIn: 'root' })
export class CustomReportsService {
  // Reports can be large: no full-screen loader (the page shows its own) and no 30 s timeout.
  private readonly quiet = new HttpHeaders({ 'X-Skip-Loader': 'true', 'X-Skip-Timeout': 'true' });

  constructor(private http: HttpClient, private env: EnvironmentUrlService) {}

  // ---------- saved reports (shared by everyone in the company) ----------
  list(): Observable<CustomReportDef[]> {
    return this.http.get<string[] | null>(`${this.env.salaryUrlAddress}/api/ReportColumnPreference/${STORE_KEY}`, { headers: this.quiet }).pipe(
      map((items) => (items || []).filter((x) => x !== MARKER).map((x) => {
        try { return JSON.parse(x) as CustomReportDef; } catch { return null; }
      }).filter((x): x is CustomReportDef => !!x && !!x.id)),
    );
  }

  /** Re-reads the stored list first, so a report someone else saved meanwhile is not lost. */
  upsert(report: CustomReportDef): Observable<CustomReportDef[]> {
    return this.list().pipe(switchMap((all) => {
      const i = all.findIndex((r) => r.id === report.id);
      const next = i >= 0 ? all.map((r) => (r.id === report.id ? report : r)) : [...all, report];
      return this.saveAll(next).pipe(map(() => next));
    }));
  }

  remove(id: string): Observable<CustomReportDef[]> {
    return this.list().pipe(switchMap((all) => {
      const next = all.filter((r) => r.id !== id);
      return this.saveAll(next).pipe(map(() => next));
    }));
  }

  private saveAll(reports: CustomReportDef[]): Observable<unknown> {
    const columns = [MARKER, ...reports.map((r) => JSON.stringify(r))];
    return this.http.put(`${this.env.salaryUrlAddress}/api/ReportColumnPreference/${STORE_KEY}`, { columns }, { headers: this.quiet });
  }

  // ---------- masters ----------
  branches(): Observable<BranchOption[]> {
    return this.http.get<BranchOption[]>(`${this.env.almsUrlAddress}/api/AttendenceSource/GetCompanyBranch`, { headers: this.quiet })
      .pipe(map(asArray), catchError(() => of([])));
  }

  leaveTypes(): Observable<string[]> {
    return this.http.get<any>(`${this.env.almsUrlAddress}/api/LeaveReports/Filters`, { headers: this.quiet }).pipe(
      map((f) => uniq((f?.leaveTypes || []).map((t: any) => String(t.name || '').trim()))),
      catchError(() => of([])),
    );
  }

  payHeads(): Observable<{ name: string; display: string; type: string }[]> {
    return this.http.get<any>(`${this.env.salaryUrlAddress}/api/CAB/GetPayHeadCommon`, { headers: this.quiet }).pipe(
      map((res) => {
        const seen = new Set<string>();
        return asArray(res)
          .filter((p) => p?.payHeadName)
          .sort((a, c) => (a.serialNumber ?? 999) - (c.serialNumber ?? 999))
          .map((p) => ({ name: String(p.payHeadName).trim(), display: String(p.payHeadDisplayName || p.payHeadName).trim(), type: String(p.payHeadType || '') }))
          .filter((p) => !seen.has(p.name.toLowerCase()) && !!seen.add(p.name.toLowerCase()));
      }),
      catchError(() => of([])),
    );
  }

  // ---------- data sources ('' branch = every branch the user can see) ----------
  employees(branchId: string): Observable<any[]> {
    const url = branchId
      ? `${this.env.essUrlAddress}/api/EmployeeReport/EmployeePersonalFiltered?branchId=${encodeURIComponent(branchId)}`
      : `${this.env.essUrlAddress}/api/EmployeeReport/EmployeeBasicDetailAndPersonalList`;
    return this.http.get<any>(url, { headers: this.quiet }).pipe(map(asArray));
  }

  attendance(branchIds: string[], month: string, year: string): Observable<any[]> {
    return this.perBranch(branchIds, (id) => this.http.get<any>(`${this.env.almsUrlAddress}/api/AttendenceSource/GetMonthlyAttendanceReport`,
      { params: new HttpParams().set('branchId', id).set('month', month).set('year', year), headers: this.quiet }).pipe(map(asArray)));
  }

  salary(branchIds: string[], month: string, year: string): Observable<any[]> {
    return this.perBranch(branchIds, (id) => this.http.get<any>(`${this.env.salaryUrlAddress}/api/Report/SalaryReportList`,
      { params: new HttpParams().set('branchId', id).set('month', month).set('salaryYear', year), headers: this.quiet }).pipe(map(asArray)));
  }

  leaveBalances(branchId: string): Observable<any[]> {
    let params = new HttpParams();
    if (branchId) params = params.set('branchId', branchId);
    return this.http.get<any>(`${this.env.almsUrlAddress}/api/LeaveReports/Balance`, { params, headers: this.quiet }).pipe(map(asArray));
  }

  private perBranch(branchIds: string[], call: (id: string) => Observable<any[]>): Observable<any[]> {
    if (!branchIds.length) return of([]);
    return forkJoin(branchIds.map((id) => call(id))).pipe(map((lists) => lists.flat()));
  }
}

function asArray(res: any): any[] {
  return Array.isArray(res) ? res : Array.isArray(res?.data) ? res.data : Array.isArray(res?.result) ? res.result : [];
}

function uniq(list: string[]): string[] {
  const seen = new Set<string>();
  return list.filter((x) => x && !seen.has(x.toLowerCase()) && !!seen.add(x.toLowerCase()));
}
