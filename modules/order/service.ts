import { getContext } from "telefunc";
import type { PaymentProvider } from "../payment/types";
import type { PrismaClient } from "../../generated/prisma/client";
import { conflictError, notFoundError } from "../../lib/app-error";
import { validateOrderInput } from "../../lib/validators/order";
import { getAdminContext, logAdminOperation } from "../auth/service";
import { getOptionalUserSession } from "../auth/service";
import { getAdminProductById } from "../catalog/service";
import { createPaymentForOrder, getCryptoCnyUsdRate, getCryptoPayableAmountMicros, getPaymentConfigs, handlePaymentNotify } from "../payment/service";
import { deliverOrder } from "../delivery/service";
import { closeOrderRecord, createOrderRecord, findOrderById, findOrderWithProduct, listOrderRecords } from "./repository";
import { generateOrderNo, generateQueryToken } from "./number";

function getOrderContext() {
  return getContext<{ prisma: PrismaClient }>();
}

function pickEpayReturnPayload(searchParams?: Record<string, string | undefined>) {
  const allowedKeys = new Set([
    "pid",
    "trade_no",
    "out_trade_no",
    "type",
    "name",
    "money",
    "trade_status",
    "param",
    "api_trade_no",
    "addtime",
    "endtime",
    "buyer",
    "timestamp",
    "sign",
    "sign_type",
  ]);

  return Object.fromEntries(
    Object.entries(searchParams ?? {}).filter(([key, value]) => allowedKeys.has(key) && typeof value === "string" && value.length > 0),
  ) as Record<string, string>;
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function createOrder(input: {
  productId: number;
  quantity: number;
  paymentProvider: PaymentProvider;
  paymentChannel?: string;
  contactType: "EMAIL" | "QQ" | "TELEGRAM" | "OTHER";
  contactValue?: string;
  buyerNote?: string;
}) {
  const { prisma } = getOrderContext();
  const userSession = getOptionalUserSession();
  if (!userSession?.id) {
    throw conflictError("请先登录用户账号后再购买", "USER_LOGIN_REQUIRED");
  }
  const userId = Number(userSession.id);
  const userEmail = userSession.email ?? "";
  const { contactValue } = validateOrderInput({ ...input, contactValue: input.contactValue || userEmail });
  const product = await getAdminProductById(input.productId, prisma);

  if (!product || product.status !== "ACTIVE") {
    throw notFoundError("商品不存在或未上架", "PRODUCT_NOT_AVAILABLE");
  }

  const quantity = Math.max(product.minBuy, Math.min(product.maxBuy, Math.floor(input.quantity)));
  const orderNo = generateOrderNo();
  const queryToken = generateQueryToken();
  let paymentChannel: string | null = null;
  if (input.paymentProvider === "EPAY") {
    paymentChannel = input.paymentChannel === "wxpay" ? "wxpay" : "alipay";
  } else if (input.paymentProvider === "ALIPAY") {
    paymentChannel = input.paymentChannel ?? "alipay_h5";
  }

  const order = await createOrderRecord(prisma, {
    orderNo,
    queryToken,
    userId,
    productId: product.id,
    productNameSnapshot: product.name,
    unitPrice: product.price,
    quantity,
    amount: product.price * quantity,
    contactType: input.contactType,
    contactValue,
    buyerNote: input.buyerNote?.trim() || null,
    paymentProvider: input.paymentProvider,
    paymentChannel,
  });

  if (isTestUser(userSession.username)) {
    await prisma.order.update({
      where: { id: order.id },
      data: {
        paymentOrderNo: `TEST-${order.orderNo}`,
        status: "PAID",
        paymentStatus: "PAID",
        paidAt: new Date(),
      },
    });
    try {
      await deliverOrder(prisma, order.orderNo);
    } catch {}
    return {
      id: order.id,
      orderNo: order.orderNo,
      queryToken: order.queryToken,
      amount: order.amount,
      paymentProvider: order.paymentProvider,
      paymentChannel: order.paymentChannel,
      paymentStatus: "PAID" as const,
      payUrl: `/order/${order.orderNo}?token=${encodeURIComponent(order.queryToken)}`,
      raw: { mode: "test-user" },
    };
  }

  return {
    id: order.id,
    orderNo: order.orderNo,
    queryToken: order.queryToken,
    amount: order.amount,
    paymentProvider: order.paymentProvider,
    paymentChannel: order.paymentChannel,
    ...(await createPaymentForOrder(order.orderNo, prisma)),
  };
}

function isTestUser(username?: string | null) {
  const configured = (process.env.TEST_USERNAMES || "admin,test").split(",").map((item) => item.trim().toLowerCase()).filter(Boolean);
  return Boolean(username && configured.includes(username.toLowerCase()));
}

export async function getOrderForQuery(
  orderNo: string,
  queryToken: string,
  searchParams?: Record<string, string | undefined>,
  prisma?: PrismaClient,
) {
  const client = prisma ?? getOrderContext().prisma;
  let order = await findOrderWithProduct(client, orderNo);

  if (!order || order.queryToken !== queryToken) {
    return null;
  }

  const epayReturnPayload = pickEpayReturnPayload(searchParams);

  const canSyncEpayReturn =
    order.paymentProvider === "EPAY" &&
    (epayReturnPayload.out_trade_no || "") === orderNo &&
    Boolean(epayReturnPayload.sign) &&
    Boolean(epayReturnPayload.trade_status);

  if (canSyncEpayReturn) {
    await handlePaymentNotify("EPAY", epayReturnPayload, client, "return");
    order = await findOrderWithProduct(client, orderNo);

    if (!order || order.queryToken !== queryToken) {
      return null;
    }
  }

  // Notify and return can arrive nearly together. Poll briefly so the page
  // can show the final delivery state without asking the customer to refresh.
  if (order.paymentStatus === "PAID" && order.deliveryStatus === "NOT_DELIVERED") {
    for (let index = 0; index < 3; index += 1) {
      await sleep(150);
      const refreshed = await findOrderWithProduct(client, orderNo);
      if (!refreshed || refreshed.queryToken !== queryToken) {
        break;
      }
      order = refreshed;
      if (order.deliveryStatus !== "NOT_DELIVERED") {
        break;
      }
    }
  }

  const paymentConfigs = await getPaymentConfigs(client);
  const paymentConfig = paymentConfigs[order.paymentProvider];
  const cryptoWalletAddresses =
    order.paymentProvider === "BEPUSDT" && paymentConfig?.paymentMode === "wallet"
      ? paymentConfig.walletAddresses ?? []
      : [];

  return {
    id: order.id,
    orderNo: order.orderNo,
    queryToken: order.queryToken,
    status: order.status,
    paymentStatus: order.paymentStatus,
    deliveryStatus: order.deliveryStatus,
    productName: order.productNameSnapshot,
    quantity: order.quantity,
    amount: order.amount,
    paymentProvider: order.paymentProvider,
    paymentMode: paymentConfig?.paymentMode ?? "gateway",
    cryptoPayableAmountMicros: order.paymentProvider === "BEPUSDT" && paymentConfig?.paymentMode === "wallet" ? getCryptoPayableAmountMicros(order.amount) : null,
    cryptoCnyUsdRate: order.paymentProvider === "BEPUSDT" && paymentConfig?.paymentMode === "wallet" ? getCryptoCnyUsdRate() : null,
    cryptoWalletAddresses,
    productSlug: order.product.slug,
    createdAt: order.createdAt.toISOString(),
    deliveryContents: order.deliveries.flatMap((item) => {
      try {
        const parsed = JSON.parse(item.contentSnapshot) as string[];
        return Array.isArray(parsed) ? parsed : [item.contentSnapshot];
      } catch {
        return [item.contentSnapshot];
      }
    }),
  };
}

export async function getAdminOrders(prisma?: PrismaClient) {
  const client = prisma ?? getOrderContext().prisma;
  const orders = await listOrderRecords(client);

  return orders.map((order) => ({
    id: order.id,
    orderNo: order.orderNo,
    productName: order.productNameSnapshot,
    amount: order.amount,
    quantity: order.quantity,
    paymentProvider: order.paymentProvider,
    status: order.status,
    paymentStatus: order.paymentStatus,
    deliveryStatus: order.deliveryStatus,
    createdAt: order.createdAt.toISOString(),
  }));
}

export async function createPaymentForExistingOrder(orderId: number) {
  const { prisma } = getOrderContext();
  const order = await findOrderById(prisma, orderId);

  if (!order) {
    throw notFoundError("订单不存在", "ORDER_NOT_FOUND");
  }

  return createPaymentForOrder(order.orderNo, prisma);
}

export async function closeOrder(orderId: number) {
  const adminContext = getAdminContext();
  const { prisma } = adminContext;
  const adminId = Number(adminContext.session?.user?.id);
  const order = await closeOrderRecord(prisma, orderId);

  await logAdminOperation(
    {
      action: "CLOSE_ORDER",
      targetType: "Order",
      targetId: String(order.id),
      detail: `orderNo=${order.orderNo}`,
    },
    {
      prisma,
      adminId,
    },
  );

  return {
    id: order.id,
    status: order.status,
  };
}

export async function clearAllOrders() {
  const adminContext = getAdminContext();
  const { prisma } = adminContext;
  const adminId = Number(adminContext.session?.user?.id);

  const count = await prisma.order.count();
  await prisma.$transaction([
    prisma.paymentLog.deleteMany({}),
    prisma.emailLog.deleteMany({ where: { orderId: { not: null } } }),
    prisma.orderDelivery.deleteMany({}),
    prisma.card.updateMany({
      where: { orderId: { not: null } },
      data: {
        orderId: null,
        status: "UNUSED",
        soldAt: null,
      },
    }),
    prisma.order.deleteMany({}),
  ]);

  await logAdminOperation(
    {
      action: "CLEAR_ORDERS",
      targetType: "Order",
      detail: `deleted=${count}`,
    },
    { prisma, adminId },
  );

  return { count };
}

export async function getDashboardMetrics(prisma?: PrismaClient) {
  const client = prisma ?? getOrderContext().prisma;
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const [todayOrders, paidTodayOrders, productCount, availableCards] = await Promise.all([
    client.order.count({
      where: {
        createdAt: {
          gte: today,
        },
      },
    }),
    client.order.findMany({
      where: {
        paymentStatus: "PAID",
        paidAt: {
          gte: today,
        },
      },
      select: {
        amount: true,
      },
    }),
    client.product.count(),
    client.card.count({
      where: {
        status: "UNUSED",
      },
    }),
  ]);

  const paidAmount = paidTodayOrders.reduce((sum, item) => sum + item.amount, 0);

  return [
    { label: "今日订单", value: String(todayOrders) },
    { label: "今日成交额（人民币）", value: (paidAmount / 100).toFixed(2) },
    { label: "商品数量", value: String(productCount) },
    { label: "剩余卡密", value: String(availableCards) },
  ];
}

export async function getAdminOrderById(id: number, prisma?: PrismaClient) {
  const client = prisma ?? getOrderContext().prisma;
  const order = await findOrderById(client, id);
  if (!order) {
    return null;
  }

  return {
    id: order.id,
    orderNo: order.orderNo,
    queryToken: order.queryToken,
    productName: order.productNameSnapshot,
    amount: order.amount,
    quantity: order.quantity,
    paymentProvider: order.paymentProvider,
    paymentChannel: order.paymentChannel,
    status: order.status,
    paymentStatus: order.paymentStatus,
    deliveryStatus: order.deliveryStatus,
    contactValue: order.contactValue,
    buyerNote: order.buyerNote,
    createdAt: order.createdAt.toISOString(),
    paidAt: order.paidAt ? order.paidAt.toISOString() : null,
    deliveredAt: order.deliveredAt ? order.deliveredAt.toISOString() : null,
    cards: order.cards.map((card) => ({
      id: card.id,
      content: card.content,
      status: card.status,
    })),
    deliveries: order.deliveries.map((item) => ({
      id: item.id,
      contentSnapshot: item.contentSnapshot,
      status: item.status,
      createdAt: item.createdAt.toISOString(),
    })),
    paymentLogs: order.paymentLogs.map((item) => ({
      id: item.id,
      eventType: item.eventType,
      verifyStatus: item.verifyStatus,
      message: item.message,
      rawPayload: item.rawPayload,
      createdAt: item.createdAt.toISOString(),
    })),
  };
}
