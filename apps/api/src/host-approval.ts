export const HOST_APPROVAL_KEY = 'host_approval';

export function isApprovalOn(value: string | null | undefined) {
  return value === 'true';
}
