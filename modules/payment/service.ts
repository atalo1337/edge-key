import { getContext } from "telefunc";
import { getRequestContext } from "../../lib/request-context";
import type { PrismaClient } from "../../generated/prisma/client";
import { badRequestError, conflictError, externalServiceError, notFoundError } from "../../lib/app-error";
import { logger } from "../../lib/logger";
import { validatePaymentConfigInput } from "../../lib/validators/payment";
import { getAdminContext, logAdminOperation } from "../auth/service";
import { notifyOrderPaid } from "../email/service";
import { getSiteSetting } from "../site/service";
import { createPaymentLogRecord, getPaymentConfigRecord, listPaymentConfigRecords, upsertPaymentConfigRecord } from "./repository";
import type { CryptoWalletAddress, EpayChannel, EpayDevice, EpayInterface, EpayProfile, PaymentConfigValue, PaymentMethodItem, PaymentProvider } from "./types";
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
    epayApiVersion: "v1",
    epayMapi: false,
    epayOrderCheck: false,
    epayOrderTimeout: 300,
    epayOrderTitle: "商品订单号:${trade_no}",
    epayV2Method: "jump",
    epayV2Device: "pc",
    merchantPrivateKey: "",
    platformPublicKey: "",
    epayProfiles: [],
    epayInterfaces: [],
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

const epayChannelLabels: Record<EpayChannel, string> = {
  alipay: "支付宝",
  wxpay: "微信",
  qqpay: "QQ钱包",
  usdt: "USDT",
};
const epayChannelValues = new Set(Object.keys(epayChannelLabels));

function normalizeEpayChannel(value: unknown): EpayChannel {
  const channel = String(value ?? "").trim().toLowerCase();
  return epayChannelValues.has(channel) ? channel as EpayChannel : "alipay";
}

function normalizeEpayDevice(value: unknown): EpayDevice {
  const device = String(value ?? "").trim().toLowerCase();
  return device === "pc" || device === "mobile" || device === "wechat" ? device : "all";
}

function normalizeEpayProfiles(value: unknown, fallback?: Partial<PaymentConfigValue>): EpayProfile[] {
  const items = Array.isArray(value) ? value : [];
  const normalized = items
    .map((item, index) => {
      const raw = item as Partial<EpayProfile>;
      const version = raw.epayApiVersion === "v2" ? "v2" : "v1";
      return {
        id: String(raw.id || `epay-profile-${index + 1}`),
        name: String(raw.name || `配置 ${index + 1}`).trim(),
        baseUrl: String(raw.baseUrl || "").trim(),
        pid: String(raw.pid || "").trim(),
        key: String(raw.key || "").trim(),
        merchantPrivateKey: String(raw.merchantPrivateKey || "").trim(),
        platformPublicKey: String(raw.platformPublicKey || "").trim(),
        epayApiVersion: version,
        epayMapi: Boolean(raw.epayMapi),
        epayOrderCheck: Boolean(raw.epayOrderCheck),
        epayOrderTimeout: Math.max(300, Number(raw.epayOrderTimeout || 300)),
        epayOrderTitle: String(raw.epayOrderTitle || "商品订单号:${trade_no}").trim(),
        epayV2Method: raw.epayV2Method === "web" ? "web" : "jump",
        epayV2Device: raw.epayV2Device === "mobile" ? "mobile" : "pc",
      } satisfies EpayProfile;
    })
    .filter((item) => item.baseUrl || item.pid || item.key || item.merchantPrivateKey || item.platformPublicKey);

  if (normalized.length) return normalized;

  const legacyProfile = {
    id: "epay-profile-1",
    name: String(fallback?.name || "风").trim(),
    baseUrl: String(fallback?.baseUrl || "").trim(),
    pid: String(fallback?.pid || "").trim(),
    key: String(fallback?.key || "").trim(),
    merchantPrivateKey: String(fallback?.merchantPrivateKey || "").trim(),
    platformPublicKey: String(fallback?.platformPublicKey || "").trim(),
    epayApiVersion: fallback?.epayApiVersion === "v2" ? "v2" : "v1",
    epayMapi: Boolean(fallback?.epayMapi),
    epayOrderCheck: Boolean(fallback?.epayOrderCheck),
    epayOrderTimeout: Math.max(300, Number(fallback?.epayOrderTimeout || 300)),
    epayOrderTitle: String(fallback?.epayOrderTitle || "商品订单号:${trade_no}").trim(),
    epayV2Method: fallback?.epayV2Method === "web" ? "web" : "jump",
    epayV2Device: fallback?.epayV2Device === "mobile" ? "mobile" : "pc",
  } satisfies EpayProfile;

  return legacyProfile.baseUrl || legacyProfile.pid || legacyProfile.key || legacyProfile.merchantPrivateKey || legacyProfile.platformPublicKey
    ? [legacyProfile]
    : [];
}

function normalizeEpayInterfaces(value: unknown, profiles: EpayProfile[]): EpayInterface[] {
  const profileIds = new Set(profiles.map((profile) => profile.id));
  const defaultConfigId = profiles[0]?.id || "";
  const items = Array.isArray(value) ? value : [];
  const normalized = items
    .map((item, index) => {
      const raw = item as Partial<EpayInterface>;
      const channel = normalizeEpayChannel(raw.channel);
      const configId = profileIds.has(String(raw.configId || "")) ? String(raw.configId) : defaultConfigId;
      return {
        id: String(raw.id || `epay-interface-${index + 1}`),
        name: String(raw.name || epayChannelLabels[channel]).trim(),
        channel,
        configId,
        enabled: raw.enabled !== false,
        sort: Number.isFinite(Number(raw.sort)) ? Number(raw.sort) : index,
        device: normalizeEpayDevice(raw.device),
      } satisfies EpayInterface;
    })
    .filter((item) => item.configId || !profiles.length);

  if (normalized.length || !profiles.length) return normalized;

  return (["alipay", "wxpay", "qqpay", "usdt"] as EpayChannel[]).map((channel, index) => ({
    id: `epay-interface-${channel}`,
    name: epayChannelLabels[channel],
    channel,
    configId: defaultConfigId,
    enabled: index < 2,
    sort: index,
    device: "all",
  }));
}

function normalizePaymentConfig(record: Awaited<ReturnType<typeof getPaymentConfigRecord>>, provider: PaymentProvider): PaymentConfigValue {
  const defaults = defaultPaymentConfigs[provider];
  if (!record) return defaults;

  try {
    const parsed = JSON.parse(record.configJson) as Partial<PaymentConfigValue>;
    const merged = {
      ...defaults,
      ...parsed,
      provider,
      name: record.name,
      isEnabled: record.isEnabled,
    };
    const epayProfiles = provider === "EPAY" ? normalizeEpayProfiles(parsed.epayProfiles, merged) : [];
    return {
      ...merged,
      walletAddresses: normalizeWalletAddresses(parsed.walletAddresses),
      epayProfiles,
      epayInterfaces: provider === "EPAY" ? normalizeEpayInterfaces(parsed.epayInterfaces, epayProfiles) : [],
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
      epayInterfaces: provider === "EPAY"
        ? (value.epayInterfaces ?? [])
            .filter((item) => item.enabled !== false)
            .sort((left, right) => left.sort - right.sort)
            .map((item) => ({
              id: item.id,
              label: item.name || epayChannelLabels[item.channel],
              channel: item.channel,
              configName: value.epayProfiles?.find((profile) => profile.id === item.configId)?.name || "",
            }))
        : undefined,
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
  const epayProfiles = input.provider === "EPAY" ? normalizeEpayProfiles(input.epayProfiles, input) : [];
  const epayInterfaces = input.provider === "EPAY" ? normalizeEpayInterfaces(input.epayInterfaces, epayProfiles) : [];
  const primaryEpayProfile = epayProfiles[0];

  const config = {
    baseUrl: input.provider === "EPAY" ? (primaryEpayProfile?.baseUrl || input.baseUrl?.trim() || "") : input.baseUrl?.trim() || "",
    paymentMode: input.paymentMode === "wallet" ? "wallet" : "gateway",
    walletAddresses: normalizeWalletAddresses(input.walletAddresses),
    appId: input.appId?.trim() || "",
    appSecret: input.appSecret?.trim() || "",
    pid: input.provider === "EPAY" ? (primaryEpayProfile?.pid || input.pid?.trim() || "") : input.pid?.trim() || "",
    key: input.provider === "EPAY" ? (primaryEpayProfile?.key || input.key?.trim() || "") : input.key?.trim() || "",
    epayApiVersion: input.provider === "EPAY" ? (primaryEpayProfile?.epayApiVersion || (input.epayApiVersion === "v2" ? "v2" : "v1")) : input.epayApiVersion === "v2" ? "v2" : "v1",
    epayMapi: input.provider === "EPAY" ? Boolean(primaryEpayProfile?.epayMapi) : Boolean(input.epayMapi),
    epayOrderCheck: input.provider === "EPAY" ? Boolean(primaryEpayProfile?.epayOrderCheck) : Boolean(input.epayOrderCheck),
    epayOrderTimeout: input.provider === "EPAY" ? Math.max(300, Number(primaryEpayProfile?.epayOrderTimeout || 300)) : Math.max(300, Number(input.epayOrderTimeout || 300)),
    epayOrderTitle: input.provider === "EPAY" ? (primaryEpayProfile?.epayOrderTitle || "商品订单号:${trade_no}") : input.epayOrderTitle?.trim() || "商品订单号:${trade_no}",
    epayV2Method: input.provider === "EPAY" ? (primaryEpayProfile?.epayV2Method === "web" ? "web" : "jump") : input.epayV2Method === "web" ? "web" : "jump",
    epayV2Device: input.provider === "EPAY" ? (primaryEpayProfile?.epayV2Device === "mobile" ? "mobile" : "pc") : input.epayV2Device === "mobile" ? "mobile" : "pc",
    merchantPrivateKey: input.provider === "EPAY" ? (primaryEpayProfile?.merchantPrivateKey || input.merchantPrivateKey?.trim() || "") : input.merchantPrivateKey?.trim() || "",
    platformPublicKey: input.provider === "EPAY" ? (primaryEpayProfile?.platformPublicKey || input.platformPublicKey?.trim() || "") : input.platformPublicKey?.trim() || "",
    epayProfiles,
    epayInterfaces,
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

function resolveEpayPaymentConfig(config: PaymentConfigValue, paymentChannel?: string | null) {
  const profiles = normalizeEpayProfiles(config.epayProfiles, config);
  const interfaces = normalizeEpayInterfaces(config.epayInterfaces, profiles);
  const rawChannel = String(paymentChannel || "").trim();
  const interfaceId = rawChannel.startsWith("epay:") ? rawChannel.slice("epay:".length) : "";
  const selectedInterface = interfaceId
    ? interfaces.find((item) => item.id === interfaceId && item.enabled !== false)
    : interfaces.find((item) => item.channel === normalizeEpayChannel(rawChannel) && item.enabled !== false);
  if (interfaceId && !selectedInterface) {
    throw badRequestError("该易支付接口已关闭或不存在", "EPAY_INTERFACE_UNAVAILABLE");
  }
  const selectedProfile = profiles.find((item) => item.id === selectedInterface?.configId) ?? profiles[0];
  const channel = selectedInterface?.channel ?? normalizeEpayChannel(rawChannel);

  if (!selectedProfile) {
    return { config, channel };
  }

  return {
    channel,
    config: {
      ...config,
      name: selectedInterface?.name || selectedProfile.name || config.name,
      baseUrl: selectedProfile.baseUrl || config.baseUrl,
      pid: selectedProfile.pid || config.pid,
      key: selectedProfile.key || config.key,
      merchantPrivateKey: selectedProfile.merchantPrivateKey || config.merchantPrivateKey,
      platformPublicKey: selectedProfile.platformPublicKey || config.platformPublicKey,
      epayApiVersion: selectedProfile.epayApiVersion || config.epayApiVersion,
      epayMapi: selectedProfile.epayMapi ?? config.epayMapi,
      epayOrderCheck: selectedProfile.epayOrderCheck ?? config.epayOrderCheck,
      epayOrderTimeout: selectedProfile.epayOrderTimeout ?? config.epayOrderTimeout,
      epayOrderTitle: selectedProfile.epayOrderTitle || config.epayOrderTitle,
      epayV2Method: selectedProfile.epayV2Method || config.epayV2Method,
      epayV2Device: selectedProfile.epayV2Device || config.epayV2Device,
    } satisfies PaymentConfigValue,
  };
}

function resolveEpayNotifyConfig(config: PaymentConfigValue, payload: Record<string, string>) {
  const profiles = normalizeEpayProfiles(config.epayProfiles, config);
  if (!profiles.length) return config;

  const payloadPid = String(payload.pid || "").trim();
  const selectedProfile = profiles.find((profile) => profile.pid === payloadPid) ?? profiles[0];
  return {
    ...config,
    baseUrl: selectedProfile.baseUrl || config.baseUrl,
    pid: selectedProfile.pid || config.pid,
    key: selectedProfile.key || config.key,
    merchantPrivateKey: selectedProfile.merchantPrivateKey || config.merchantPrivateKey,
    platformPublicKey: selectedProfile.platformPublicKey || config.platformPublicKey,
    epayApiVersion: selectedProfile.epayApiVersion || config.epayApiVersion,
    epayMapi: selectedProfile.epayMapi ?? config.epayMapi,
    epayOrderCheck: selectedProfile.epayOrderCheck ?? config.epayOrderCheck,
    epayOrderTimeout: selectedProfile.epayOrderTimeout ?? config.epayOrderTimeout,
    epayOrderTitle: selectedProfile.epayOrderTitle || config.epayOrderTitle,
    epayV2Method: selectedProfile.epayV2Method || config.epayV2Method,
    epayV2Device: selectedProfile.epayV2Device || config.epayV2Device,
  } satisfies PaymentConfigValue;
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

const erc20TransferTopic = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const supportedErc20Contracts: Record<string, string> = {
  USDT: "0xdac17f958d2ee523a2206206994597c13d831ec7",
  USDC: "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48",
};
const ethereumRpcUrls = [
  "https://eth.llamarpc.com",
  "https://ethereum.publicnode.com",
  "https://rpc.ankr.com/eth",
  "https://cloudflare-eth.com",
];
const defaultCnyUsdRate = 7;
const cryptoUnit = 1_000_000;

type VerifiedCryptoTransfer = {
  txHash: string;
  network: "ERC20" | "TRC20";
  currency: string;
  amountMicros: number;
  toAddress: string;
  contractAddress?: string;
  raw: unknown;
};

function normalizeCryptoNetwork(value: string) {
  const network = value.trim().toUpperCase();
  if (network.includes("TRC20") || network.includes("TRON")) return "TRC20" as const;
  if (network.includes("ERC20") || network.includes("ETH")) return "ERC20" as const;
  return null;
}

function normalizeCurrency(value: string) {
  return value.trim().toUpperCase();
}

function normalizeAddress(value: string) {
  return value.trim().toLowerCase();
}

function parseTokenAmountToMicros(rawAmount: unknown, decimalsValue: unknown) {
  const rawText = String(rawAmount ?? "").trim();
  if (!/^\d+$/.test(rawText)) return null;

  const decimals = Number(decimalsValue ?? 6);
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 36) return null;

  const amount = BigInt(rawText);
  const divisor = 10n ** BigInt(decimals);
  return Number((amount * BigInt(cryptoUnit)) / divisor);
}

export function getCryptoCnyUsdRate() {
  const rate = Number(process.env.CNY_USD_RATE || defaultCnyUsdRate);
  return Number.isFinite(rate) && rate > 0 ? rate : defaultCnyUsdRate;
}

export function getCryptoPayableAmountMicros(cnyAmountCents: number) {
  const rate = getCryptoCnyUsdRate();
  return Math.ceil((cnyAmountCents / 100 / rate) * cryptoUnit);
}

function extractErc20AddressFromTopic(topic?: string) {
  if (!topic || topic.length < 66) return "";
  return `0x${topic.slice(-40)}`.toLowerCase();
}

async function verifyTrc20Transfer(txHash: string, wallet: CryptoWalletAddress): Promise<VerifiedCryptoTransfer | null> {
  const response = await fetch(`https://apilist.tronscanapi.com/api/transaction-info?hash=${encodeURIComponent(txHash)}`, {
    headers: { accept: "application/json" },
  });
  if (!response.ok) {
    throw externalServiceError("TRC20 链上查询失败，请稍后重试", "TRONSCAN_QUERY_FAILED");
  }

  const data = await response.json() as any;
  const contractResult = String(data.contractRet ?? data.contract_ret ?? "").toUpperCase();
  const success = data.confirmed === true && (!contractResult || contractResult === "SUCCESS");
  if (!success) return null;

  const transfers = Array.isArray(data.trc20TransferInfo)
    ? data.trc20TransferInfo
    : data.tokenTransferInfo
      ? [data.tokenTransferInfo]
      : [];
  const expectedCurrency = normalizeCurrency(wallet.currency);
  const expectedAddress = normalizeAddress(wallet.address);

  for (const transfer of transfers) {
    const symbol = normalizeCurrency(transfer.symbol ?? transfer.tokenAbbr ?? transfer.tokenInfo?.tokenAbbr ?? transfer.tokenInfo?.tokenName ?? "");
    const toAddress = String(transfer.to_address ?? transfer.toAddress ?? "").trim();
    if (symbol !== expectedCurrency || normalizeAddress(toAddress) !== expectedAddress) continue;

    const amountMicros = parseTokenAmountToMicros(
      transfer.amount_str ?? transfer.quant ?? transfer.amount ?? transfer.value,
      transfer.decimals ?? transfer.tokenDecimal ?? transfer.tokenInfo?.tokenDecimal ?? 6,
    );
    if (amountMicros === null) continue;

    return {
      txHash,
      network: "TRC20",
      currency: expectedCurrency,
      amountMicros,
      toAddress,
      contractAddress: transfer.contract_address ?? transfer.contractAddress,
      raw: data,
    };
  }

  return null;
}

async function verifyErc20Transfer(txHash: string, wallet: CryptoWalletAddress): Promise<VerifiedCryptoTransfer | null> {
  let payload: any = null;
  let lastError: unknown = null;

  for (const rpcUrl of ethereumRpcUrls) {
    try {
      const response = await fetch(rpcUrl, {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "eth_getTransactionReceipt",
          params: [txHash],
        }),
      });
      if (!response.ok) {
        lastError = `${rpcUrl} returned ${response.status}`;
        continue;
      }

      payload = await response.json() as any;
      if (!payload?.error) break;
      lastError = payload.error;
      payload = null;
    } catch (error) {
      lastError = error;
    }
  }

  if (!payload) {
    logger.error(lastError instanceof Error ? lastError : String(lastError ?? "unknown"), { event: "crypto.erc20.rpc_failed", txHash });
    throw externalServiceError("ERC20 链上查询失败，请稍后重试", "ETH_RPC_QUERY_FAILED");
  }

  const receipt = payload.result;
  if (!receipt || receipt.status !== "0x1") return null;

  const expectedCurrency = normalizeCurrency(wallet.currency);
  const expectedContract = supportedErc20Contracts[expectedCurrency];
  if (!expectedContract) {
    throw badRequestError("ERC20 当前仅支持 USDT/USDC", "UNSUPPORTED_ERC20_CURRENCY");
  }

  const expectedAddress = normalizeAddress(wallet.address);
  const logs = Array.isArray(receipt.logs) ? receipt.logs : [];
  for (const log of logs) {
    const topics = Array.isArray(log.topics) ? log.topics : [];
    if (normalizeAddress(topics[0] ?? "") !== erc20TransferTopic) continue;
    if (normalizeAddress(log.address ?? "") !== expectedContract) continue;
    if (extractErc20AddressFromTopic(topics[2]) !== expectedAddress) continue;

    const rawAmount = String(log.data ?? "0x0");
    const amountMicros = parseTokenAmountToMicros(BigInt(rawAmount).toString(), 6);
    if (amountMicros === null) continue;

    return {
      txHash,
      network: "ERC20",
      currency: expectedCurrency,
      amountMicros,
      toAddress: wallet.address,
      contractAddress: expectedContract,
      raw: receipt,
    };
  }

  return null;
}

async function verifyCryptoTransfer(txHash: string, wallet: CryptoWalletAddress) {
  const network = normalizeCryptoNetwork(wallet.network);
  if (network === "TRC20") return verifyTrc20Transfer(txHash, wallet);
  if (network === "ERC20") return verifyErc20Transfer(txHash, wallet);
  throw badRequestError("钱包网络仅支持 ERC20/TRC20", "UNSUPPORTED_CRYPTO_NETWORK");
}

export async function createPaymentForOrder(orderNo: string, prisma?: PrismaClient) {
  const client = prisma ?? getPaymentContext().prisma;
  const order = await client.order.findUnique({ where: { orderNo } });

  if (!order) throw notFoundError("订单不存在", "ORDER_NOT_FOUND");
  if (order.paymentStatus === "PAID") throw conflictError("订单已支付", "ORDER_ALREADY_PAID");

  const configs = await getPaymentConfigs(client);
  const storedConfig = configs[order.paymentProvider];
  const epaySelection = storedConfig.provider === "EPAY" ? resolveEpayPaymentConfig(storedConfig, order.paymentChannel) : null;
  const config = epaySelection?.config ?? storedConfig;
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
    paymentChannel: epaySelection?.channel ?? order.paymentChannel ?? undefined,
    clientIp: getRequestContext()?.clientIp || "127.0.0.1",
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

export async function verifyCryptoWalletPaymentForOrder(
  input: { orderId: number; queryToken: string; txHash: string; walletId?: string },
  prisma?: PrismaClient,
) {
  const client = prisma ?? getPaymentContext().prisma;
  const orderId = Number(input.orderId);
  const queryToken = String(input.queryToken ?? "").trim();
  const txHash = String(input.txHash ?? "").trim();

  if (!Number.isInteger(orderId) || orderId <= 0) {
    throw badRequestError("订单参数无效", "ORDER_ID_INVALID");
  }
  if (!queryToken) {
    throw badRequestError("订单查询凭证无效", "ORDER_TOKEN_INVALID");
  }
  if (!txHash || txHash.length < 16 || txHash.length > 128) {
    throw badRequestError("请输入有效的交易哈希 / TxID", "CRYPTO_TX_HASH_INVALID");
  }

  const order = await client.order.findUnique({ where: { id: orderId } });
  if (!order) throw notFoundError("订单不存在", "ORDER_NOT_FOUND");
  if (order.queryToken !== queryToken) {
    throw notFoundError("订单不存在，或查询凭证无效", "ORDER_NOT_FOUND");
  }
  if (order.paymentStatus === "PAID") return { alreadyPaid: true, isPaid: true };
  if (order.paymentProvider !== "BEPUSDT") {
    throw badRequestError("当前订单不是 USDT/USDC 钱包支付", "CRYPTO_PAYMENT_NOT_AVAILABLE");
  }

  const duplicate = await client.order.findFirst({
    where: {
      paymentOrderNo: txHash,
      NOT: { id: order.id },
    },
  });
  if (duplicate) {
    throw conflictError("该交易哈希已被其他订单使用", "CRYPTO_TX_ALREADY_USED");
  }

  const configs = await getPaymentConfigs(client);
  const config = configs.BEPUSDT;
  if (!config.isEnabled || config.paymentMode !== "wallet") {
    throw conflictError("USDT/USDC 钱包支付当前未启用", "CRYPTO_WALLET_PAYMENT_DISABLED");
  }

  const wallets = normalizeWalletAddresses(config.walletAddresses);
  const candidates = input.walletId
    ? wallets.filter((wallet) => wallet.id === input.walletId)
    : wallets;
  if (!candidates.length) {
    throw badRequestError("未找到可验证的钱包地址", "CRYPTO_WALLET_NOT_FOUND");
  }

  let verified: VerifiedCryptoTransfer | null = null;
  for (const wallet of candidates) {
    verified = await verifyCryptoTransfer(txHash, wallet);
    if (verified) break;
  }

  if (!verified) {
    await createPaymentLogRecord(client, {
      orderId: order.id,
      provider: "BEPUSDT",
      orderNo: order.orderNo,
      paymentOrderNo: txHash,
      eventType: "CRYPTO_TX_VERIFY",
      rawPayload: JSON.stringify({ txHash, walletId: input.walletId ?? null }),
      verifyStatus: "FAILED",
      message: "未匹配到该订单的钱包入账",
    });
    throw badRequestError("未匹配到该订单的钱包入账，请确认 TxID、网络、币种和收款地址", "CRYPTO_TX_NOT_MATCHED");
  }

  const expectedCryptoAmountMicros = getCryptoPayableAmountMicros(order.amount);
  if (verified.amountMicros < expectedCryptoAmountMicros) {
    await createPaymentLogRecord(client, {
      orderId: order.id,
      provider: "BEPUSDT",
      orderNo: order.orderNo,
      paymentOrderNo: txHash,
      eventType: "CRYPTO_TX_AMOUNT_MISMATCH",
      rawPayload: JSON.stringify({
        expectedAmountMicros: expectedCryptoAmountMicros,
        orderAmountCny: order.amount,
        cnyUsdRate: getCryptoCnyUsdRate(),
        actualAmountMicros: verified.amountMicros,
        transfer: verified,
      }),
      verifyStatus: "FAILED",
      message: `链上到账金额不足：expectedMicros=${expectedCryptoAmountMicros}, actualMicros=${verified.amountMicros}`,
    });
    throw badRequestError("链上到账金额不足，请按页面显示的 USDT/USDC 金额完成转账", "CRYPTO_TX_AMOUNT_MISMATCH");
  }

  const updated = await updateOrderPayment(client, order.orderNo, {
    paymentOrderNo: txHash,
    status: "PAID",
    paymentStatus: "PAID",
    paidAt: new Date(),
  });

  if (!updated) return { alreadyPaid: true, isPaid: true };

  await createPaymentLogRecord(client, {
    orderId: order.id,
    provider: "BEPUSDT",
    orderNo: order.orderNo,
    paymentOrderNo: txHash,
    eventType: "CRYPTO_TX_VERIFIED",
    rawPayload: JSON.stringify(verified),
    verifyStatus: "VERIFIED",
    message: `${verified.network} ${verified.currency} 入账验证成功`,
  });

  if (order.contactType === "EMAIL" && order.contactValue) {
    try {
      await notifyOrderPaid({
        prisma: client,
        orderId: order.id,
        orderNo: order.orderNo,
        queryToken: order.queryToken,
        productName: order.productNameSnapshot,
        amount: order.amount,
        toEmail: order.contactValue,
      });
    } catch (error) {
      logger.error(error instanceof Error ? error : String(error), { event: "email.order_paid.failed", provider: "BEPUSDT", orderNo: order.orderNo });
    }
  }

  try {
    await deliverOrder(client, order.orderNo);
  } catch (error) {
    writePaymentNotifyDiagnostic({ provider: "BEPUSDT", source: "crypto_tx_verify", reason: "发货失败", orderNo: order.orderNo, error });
  }

  return {
    alreadyPaid: false,
    isPaid: true,
    txHash,
    amountMicros: verified.amountMicros,
    currency: verified.currency,
    network: verified.network,
  };
}

export async function handlePaymentNotify(
  provider: PaymentProvider,
  payload: Record<string, string>,
  prisma: PrismaClient,
  source: string,
) {
  const configs = await getPaymentConfigs(prisma);
  const baseConfig = configs[provider];
  const adapterConfig = provider === "EPAY" ? resolveEpayNotifyConfig(baseConfig, payload) : baseConfig;
  const adapter = createProviderAdapter(adapterConfig);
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
