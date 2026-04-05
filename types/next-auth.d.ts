import { UserRole } from "@/app/generated/prisma/client";
import "next-auth";

declare module "next-auth" {
  interface User {
    role: UserRole;
    companyId: string;
    departmentId: string | null;
  }
  interface Session {
    user: {
      id: string;
      email: string;
      name: string;
      role: UserRole;
      companyId: string;
      departmentId: string | null;
    };
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    role: UserRole;
    companyId: string;
    departmentId: string | null;
  }
}
