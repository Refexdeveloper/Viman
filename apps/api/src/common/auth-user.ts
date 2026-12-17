export type AuthUser = {
  id: string;
  name: string;
  email: string;
  roles: string[];
  permissions: Set<string>;
  /** The site this person works at. null means every location. */
  locationId: string | null;
  locationName: string | null;
};
