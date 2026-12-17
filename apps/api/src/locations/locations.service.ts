import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { AuthUser } from '../common/auth-user';
import { PrismaService } from '../prisma/prisma.service';

export type LocationOption = { id: string; code: string; name: string };

type MatchableLocation = { id: string; matchKeywords: unknown };

/**
 * Location.matchKeywords is stored as JSON. Readers always get a string list.
 */
export function keywordList(value: unknown): string[] {
  const parsed = typeof value === 'string' ? parseJson(value) : value;
  if (!Array.isArray(parsed)) return [];
  return parsed.filter((item): item is string => typeof item === 'string');
}

function parseJson(value: string): unknown {
  try {
    return JSON.parse(value) as unknown;
  } catch {
    return null;
  }
}

/**
 * Picks the site for an Adrenalin location text such as "Refex Tower-Nungambakkam".
 * A site matches when any of its keywords appears in the text (case-insensitive).
 * When two sites match, the one with the longest matching keyword wins.
 */
export function matchLocationId(locations: MatchableLocation[], text: string): string | null {
  const haystack = text.trim().toLowerCase();
  if (!haystack) return null;
  let best: { id: string; length: number } | null = null;
  for (const location of locations) {
    for (const keyword of keywordList(location.matchKeywords)) {
      const needle = keyword.trim().toLowerCase();
      if (!needle || !haystack.includes(needle)) continue;
      if (!best || needle.length > best.length) best = { id: location.id, length: needle.length };
    }
  }
  return best?.id ?? null;
}

@Injectable()
export class LocationsService {
  constructor(private readonly prisma: PrismaService) {}

  async active() {
    return this.prisma.location.findMany({
      where: { active: true },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });
  }

  async publicList(): Promise<{ locations: LocationOption[] }> {
    const rows = await this.active();
    return { locations: rows.map(toOption) };
  }

  /** The locations this person may work with. */
  async visibleTo(actor: { locationId: string | null }): Promise<LocationOption[]> {
    const rows = await this.active();
    const visible = actor.locationId ? rows.filter((row) => row.id === actor.locationId) : rows;
    return visible.map(toOption);
  }

  /**
   * The location filter for a request.
   * Someone assigned to a site always gets that site. Asking for another site is refused.
   * Someone with no site may pass a location, or none to see every site.
   */
  async scope(actor: AuthUser, requested?: string | null): Promise<string | undefined> {
    const wanted = requested?.trim() || undefined;
    if (actor.locationId) {
      if (wanted && wanted !== actor.locationId) {
        throw new ForbiddenException('You do not have access to that location.');
      }
      return actor.locationId;
    }
    if (!wanted) return undefined;
    await this.assertExists(wanted);
    return wanted;
  }

  /** Like scope, but a location must come out of it. Used when saving a visit. */
  async require(actor: AuthUser, requested?: string | null): Promise<string> {
    const scoped = await this.scope(actor, requested);
    if (!scoped) throw new BadRequestException('Choose a location.');
    return scoped;
  }

  /** Public forms always name a location. */
  async requirePublic(requested?: string | null): Promise<string> {
    const id = requested?.trim();
    if (!id) throw new BadRequestException('Choose a location.');
    await this.assertExists(id);
    return id;
  }

  canSee(actor: AuthUser, locationId: string) {
    return !actor.locationId || actor.locationId === locationId;
  }

  private async assertExists(id: string) {
    const row = await this.prisma.location.findUnique({ where: { id } });
    if (!row || !row.active) throw new BadRequestException('Choose a location.');
  }
}

function toOption(row: { id: string; code: string; name: string }): LocationOption {
  return { id: row.id, code: row.code, name: row.name };
}
