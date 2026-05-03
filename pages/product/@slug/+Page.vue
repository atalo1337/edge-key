<template>
  <div v-if="!product" class="rounded-[30px] bg-white p-10 text-center text-[#6e6e73]">商品不存在或未上架。</div>
  <div v-else class="grid gap-6 lg:grid-cols-[1.55fr_0.9fr]">
    <section class="card overflow-hidden bg-white">
      <figure class="w-full bg-[#f5f5f7]">
        <img :src="product.coverImage || emptyCoverUrl" :alt="product.name" class="max-h-[560px] w-full object-cover" />
      </figure>
      <div class="card-body space-y-5">
        <div>
          <p class="text-sm font-semibold text-[#6e6e73]">商品</p>
          <h1 class="text-5xl font-semibold tracking-normal text-[#1d1d1f]">{{ product.name }}</h1>
          <p class="mt-3 text-lg leading-8 text-[#6e6e73]">{{ product.subtitle }}</p>
        </div>
        <div class="prose max-w-none text-[#424245]" v-html="descriptionHtml"></div>
        <div class="rounded-[24px] bg-[#f5f5f7] p-5 text-sm leading-6 text-[#6e6e73]">
          {{ product.purchaseNote || '下单后将生成待支付订单，支付确认后系统会自动发货。' }}
        </div>
      </div>
    </section>

    <aside>
      <div class="card purchase-card bg-white lg:sticky lg:top-24">
        <div class="card-body space-y-5">
          <div>
            <div class="text-sm text-[#6e6e73]">当前价格</div>
            <div class="text-4xl font-semibold text-[#1d1d1f]">{{ formatCents(product.price) }}</div>
          </div>
          <div class="text-sm text-[#6e6e73]">限购 {{ product.minBuy }} - {{ product.maxBuy }}</div>

          <div class="h-px bg-black/10"></div>

          <div v-if="!isUserLoggedIn" class="rounded-[22px] bg-[#f5f5f7] p-4 text-sm text-[#424245]">
            购买前请先登录用户账号，订单会自动记录到你的账号下。
            <a :href="`/auth/login?redirect=${encodeURIComponent(currentPath)}`" class="ml-1 font-semibold text-[#0071e3]">去登录</a>
          </div>

          <label class="flex flex-col gap-1.5">
            <span class="label-text font-medium">联系邮箱</span>
            <input v-model="form.contactValue" type="email" class="store-input w-full" placeholder="name@example.com" :disabled="!isUserLoggedIn" />
          </label>
          <p class="-mt-2 text-xs text-[#6e6e73]">用于自动发货和售后联系。</p>

          <label class="flex flex-col gap-1.5">
            <span class="label-text font-medium">购买数量</span>
            <input v-model.number="form.quantity" type="number" :min="product.minBuy" :max="product.maxBuy" class="store-input w-full" />
          </label>

          <label class="flex flex-col gap-1.5">
            <span class="label-text font-medium">备注</span>
            <textarea v-model="form.buyerNote" class="store-input min-h-28 w-full resize-y py-3" rows="3" placeholder="可填写订单备注"></textarea>
          </label>

          <div class="space-y-2">
            <div class="text-sm font-medium">支付方式</div>
            <div class="grid gap-3">
              <label v-for="method in paymentMethods" :key="method.provider" class="rounded-[22px] border border-[#d2d2d7] bg-white p-4 text-[#1d1d1f] transition hover:border-[#0071e3]">
                <div class="flex items-center justify-between gap-3">
                  <span>{{ method.label }}</span>
                  <input v-model="form.paymentProvider" type="radio" class="radio radio-primary radio-sm" :value="method.provider" />
                </div>
              </label>
            </div>
          </div>

          <div v-if="form.paymentProvider === 'EPAY'" class="space-y-2">
            <div class="text-sm font-medium">易支付渠道</div>
            <div class="grid gap-3 md:grid-cols-2">
              <label v-for="channel in epayChannels" :key="channel.value" class="rounded-[22px] border border-[#d2d2d7] bg-white p-4 text-[#1d1d1f] transition hover:border-[#0071e3]">
                <div class="flex items-center justify-between gap-3">
                  <span>
                    <span class="block font-semibold">{{ channel.label }}</span>
                    <span v-if="channel.configName" class="mt-0.5 block text-xs text-[#86868b]">{{ channel.configName }}</span>
                  </span>
                  <input v-model="form.paymentChannel" type="radio" class="radio radio-primary radio-sm" :value="channel.value" />
                </div>
              </label>
            </div>
          </div>

          <AppButton variant="primary" :loading="submitting" :disabled="!paymentMethods.length || !isUserLoggedIn" @click="handleCreateOrder">提交订单</AppButton>
          <p v-if="!paymentMethods.length" class="text-sm text-warning">当前暂无可用支付方式，请联系管理员。</p>
          <p v-if="errorMessage" class="text-sm text-error">{{ errorMessage }}</p>
        </div>
      </div>
    </aside>
  </div>
</template>

<script setup lang="ts">
import AppButton from "../../../components/AppButton.vue";
import { normalizeTelefuncError } from "../../../lib/app-error";
import { computed, reactive, ref } from "vue";
import { useData } from "vike-vue/useData";
import { usePageContext } from "vike-vue/usePageContext";
import { isEmail } from "../../../lib/validators/email";
import { formatCents } from "../../../lib/utils/money";
import { onCreateOrder } from "./createOrder.telefunc";
import type { PaymentProvider } from "../../../modules/payment/types";
import { isMobile } from "../../../lib/utils/device";
import { onMounted, watch } from "vue";
import { saveLocalOrder } from "../../../lib/local-orders";
import type { Data } from "./+data";
import emptyCoverUrl from "../../../assets/empty.jpg";

const { product, paymentMethods } = useData<Data>();
const pageContext = usePageContext();
const submitting = ref(false);
const errorMessage = ref("");
const epayChannelLabels = {
  alipay: "支付宝",
  wxpay: "微信",
  qqpay: "QQ钱包",
  usdt: "USDT",
} as const;
const epayMethod = computed(() => paymentMethods.find((method) => method.provider === "EPAY"));
const epayChannels = computed(() => {
  const dynamicChannels = epayMethod.value?.epayInterfaces?.length
    ? epayMethod.value.epayInterfaces.map((item) => ({
        value: `epay:${item.id}`,
        label: item.label || epayChannelLabels[item.channel] || item.channel,
        configName: item.configName,
      }))
    : null;
  return dynamicChannels ?? [
    { value: "alipay", label: "支付宝", configName: "" },
    { value: "wxpay", label: "微信", configName: "" },
    { value: "qqpay", label: "QQ钱包", configName: "" },
    { value: "usdt", label: "USDT", configName: "" },
  ];
});

const form = reactive({
  quantity: product?.minBuy ?? 1,
  contactValue: pageContext.session?.user?.email ?? "",
  buyerNote: "",
  paymentProvider: (paymentMethods[0]?.provider ?? "BEPUSDT") as PaymentProvider,
  paymentChannel: "alipay_h5",
});
const isUserLoggedIn = computed(() => pageContext.session?.user?.role === "user");
const currentPath = computed(() => pageContext.urlPathname || `/product/${product?.slug ?? ""}`);

let mobile = false;
onMounted(() => {
  mobile = isMobile();
  if (form.paymentProvider === "EPAY") form.paymentChannel = epayChannels.value[0]?.value || "alipay";
  else if (form.paymentProvider === "ALIPAY") form.paymentChannel = mobile ? "alipay_h5" : "alipay_pc";
});

watch(() => form.paymentProvider, (provider) => {
  if (provider === "EPAY") form.paymentChannel = epayChannels.value[0]?.value || "alipay";
  else if (provider === "ALIPAY") form.paymentChannel = mobile ? "alipay_h5" : "alipay_pc";
  else form.paymentChannel = "";
});

watch(epayChannels, (channels) => {
  if (form.paymentProvider !== "EPAY") return;
  if (!channels.some((channel) => channel.value === form.paymentChannel)) {
    form.paymentChannel = channels[0]?.value || "alipay";
  }
}, { immediate: true });

const descriptionHtml = formatDescriptionHtml(product?.description || "");

async function handleCreateOrder() {
  if (!product) return;
  if (!isUserLoggedIn.value) {
    window.location.href = `/auth/login?redirect=${encodeURIComponent(currentPath.value)}`;
    return;
  }

  const contactEmail = form.contactValue.trim();
  if (!contactEmail) {
    errorMessage.value = "请填写联系邮箱";
    return;
  }

  if (!isEmail(contactEmail)) {
    errorMessage.value = "请输入正确的邮箱地址";
    return;
  }

  submitting.value = true;
  errorMessage.value = "";

  try {
    const result = await onCreateOrder({
      productId: product.id,
      quantity: form.quantity,
      paymentProvider: form.paymentProvider,
      paymentChannel: form.paymentProvider === "EPAY" || form.paymentProvider === "ALIPAY" ? form.paymentChannel : undefined,
      contactType: "EMAIL",
      contactValue: contactEmail,
      buyerNote: form.buyerNote,
    });

    saveLocalOrder({
      orderNo: result.orderNo,
      queryToken: result.queryToken,
      productName: product.name,
      amount: result.amount,
      createdAt: new Date().toISOString(),
      paymentStatus: result.paymentStatus ?? "UNPAID",
    });

    if (result.payUrl) {
      if (result.method === "POST" && result.formPayload) {
        submitPaymentForm(result.payUrl, result.formPayload);
        return;
      }
      window.location.href = result.payUrl;
      return;
    }

    window.location.href = `/order/${result.orderNo}?token=${encodeURIComponent(result.queryToken)}`;
  } catch (error) {
    errorMessage.value = normalizeTelefuncError(error, "下单失败");
  } finally {
    submitting.value = false;
  }
}

function submitPaymentForm(action: string, payload: Record<string, string | number>) {
  const formElement = document.createElement("form");
  formElement.method = "POST";
  formElement.action = action;
  formElement.style.display = "none";
  Object.entries(payload).forEach(([name, value]) => {
    const inputElement = document.createElement("input");
    inputElement.type = "hidden";
    inputElement.name = name;
    inputElement.value = String(value);
    formElement.appendChild(inputElement);
  });
  document.body.appendChild(formElement);
  formElement.submit();
}

function formatDescriptionHtml(value: string) {
  const trimmed = value.trim();
  if (!trimmed) return "<p>暂无商品描述。</p>";
  if (/<[a-z][\s\S]*>/i.test(trimmed)) return trimmed;
  return `<p>${escapeHtml(trimmed).replace(/\r?\n/g, "<br>")}</p>`;
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
</script>

<style scoped>
:deep(.prose img) {
  display: block;
  max-width: 100%;
  height: auto;
  margin: 1rem auto;
  border-radius: 24px;
}

.purchase-card {
  color: #1d1d1f;
}

.store-input {
  border-radius: 14px;
  border: 1px solid #d2d2d7;
  background: #ffffff;
  color: #1d1d1f;
  padding: 0 1rem;
  min-height: 3.35rem;
  font-size: 1rem;
  line-height: 1.5;
  outline: none;
  box-shadow: inset 0 1px 2px rgb(0 0 0 / 0.04);
}

.store-input::placeholder {
  color: #86868b;
}

.store-input:focus {
  border-color: #0071e3;
  box-shadow: 0 0 0 4px rgb(0 113 227 / 0.14);
}
</style>
