<template>
  <div class="space-y-5">
    <div class="inline-flex rounded-full bg-base-200 p-1">
      <button type="button" class="rounded-full px-4 py-2 text-sm font-medium transition" :class="modelValue.paymentMode !== 'wallet' ? 'bg-base-100 shadow-sm' : 'text-base-content/60'" @click="modelValue.paymentMode = 'gateway'">
        网关模式
      </button>
      <button type="button" class="rounded-full px-4 py-2 text-sm font-medium transition" :class="modelValue.paymentMode === 'wallet' ? 'bg-base-100 shadow-sm' : 'text-base-content/60'" @click="modelValue.paymentMode = 'wallet'">
        钱包直显
      </button>
    </div>

    <div v-if="modelValue.paymentMode !== 'wallet'" class="grid gap-4 md:grid-cols-2">
      <label class="flex flex-col gap-1.5">
        <span class="label-text font-medium">App ID</span>
        <input v-model="modelValue.appId" class="input input-bordered w-full" />
      </label>
      <label class="flex flex-col gap-1.5">
        <span class="label-text font-medium">App Secret</span>
        <SecretInput v-model="modelValue.appSecret" />
      </label>
    </div>

    <div v-else class="space-y-3">
      <div class="flex items-center justify-between gap-3">
        <div>
          <h3 class="font-semibold">USDT/USDC 钱包地址</h3>
          <p class="text-sm text-base-content/60">可添加多个币种或网络，用户在订单页自行选择。</p>
        </div>
        <button type="button" class="btn btn-sm rounded-full" @click="addAddress">添加地址</button>
      </div>

      <div v-for="(wallet, index) in modelValue.walletAddresses" :key="wallet.id" class="grid gap-3 rounded-3xl border border-base-300 bg-base-100 p-4 md:grid-cols-[1fr_0.8fr_0.8fr_2fr_auto]">
        <input v-model="wallet.label" class="input input-bordered w-full" placeholder="显示名称" />
        <input v-model="wallet.currency" class="input input-bordered w-full" placeholder="USDT" />
        <input v-model="wallet.network" class="input input-bordered w-full" placeholder="TRC20/ERC20" />
        <input v-model="wallet.address" class="input input-bordered w-full font-mono text-sm" placeholder="钱包地址" />
        <button type="button" class="btn btn-ghost btn-sm rounded-full" @click="removeAddress(index)">删除</button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import SecretInput from "../../../../components/SecretInput.vue";

const props = defineProps<{ modelValue: Record<string, any> }>();

function addAddress() {
  if (!Array.isArray(props.modelValue.walletAddresses)) {
    props.modelValue.walletAddresses = [];
  }

  props.modelValue.walletAddresses.push({
    id: `${Date.now()}-${props.modelValue.walletAddresses.length}`,
    label: `钱包 ${props.modelValue.walletAddresses.length + 1}`,
    currency: "USDT",
    network: "TRC20",
    address: "",
  });
}

function removeAddress(index: number) {
  props.modelValue.walletAddresses.splice(index, 1);
}
</script>
