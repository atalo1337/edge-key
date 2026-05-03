import { getContext } from "telefunc";
import type { PrismaClient } from "../../generated/prisma/client";
import { badRequestError, conflictError, notFoundError } from "../../lib/app-error";
import { logger } from "../../lib/logger";
import { validatePaymentConfigInput } from "../../lib/validators/payment";
import { getAdminContext, logAdminOperation } from "../auth/service";
import { notifyOrderPaid } from "../email/service";
import { getSiteSetting } from "../site/service";
import { createPaymentLogRecord, getPaymentConfigRecord, listPaymentConfigRecords, upsertPaymentConfigRecord } from "./repository";
import type { CryptoWalletAddress, PaymentConfigValue, PaymentMethodItem, PaymentProvider } from "./types";
import { createBepusdtAdapter } from "./bepusdt";
import { createEpayAdapter } from "./epay";
import { createAlipayAdapter, queryAlipayTrade } from "./alipay";
import { createStripeAdapter } from "./stripe";
import { deliverOrder } from "../delivery/service";
import { findOrderRecord, updateOrderPayment } from "../order/repository";

const defaultPaymentConfigs: Record<PaymentProvider, PaymentConfigValue> = {
  BEPUSDT: {
    provider: "BEPUSDT",
    name: "BEpusdt",
    isEnabled: false,
    baseUrl: "",
    paymentMode: "gateway",
    walletAddresses: [],
    appId: "",
    appSecret: "",
    notifyUrl: "/api/payments/bepusdt/notify",
    returnUrl: "/order/{orderNo}?token={token}",
  },
  EPAY: {
    provider: "EPAY",
    name: "Epay",
    isEnabled: false,
    baseUrl: "",
    pid: "",
    key: "",
    notifyUrl: "/api/payments/epay/notify",
    returnUrl: "/order/{orderNo}?token={token}",
  },
  ALIPAY: {
    provider: "ALIPAY",
    name: "Alipay",
    isEnabled: false,
    baseUrl: "https://openapi.alipay.com",
    alipayAppId: "",
    alipayPrivateKey: "",
    alipayPublicKey: "",
    notifyUrl: "/api/payments/alipay/notify",
    returnUrl: "/order/{orderNo}?token={token}",
  },
  STRIPE: {
    provider: "STRIPE",
    name: "Stripe",
    isEnabled: false,
    baseUrl: "https://api.stripe.com",
    stripeSecretKey: "",
    stripeWebhookSecret: "",
    stripeCurrency: "cny",
    notifyUrl: "/api/payments/stripe/notify",
    returnUrl: "/order/{orderNo}?token={token}",
  },
};

function getPaymentContext() {
  return getContext<{ prisma: PrismaClient }>();
}

function normalizeWalletAddresses(value: unknown): CryptoWalletAddress[] {
  if (!Array.isArray(value)) return [];

  return value
    .map((item, index) => {
      const raw = item as Partial<CryptoWalletAddress>;
      return {
        id: String(raw.id || `wallet-${index + 1}`),
        label: String(raw.label || `钱包 ${index + 1}`).trim(),
        network: String(raw.network || "TRC20").trim(),
        currency: String(raw.currency || "USDT").trim(),
        address: String(raw.address || "").trim(),
      };
    })
    .filter((item) => item.address);
}

function normalizePaymentConfig(record: Awaited<ReturnType<typeof getPaymentConfigRecord>>, provider: PaymentProvider): PaymentConfigValue {
  const defaults = defaultPaymentConfigs[provider];
  if (!record) return defaults;

  try {
    const parsed = JSON.parse(record.configJson) as Partial<PaymentConfigValue>;
    return {
      ...defaults,
      ...parsed,
      walletAddresses: normalizeWalletAddresses(parsed.walletAddresses),
      provider,
      name: record.name,
      isEnabled: record.isEnabled,
    };
  } catch {
    return {
      ...defaults,
      name: record.name,
      isEnabled: record.isEnabled,
    };
  }
}

export async function listEnabledPaymentMethods(prisma?: PrismaClient): Promise<PaymentMethodItem[]> {
  const client = prisma ?? getPaymentContext().prisma;
  const records = await listPaymentConfigRecords(client);

  return (Object.keys(defaultPaymentConfigs) as PaymentProvider[]).map((provider) => {
    const record = records.find((item) => item.provider === provider);
    const value = normalizePaymentConfig(record ?? null, provider);
    return {
      provider,
      label: value.name,
      enabled: value.isEnabled,
      baseUrl: value.baseUrl,
      paymentMode: value.paymentMode,
    };
  });
}

export async function getPaymentConfigs(prisma?: PrismaClient): Promise<Record<string, PaymentConfigValue>> {
  const client = prisma ?? getPaymentContext().prisma;
  const records = await listPaymentConfigRecords(client);
  const result: Record<string, PaymentConfigValue> = {};
  for (const provider of Object.keys(defaultPaymentConfigs) as PaymentProvider[]) {
    const record = records.find((r) => r.provider === provider) ?? null;
    result[provider] = normalizePaymentConfig(record, provider);
  }
  return result;
}

export async function savePaymentConfig(input: PaymentConfigValue) {
  const adminContext = getAdminContext();
  const { prisma } = adminContext;
  const adminId = Number(adminContext.session?.user?.id);
  validatePaymentConfigInput(input as any);

  const config = {
    baseUrl: input.baseUrl?.trim() || "",
    paymentMode: input.paymentMode === "wallet" ? "wallet" : "gateway",
    walletAddresses: normalizeWalletAddresses(input.walletAddresses),
    appId: input.appId?.trim() || "",
    appSecret: input.appSecret?.trim() || "",
    pid: input.pid?.trim() || "",
    key: input.key?.trim() || "",
    notifyUrl: input.notifyUrl?.trim() || "",
    returnUrl: input.returnUrl?.trim() || "",
    alipayAppId: input.alipayAppId?.trim() || "",
    alipayPrivateKey: input.alipayPrivateKey?.trim() || "",
    alipayPublicKey: input.alipayPublicKey?.trim() || "",
    stripeSecretKey: input.stripeSecretKey?.trim() || "",
    stripeWebhookSecret: input.stripeWebhookSecret?.trim() || "",
    stripeCurrency: input.stripeCurrency?.trim() || "cny",
  };

  const record = await upsertPaymentConfigRecord(prisma, input.provider, {
    name: input.name.trim() || defaultPaymentConfigs[input.provider].name,
    isEnabled: input.isEnabled,
    configJson: JSON.stringify(config),
  });

  await logAdminOperation(
    {
      action: "SAVE_PAYMENT_CONFIG",
      targetType: "PaymentConfig",
      targetId: input.provider,
      detail: `enabled=${input.isEnabled}`,
    },
    { prisma, adminId },
  );

  return normalizePaymentConfig(record, input.provider);
}

function createProviderAdapter(config: PaymentConfigValue) {
  if (config.provider === "BEPUSDT") return createBepusdtAdapter(config);
  if (config.provider === "ALIPAY") return createAlipayAdapter(config);
  if (config.provider === "STRIPE") return createStripeAdapter(config);
  return createEpayAdapter(config);
}

async function getBaseOrigin(prisma: PrismaClient) {
  const site = await getSiteSetting(prisma);
  const baseOrigin = site.siteUrl?.trim().replace(/\/+$/, "") || "";
  if (!baseOrigin) throw badRequestError("站点地址未配置", "SITE_URL_MISSING");
  return baseOrigin;
}

function applyUrlTemplate(template: string, values: Record<string, string>) {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => values[key] ?? "");
}

function resolveCallbackUrl(baseOrigin: string, configuredValue: string | undefined, fallbackValue: string, templateValues?: Record<string, string>) {
  const rawValue = (configuredValue?.trim() || fallbackValue).trim();
  const templatedValue = applyUrlTemplate(rawValue, templateValues ?? {});
  if (/^https?:\/\//i.test(templatedValue)) return templatedValue;
  const normalizedPath = templatedValue.startsWith("/") ? templatedValue : `/${templatedValue}`;
  return `${baseOrigin}${normalizedPath}`;
}

export async function createPaymentForOrder(orderNo: string, prisma?: PrismaClient) {
  const client = prisma ?? getPaymentContext().prisma;
  const order = await client.order.findUnique({ where: { orderNo } });

  if (!order) throw notFoundError("订单不存在", "ORDER_NOT_FOUND");
  if (order.paymentStatus === "PAID") throw conflictError("订单已支付", "ORDER_ALREADY_PAID");

  const configs = await getPaymentConfigs(client);
  const config = configs[order.paymentProvider];
  if (!config.isEnabled) throw conflictError(`${config.name} 当前未启用`, "PAYMENT_PROVIDER_DISABLED");

  const isWalletPayment = config.provider === "BEPUSDT" && config.paymentMode === "wallet";
  if (!isWalletPayment && !config.baseUrl) {
    throw badRequestError(`${config.name} 缺少网关地址配置`, "PAYMENT_PROVIDER_BASE_URL_MISSING");
  }

  const baseOrigin = await getBaseOrigin(client);
  const templateValues = {
    orderNo: order.orderNo,
    token: encodeURIComponent(order.queryToken),
  };
  const returnUrl = resolveCallbackUrl(baseOrigin, config.returnUrl, "/order/{orderNo}?token={token}", templateValues);

  if (isWalletPayment) {
    if (!config.walletAddresses?.length) {
      throw badRequestError("USDT/USDC 钱包地址未配置", "CRYPTO_WALLET_ADDRESS_MISSING");
    }

    const result = {
      payUrl: `/order/${order.orderNo}?token=${encodeURIComponent(order.queryToken)}`,
      raw: {
        mode: "wallet",
        addresses: config.walletAddresses.map((item) => ({
          id: item.id,
          label: item.label,
          network: item.network,
          currency: item.currency,
        })),
      },
    };

    await createPaymentLogRecord(client, {
      orderId: order.id,
      provider: order.paymentProvider,
      orderNo: order.orderNo,
      eventType: "CREATE_PAYMENT",
      rawPayload: JSON.stringify(result.raw),
      verifyStatus: "PENDING",
      message: "钱包支付已创建",
    });

    return result;
  }

  const notifyUrl = resolveCallbackUrl(
    baseOrigin,
    config.notifyUrl,
    defaultPaymentConfigs[order.paymentProvider as PaymentProvider]?.notifyUrl ?? "/api/payments/notify",
  );
  const adapter = createProviderAdapter(config);
  const result = await adapter.createPayment({
    orderNo: order.orderNo,
    amount: order.amount,
    productName: order.productNameSnapshot,
    notifyUrl,
    returnUrl,
    paymentChannel: order.paymentChannel ?? undefined,
  });

  if (result.paymentOrderNo) {
    await client.order.update({
      where: { orderNo: order.orderNo },
      data: { paymentOrderNo: result.paymentOrderNo },
    });
  }

  await createPaymentLogRecord(client, {
    orderId: order.id,
    provider: order.paymentProvider,
    orderNo: order.orderNo,
    paymentOrderNo: result.paymentOrderNo,
    eventType: "CREATE_PAYMENT",
    rawPayload: JSON.stringify(result.raw ?? result),
    verifyStatus: "PENDING",
    message: "支付已创建",
  });

  return result;
}

function formatNotifyLogMessage(source: string, message?: string | null, status?: string | null) {
  const base = `source=${source}, ${message || "未知状态"}`;
  return status ? `${base}; status=${status}` : base;
}

function redactSensitiveValue(value: string) {
  if (value.length <= 8) return "***";
  return `${value.slice(0, 4)}***${value.slice(-4)}`;
}

function sanitizePaymentPayload(payload?: Record<string, unknown>) {
  if (!payload) return undefined;
  const sensitivePattern = /(md5|sign|signature|key|secret|appsecret)/i;
  return Object.fromEntries(
    Object.entries(payload).map(([key, value]) => sensitivePattern.test(key) ? [key, redactSensitiveValue(String(value ?? ""))] : [key, value]),
  );
}

async function createNotifyLog(prisma: PrismaClient, input: {
  orderId?: number;
  provider: PaymentProvider;
  orderNo?: string;
  paymentOrderNo?: string;
  eventType?: string;
  rawPayload: string;
  verifyStatus: "PENDING" | "VERIFIED" | "FAILED";
  source: string;
  message?: string | null;
  status?: string | null;
}) {
  await createPaymentLogRecord(prisma, {
    orderId: input.orderId,
    provider: input.provider,
    orderNo: input.orderNo,
    paymentOrderNo: input.paymentOrderNo,
    eventType: input.eventType ?? "NOTIFY",
    rawPayload: input.rawPayload,
    verifyStatus: input.verifyStatus,
    message: formatNotifyLogMessage(input.source, input.message, input.status),
  });
}

function writePaymentNotifyDiagnostic(input: {
  provider: PaymentProvider;
  source: string;
  reason: string;
  payload?: Record<string, unknown>;
  orderNo?: string;
  error?: unknown;
}) {
  const context = {
    event: "payment.notify.diagnostic",
    provider: input.provider,
    source: input.source,
    reason: input.reason,
    orderNo: input.orderNo,
    payload: sanitizePaymentPayload(input.payload),
  };

  if (input.error instanceof Error) {
    logger.error(input.error, context);
    return;
  }

  logger.error(input.reason, {
    ...context,
    error: input.error ? String(input.error) : undefined,
  });
}

export async function queryAlipayPayment(orderNo: string, prisma?: PrismaClient) {
  const client = prisma ?? getPaymentContext().prisma;
  const order = await findOrderRecord(client, orderNo);
  if (!order) throw notFoundError("订单不存在", "ORDER_NOT_FOUND");
  if (order.paymentStatus === "PAID") return { alreadyPaid: true };

  const configs = await getPaymentConfigs(client);
  const config = configs.ALIPAY;
  const result = await queryAlipayTrade(config, orderNo);

  if (result.isPaid) {
    const updated = await updateOrderPayment(client, orderNo, {
      paymentOrderNo: result.tradeNo,
      status: "PAID",
      paymentStatus: "PAID",
      paidAt: new Date(),
    });
    if (updated) {
      await createPaymentLogRecord(client, {
        orderId: order.id,
        provider: "ALIPAY",
        orderNo,
        paymentOrderNo: result.tradeNo,
        eventType: "QUERY_PAID",
        rawPayload: JSON.stringify(result),
        verifyStatus: "VERIFIED",
        message: "查询确认已支付",
      });
      try { await deliverOrder(client, orderNo); } catch {}
    }
  }

  return { alreadyPaid: false, isPaid: result.isPaid };
}

export async function handlePaymentNotify(
  provider: PaymentProvider,
  payload: Record<string, string>,
  prisma: PrismaClient,
  source: string,
) {
  const configs = await getPaymentConfigs(prisma);
  const adapter = createProviderAdapter(configs[provider]);
  const verified = await adapter.verifyNotify(payload);
  const order = verified.orderNo ? await findOrderRecord(prisma, verified.orderNo) : null;
  const rawPayload = JSON.stringify(verified.raw);

  if (!verified.isValid) {
    await createNotifyLog(prisma, {
      orderId: order?.id,
      provider,
      orderNo: verified.orderNo,
      paymentOrderNo: verified.paymentOrderNo,
      rawPayload,
      verifyStatus: "FAILED",
      source,
    message: verified.message ?? "验证失败",
      status: verified.status,
    });
    writePaymentNotifyDiagnostic({ provider, source, reason: verified.message || "回调验证无效", orderNo: verified.orderNo, payload });
    return { ok: false, status: verified.status, message: verified.message || "回调验证无效" };
  }

  if (!verified.orderNo) {
    await createNotifyLog(prisma, {
      provider,
      paymentOrderNo: verified.paymentOrderNo,
      rawPayload,
      verifyStatus: "FAILED",
      source,
      message: "缺少订单号",
      status: verified.status,
    });
    writePaymentNotifyDiagnostic({ provider, source, reason: "缺少订单号", payload });
    return { ok: false, status: verified.status, message: verified.message || "缺少订单号" };
  }

  if (!order) {
    await createNotifyLog(prisma, {
      provider,
      orderNo: verified.orderNo,
      paymentOrderNo: verified.paymentOrderNo,
      rawPayload,
      verifyStatus: "FAILED",
      source,
      message: "订单不存在",
      status: verified.status,
    });
    writePaymentNotifyDiagnostic({ provider, source, reason: "订单不存在", orderNo: verified.orderNo, payload });
    return { ok: false, status: verified.status, message: "订单不存在" };
  }

  if (verified.amount !== undefined && verified.amount !== order.amount) {
    await createNotifyLog(prisma, {
      orderId: order.id,
      provider,
      orderNo: verified.orderNo,
      paymentOrderNo: verified.paymentOrderNo,
      eventType: "NOTIFY_AMOUNT_MISMATCH",
      rawPayload,
      verifyStatus: "FAILED",
      source,
      message: `expected=${order.amount}, actual=${verified.amount}`,
      status: verified.status,
    });
    writePaymentNotifyDiagnostic({ provider, source, reason: "金额不匹配", orderNo: verified.orderNo, payload });
    return { ok: false, status: "FAILED" as const, message: "金额不匹配" };
  }

  if (order.paymentStatus === "PAID") {
    await createNotifyLog(prisma, {
      orderId: order.id,
      provider,
      orderNo: verified.orderNo,
      paymentOrderNo: verified.paymentOrderNo,
      rawPayload,
      verifyStatus: "VERIFIED",
      source,
      message: "订单已支付",
      status: verified.status,
    });
    return { ok: true, status: verified.status, message: "订单已支付" };
  }

  if (verified.status === "PAID") {
    const updated = await updateOrderPayment(prisma, verified.orderNo, {
      paymentOrderNo: verified.paymentOrderNo,
      status: "PAID",
      paymentStatus: "PAID",
      paidAt: new Date(),
    });

    if (!updated) return { ok: true, status: "PAID" as const, message: "订单已支付" };

    await createNotifyLog(prisma, {
      orderId: order.id,
      provider,
      orderNo: verified.orderNo,
      paymentOrderNo: verified.paymentOrderNo,
      rawPayload,
      verifyStatus: "VERIFIED",
      source,
      message: "处理成功",
      status: verified.status,
    });

    if (order.contactType === "EMAIL" && order.contactValue) {
      try {
        await notifyOrderPaid({
          prisma,
          orderId: order.id,
          orderNo: order.orderNo,
          queryToken: order.queryToken,
          productName: order.productNameSnapshot,
          amount: order.amount,
          toEmail: order.contactValue,
        });
      } catch (error) {
        logger.error(error instanceof Error ? error : String(error), { event: "email.order_paid.failed", provider, orderNo: order.orderNo });
      }
    }

    try {
      await deliverOrder(prisma, verified.orderNo);
    } catch (error) {
      writePaymentNotifyDiagnostic({ provider, source, reason: "发货失败", orderNo: verified.orderNo, payload, error });
      await createNotifyLog(prisma, {
        orderId: order.id,
        provider,
        orderNo: verified.orderNo,
        paymentOrderNo: verified.paymentOrderNo,
        rawPayload,
        verifyStatus: "VERIFIED",
        source,
        message: "发货失败",
        status: verified.status,
      });
      return { ok: false, status: "FAILED" as const, message: error instanceof Error ? error.message : "发货失败" };
    }

    return { ok: true, status: verified.status, message: "处理成功" };
  }

  if (verified.status === "FAILED") {
    await updateOrderPayment(prisma, verified.orderNo, {
      paymentOrderNo: verified.paymentOrderNo,
      status: "FAILED",
      paymentStatus: "FAILED",
      paidAt: null,
    });
  }

  await createNotifyLog(prisma, {
    orderId: order.id,
    provider,
    orderNo: verified.orderNo,
    paymentOrderNo: verified.paymentOrderNo,
    rawPayload,
    verifyStatus: "VERIFIED",
    source,
    message: "处理成功",
    status: verified.status,
  });

  return { ok: true, status: verified.status, message: "处理成功" };
}
