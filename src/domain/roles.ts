export type Role = 'owner' | 'operator' | 'viewer';

export type Permission = 'read' | 'send' | 'manage';

const GRANTS: Record<Role, Permission[]> = {
  owner: ['read', 'send', 'manage'],
  operator: ['read', 'send'],
  viewer: ['read'],
};

export const can = (role: Role, permission: Permission): boolean => GRANTS[role].includes(permission);
