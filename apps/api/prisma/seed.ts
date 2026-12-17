import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { config } from 'dotenv';
import path from 'path';

config({ path: path.resolve(__dirname, '../../../.env') });

const prisma = new PrismaClient();

const PERMISSIONS = [
  { key: 'dashboard.view', label: 'View dashboard' },
  { key: 'users.view', label: 'View users' },
  { key: 'users.create', label: 'Add users' },
  { key: 'users.deactivate', label: 'Deactivate users' },
  { key: 'roles.view', label: 'View roles' },
  { key: 'roles.update', label: 'Change role permissions' },
  { key: 'settings.view', label: 'View integration settings' },
  { key: 'settings.update', label: 'Update integration settings' },
  { key: 'employees.view', label: 'View employees' },
  { key: 'employees.sync', label: 'Sync employees' },
  { key: 'purposes.view', label: 'View visit purposes' },
  { key: 'purposes.create', label: 'Add visit purposes' },
  { key: 'purposes.update', label: 'Change visit purposes' },
  { key: 'visitors.view', label: 'View visitors' },
  { key: 'visitors.create', label: 'Register visitors' },
  { key: 'visitors.checkin', label: 'Check visitors in and out' },
  { key: 'visitors.approve', label: 'Approve or reject visits' },
  { key: 'reports.view', label: 'View visitor reports' },
];

const ALL_KEYS = PERMISSIONS.map((permission) => permission.key);

/**
 * `topUp` roles get any missing permission added every time the seed runs. Nothing is removed,
 * so extra permissions an admin granted stay. Other roles are only filled in while they have none.
 */
const ROLES: { name: string; permissions: string[]; topUp?: boolean }[] = [
  { name: 'Super Administrator', permissions: ALL_KEYS },
  { name: 'Administrator', permissions: ['dashboard.view'] },
  { name: 'HR', permissions: ['dashboard.view'] },
  {
    name: 'Reception',
    permissions: [
      'dashboard.view',
      'visitors.view',
      'visitors.create',
      'visitors.checkin',
      'employees.view',
      'reports.view',
    ],
    topUp: true,
  },
  {
    name: 'Visitor',
    permissions: ['visitors.view', 'visitors.create'],
    topUp: true,
  },
  {
    name: 'Towers',
    permissions: [
      'dashboard.view',
      'visitors.view',
      'visitors.create',
      'visitors.checkin',
      'employees.view',
      'reports.view',
    ],
    topUp: true,
  },
  {
    name: 'Bazullah',
    permissions: [
      'dashboard.view',
      'visitors.view',
      'visitors.create',
      'visitors.checkin',
      'employees.view',
      'reports.view',
    ],
    topUp: true,
  },
  { name: 'Employee', permissions: ['dashboard.view'] },
];

async function main() {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD ?? '';
  if (!email || !password) {
    throw new Error('ADMIN_EMAIL and ADMIN_PASSWORD are required in .env');
  }
  if (password.length < 8) {
    throw new Error('ADMIN_PASSWORD must be at least 8 characters');
  }

  const byKey = new Map<string, string>();
  for (const permission of PERMISSIONS) {
    const row = await prisma.permission.upsert({
      where: { key: permission.key },
      create: permission,
      update: { label: permission.label },
    });
    byKey.set(permission.key, row.id);
  }

  for (const role of ROLES) {
    const row = await prisma.role.upsert({
      where: { name: role.name },
      create: { name: role.name },
      update: {},
    });
    if (role.name === 'Super Administrator' || role.topUp) {
      for (const key of role.permissions) {
        const permissionId = byKey.get(key);
        if (!permissionId) continue;
        await prisma.rolePermission.upsert({
          where: { roleId_permissionId: { roleId: row.id, permissionId } },
          create: { roleId: row.id, permissionId },
          update: {},
        });
      }
      continue;
    }
    const existing = await prisma.rolePermission.count({ where: { roleId: row.id } });
    if (existing === 0) {
      await prisma.rolePermission.createMany({
        data: role.permissions.map((key) => ({
          roleId: row.id,
          permissionId: byKey.get(key) as string,
        })),
      });
    }
  }

  const superRole = await prisma.role.findUniqueOrThrow({
    where: { name: 'Super Administrator' },
  });
  const existingAdmin = await prisma.user.findUnique({ where: { email } });
  if (!existingAdmin) {
    const passwordHash = await bcrypt.hash(password, 12);
    await prisma.user.create({
      data: {
        email,
        name: 'Admin',
        passwordHash,
        roles: { create: { roleId: superRole.id } },
      },
    });
  } else {
    await prisma.userRole.upsert({
      where: { userId_roleId: { userId: existingAdmin.id, roleId: superRole.id } },
      create: { userId: existingAdmin.id, roleId: superRole.id },
      update: {},
    });
  }

  // matchKeywords are compared with the Adrenalin REFEX_LOCATION text of each employee.
  const locations = [
    { code: 'TOWERS', name: 'Towers', matchKeywords: ['Refex Tower'], sortOrder: 10 },
    { code: 'BAZULLAH', name: 'Bazullah Office', matchKeywords: ['Bazullah'], sortOrder: 20 },
  ];
  for (const location of locations) {
    await prisma.location.upsert({
      where: { code: location.code },
      create: location,
      update: {},
    });
  }

  const visitorRole = await prisma.role.findUniqueOrThrow({ where: { name: 'Visitor' } });
  const visitorPassword = await bcrypt.hash('welcome@2026', 12);
  const visitorAccounts = [
    { email: 'visitor.towers@viman.local', name: 'Towers visitor', code: 'TOWERS' },
    { email: 'visitor.bazullah@viman.local', name: 'Bazullah visitor', code: 'BAZULLAH' },
  ];
  for (const account of visitorAccounts) {
    const location = await prisma.location.findUniqueOrThrow({ where: { code: account.code } });
    const existing = await prisma.user.findUnique({ where: { email: account.email } });
    if (!existing) {
      await prisma.user.create({
        data: {
          email: account.email,
          name: account.name,
          passwordHash: visitorPassword,
          locationId: location.id,
          roles: { create: { roleId: visitorRole.id } },
        },
      });
      continue;
    }
    await prisma.user.update({ where: { id: existing.id }, data: { locationId: location.id, name: account.name } });
    await prisma.userRole.upsert({
      where: { userId_roleId: { userId: existing.id, roleId: visitorRole.id } },
      create: { userId: existing.id, roleId: visitorRole.id },
      update: {},
    });
  }

  const receptionRole = await prisma.role.findUniqueOrThrow({ where: { name: 'Reception' } });
  const receptionAccounts = [
    { email: 'reception.towers@viman.local', name: 'Towers reception', code: 'TOWERS' },
    { email: 'reception.bazullah@viman.local', name: 'Bazullah reception', code: 'BAZULLAH' },
  ];
  for (const account of receptionAccounts) {
    const location = await prisma.location.findUniqueOrThrow({ where: { code: account.code } });
    const existing = await prisma.user.findUnique({ where: { email: account.email } });
    if (!existing) {
      await prisma.user.create({
        data: {
          email: account.email,
          name: account.name,
          passwordHash: visitorPassword,
          locationId: location.id,
          roles: { create: { roleId: receptionRole.id } },
        },
      });
      continue;
    }
    await prisma.user.update({ where: { id: existing.id }, data: { locationId: location.id, name: account.name } });
    await prisma.userRole.upsert({
      where: { userId_roleId: { userId: existing.id, roleId: receptionRole.id } },
      create: { userId: existing.id, roleId: receptionRole.id },
      update: {},
    });
  }

  const purposes: { name: string; isOther: boolean }[] = [
    { name: 'Business Meeting', isOther: false },
    { name: 'Vendor Visit', isOther: false },
    { name: 'Client Meeting', isOther: false },
    { name: 'Interview', isOther: false },
    { name: 'Delivery', isOther: false },
    { name: 'Maintenance', isOther: false },
    { name: 'Audit', isOther: false },
    { name: 'Training', isOther: false },
    { name: 'Official Work', isOther: false },
    { name: 'Other', isOther: true },
  ];
  for (let index = 0; index < purposes.length; index += 1) {
    const purpose = purposes[index];
    await prisma.visitPurpose.upsert({
      where: { name: purpose.name },
      create: { name: purpose.name, isOther: purpose.isOther, sortOrder: (index + 1) * 10 },
      update: { isOther: purpose.isOther },
    });
  }

  const securityRole = await prisma.role.findUnique({
    where: { name: 'Security' },
    include: { users: { include: { user: { include: { roles: true } } } } },
  });
  if (securityRole) {
    for (const link of securityRole.users) {
      const onlySecurity = link.user.roles.every((row) => row.roleId === securityRole.id);
      if (onlySecurity) await prisma.user.delete({ where: { id: link.user.id } });
    }
    await prisma.role.delete({ where: { id: securityRole.id } });
  }

  await prisma.systemSetting.upsert({
    where: { key: 'location_name' },
    create: { key: 'location_name', value: 'Head office' },
    update: {},
  });
  await prisma.systemSetting.upsert({
    where: { key: 'qr_validity_hours' },
    create: { key: 'qr_validity_hours', value: '12' },
    update: {},
  });
  await prisma.systemSetting.upsert({
    where: { key: 'host_approval' },
    create: { key: 'host_approval', value: 'false' },
    update: {},
  });
  await prisma.systemSetting.upsert({
    where: { key: 'id_proof_view_decrypted' },
    create: { key: 'id_proof_view_decrypted', value: 'false' },
    update: {},
  });
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (error) => {
    console.error(error instanceof Error ? error.message : error);
    await prisma.$disconnect();
    process.exit(1);
  });
