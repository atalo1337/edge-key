import { badRequestError } from "../app-error";

export function validatePaymentConfigInput(input: {
  name?: string;
  baseUrl?: string;
  provider: string;
  isEnabled?: boolean;
  paymentMode?: "gateway" | "wallet";
  epayApiVersion?: "v1" | "v2";
  epayMapi?: boolean;
  epayOrderCheck?: boolean;
  epayOrderTimeout?: number;
  epayOrderTitle?: string;
  walletAddresses?: { address?: string }[];
  appSecret?: string;
  pid?: string;
  key?: string;
  merchantPrivateKey?: string;
  platformPublicKey?: string;
  epayProfiles?: Array<{
    name?: string;
    baseUrl?: string;
    pid?: string;
    key?: string;
    merchantPrivateKey?: string;
    platformPublicKey?: string;
    epayApiVersion?: "v1" | "v2";
  }>;
  epayInterfaces?: Array<{
    name?: string;
    enabled?: boolean;
    configId?: string;
  }>;
}) {
  const name = input.name?.trim() || "";
  if (!name) {
    throw badRequestError("支付方式名称不能为空", "PAYMENT_NAME_REQUIRED");
  }

  const baseUrl = input.baseUrl?.trim() || "";
  const isWalletPayment = input.provider === "BEPUSDT" && input.paymentMode === "wallet";
  const usesEpayProfiles = input.provider === "EPAY" && Array.isArray(input.epayProfiles) && input.epayProfiles.length > 0;
  if (input.isEnabled !== false && !isWalletPayment && !usesEpayProfiles && !baseUrl) {
    throw badRequestError("启用网关模式时必须填写网关地址", "PAYMENT_BASE_URL_REQUIRED");
  }

  if (input.provider === "BEPUSDT" && input.isEnabled !== false && isWalletPayment && !input.walletAddresses?.some((item) => item.address?.trim())) {
    throw badRequestError("启用钱包直显模式时至少需要填写一个钱包地址", "CRYPTO_WALLET_ADDRESS_REQUIRED");
  }

  if (input.provider === "BEPUSDT" && input.isEnabled !== false && !isWalletPayment && !input.appSecret?.trim()) {
    throw badRequestError("BEpusdt 网关模式必须填写 App Secret", "BEPUSDT_APP_SECRET_REQUIRED");
  }

  if (input.provider === "EPAY" && input.isEnabled !== false) {
    if (Array.isArray(input.epayProfiles) && input.epayProfiles.length) {
      const profiles = input.epayProfiles;
      const enabledInterfaces = Array.isArray(input.epayInterfaces) ? input.epayInterfaces.filter((item) => item.enabled !== false) : [];
      if (!enabledInterfaces.length) {
        throw badRequestError("易支付启用时至少需要启用一个支付接口", "EPAY_INTERFACE_REQUIRED");
      }

      for (const profile of profiles) {
        const profileName = profile.name?.trim() || "未命名配置";
        if (!profile.baseUrl?.trim()) {
          throw badRequestError(`易支付配置"${profileName}"必须填写接口地址`, "EPAY_PROFILE_BASE_URL_REQUIRED");
        }
        if (!profile.pid?.trim()) {
          throw badRequestError(`易支付配置"${profileName}"必须填写商户 ID`, "EPAY_PROFILE_PID_REQUIRED");
        }
        if (profile.epayApiVersion === "v2") {
          if (!profile.merchantPrivateKey?.trim()) {
            throw badRequestError(`易支付配置"${profileName}"必须填写商户私钥`, "EPAY_PROFILE_PRIVATE_KEY_REQUIRED");
          }
          if (!profile.platformPublicKey?.trim()) {
            throw badRequestError(`易支付配置"${profileName}"必须填写平台公钥`, "EPAY_PROFILE_PUBLIC_KEY_REQUIRED");
          }
        } else if (!profile.key?.trim()) {
          throw badRequestError(`易支付配置"${profileName}"必须填写 Key`, "EPAY_PROFILE_KEY_REQUIRED");
        }
      }
      return { name, baseUrl };
    }

    if (!input.pid?.trim()) {
      throw badRequestError("易支付必须填写 PID", "EPAY_PID_REQUIRED");
    }
    if (input.epayApiVersion === "v2") {
      if (!input.merchantPrivateKey?.trim()) {
        throw badRequestError("易支付 V2 必须填写商户私钥", "EPAY_V2_PRIVATE_KEY_REQUIRED");
      }
      if (!input.platformPublicKey?.trim()) {
        throw badRequestError("易支付 V2 必须填写平台公钥", "EPAY_V2_PUBLIC_KEY_REQUIRED");
      }
    } else if (!input.key?.trim()) {
      throw badRequestError("易支付必须填写 Key", "EPAY_KEY_REQUIRED");
    }
  }

  return { name, baseUrl };
}
