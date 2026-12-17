export const ID_PROOF_VIEW_KEY = 'id_proof_view_decrypted';

export function isIdProofViewDecrypted(value: string | null | undefined) {
  return value === 'true';
}

export function isSuperAdmin(roles: string[]) {
  return roles.includes('Super Administrator');
}
