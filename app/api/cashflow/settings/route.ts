import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { NextResponse } from "next/server";

export async function GET() {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const setting = await prisma.cashSetting.findUnique({
    where: { companyId: session.user.companyId },
  });

  return NextResponse.json({
    openingBalance: Number(setting?.openingBalance ?? 0),
    alertThreshold: Number(setting?.alertThreshold ?? 0),
  });
}

export async function PUT(req: Request) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { openingBalance, alertThreshold } = await req.json();

  await prisma.cashSetting.upsert({
    where:  { companyId: session.user.companyId },
    update: { openingBalance: Number(openingBalance), alertThreshold: Number(alertThreshold) },
    create: {
      companyId:      session.user.companyId,
      openingBalance: Number(openingBalance),
      alertThreshold: Number(alertThreshold),
    },
  });

  return NextResponse.json({ ok: true });
}
