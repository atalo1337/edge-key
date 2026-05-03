<template>
  <div class="rounded-3xl border border-base-300 bg-base-200/50 p-2">
    <button type="button" class="rounded-full px-4 py-2 text-sm font-medium transition" :class="modelValue.epayApiVersion !== 'v2' ? 'bg-base-100 shadow-sm' : 'text-base-content/60'" @click="modelValue.epayApiVersion = 'v1'">
      V1 MD5
    </button>
    <button type="button" class="rounded-full px-4 py-2 text-sm font-medium transition" :class="modelValue.epayApiVersion === 'v2' ? 'bg-base-100 shadow-sm' : 'text-base-content/60'" @click="modelValue.epayApiVersion = 'v2'">
      V2 RSA
    </button>
  </div>

  <div class="grid gap-4 md:grid-cols-2">
    <label class="flex flex-col gap-1.5">
      <span class="label-text font-medium">PID</span>
      <input v-model="modelValue.pid" class="input input-bordered w-full" />
    </label>
    <label v-if="modelValue.epayApiVersion !== 'v2'" class="flex flex-col gap-1.5">
      <span class="label-text font-medium">Key</span>
      <SecretInput v-model="modelValue.key" />
    </label>
    <label v-if="modelValue.epayApiVersion === 'v2'" class="flex flex-col gap-1.5">
      <span class="label-text font-medium">V2 接口类型</span>
      <select v-model="modelValue.epayV2Method" class="select select-bordered w-full">
        <option value="jump">跳转支付 jump</option>
        <option value="web">通用网页 web</option>
      </select>
    </label>
    <label v-if="modelValue.epayApiVersion === 'v2' && modelValue.epayV2Method === 'web'" class="flex flex-col gap-1.5">
      <span class="label-text font-medium">设备类型</span>
      <select v-model="modelValue.epayV2Device" class="select select-bordered w-full">
        <option value="pc">电脑浏览器 pc</option>
        <option value="mobile">手机浏览器 mobile</option>
      </select>
    </label>
  </div>

  <div v-if="modelValue.epayApiVersion === 'v2'" class="grid gap-4">
    <label class="flex flex-col gap-1.5">
      <span class="label-text font-medium">商户私钥</span>
      <textarea v-model="modelValue.merchantPrivateKey" class="textarea textarea-bordered min-h-36 font-mono text-xs" placeholder="-----BEGIN PRIVATE KEY-----"></textarea>
    </label>
    <label class="flex flex-col gap-1.5">
      <span class="label-text font-medium">平台公钥</span>
      <textarea v-model="modelValue.platformPublicKey" class="textarea textarea-bordered min-h-36 font-mono text-xs" placeholder="-----BEGIN PUBLIC KEY-----"></textarea>
    </label>
  </div>

  <p class="text-xs text-base-content/60">
    V1 使用 MD5 Key；V2 使用 SHA256WithRSA，需在易支付商户后台生成商户 RSA 密钥并复制平台公钥。`返回地址` 支持 `{orderNo}`、`{token}` 占位符。
  </p>
</template>

<script setup lang="ts">
import SecretInput from "../../../../components/SecretInput.vue";
defineProps<{ modelValue: Record<string, any> }>();
</script>
