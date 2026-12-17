import { PrismaClient } from '@prisma/client';

/**
 * Desk roles that belong to one location. The role is the site:
 * a Towers account only sees Towers, a Bazullah account only sees Bazullah.
 */
export const SITE_ROLE_CODES: Record<string, string> = {
  Towers: 'TOWERS',
  Bazullah: 'BAZULLAH',
};

export function siteCodeForRoles(roleNames: string[]): string | null {
  for (const name of roleNames) {
    const code = SITE_ROLE_CODES[name];
    if (code) return code;
  }
  return null;
}

export async function locationForRoleNames(prisma: PrismaClient, roleNames: string[]) {
  const code = siteCodeForRoles(roleNames);
  if (!code) return null;
  return prisma.location.findFirst({
    where: { code, active: true },
    select: { id: true, code: true, name: true },
  });
}
