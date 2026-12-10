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

const ROLES: { name: string; permissions: string[] }[] = [
  { name: 'Super Administrator', permissions: ALL_KEYS },
  { name: 'Administrator', permissions: ['dashboard.view'] },
  { name: 'HR', permissions: ['dashboard.view'] },
  { name: 'Reception', permissions: ['dashboard.view'] },
  { name: 'Security', permissions: ['dashboard.view'] },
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
    if (role.name === 'Super Administrator') {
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
