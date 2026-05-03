import type { PrismaClient } from "../../generated/prisma/client";

export type Data = Awaited<ReturnType<typeof data>>;

export async function data(pageContext: {
  prisma: PrismaClient;
  session?: { user?: { id?: string; role?: string } };
}) {
  const userId = pageContext.session?.user?.role === "user" ? Number(pageContext.session.user.id) : null;
  if (!userId) return { orders: [] };

  const orders = await pageContext.prisma.order.findMany({
    where: { userId },
    orderBy: { id: "desc" },
    take: 50,
  });

  return {
    orders: orders.map((order) => ({
      orderNo: order.orderNo,
      queryToken: order.queryToken,
      productName: order.productNameSnapshot,
      amount: order.amount,
      paymentStatus: order.paymentStatus,
      createdAt: order.createdAt.toISOString(),
    })),
  };
}
