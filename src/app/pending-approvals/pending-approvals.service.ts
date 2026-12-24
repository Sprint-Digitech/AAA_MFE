import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { forkJoin, Observable, of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import { EnvironmentUrlService } from '../shared/services/environment-url.service';

/** One change held by the maker-checker gate (z135) in the Employee, ALMS or CAB service. */
export interface PendingChange {
  id: number;
  service: string;
  method: string;
  path: string;
  action: string;
  summary: string;
  makerEmail: string;
  employeeIds: string;
  employeeCount: number;
  status: string;
  approverEmail?: string | null;
  reason?: string | null;
  resultStatus?: number | null;
  resultBody?: string | null;
  createdUtc: string;
  decidedUtc?: string | null;
  dedupeKey?: string | null;
  /** Readable copy of the request: label/value fields plus a table of rows (z136). */
  details?: PendingDetails | null;
  /** Base URL of the service that holds the row (client-side only). */
  base: string;
  /** Short label of that service (client-side only). */
  source: string;
}

/** z137: `before` holds the value at request time, so approvers see current → requested. */
export interface PendingField { label: string; value: string; before?: string; }
export interface PendingCompare { title: string; employeeId: string; items: { label: string; before: string; after: string }[]; }
export interface PendingDetails { fields: PendingField[]; rows: Record<string, any>[]; compare?: PendingCompare[]; beforeFrom?: string; names?: Record<string, string>; }

/** A request blocked after too many rejections (z136). */
export interface BlockedRequest {
  dedupeKey: string; summary: string; service: string; makerEmail: string; employeeIds: string;
  rejected: number; lastRejectedUtc: string; lastReason?: string | null; lastId: number;
  details?: PendingDetails | null; base: string; source: string;
}

export interface PendingDetail { change: PendingChange; body: string | null; isJson: boolean; }

const QUIET = new HttpHeaders({ 'X-Skip-Loader': 'true', 'X-Skip-Timeout': 'true' });

@Injectable({ providedIn: 'root' })
export class PendingApprovalsService {
  constructor(private http: HttpClient, private env: EnvironmentUrlService) {}

  /** The three gated services; URLs that fall back to the same host are listed once. */
  get sources(): { base: string; source: string }[] {
    const all = [
      { base: this.env.essUrlAddress, source: 'Employee' },
      { base: this.env.almsUrlAddress, source: 'Attendance & Leave' },
      { base: this.env.salaryUrlAddress, source: 'Payroll' },
    ];
    const seen = new Set<string>();
    return all.filter((s) => {
      const k = (s.base || '').replace(/\/+$/, '').toLowerCase();
      if (!k || seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  }

  private url(base: string, tail = ''): string {
    return `${(base || '').replace(/\/+$/, '')}/api/PendingChanges${tail}`;
  }

  /** Approvers get every request; anyone else gets only their own. A failing service yields no rows. */
  list(status: string): Observable<{ rows: PendingChange[]; failed: string[] }> {
    const q = status ? `?status=${encodeURIComponent(status)}&take=200` : "?take=200";
    const calls = this.sources.map((s) =>
      this.http.get<any[]>(this.url(s.base, q), { headers: QUIET }).pipe(
        map((rows) => ({ ok: true, s, rows: (rows || []).map((r) => this.norm(r, s)) })),
        catchError(() => of({ ok: false, s, rows: [] as PendingChange[] }))
      )
    );
    if (!calls.length) return of({ rows: [], failed: [] });
    return forkJoin(calls).pipe(
      map((res) => ({
        rows: res.flatMap((r) => r.rows).sort((a, b) => (b.createdUtc || '').localeCompare(a.createdUtc || '')),
        failed: res.filter((r) => !r.ok).map((r) => r.s.source),
      }))
    );
  }

  /** Total pending across services and whether the caller may approve. */
  count(): Observable<{ count: number; isApprover: boolean }> {
    const calls = this.sources.map((s) =>
      this.http.get<any>(this.url(s.base, '/count'), { headers: QUIET }).pipe(catchError(() => of(null)))
    );
    if (!calls.length) return of({ count: 0, isApprover: false });
    return forkJoin(calls).pipe(
      map((res) => ({
        count: res.reduce((n, r) => n + (Number(r?.count) || 0), 0),
        isApprover: res.some((r) => r?.isApprover === true),
      }))
    );
  }

  detail(c: PendingChange): Observable<PendingDetail> {
    return this.http.get<any>(this.url(c.base, `/${c.id}`), { headers: QUIET }).pipe(
      map((d) => ({ change: this.norm(d?.change || {}, c), body: d?.body ?? null, isJson: !!d?.isJson }))
    );
  }

  approve(c: PendingChange): Observable<any> {
    return this.http.post(this.url(c.base, `/${c.id}/approve`), {}, { headers: QUIET });
  }

  reject(c: PendingChange, reason: string): Observable<any> {
    return this.http.post(this.url(c.base, `/${c.id}/reject`), { reason }, { headers: QUIET });
  }

  cancel(c: PendingChange): Observable<any> {
    return this.http.post(this.url(c.base, `/${c.id}/cancel`), {}, { headers: QUIET });
  }

  /** Requests blocked after too many rejections, across services (approvers only). */
  blocked(): Observable<BlockedRequest[]> {
    const calls = this.sources.map((s) =>
      this.http.get<any[]>(this.url(s.base, "/blocked"), { headers: QUIET }).pipe(
        map((rows) => (rows || []).map((r) => {
          const g = (k: string) => r?.[k] ?? r?.[k.charAt(0).toUpperCase() + k.slice(1)];
          return {
            dedupeKey: g("dedupeKey") || "", summary: g("summary") || "", service: g("service") || "",
            makerEmail: g("makerEmail") || "", employeeIds: g("employeeIds") || "",
            rejected: Number(g("rejected")) || 0, lastRejectedUtc: g("lastRejectedUtc") || "",
            lastReason: g("lastReason"), lastId: Number(g("lastId")) || 0,
            details: this.details(g("details")), base: s.base, source: s.source,
          } as BlockedRequest;
        })),
        catchError(() => of([] as BlockedRequest[]))
      )
    );
    if (!calls.length) return of([]);
    return forkJoin(calls).pipe(map((res) => res.flat().sort((a, b) => (b.lastRejectedUtc || "").localeCompare(a.lastRejectedUtc || ""))));
  }

  unblock(b: BlockedRequest): Observable<any> {
    return this.http.post(this.url(b.base, "/unblock"), { dedupeKey: b.dedupeKey }, { headers: QUIET });
  }

  /** Max times the same request may be sent before it is blocked. Read from the first service that answers. */
  getMaxAttempts(): Observable<number> {
    const calls = this.sources.map((s) =>
      this.http.get<any>(this.url(s.base, "/settings"), { headers: QUIET }).pipe(catchError(() => of(null))));
    if (!calls.length) return of(2);
    return forkJoin(calls).pipe(map((res) => {
      const r = res.find((x) => x && (x.maxAttempts ?? x.MaxAttempts));
      return Number(r?.maxAttempts ?? r?.MaxAttempts) || 2;
    }));
  }

  /** Saves the limit in every service so all request types follow the same rule. */
  setMaxAttempts(max: number): Observable<{ ok: number; failed: string[] }> {
    const calls = this.sources.map((s) =>
      this.http.post(this.url(s.base, "/settings"), { maxAttempts: max }, { headers: QUIET }).pipe(
        map(() => ({ ok: true, s })), catchError(() => of({ ok: false, s }))));
    if (!calls.length) return of({ ok: 0, failed: [] });
    return forkJoin(calls).pipe(map((res) => ({
      ok: res.filter((r) => r.ok).length, failed: res.filter((r) => !r.ok).map((r) => r.s.source) })));
  }

  /** Employee id → "Name (Code)" for the inline details. Empty when the caller may not read the list. */
  employeeNames(): Observable<Record<string, string>> {
    const base = (this.env.essUrlAddress || '').replace(/\/+$/, '');
    if (!base) return of({});
    return this.http.get<any[]>(`${base}/api/AttendencesSource/EmployeeBasicDetailList`, { headers: QUIET }).pipe(
      map((list) => {
        const out: Record<string, string> = {};
        for (const e of list || []) {
          const id = String(e?.employeeId ?? e?.id ?? e?.guidEmployeeId ?? '').toLowerCase();
          if (!id) continue;
          const name = [e?.employeeFirstName ?? e?.firstName, e?.employeeMiddleName ?? e?.middleName, e?.employeeLastName ?? e?.lastName]
            .filter((x: any) => !!x).join(' ') || e?.employeeName || '';
          const code = e?.employeeCode || '';
          out[id] = name ? (code ? `${name} (${code})` : name) : code;
        }
        return out;
      }),
      catchError(() => of({}))
    );
  }

  details(v: any): PendingDetails | null {
    if (!v) return null;
    if (typeof v === "string") { try { v = JSON.parse(v); } catch { return null; } }
    const s = (x: any) => (x == null ? "" : typeof x === "object" ? JSON.stringify(x) : String(x));
    const fields = (v.fields || v.Fields || []).map((f: any) => {
      const b = f.before ?? f.Before;
      return { label: s(f.label ?? f.Label), value: s(f.value ?? f.Value), ...(b !== undefined ? { before: s(b) } : {}) };
    });
    const rows = (v.rows || v.Rows || []).filter((r: any) => r && typeof r === "object");
    const compare = (v.compare || v.Compare || []).filter((c: any) => c && typeof c === "object").map((c: any) => ({
      title: s(c.title ?? c.Title),
      employeeId: s(c.employeeId ?? c.EmployeeId),
      items: (c.items || c.Items || []).map((i: any) => ({ label: s(i.label ?? i.Label), before: s(i.before ?? i.Before), after: s(i.after ?? i.After) })),
    }));
    const beforeFrom = s(v.beforeFrom ?? v.BeforeFrom);
    // z155: employee names resolved server-side (id → "Name (Code)").
    const rawNames = v.names ?? v.Names;
    const names: Record<string, string> = {};
    if (rawNames && typeof rawNames === "object") for (const k of Object.keys(rawNames)) if (rawNames[k]) names[k.toLowerCase()] = s(rawNames[k]);
    return fields.length || rows.length || compare.length ? { fields, rows, compare, beforeFrom, names } : null;
  }

  private norm(r: any, s: { base: string; source: string }): PendingChange {
    const g = (k: string) => r?.[k] ?? r?.[k.charAt(0).toUpperCase() + k.slice(1)];
    return {
      id: Number(g('id')),
      service: g('service') || '',
      method: g('method') || '',
      path: g('path') || '',
      action: g('action') || '',
      summary: g('summary') || '',
      makerEmail: g('makerEmail') || '',
      employeeIds: g('employeeIds') || '',
      employeeCount: Number(g('employeeCount')) || 0,
      status: g('status') || '',
      approverEmail: g('approverEmail'),
      reason: g('reason'),
      resultStatus: g('resultStatus'),
      resultBody: g('resultBody'),
      createdUtc: g('createdUtc') || '',
      decidedUtc: g('decidedUtc'),
      dedupeKey: g('dedupeKey'),
      details: this.details(g('details')),
      base: s.base,
      source: s.source,
    };
  }
}
