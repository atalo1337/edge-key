export interface CreatePaymentInput {
  orderNo: string;
  amount: number;
  productName: string;
  notifyUrl: string;
  returnUrl: string;
  paymentChannel?: string;
  clientIp?: string;
}

export interface CreatePaymentResult {
  payUrl: string;
  paymentOrderNo?: string;
  raw?: unknown;
  method?: "GET" | "POST";
  formPayload?: Record<string, string | number>;
  timeoutSeconds?: number;
}

export interface VerifyNotifyResult {
  isValid: boolean;
  orderNo?: string;
  paymentOrderNo?: string;
  amount?: number;
  status?: "PENDING" | "PAID" | "FAILED";
  raw: Record<string, string>;
  message?: string;
}

export interface PaymentProviderAdapter {
  createPayment(input: CreatePaymentInput): Promise<CreatePaymentResult>;
  verifyNotify(payload: Record<string, string>): Promise<VerifyNotifyResult>;
}
