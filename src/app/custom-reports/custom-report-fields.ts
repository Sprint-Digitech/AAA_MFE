// Field catalog for Custom Reports. Every field belongs to one data source; a report fetches only the
// sources its fields need and joins them by employee. Pay heads and leave types are added at run time
// from the company's masters (dynamic fields), so new ones show up without a code change.

export type SourceKey = 'core' | 'employee' | 'attendance' | 'salary' | 'leave';

export interface FieldDef {
  key: string;
  label: string;
  group: string;
  source: SourceKey;
  /** 'hours': getter returns minutes, shown as H:MM and totalled in minutes. */
  kind?: 'text' | 'number' | 'date' | 'hours';
  /** Reads the value from the source row (employee / attendance / salary row, or leave rows for 'leave'). */
  get: (row: any) => any;
}

export const SOURCE_LABEL: Record<SourceKey, string> = {
  core: 'Employee (basic)',
  employee: 'Employee details',
  attendance: 'Monthly attendance',
  salary: 'Monthly salary',
  leave: 'Leave balance',
};

/** Sources that need a month. */
export const MONTHLY_SOURCES: SourceKey[] = ['attendance', 'salary'];

const b = (r: any) => r?.employeeBasicDetail ?? {};
const first = (list: any): any => (Array.isArray(list) && list.length ? (list.find((x: any) => x?.status === 1 || x?.status === '1' || x?.status === 'Active') ?? list[0]) : {});
const contact = (r: any) => first(b(r).employeeContactDetails);
const bank = (r: any) => first(b(r).employeeBankDetails);
const stat = (r: any) => first(b(r).employeeStatutoryIdentityNos);
const fullName = (x: any) => [x?.employeeFirstName, x?.employeeMiddleName, x?.employeeLastName].filter(Boolean).join(' ');
const num = (v: any) => (v === null || v === undefined || v === '' ? null : Number(v));

const emp = (key: string, label: string, get: (r: any) => any, kind: FieldDef['kind'] = 'text', group = 'Employee details'): FieldDef =>
  ({ key: 'emp.' + key, label, group, source: 'employee', kind, get });
const decMinutes = (h: any): number | null => (h === null || h === undefined || h === '' || isNaN(+h) ? null : Math.round(+h * 60));
const hrsMmMinutes = (v: any): number | null => {
  if (v === null || v === undefined || v === '' || isNaN(+v)) return null;
  const n = +v, h = Math.trunc(n);
  return h * 60 + Math.round((n - h) * 100);
};
const att = (key: string, label: string, get: (r: any) => any, kind: FieldDef['kind'] = 'number'): FieldDef =>
  ({ key: 'att.' + key, label, group: 'Monthly attendance', source: 'attendance', kind, get });
const sal = (key: string, label: string, get: (r: any) => any, kind: FieldDef['kind'] = 'number'): FieldDef =>
  ({ key: 'sal.' + key, label, group: 'Monthly salary', source: 'salary', kind, get });

/**
 * Basic employee fields: filled from whichever source the report loads (employee details, attendance
 * or salary), so a pure attendance report does not also fetch the employee master.
 */
export const CORE_FIELDS: FieldDef[] = [
  { key: 'core.code', label: 'Employee Code', group: 'Employee (basic)', source: 'core', get: (r) => r.code },
  { key: 'core.name', label: 'Employee Name', group: 'Employee (basic)', source: 'core', get: (r) => r.name },
  { key: 'core.department', label: 'Department', group: 'Employee (basic)', source: 'core', get: (r) => r.department },
  { key: 'core.designation', label: 'Designation', group: 'Employee (basic)', source: 'core', get: (r) => r.designation },
  { key: 'core.branch', label: 'Branch', group: 'Employee (basic)', source: 'core', get: (r) => r.branch },
  { key: 'core.doj', label: 'Date of Joining', group: 'Employee (basic)', source: 'core', kind: 'date', get: (r) => r.doj },
  { key: 'core.manager', label: 'Manager', group: 'Employee (basic)', source: 'core', get: (r) => r.manager },
];

export const STATIC_FIELDS: FieldDef[] = [
  ...CORE_FIELDS,

  emp('company', 'Company', (r) => b(r).companyName),
  emp('status', 'Employee Status', (r) => (b(r).status === 1 ? 'Active' : b(r).status == null ? '' : 'Inactive')),
  emp('doe', 'Date of Exit', (r) => b(r).dateOfExit, 'date'),
  emp('postedIn', 'Posted In City', (r) => b(r).postedInCity),
  emp('groupLeader', 'Group Leader', (r) => b(r).groupLeader),
  emp('dob', 'Date of Birth', (r) => r.employeeDob, 'date', 'Personal'),
  emp('gender', 'Gender', (r) => r.genderId, 'text', 'Personal'),
  emp('marital', 'Marital Status', (r) => r.maritalStatus, 'text', 'Personal'),
  emp('nationality', 'Nationality', (r) => r.employeeNationality, 'text', 'Personal'),
  emp('blood', 'Blood Group', (r) => r.employeeBloodGroup, 'text', 'Personal'),
  emp('email', 'Official Email', (r) => contact(r).email, 'text', 'Contact'),
  emp('personalEmail', 'Personal Email', (r) => contact(r).personalEmailId, 'text', 'Contact'),
  emp('mobile', 'Mobile', (r) => contact(r).primaryMobileNo, 'text', 'Contact'),
  emp('mobile2', 'Alternate Mobile', (r) => contact(r).secondaryMobileNo, 'text', 'Contact'),
  emp('address', 'Address', (r) => b(r).addressLine, 'text', 'Contact'),
  emp('city', 'City', (r) => b(r).cityName, 'text', 'Contact'),
  emp('state', 'State', (r) => b(r).stateName, 'text', 'Contact'),
  emp('country', 'Country', (r) => b(r).countryName, 'text', 'Contact'),
  emp('pan', 'PAN', (r) => stat(r).employeePanno || b(r).panNo, 'text', 'Statutory'),
  emp('aadhaar', 'Aadhaar', (r) => b(r).aadharNo, 'text', 'Statutory'),
  emp('uan', 'UAN', (r) => stat(r).employeeUanno, 'text', 'Statutory'),
  emp('pf', 'PF Number', (r) => stat(r).employeePfno, 'text', 'Statutory'),
  emp('esi', 'ESI Number', (r) => stat(r).employeeEsino, 'text', 'Statutory'),
  emp('regime', 'Tax Regime', (r) => stat(r).tdsRegime ?? stat(r).tDSRegime, 'text', 'Statutory'),
  emp('bankName', 'Bank Name', (r) => bank(r).bankName || bank(r).bank, 'text', 'Bank'),
  emp('account', 'Account Number', (r) => bank(r).accountNumber, 'text', 'Bank'),
  emp('ifsc', 'IFSC', (r) => bank(r).ifsccode, 'text', 'Bank'),
  emp('holder', 'Account Holder', (r) => bank(r).accountHolderName, 'text', 'Bank'),
  emp('payType', 'Payment Type', (r) => bank(r).paymentType, 'text', 'Bank'),

  // Hours fields: 'hours' kind = minutes, shown H:MM. Worked / should work come as hrs.mm (27.56 = 27 h 56 min),
  // deducted and OT hours as decimal hours, short leave in minutes.
  att('shouldWork', 'Hours Should Work', (r) => hrsMmMinutes(r.totalHoursShouldWork), 'hours'),
  att('worked', 'Hours Worked', (r) => hrsMmMinutes(r.totalHoursWorked), 'hours'),
  att('daysWorked', 'Days Worked', (r) => r.totalDaysWorked),
  att('daysPresent', 'Days Present', (r) => r.daysPresent),
  att('weeklyOffs', 'Weekly Offs', (r) => r.weekendOffs),
  att('paidWeeklyOffs', 'Paid Weekly Offs', (r) => r.paidWeeklyOffs),
  att('sandwichedWo', 'Sandwiched Weekly Offs', (r) => r.sandwichedWeeklyOffs),
  att('holidays', 'Holidays', (r) => r.holidays),
  att('sandwichedHol', 'Sandwiched Holidays', (r) => r.sandwichedHolidays),
  att('lateIns', 'Late Ins', (r) => r.lateIns),
  att('lateHrs', 'Late Hrs Deducted', (r) => decMinutes(r.lateHoursDeducted), 'hours'),
  att('earlyOuts', 'Early Outs', (r) => r.earlyOuts),
  att('earlyHrs', 'Early Out Hrs Deducted', (r) => decMinutes(r.earlyHoursDeducted), 'hours'),
  att('shortLeave', 'Short Leave Used', (r) => (r.shortLeaveMinutesUsed == null ? null : Math.round(r.shortLeaveMinutesUsed)), 'hours'),
  att('halfDays', 'Half Days', (r) => r.halfDays),
  att('penaltyDays', 'Late/Early Penalty Days', (r) => r.policyPenaltyDays),
  att('absent', 'Absent Days', (r) => r.absentDays),
  att('notMarked', 'Not Marked In/Out', (r) => r.notMarkedInOutDays),
  att('ot', 'OT Hours (approved)', (r) => decMinutes(r.overtimeHours), 'hours'),
  att('paidLeaves', 'Paid Leaves', (r) => r.paidLeaves),
  att('unpaidLeaves', 'Unpaid Leave Days', (r) => r.unpaidLeaveDays),
  att('compOffEarned', 'Comp Off Earned', (r) => r.compOffEarned),
  att('compOffAvailed', 'Comp Off Availed', (r) => r.compOffAvailed),
  att('compOffBalance', 'Comp Off Balance', (r) => r.compOffBalance),
  att('unpaidFinal', 'Unpaid Days (final)', (r) => r.finalUnpaidDays),
  att('payable', 'Payable Days', (r) => r.totalDaysPayable ?? r.estimatedPayableDays),
  att('frozen', 'Attendance Frozen', (r) => (r.totalDaysPayable != null ? 'Yes' : 'No'), 'text'),

  sal('gross', 'Gross Earnings', (r) => r.__earnings),
  sal('deductions', 'Total Deductions', (r) => r.__deductions),
  sal('net', 'Net Pay', (r) => r.__net),
  sal('paidDays', 'Paid Days (salary)', (r) => num(r.employeeAttendance?.totalDaysPayable)),
  sal('lop', 'LOP Days (salary)', (r) => num(r.employeeAttendance?.absentDays)),
  sal('bankAcc', 'Salary Account No', (r) => r.employeeBankDetail?.accountNumber, 'text'),
  sal('bankIfsc', 'Salary IFSC', (r) => r.employeeBankDetail?.ifsccode, 'text'),
];

/** One column per pay head (amount in the month's salary). */
export function payHeadField(name: string, display: string, type: string): FieldDef {
  const earning = /^earning/i.test(type || '');
  return {
    key: 'ph.' + name,
    label: display || name,
    group: earning ? 'Pay heads - earnings' : 'Pay heads - deductions',
    source: 'salary',
    kind: 'number',
    get: (r) => r.__payHeads?.[name.trim().toLowerCase()] ?? null,
  };
}

/** Days of this leave type taken in the month (monthly attendance). */
export function leaveDaysField(type: string): FieldDef {
  return {
    key: 'ltd.' + type,
    label: `${type} - days taken (month)`,
    group: 'Leave taken in month',
    source: 'attendance',
    kind: 'number',
    get: (r) => r.leaveDaysByType?.[type] ?? 0,
  };
}

/** Leave balance columns per leave type (current leave year). */
export function leaveBalanceFields(type: string): FieldDef[] {
  const pick = (prop: string) => (rows: any[]) => {
    const list = (rows || []).filter((x) => (x.leaveTypeName || '').trim().toLowerCase() === type.trim().toLowerCase());
    return list.length ? list.reduce((s, x) => s + Number(x[prop] || 0), 0) : null;
  };
  return [
    { key: `lb.${type}.available`, label: `${type} - available`, group: 'Leave balance', source: 'leave', kind: 'number', get: pick('available') },
    { key: `lb.${type}.availed`, label: `${type} - availed`, group: 'Leave balance', source: 'leave', kind: 'number', get: pick('availed') },
    { key: `lb.${type}.entitled`, label: `${type} - entitled`, group: 'Leave balance', source: 'leave', kind: 'number', get: pick('entitled') },
    { key: `lb.${type}.pending`, label: `${type} - pending approval`, group: 'Leave balance', source: 'leave', kind: 'number', get: pick('pending') },
  ];
}

/** Reconstructs a dynamic field from its key when the master list could not be loaded. */
export function fieldFromKey(key: string): FieldDef | null {
  if (key.startsWith('ph.')) return payHeadField(key.slice(3), '', 'Earning');
  if (key.startsWith('ltd.')) return leaveDaysField(key.slice(4));
  const m = /^lb\.(.+)\.(available|availed|entitled|pending)$/.exec(key);
  if (m) return leaveBalanceFields(m[1]).find((f) => f.key === key) ?? null;
  return null;
}

export { fullName };
