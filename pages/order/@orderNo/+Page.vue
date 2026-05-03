<template>
  <div v-if="!order" class="rounded-[30px] bg-white p-10 text-center text-[#6e6e73]">订单不存在，或查询凭证无效。</div>
  <div v-else class="space-y-6">
    <section class="card bg-white">
      <div class="card-body">
        <div class="flex items-start justify-between gap-4 max-md:flex-col">
          <div>
            <p class="text-sm font-semibold text-[#6e6e73]">订单</p>
            <h1 class="text-3xl font-semibold tracking-normal text-[#1d1d1f]">{{ order.orderNo }}</h1>
          </div>
          <div class="flex flex-wrap gap-2">
            <StatusTag :type="getOrderStatusType(order.status)">{{ getOrderStatusLabel(order.status) }}</StatusTag>
            <StatusTag :type="getPaymentStatusType(order.paymentStatus)">{{ getPaymentStatusLabel(order.paymentStatus) }}</StatusTag>
            <StatusTag :type="getDeliveryStatusType(order.deliveryStatus)">{{ getDeliveryStatusLabel(order.deliveryStatus) }}</StatusTag>
          </div>
        </div>
      </div>
    </section>

    <section class="grid gap-6 lg:grid-cols-2">
      <article class="card bg-white">
        <div class="card-body">
          <h2 class="card-title">订单信息</h2>
          <div class="space-y-2 text-sm">
            <div class="flex justify-between gap-4"><span>商品</span><span class="text-right">{{ order.productName }}</span></div>
            <div class="flex justify-between"><span>数量</span><span>{{ order.quantity }}</span></div>
            <div class="flex justify-between"><span>金额</span><span>{{ formatCents(order.amount) }}</span></div>
            <div class="flex justify-between"><span>支付方式</span><span>{{ getPaymentProviderLabel(order.paymentProvider) }}</span></div>
          </div>

          <div v-if="order.paymentStatus === 'UNPAID' && isWalletPayment" class="mt-5 space-y-4 rounded-[28px] bg-[#f5f5f7] p-4">
            <div class="flex items-center justify-between gap-3">
              <div>
                <div class="text-sm font-semibold">选择钱包地址</div>
                <p class="text-xs text-[#6e6e73]">请按订单金额转账，到账后填写交易哈希自动验证。</p>
              </div>
              <span class="rounded-full bg-white px-3 py-1 text-xs font-medium">人民币 {{ formatCents(order.amount) }}</span>
            </div>
            <div class="rounded-[22px] bg-white p-4 text-sm text-[#1d1d1f]">
              <div class="text-xs font-semibold text-[#6e6e73]">USDT/USDC 应付金额</div>
              <div class="mt-1 text-2xl font-semibold">{{ formatCryptoMicros(order.cryptoPayableAmountMicros ?? 0) }} {{ selectedWallet?.currency || 'USDT' }}</div>
              <p class="mt-1 text-xs text-[#86868b]">人民币总价 {{ formatCents(order.amount) }}，按 1 USDT/USDC = {{ order.cryptoCnyUsdRate || '-' }} RMB 折算。请按上方稳定币金额转账。</p>
            </div>
            <div class="grid gap-3">
              <label v-for="wallet in order.cryptoWalletAddresses" :key="wallet.id" class="rounded-[22px] border p-4 transition" :class="selectedWalletId === wallet.id ? 'border-[#0071e3] bg-white shadow-sm' : 'border-[#d2d2d7] bg-white/80'">
                <div class="flex items-start justify-between gap-3">
                  <div>
                    <div class="font-semibold">{{ wallet.label }}</div>
                    <div class="mt-1 text-sm text-[#6e6e73]">{{ wallet.currency }} / {{ wallet.network }}</div>
                  </div>
                  <input v-model="selectedWalletId" type="radio" class="sr-only" :value="wallet.id" />
                  <span class="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2" :class="selectedWalletId === wallet.id ? 'border-[#0071e3]' : 'border-[#d2d2d7]'">
                    <span v-if="selectedWalletId === wallet.id" class="h-2.5 w-2.5 rounded-full bg-[#0071e3]"></span>
                  </span>
                </div>
                <div class="mt-3 break-all rounded-2xl bg-[#f5f5f7] px-3 py-2 font-mono text-xs">{{ wallet.address }}</div>
              </label>
            </div>
            <div class="flex flex-wrap gap-3">
              <AppButton size="sm" variant="primary" :disabled="!selectedWallet" @click="copyWalletAddress">复制地址</AppButton>
              <AppButton size="sm" variant="outline" :loading="paying" @click="handleContinuePay">刷新支付页</AppButton>
              <span v-if="copyMessage" class="self-center text-sm text-success">{{ copyMessage }}</span>
            </div>
            <div class="rounded-[22px] bg-white p-4">
              <label class="text-sm font-semibold text-[#1d1d1f]">交易哈希 / TxID</label>
              <input
                v-model.trim="txHash"
                class="input input-bordered mt-2 w-full bg-white font-mono text-sm text-[#1d1d1f] placeholder:text-[#86868b]"
                placeholder="请输入 ERC20/TRC20 链上交易哈希"
              />
              <div class="mt-3 flex flex-wrap items-center gap-3">
                <AppButton size="sm" variant="primary" :loading="verifyingTx" :disabled="!txHash || !selectedWallet" @click="handleVerifyCryptoPayment">验证入账并完成支付</AppButton>
                <span class="text-xs text-[#6e6e73]">仅验证转入上方钱包地址的 USDT/USDC。</span>
              </div>
              <p class="mt-2 text-xs leading-5 text-[#86868b]">转账完成后链上确认和节点同步可能需要约 1 分钟；如果第一次提示未匹配或查询失败，请稍等片刻再试。</p>
              <p v-if="verifyMessage" class="mt-2 text-sm text-success">{{ verifyMessage }}</p>
            </div>
            <p v-if="paymentError" class="text-sm text-error">{{ paymentError }}</p>
          </div>

          <div v-else-if="order.paymentStatus === 'UNPAID'" class="mt-5">
            <AppButton size="sm" variant="primary" :loading="paying" @click="handleContinuePay">继续支付</AppButton>
            <p v-if="paymentError" class="mt-2 text-sm text-error">{{ paymentError }}</p>
          </div>
        </div>
      </article>

      <article class="card bg-white">
        <div class="card-body">
          <h2 class="card-title">发货内容</h2>
          <div v-if="order.deliveryContents.length" class="space-y-2">
            <pre v-for="content in order.deliveryContents" :key="content" class="rounded-[20px] bg-[#f5f5f7] p-4 text-sm">{{ content }}</pre>
          </div>
          <p v-else class="text-sm text-[#6e6e73]">支付确认后将显示发货内容。</p>
        </div>
      </article>
    </section>
  </div>
</template>

<script setup lang="ts">
import { normalizeTelefuncError } from "../../../lib/app-error";
import { computed, ref, onMounted } from "vue";
import AppButton from "../../../components/AppButton.vue";
import { useData } from "vike-vue/useData";
import { formatCents, formatCryptoMicros } from "../../../lib/utils/money";
import { getDeliveryStatusLabel, getDeliveryStatusType, getOrderStatusLabel, getOrderStatusType, getPaymentProviderLabel, getPaymentStatusLabel, getPaymentStatusType } from "../../../lib/utils/order-status";
import StatusTag from "../../../components/StatusTag.vue";
import { onCreatePayment } from "./createPayment.telefunc";
import { onQueryAlipayPayment } from "./queryAlipayPayment.telefunc";
import { onVerifyCryptoPayment } from "./verifyCryptoPayment.telefunc";
import type { Data } from "./+data";

const { order } = useData<Data>();
const paying = ref(false);
const paymentError = ref("");
const selectedWalletId = ref(order?.cryptoWalletAddresses?.[0]?.id ?? "");
const copyMessage = ref("");
const txHash = ref("");
const verifyingTx = ref(false);
const verifyMessage = ref("");
const isWalletPayment = computed(() => order?.paymentProvider === "BEPUSDT" && order.paymentMode === "wallet" && Boolean(order.cryptoWalletAddresses?.length));
const selectedWallet = computed(() => order?.cryptoWalletAddresses?.find((item) => item.id === selectedWalletId.value) ?? null);

onMounted(async () => {
  if (!order || order.paymentStatus !== "UNPAID" || order.paymentProvider !== "ALIPAY") return;
  const params = new URLSearchParams(window.location.search);
  if (!params.get("out_trade_no")) return;
  try {
    const result = await onQueryAlipayPayment({ orderNo: order.orderNo });
    if (result.isPaid || result.alreadyPaid) window.location.reload();
  } catch {}
});

async function handleContinuePay() {
  if (!order) return;

  paying.value = true;
  paymentError.value = "";

  try {
    const result = await onCreatePayment({ orderId: order.id });
    if (result.payUrl) {
      if (result.method === "POST" && result.formPayload) {
        submitPaymentForm(result.payUrl, result.formPayload);
        return;
      }
      window.location.href = result.payUrl;
      return;
    }
    paymentError.value = "未获取到支付链接";
  } catch (error) {
    paymentError.value = normalizeTelefuncError(error, "创建支付失败");
  } finally {
    paying.value = false;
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

async function copyWalletAddress() {
  if (!selectedWallet.value) return;
  await navigator.clipboard.writeText(selectedWallet.value.address);
  copyMessage.value = "已复制";
  window.setTimeout(() => {
    copyMessage.value = "";
  }, 1800);
}

async function handleVerifyCryptoPayment() {
  if (!order || !selectedWallet.value) return;

  verifyingTx.value = true;
  paymentError.value = "";
  verifyMessage.value = "";

  try {
    const result = await onVerifyCryptoPayment({
      orderId: order.id,
      queryToken: order.queryToken,
      txHash: txHash.value,
      walletId: selectedWallet.value.id,
    });
    if (result.isPaid || result.alreadyPaid) {
      verifyMessage.value = "入账验证成功，正在刷新订单。";
      window.setTimeout(() => window.location.reload(), 600);
      return;
    }
    paymentError.value = "暂未确认入账，请稍后再试。";
  } catch (error) {
    paymentError.value = normalizeTelefuncError(error, "验证入账失败");
  } finally {
    verifyingTx.value = false;
  }
}
</script>
