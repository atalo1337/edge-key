export type PaymentProvider = "BEPUSDT" | "EPAY" | "ALIPAY" | "STRIPE";

export interface PaymentMethodItem {
  provider: PaymentProvider;
  label: string;
  enabled: boolean;
  baseUrl?: string;
  paymentMode?: "gateway" | "wallet";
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
