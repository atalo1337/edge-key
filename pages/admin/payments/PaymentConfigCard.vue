<template>
  <section class="card bg-base-100">
    <div class="card-body space-y-5">
      <div class="flex items-center justify-between gap-4 max-md:flex-col max-md:items-start">
        <div>
          <h1 class="text-2xl font-semibold tracking-normal">{{ title }}</h1>
          <p class="text-sm text-base-content/70">配置支付参数，并控制该支付方式是否在前台展示。</p>
        </div>
        <label class="label cursor-pointer gap-3">
          <span class="label-text font-medium">启用</span>
          <input v-model="form.isEnabled" type="checkbox" class="toggle toggle-primary" />
        </label>
      </div>

      <div class="grid gap-4 md:grid-cols-2">
        <label class="flex flex-col gap-1.5">
          <span class="label-text font-medium">显示名称</span>
          <input v-model="form.name" class="input input-bordered w-full" />
        </label>
        <label class="flex flex-col gap-1.5">
          <span class="label-text font-medium">网关地址</span>
          <input
            v-model="form.baseUrl"
            class="input input-bordered w-full"
            placeholder="https://pay.example.com"
            :disabled="isBaseUrlReadonly"
            :readonly="isBaseUrlReadonly"
          />
        </label>
      </div>

      <component :is="formMap[provider]" v-model="extraFields" />

      <div class="grid gap-4 md:grid-cols-2">
        <label class="flex flex-col gap-1.5">
          <span class="label-text font-medium">通知地址</span>
          <input v-model="form.notifyUrl" class="input input-bordered w-full" placeholder="/api/payments/epay/notify" />
        </label>
        <label class="flex flex-col gap-1.5">
          <span class="label-text font-medium">返回地址</span>
          <input v-model="form.returnUrl" class="input input-bordered w-full" placeholder="/order/{orderNo}?token={token}" />
        </label>
      </div>

      <div class="flex items-center gap-3">
        <AppButton variant="primary" :loading="saving" @click="handleSave">保存配置</AppButton>
        <span v-if="saved" class="badge badge-success">已保存</span>
        <span v-if="errorMessage" class="text-sm text-error">{{ errorMessage }}</span>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, reactive, ref } from "vue";
import AppButton from "../../../components/AppButton.vue";
import { normalizeTelefuncError } from "../../../lib/app-error";
import { onSavePaymentConfig } from "./savePaymentConfig.telefunc";
import BEpusdtForm from "./forms/BEpusdtForm.vue";
import EpayForm from "./forms/EpayForm.vue";
import AlipayForm from "./forms/AlipayForm.vue";
import StripeForm from "./forms/StripeForm.vue";
import type { PaymentProvider, PaymentConfigValue } from "../../../modules/payment/types";

const formMap = { BEPUSDT: BEpusdtForm, EPAY: EpayForm, ALIPAY: AlipayForm, STRIPE: StripeForm };

const emit = defineEmits<{ saved: [value: PaymentConfigValue] }>();

const props = defineProps<{
  provider: PaymentProvider;
  title: string;
  initialValue: PaymentConfigValue | null;
}>();

const form = reactive({
  name: props.initialValue?.name ?? (props.provider === "BEPUSDT" ? "BEpusdt" : "支付方式"),
  isEnabled: props.initialValue?.isEnabled ?? false,
  baseUrl: props.initialValue?.baseUrl ?? "",
  notifyUrl: props.initialValue?.notifyUrl ?? "",
  returnUrl: props.initialValue?.returnUrl ?? "",
});

const extraFields = reactive(
  props.provider === "BEPUSDT"
    ? {
        appId: props.initialValue?.appId ?? "",
        appSecret: props.initialValue?.appSecret ?? "",
        paymentMode: props.initialValue?.paymentMode ?? "gateway",
        walletAddresses: props.initialValue?.walletAddresses?.length
          ? props.initialValue.walletAddresses.map((item) => ({ ...item }))
          : [{ id: "wallet-1", label: "USDT TRC20", currency: "USDT", network: "TRC20", address: "" }],
      }
    : props.provider === "ALIPAY"
      ? {
          alipayAppId: props.initialValue?.alipayAppId ?? "",
          alipayPrivateKey: props.initialValue?.alipayPrivateKey ?? "",
          alipayPublicKey: props.initialValue?.alipayPublicKey ?? "",
        }
      : props.provider === "STRIPE"
        ? {
            stripeSecretKey: props.initialValue?.stripeSecretKey ?? "",
            stripeWebhookSecret: props.initialValue?.stripeWebhookSecret ?? "",
            stripeCurrency: props.initialValue?.stripeCurrency ?? "cny",
          }
        : {
            pid: props.initialValue?.pid ?? "",
            key: props.initialValue?.key ?? "",
            epayApiVersion: props.initialValue?.epayApiVersion ?? "v1",
            epayMapi: props.initialValue?.epayMapi ?? false,
            epayOrderCheck: props.initialValue?.epayOrderCheck ?? false,
            epayOrderTimeout: props.initialValue?.epayOrderTimeout ?? 300,
            epayOrderTitle: props.initialValue?.epayOrderTitle ?? "商品订单号:${trade_no}",
            epayV2Method: props.initialValue?.epayV2Method ?? "jump",
            epayV2Device: props.initialValue?.epayV2Device ?? "pc",
            merchantPrivateKey: props.initialValue?.merchantPrivateKey ?? "",
            platformPublicKey: props.initialValue?.platformPublicKey ?? "",
          },
);

const saving = ref(false);
const saved = ref(false);
const errorMessage = ref("");
const isBaseUrlReadonly = computed(() => props.provider === "STRIPE" || (props.provider === "BEPUSDT" && (extraFields as any).paymentMode === "wallet"));

async function handleSave() {
  saving.value = true;
  saved.value = false;
  errorMessage.value = "";
  try {
    const result = await onSavePaymentConfig({ provider: props.provider, ...form, ...extraFields });
    form.name = result.name;
    form.isEnabled = result.isEnabled;
    form.baseUrl = result.baseUrl;
    form.notifyUrl = result.notifyUrl ?? "";
    form.returnUrl = result.returnUrl ?? "";
    if (props.provider === "BEPUSDT") {
      (extraFields as any).appId = result.appId ?? "";
      (extraFields as any).appSecret = result.appSecret ?? "";
      (extraFields as any).paymentMode = result.paymentMode ?? "gateway";
      (extraFields as any).walletAddresses = result.walletAddresses?.length ? result.walletAddresses.map((item) => ({ ...item })) : [];
    } else if (props.provider === "STRIPE") {
      (extraFields as any).stripeSecretKey = result.stripeSecretKey ?? "";
      (extraFields as any).stripeWebhookSecret = result.stripeWebhookSecret ?? "";
      (extraFields as any).stripeCurrency = result.stripeCurrency ?? "cny";
    } else if (props.provider === "ALIPAY") {
      (extraFields as any).alipayAppId = result.alipayAppId ?? "";
      (extraFields as any).alipayPrivateKey = result.alipayPrivateKey ?? "";
      (extraFields as any).alipayPublicKey = result.alipayPublicKey ?? "";
    } else {
      (extraFields as any).pid = result.pid ?? "";
      (extraFields as any).key = result.key ?? "";
      (extraFields as any).epayApiVersion = result.epayApiVersion ?? "v1";
      (extraFields as any).epayMapi = result.epayMapi ?? false;
      (extraFields as any).epayOrderCheck = result.epayOrderCheck ?? false;
      (extraFields as any).epayOrderTimeout = result.epayOrderTimeout ?? 300;
      (extraFields as any).epayOrderTitle = result.epayOrderTitle ?? "商品订单号:${trade_no}";
      (extraFields as any).epayV2Method = result.epayV2Method ?? "jump";
      (extraFields as any).epayV2Device = result.epayV2Device ?? "pc";
      (extraFields as any).merchantPrivateKey = result.merchantPrivateKey ?? "";
      (extraFields as any).platformPublicKey = result.platformPublicKey ?? "";
    }
    saved.value = true;
    emit("saved", { provider: props.provider, ...form, ...extraFields });
  } catch (error) {
    errorMessage.value = normalizeTelefuncError(error, "保存失败");
  } finally {
    saving.value = false;
  }
}
</script>
