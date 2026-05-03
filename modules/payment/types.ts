export type PaymentProvider = "BEPUSDT" | "EPAY" | "ALIPAY" | "STRIPE";
export type EpayChannel = "alipay" | "wxpay" | "qqpay" | "usdt";
export type EpayDevice = "all" | "pc" | "mobile" | "wechat";

export interface PaymentMethodItem {
  provider: PaymentProvider;
  label: string;
  enabled: boolean;
  baseUrl?: string;
  paymentMode?: "gateway" | "wallet";
  epayInterfaces?: Array<{
    id: string;
    label: string;
    channel: EpayChannel;
    configName: string;
  }>;
}

export interface PaymentConfigValue {
  provider: PaymentProvider;
  name: string;
  isEnabled: boolean;
  baseUrl: string;
  paymentMode?: "gateway" | "wallet";
  epayApiVersion?: "v1" | "v2";
  epayMapi?: boolean;
  epayOrderCheck?: boolean;
  epayOrderTimeout?: number;
  epayOrderTitle?: string;
  epayV2Method?: "jump" | "web";
  epayV2Device?: "pc" | "mobile";
  walletAddresses?: CryptoWalletAddress[];
  appId?: string;
  appSecret?: string;
  pid?: string;
  key?: string;
  merchantPrivateKey?: string;
  platformPublicKey?: string;
  epayProfiles?: EpayProfile[];
  epayInterfaces?: EpayInterface[];
  notifyUrl?: string;
  returnUrl?: string;
  alipayAppId?: string;
  alipayPrivateKey?: string;
  alipayPublicKey?: string;
  stripeSecretKey?: string;
  stripeWebhookSecret?: string;
  stripeCurrency?: string;
}

export interface CryptoWalletAddress {
  id: string;
  label: string;
  network: string;
  currency: "USDT" | "USDC" | string;
  address: string;
}

export interface EpayProfile {
  id: string;
  name: string;
  baseUrl: string;
  pid: string;
  key?: string;
  merchantPrivateKey?: string;
  platformPublicKey?: string;
  epayApiVersion?: "v1" | "v2";
  epayMapi?: boolean;
  epayOrderCheck?: boolean;
  epayOrderTimeout?: number;
  epayOrderTitle?: string;
  epayV2Method?: "jump" | "web";
  epayV2Device?: "pc" | "mobile";
}

export interface EpayInterface {
  id: string;
  name: string;
  channel: EpayChannel;
  configId: string;
  enabled: boolean;
  sort: number;
  device?: EpayDevice;
}
