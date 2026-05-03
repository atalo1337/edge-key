import { verifyCryptoWalletPaymentForOrder } from "../../../modules/payment/service";

export async function onVerifyCryptoPayment(input: { orderId: number; queryToken: string; txHash: string; walletId?: string }) {
  return verifyCryptoWalletPaymentForOrder(input);
}
