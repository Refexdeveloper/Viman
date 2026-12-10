'use client';

import { StaffFrame } from '../../components/staff';

export default function StaffLayout({ children }: { children: React.ReactNode }) {
  return <StaffFrame>{children}</StaffFrame>;
}
