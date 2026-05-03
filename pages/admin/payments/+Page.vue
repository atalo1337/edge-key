<template>
  <section class="space-y-6 text-[#1d1d1f]">
    <div class="rounded-[22px] border border-[#bfdbfe] bg-[#eff6ff] px-5 py-4 text-sm font-medium text-[#1d4ed8]">
      启用支付前，请先前往“站点设置”配置网站地址，否则无法获取支付结果。
    </div>
    <div role="tablist" class="flex flex-wrap gap-2 rounded-[24px] border border-[#d2d2d7] bg-white p-2 shadow-sm">
      <button type="button" class="pay-tab" :class="{ 'pay-tab-active': activeTab === 'BEPUSDT' }" @click="activeTab = 'BEPUSDT'">
        BEpusdt
        <span v-if="localConfigs.BEPUSDT?.isEnabled" class="ml-1.5 inline-block w-2 h-2 rounded-full bg-success"></span>
      </button>
      <button type="button" class="pay-tab" :class="{ 'pay-tab-active': activeTab === 'EPAY' }" @click="activeTab = 'EPAY'">
        Epay
        <span v-if="localConfigs.EPAY?.isEnabled" class="ml-1.5 inline-block w-2 h-2 rounded-full bg-success"></span>
      </button>
      <button type="button" class="pay-tab" :class="{ 'pay-tab-active': activeTab === 'ALIPAY' }" @click="activeTab = 'ALIPAY'">
        支付宝
        <span v-if="localConfigs.ALIPAY?.isEnabled" class="ml-1.5 inline-block w-2 h-2 rounded-full bg-success"></span>
      </button>
      <button type="button" class="pay-tab" :class="{ 'pay-tab-active': activeTab === 'STRIPE' }" @click="activeTab = 'STRIPE'">
        Stripe
        <span v-if="localConfigs.STRIPE?.isEnabled" class="ml-1.5 inline-block w-2 h-2 rounded-full bg-success"></span>
      </button>
    </div>
    <PaymentConfigCard v-if="activeTab === 'BEPUSDT'" provider="BEPUSDT" title="Usdt/Usdc(数字货币)" :initial-value="localConfigs.BEPUSDT" @saved="localConfigs.BEPUSDT = $event" />
    <EpayInterfaceManager v-if="activeTab === 'EPAY'" :initial-value="localConfigs.EPAY" @saved="localConfigs.EPAY = $event" />
    <PaymentConfigCard v-if="activeTab === 'ALIPAY'" provider="ALIPAY" title="支付宝(官方)" :initial-value="localConfigs.ALIPAY" @saved="localConfigs.ALIPAY = $event" />
    <PaymentConfigCard v-if="activeTab === 'STRIPE'" provider="STRIPE" title="Stripe(信用卡)" :initial-value="localConfigs.STRIPE" @saved="localConfigs.STRIPE = $event" />
  </section>
</template>

<script setup lang="ts">
import { ref, reactive } from "vue";
import { useData } from "vike-vue/useData";
import PaymentConfigCard from "./PaymentConfigCard.vue";
import EpayInterfaceManager from "./EpayInterfaceManager.vue";
import type { Data } from "./+data";

const { configs } = useData<Data>();
const activeTab = ref("BEPUSDT");
const localConfigs = reactive<Record<string, any>>({ ...configs });
</script>

<style scoped>
.pay-tab {
  min-height: 2.5rem;
  border-radius: 999px;
  padding: 0 1rem;
  font-size: 0.95rem;
  font-weight: 700;
  color: #6e6e73;
  transition: background 0.15s, color 0.15s;
}

.pay-tab-active {
  background: #1d1d1f;
  color: #ffffff;
}
</style>
