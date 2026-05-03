import { assertAdminAccess } from "../../../modules/auth/service";
import { savePaymentConfig } from "../../../modules/payment/service";
import type { CryptoWalletAddress, EpayInterface, EpayProfile, PaymentProvider } from "../../../modules/payment/types";

export async function onSavePaymentConfig(input: {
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
}) {
  assertAdminAccess();
  return savePaymentConfig(input);
}
