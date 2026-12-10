const PAGE_SIZE = 10000;

export { PAGE_SIZE };

export type EmployeeDraft = {
  employeeCode: string;
  firstName: string;
  lastName: string;
  departmentCode: string;
  departmentName: string;
  designation: string;
  email: string;
  mobile: string | null;
  location: string;
  companyName: string;
  employmentStatus: string;
  employmentStatusDescription: string;
  employeeStatusDescription: string;
  dateOfExit: string | null;
};

export function canHost(row: { employmentStatus: string; dateOfExit: string | null }) {
  return row.employmentStatus === '1' && !row.dateOfExit;
}

export function mapEmployee(row: Record<string, unknown>): EmployeeDraft | null {
  const employeeCode = text(row.EMPLOYEE_ID, 40);
  if (!employeeCode) return null;
  const mobile = text(row.REFEX_WORK_MOBILE_NUMBER, 20);
  const exit = text(row.DATE_OF_EXIT, 40);
  return {
    employeeCode,
    firstName: text(row.FIRST_NAME, 80),
    lastName: text(row.LAST_NAME, 80),
    departmentCode: text(row.DEPARTMENT_CODE, 40),
    departmentName: text(row.DEPARTMENT_NAME, 120),
    designation: text(row.DESIGNATION, 120),
    email: text(row.EMAIL_ADDRESS, 254),
    mobile: !mobile || mobile === '0' ? null : mobile,
    location: text(row.REFEX_LOCATION, 120),
    companyName: text(row.REFEX_COMPANY_NAME, 120),
    employmentStatus: text(row.EMPLOYMENT_STATUS, 20),
    employmentStatusDescription: text(row.EMPLOYMENT_STATUS_DESCRIPTION, 80),
    employeeStatusDescription: text(row.EMPLOYEE_STATUS_DESCRIPTION, 80),
    dateOfExit: exit || null,
  };
}

export function rowsFromPayload(payload: unknown): Record<string, unknown>[] {
  if (!payload || typeof payload !== 'object') return [];
  const data = (payload as { Data?: unknown }).Data;
  if (!Array.isArray(data) || data.length === 0) return [];
  const first = data[0];
  if (Array.isArray(first)) return first.filter(isRecord);
  if (isRecord(first)) return data.filter(isRecord);
  return [];
}

function text(value: unknown, max: number) {
  if (typeof value !== 'string' && typeof value !== 'number') return '';
  return String(value).replace(/[\r\n\0]/g, ' ').trim().slice(0, max);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}
