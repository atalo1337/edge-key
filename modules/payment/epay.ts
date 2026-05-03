import { createHash, createPrivateKey, createPublicKey, sign as nodeSign, verify as nodeVerify } from "node:crypto";
import { badRequestError, externalServiceError } from "../../lib/app-error";
import type { PaymentProviderAdapter } from "./provider";

interface EpayConfig {
  baseUrl: string;
  pid?: string;
  key?: string;
  epayApiVersion?: "v1" | "v2";
  epayV2Method?: "jump" | "web";
  epayV2Device?: "pc" | "mobile";
  merchantPrivateKey?: string;
  platformPublicKey?: string;
  notifyUrl?: string;
  returnUrl?: string;
}

function normalizeBaseUrl(value: string) {
  return value.replace(/\/+$/, "");
}

function signEpay(payload: Record<string, string | number>, key: string) {
  const base = buildSignString(payload);
  return createHash("md5").update(`${base}${key}`).digest("hex");
}

function buildSignString(payload: Record<string, string | number | undefined | null>) {
  const base = Object.entries(payload)
    .filter(([, value]) => value !== "" && value !== undefined && value !== null)
    .filter(([name]) => name !== "sign" && name !== "sign_type")
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([name, value]) => `${name}=${value}`)
    .join("&");
  return base;
}

function normalizePemKey(value: string, type: "private" | "public") {
  const trimmed = value.trim();
  if (trimmed.includes("-----BEGIN")) return trimmed;

  const body = trimmed.replace(/\s+/g, "").match(/.{1,64}/g)?.join("\n") ?? trimmed;
  return type === "private"
    ? `-----BEGIN PRIVATE KEY-----\n${body}\n-----END PRIVATE KEY-----`
    : `-----BEGIN PUBLIC KEY-----\n${body}\n-----END PUBLIC KEY-----`;
}

function signEpayV2(payload: Record<string, string | number>, privateKey: string) {
  const key = createPrivateKey(normalizePemKey(privateKey, "private"));
  return nodeSign("RSA-SHA256", Buffer.from(buildSignString(payload)), key).toString("base64");
}

function verifyEpayV2(payload: Record<string, string>, publicKey: string) {
  const signature = payload.sign || "";
  if (!signature) return false;
  const key = createPublicKey(normalizePemKey(publicKey, "public"));
  return nodeVerify("RSA-SHA256", Buffer.from(buildSignString(payload)), key, Buffer.from(signature, "base64"));
}

function isEpayV2(config: EpayConfig) {
  return config.epayApiVersion === "v2";
}

function pickV2PayUrl(baseUrl: string, result: Record<string, unknown>) {
  const payType = String(result.pay_type ?? "");
  const payInfo = String(result.pay_info ?? "");
  if (!payInfo) {
    throw externalServiceError("易支付 V2 未返回支付链接", "EPAY_V2_PAY_INFO_MISSING", { details: result });
  }
  if (payType === "html") {
    const encoded = btoa(unescape(encodeURIComponent(payInfo)));
    return `data:text/html;charset=utf-8;base64,${encoded}`;
  }
  return payInfo.startsWith("http") ? payInfo : `${normalizeBaseUrl(baseUrl)}/`;
}

async function createEpayV2Payment(config: EpayConfig, input: Parameters<PaymentProviderAdapter["createPayment"]>[0]) {
  if (!config.baseUrl || !config.pid || !config.merchantPrivateKey || !config.platformPublicKey) {
    throw badRequestError("易支付 V2 配置不完整", "EPAY_V2_CONFIG_INCOMPLETE");
  }

  const paymentChannel = input.paymentChannel === "wxpay" ? "wxpay" : "alipay";
  const payload: Record<string, string | number> = {
    pid: config.pid,
    method: config.epayV2Method || "jump",
    type: paymentChannel,
    out_trade_no: input.orderNo,
    notify_url: input.notifyUrl,
    return_url: input.returnUrl,
    name: input.productName,
    money: (input.amount / 100).toFixed(2),
    clientip: input.clientIp || "127.0.0.1",
    timestamp: String(Math.floor(Date.now() / 1000)),
  };
  if ((config.epayV2Method || "jump") === "web") {
    payload.device = config.epayV2Device || "pc";
  }

  const signedPayload = {
    ...payload,
    sign: signEpayV2(payload, config.merchantPrivateKey),
    sign_type: "RSA",
  };

  const response = await fetch(`${normalizeBaseUrl(config.baseUrl)}/api/pay/create`, {
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded;charset=UTF-8",
      accept: "application/json",
    },
    body: new URLSearchParams(Object.entries(signedPayload).map(([key, value]) => [key, String(value)])).toString(),
  });
  const result = await response.json().catch(() => ({})) as Record<string, unknown>;
  if (!response.ok || Number(result.code) !== 0) {
    throw externalServiceError(String(result.msg || "易支付 V2 下单失败"), "EPAY_V2_CREATE_FAILED", { details: result });
  }
  if (result.sign && !verifyEpayV2(Object.fromEntries(Object.entries(result).map(([key, value]) => [key, String(value)])), config.platformPublicKey)) {
    throw externalServiceError("易支付 V2 下单返回验签失败", "EPAY_V2_RESPONSE_SIGN_INVALID", { details: result });
  }

  return {
    payUrl: pickV2PayUrl(config.baseUrl, result),
    paymentOrderNo: String(result.trade_no || input.orderNo),
    raw: result,
  };
}

export function createEpayAdapter(config: EpayConfig): PaymentProviderAdapter {
  return {
    async createPayment(input) {
      if (isEpayV2(config)) return createEpayV2Payment(config, input);

      if (!config.baseUrl || !config.pid || !config.key) {
        throw badRequestError("Epay 配置不完整", "EPAY_CONFIG_INCOMPLETE");
      }

      const paymentChannel = input.paymentChannel === "wxpay" ? "wxpay" : "alipay";

      const payload = {
        pid: config.pid,
        type: paymentChannel,
        out_trade_no: input.orderNo,
        notify_url: input.notifyUrl,
        return_url: input.returnUrl,
        name: input.productName,
        money: (input.amount / 100).toFixed(2),
      };

      const sign = signEpay(payload, config.key);
      const payUrl = `${normalizeBaseUrl(config.baseUrl)}/submit.php?${new URLSearchParams({
        ...payload,
        sign,
        sign_type: "MD5",
      }).toString()}`;

      return {
        payUrl,
        paymentOrderNo: input.orderNo,
        raw: payload,
      };
    },

    async verifyNotify(payload) {
      if (isEpayV2(config)) {
        if (!config.pid || !config.platformPublicKey) {
          return {
            isValid: false,
            raw: payload,
            message: "缺少易支付 V2 配置",
          };
        }
        const isPidMatched = payload.pid === config.pid;
        const isSignatureMatched = verifyEpayV2(payload, config.platformPublicKey);
        const tradeStatus = payload.trade_status || payload.status || "";

        return {
          isValid: isPidMatched && isSignatureMatched,
          orderNo: payload.out_trade_no,
          paymentOrderNo: payload.trade_no,
          amount: payload.money ? Math.round(Number(payload.money) * 100) : undefined,
          status: tradeStatus === "TRADE_SUCCESS" || tradeStatus === "1" ? "PAID" : tradeStatus ? "FAILED" : "PENDING",
          raw: payload,
          message: !isPidMatched ? "PID 无效" : isSignatureMatched ? "V2 RSA 验签通过" : "V2 RSA 签名无效",
        };
      }

      if (!config.key || !config.pid) {
        return {
          isValid: false,
          raw: payload,
          message: "缺少易支付配置",
        };
      }

      const signature = payload.sign || "";
      const unsignedPayload = { ...payload };
      delete unsignedPayload.sign;
      delete unsignedPayload.sign_type;
      const expected = signEpay(unsignedPayload, config.key);
      const tradeStatus = payload.trade_status || payload.status || "";
      const isPidMatched = payload.pid === config.pid;
      const isSignatureMatched = signature === expected;
      const isValid = isPidMatched && isSignatureMatched;

      return {
        isValid,
        orderNo: payload.out_trade_no,
        paymentOrderNo: payload.trade_no,
        amount: payload.money ? Math.round(Number(payload.money) * 100) : undefined,
        status: tradeStatus === "TRADE_SUCCESS" || tradeStatus === "success" ? "PAID" : tradeStatus ? "FAILED" : "PENDING",
        raw: payload,
        message: !isPidMatched ? "PID 无效" : isSignatureMatched ? "验签通过" : "签名无效",
      };
    },
  };
}
