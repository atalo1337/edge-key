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
  walletAddresses?: CryptoWalletAddress[];
  appId?: string;
  appSecret?: string;
  pid?: string;
  key?: string;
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
