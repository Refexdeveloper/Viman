export type AuthUser = {
  id: string;
  name: string;
  email: string;
  roles: string[];
  permissions: Set<string>;
};
