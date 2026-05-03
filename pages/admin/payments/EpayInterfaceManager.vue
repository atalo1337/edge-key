<template>
  <section class="space-y-6 text-[#1d1d1f]">
    <div class="rounded-[28px] border border-[#d2d2d7] bg-white p-6 shadow-sm">
      <div class="flex items-start justify-between gap-4 max-md:flex-col">
        <div>
          <p class="text-sm font-semibold text-[#0071e3]">支付接口</p>
          <h1 class="mt-1 text-3xl font-semibold tracking-normal">易支付</h1>
          <p class="mt-2 text-sm leading-6 text-[#6e6e73]">一个接口行绑定一个通道和一个配置文件，前台只展示已启用的接口。</p>
        </div>
        <label class="flex items-center gap-3 rounded-full border border-[#d2d2d7] bg-[#f5f5f7] px-4 py-2">
          <span class="text-sm font-semibold">总开关</span>
          <input v-model="isEnabled" type="checkbox" class="toggle toggle-primary" />
        </label>
      </div>

      <div class="mt-6 flex flex-wrap gap-3">
        <AppButton variant="primary" @click="openInterfaceEditor()">新增支付接口</AppButton>
        <AppButton variant="outline" @click="openProfileEditor()">新增配置文件</AppButton>
        <AppButton variant="success" :loading="saving" @click="handleSave">保存全部配置</AppButton>
        <span v-if="saved" class="self-center rounded-full bg-[#e8f7ed] px-3 py-1 text-sm font-semibold text-[#16783b]">已保存</span>
      </div>
      <p v-if="errorMessage" class="mt-3 text-sm font-medium text-[#ff375f]">{{ errorMessage }}</p>
    </div>

    <div class="rounded-[28px] border border-[#d2d2d7] bg-white p-6 shadow-sm">
      <div class="flex items-center justify-between gap-3">
        <div>
          <h2 class="text-xl font-semibold">接口列表</h2>
          <p class="mt-1 text-sm text-[#6e6e73]">支付宝、微信、QQ钱包、USDT 都从这里添加和启用。</p>
        </div>
      </div>
      <div class="mt-5 overflow-x-auto">
        <table class="min-w-[1040px] w-full text-left text-sm">
          <thead class="border-b border-[#d2d2d7] text-xs font-semibold text-[#6e6e73]">
            <tr>
              <th class="py-3 pr-4">商户</th>
              <th class="py-3 pr-4">接口名称</th>
              <th class="py-3 pr-4">钱的去向</th>
              <th class="py-3 pr-4">插件</th>
              <th class="py-3 pr-4">支付通道</th>
              <th class="py-3 pr-4">配置文件</th>
              <th class="py-3 pr-4">支持设备</th>
              <th class="py-3 pr-4">分站</th>
              <th class="py-3 pr-4">手续费</th>
              <th class="py-3 pr-4">总开关</th>
              <th class="py-3 pr-4">排序</th>
              <th class="py-3 pr-4 text-right">操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="item in sortedInterfaces" :key="item.id" class="border-b border-[#f5f5f7] text-[#1d1d1f]">
              <td class="py-4 pr-4">
                <span class="inline-flex rounded-lg bg-[#edf5ff] px-2.5 py-1 text-xs font-semibold text-[#0071e3]">官</span>
              </td>
              <td class="py-4 pr-4 font-semibold">{{ item.name }}</td>
              <td class="py-4 pr-4"><span class="rounded-full bg-[#e8f7ed] px-3 py-1 text-xs font-semibold text-[#16783b]">平台</span></td>
              <td class="py-4 pr-4 text-[#424245]">易支付</td>
              <td class="py-4 pr-4">{{ channelLabel(item.channel) }}</td>
              <td class="py-4 pr-4">{{ profileName(item.configId) }}</td>
              <td class="py-4 pr-4"><span class="rounded-full bg-[#f5f5f7] px-3 py-1 text-xs font-semibold text-[#6e6e73]">{{ deviceLabel(item.device) }}</span></td>
              <td class="py-4 pr-4 text-[#86868b]">关闭</td>
              <td class="py-4 pr-4 text-[#424245]">0.000 / 0.000</td>
              <td class="py-4 pr-4">
                <input v-model="item.enabled" type="checkbox" class="toggle toggle-primary toggle-sm" />
              </td>
              <td class="py-4 pr-4">
                <input v-model.number="item.sort" type="number" class="ek-input h-9 w-20" />
              </td>
              <td class="py-4 pl-4 text-right">
                <div class="inline-flex gap-2">
                  <button type="button" class="icon-btn text-[#0071e3]" title="修改" @click="openInterfaceEditor(item)">修改</button>
                  <button type="button" class="icon-btn text-[#ff375f]" title="删除" @click="removeInterface(item.id)">删除</button>
                </div>
              </td>
            </tr>
            <tr v-if="!interfaces.length">
              <td colspan="12" class="py-10 text-center text-[#86868b]">暂无支付接口，先新增一个。</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <div class="rounded-[28px] border border-[#d2d2d7] bg-white p-6 shadow-sm">
      <div class="flex items-center justify-between gap-3 max-md:flex-col max-md:items-start">
        <div>
          <h2 class="text-xl font-semibold">配置文件</h2>
          <p class="mt-1 text-sm text-[#6e6e73]">保存 PID、Key、V2 RSA 公私钥、MAPI 和查单设置。</p>
        </div>
        <AppButton variant="outline" @click="openProfileEditor()">添加配置文件</AppButton>
      </div>
      <div class="mt-5 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        <article v-for="profile in profiles" :key="profile.id" class="rounded-[22px] border border-[#d2d2d7] bg-[#f5f5f7] p-4">
          <div class="flex items-start justify-between gap-3">
            <div>
              <h3 class="font-semibold">{{ profile.name }}</h3>
              <p class="mt-1 break-all text-xs text-[#6e6e73]">{{ profile.baseUrl || '未填写接口地址' }}</p>
            </div>
            <span class="rounded-full bg-white px-2.5 py-1 text-xs font-semibold">{{ profile.epayApiVersion === 'v2' ? 'V2 RSA' : 'V1 MD5' }}</span>
          </div>
          <div class="mt-4 flex flex-wrap gap-2 text-xs text-[#424245]">
            <span class="rounded-full bg-white px-2.5 py-1">PID {{ profile.pid || '-' }}</span>
            <span class="rounded-full bg-white px-2.5 py-1">MAPI {{ profile.epayMapi ? '开' : '关' }}</span>
            <span class="rounded-full bg-white px-2.5 py-1">二次验证 {{ profile.epayOrderCheck ? '开' : '关' }}</span>
          </div>
          <div class="mt-4 flex gap-2">
            <AppButton size="xs" variant="outline" @click="openProfileEditor(profile)">修改</AppButton>
            <AppButton size="xs" variant="danger" @click="removeProfile(profile.id)">删除</AppButton>
          </div>
        </article>
      </div>
    </div>

    <div v-if="showInterfaceEditor" class="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4">
      <form class="w-full max-w-2xl rounded-[28px] bg-white p-6 text-[#1d1d1f] shadow-2xl" @submit.prevent="saveInterfaceEditor">
        <div class="flex items-center justify-between gap-3">
          <h2 class="text-2xl font-semibold">{{ interfaceForm.id ? '修改支付接口' : '新增支付接口' }}</h2>
          <button type="button" class="text-2xl leading-none text-[#86868b]" @click="showInterfaceEditor = false">×</button>
        </div>
        <div class="mt-6 grid gap-4 md:grid-cols-[160px_1fr]">
          <label class="ek-label">接口名称</label>
          <input v-model="interfaceForm.name" class="ek-input" placeholder="微信" />
          <label class="ek-label">支付插件</label>
          <input value="易支付" class="ek-input bg-[#f5f5f7]" readonly />
          <label class="ek-label">支付通道</label>
          <select v-model="interfaceForm.channel" class="ek-input">
            <option value="alipay">支付宝</option>
            <option value="wxpay">微信</option>
            <option value="qqpay">QQ钱包</option>
            <option value="usdt">USDT</option>
          </select>
          <label class="ek-label">支付配置</label>
          <select v-model="interfaceForm.configId" class="ek-input">
            <option v-for="profile in profiles" :key="profile.id" :value="profile.id">{{ profile.name }}</option>
          </select>
          <label class="ek-label">支持设备</label>
          <select v-model="interfaceForm.device" class="ek-input">
            <option value="all">通用</option>
            <option value="pc">电脑</option>
            <option value="mobile">手机</option>
            <option value="wechat">微信</option>
          </select>
          <label class="ek-label">排序</label>
          <input v-model.number="interfaceForm.sort" type="number" class="ek-input" />
          <label class="ek-label">总开关</label>
          <label class="flex items-center gap-3">
            <input v-model="interfaceForm.enabled" type="checkbox" class="toggle toggle-primary" />
            <span class="text-sm text-[#424245]">{{ interfaceForm.enabled ? '启用' : '关闭' }}</span>
          </label>
        </div>
        <div class="mt-6 flex justify-end gap-3">
          <AppButton variant="default" @click="showInterfaceEditor = false">取消</AppButton>
          <AppButton variant="primary" type="submit">保存接口</AppButton>
        </div>
      </form>
    </div>

    <div v-if="showProfileEditor" class="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/35 p-4">
      <form class="my-6 w-full max-w-3xl rounded-[28px] bg-white p-6 text-[#1d1d1f] shadow-2xl" @submit.prevent="saveProfileEditor">
        <div class="flex items-center justify-between gap-3">
          <h2 class="text-2xl font-semibold">{{ profileForm.id ? '修改配置文件' : '新增配置文件' }}</h2>
          <button type="button" class="text-2xl leading-none text-[#86868b]" @click="showProfileEditor = false">×</button>
        </div>
        <div class="mt-6 grid gap-4 md:grid-cols-[160px_1fr]">
          <label class="ek-label">配置名称 <span class="text-[#ff375f]">*</span></label>
          <input v-model="profileForm.name" class="ek-input" placeholder="风" />
          <label class="ek-label">接口版本</label>
          <div class="inline-flex w-fit rounded-full bg-[#f5f5f7] p-1">
            <button type="button" class="rounded-full px-4 py-2 text-sm font-semibold" :class="profileForm.epayApiVersion === 'v1' ? 'bg-white shadow-sm text-[#1d1d1f]' : 'text-[#6e6e73]'" @click="profileForm.epayApiVersion = 'v1'">V1 MD5</button>
            <button type="button" class="rounded-full px-4 py-2 text-sm font-semibold" :class="profileForm.epayApiVersion === 'v2' ? 'bg-white shadow-sm text-[#1d1d1f]' : 'text-[#6e6e73]'" @click="profileForm.epayApiVersion = 'v2'">V2 RSA</button>
          </div>
          <label class="ek-label">接口地址</label>
          <input v-model="profileForm.baseUrl" class="ek-input" placeholder="https://pae.eabu.cn/" />
          <label class="ek-label">商户 ID</label>
          <input v-model="profileForm.pid" class="ek-input" />
          <label v-if="profileForm.epayApiVersion === 'v1'" class="ek-label">Key</label>
          <input v-if="profileForm.epayApiVersion === 'v1'" v-model="profileForm.key" class="ek-input" />
          <label v-if="profileForm.epayApiVersion === 'v2'" class="ek-label">平台公钥</label>
          <textarea v-if="profileForm.epayApiVersion === 'v2'" v-model="profileForm.platformPublicKey" class="ek-input min-h-28 py-3 font-mono text-xs" placeholder="-----BEGIN PUBLIC KEY-----"></textarea>
          <label v-if="profileForm.epayApiVersion === 'v2'" class="ek-label">商户私钥</label>
          <textarea v-if="profileForm.epayApiVersion === 'v2'" v-model="profileForm.merchantPrivateKey" class="ek-input min-h-28 py-3 font-mono text-xs" placeholder="-----BEGIN PRIVATE KEY-----"></textarea>
          <label class="ek-label">MAPI</label>
          <label class="flex items-center gap-3">
            <input v-model="profileForm.epayMapi" type="checkbox" class="toggle toggle-primary" />
            <span class="text-sm text-[#424245]">启用后直接获取支付链接，平台支持时建议打开。</span>
          </label>
          <label class="ek-label">回调远程二次验证</label>
          <label class="flex items-center gap-3">
            <input v-model="profileForm.epayOrderCheck" type="checkbox" class="toggle toggle-primary" />
            <span class="text-sm text-[#424245]">回调时主动查单，安全性更高。</span>
          </label>
          <label class="ek-label">自定义订单超时</label>
          <input v-model.number="profileForm.epayOrderTimeout" type="number" min="300" class="ek-input" />
          <label class="ek-label">自定义订单标题</label>
          <input v-model="profileForm.epayOrderTitle" class="ek-input" placeholder="商品订单号:${trade_no}" />
        </div>
        <div class="mt-6 flex justify-end gap-3">
          <AppButton variant="default" @click="showProfileEditor = false">取消</AppButton>
          <AppButton variant="primary" type="submit">保存配置文件</AppButton>
        </div>
      </form>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, reactive, ref } from "vue";
import AppButton from "../../../components/AppButton.vue";
import { normalizeTelefuncError } from "../../../lib/app-error";
import { onSavePaymentConfig } from "./savePaymentConfig.telefunc";
import type { EpayChannel, EpayDevice, EpayInterface, EpayProfile, PaymentConfigValue } from "../../../modules/payment/types";

const props = defineProps<{ initialValue: PaymentConfigValue | null }>();
const emit = defineEmits<{ saved: [value: PaymentConfigValue] }>();

const channelLabels: Record<EpayChannel, string> = {
  alipay: "支付宝",
  wxpay: "微信",
  qqpay: "QQ钱包",
  usdt: "USDT",
};
const deviceLabels: Record<EpayDevice, string> = {
  all: "通用",
  pc: "电脑",
  mobile: "手机",
  wechat: "微信",
};

function legacyProfile(): EpayProfile {
  return {
    id: "epay-profile-1",
    name: props.initialValue?.epayProfiles?.[0]?.name || "风",
    baseUrl: props.initialValue?.baseUrl || "",
    pid: props.initialValue?.pid || "",
    key: props.initialValue?.key || "",
    merchantPrivateKey: props.initialValue?.merchantPrivateKey || "",
    platformPublicKey: props.initialValue?.platformPublicKey || "",
    epayApiVersion: props.initialValue?.epayApiVersion || "v1",
    epayMapi: props.initialValue?.epayMapi ?? false,
    epayOrderCheck: props.initialValue?.epayOrderCheck ?? false,
    epayOrderTimeout: props.initialValue?.epayOrderTimeout ?? 300,
    epayOrderTitle: props.initialValue?.epayOrderTitle || "商品订单号:${trade_no}",
    epayV2Method: props.initialValue?.epayV2Method || "jump",
    epayV2Device: props.initialValue?.epayV2Device || "pc",
  };
}

function createDefaultInterfaces(configId: string): EpayInterface[] {
  return (["alipay", "wxpay", "qqpay", "usdt"] as EpayChannel[]).map((channel, index) => ({
    id: `epay-interface-${channel}`,
    name: channelLabels[channel],
    channel,
    configId,
    enabled: index < 2,
    sort: index,
    device: "all",
  }));
}

const profiles = reactive<EpayProfile[]>(
  props.initialValue?.epayProfiles?.length
    ? props.initialValue.epayProfiles.map((item) => ({ ...item }))
    : [legacyProfile()],
);
const interfaces = reactive<EpayInterface[]>(
  props.initialValue?.epayInterfaces?.length
    ? props.initialValue.epayInterfaces.map((item, index) => ({ ...item, sort: Number(item.sort ?? index), device: item.device || "all" }))
    : createDefaultInterfaces(profiles[0]?.id || "epay-profile-1"),
);
const isEnabled = ref(props.initialValue?.isEnabled ?? false);
const saving = ref(false);
const saved = ref(false);
const errorMessage = ref("");
const showInterfaceEditor = ref(false);
const showProfileEditor = ref(false);

const interfaceForm = reactive<EpayInterface>({
  id: "",
  name: "",
  channel: "alipay",
  configId: profiles[0]?.id || "",
  enabled: true,
  sort: 0,
  device: "all",
});
const profileForm = reactive<EpayProfile>({
  id: "",
  name: "",
  baseUrl: "",
  pid: "",
  key: "",
  merchantPrivateKey: "",
  platformPublicKey: "",
  epayApiVersion: "v1",
  epayMapi: false,
  epayOrderCheck: false,
  epayOrderTimeout: 300,
  epayOrderTitle: "商品订单号:${trade_no}",
  epayV2Method: "jump",
  epayV2Device: "pc",
});

const sortedInterfaces = computed(() => [...interfaces].sort((left, right) => left.sort - right.sort));

function channelLabel(channel: EpayChannel) {
  return channelLabels[channel] || channel;
}

function deviceLabel(device?: EpayDevice) {
  return deviceLabels[device || "all"] || "通用";
}

function profileName(configId: string) {
  return profiles.find((profile) => profile.id === configId)?.name || "未选择";
}

function nextId(prefix: string) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function openInterfaceEditor(item?: EpayInterface) {
  Object.assign(interfaceForm, item ?? {
    id: "",
    name: "",
    channel: "alipay",
    configId: profiles[0]?.id || "",
    enabled: true,
    sort: interfaces.length,
    device: "all",
  });
  showInterfaceEditor.value = true;
}

function saveInterfaceEditor() {
  const next = {
    ...interfaceForm,
    id: interfaceForm.id || nextId("epay-interface"),
    name: interfaceForm.name.trim() || channelLabels[interfaceForm.channel],
    configId: interfaceForm.configId || profiles[0]?.id || "",
    sort: Number.isFinite(Number(interfaceForm.sort)) ? Number(interfaceForm.sort) : interfaces.length,
  };
  const index = interfaces.findIndex((item) => item.id === next.id);
  if (index >= 0) interfaces[index] = next;
  else interfaces.push(next);
  showInterfaceEditor.value = false;
}

function removeInterface(id: string) {
  const index = interfaces.findIndex((item) => item.id === id);
  if (index >= 0) interfaces.splice(index, 1);
}

function openProfileEditor(item?: EpayProfile) {
  Object.assign(profileForm, item ?? {
    id: "",
    name: "",
    baseUrl: "",
    pid: "",
    key: "",
    merchantPrivateKey: "",
    platformPublicKey: "",
    epayApiVersion: "v1",
    epayMapi: false,
    epayOrderCheck: false,
    epayOrderTimeout: 300,
    epayOrderTitle: "商品订单号:${trade_no}",
    epayV2Method: "jump",
    epayV2Device: "pc",
  });
  showProfileEditor.value = true;
}

function saveProfileEditor() {
  const next = {
    ...profileForm,
    id: profileForm.id || nextId("epay-profile"),
    name: profileForm.name.trim() || `配置 ${profiles.length + 1}`,
    baseUrl: profileForm.baseUrl.trim(),
    pid: profileForm.pid.trim(),
    key: profileForm.key?.trim() || "",
    merchantPrivateKey: profileForm.merchantPrivateKey?.trim() || "",
    platformPublicKey: profileForm.platformPublicKey?.trim() || "",
    epayOrderTimeout: Math.max(300, Number(profileForm.epayOrderTimeout || 300)),
    epayOrderTitle: profileForm.epayOrderTitle?.trim() || "商品订单号:${trade_no}",
  } satisfies EpayProfile;
  const index = profiles.findIndex((item) => item.id === next.id);
  if (index >= 0) profiles[index] = next;
  else profiles.push(next);
  if (!interfaces.length) interfaces.push(...createDefaultInterfaces(next.id));
  showProfileEditor.value = false;
}

function removeProfile(id: string) {
  if (profiles.length <= 1) {
    errorMessage.value = "至少保留一个配置文件";
    return;
  }
  const index = profiles.findIndex((item) => item.id === id);
  if (index >= 0) profiles.splice(index, 1);
  const fallbackId = profiles[0]?.id || "";
  interfaces.forEach((item) => {
    if (item.configId === id) item.configId = fallbackId;
  });
}

async function handleSave() {
  saving.value = true;
  saved.value = false;
  errorMessage.value = "";
  try {
    const primary = profiles[0] || legacyProfile();
    const result = await onSavePaymentConfig({
      provider: "EPAY",
      name: "易支付",
      isEnabled: isEnabled.value,
      baseUrl: primary.baseUrl,
      pid: primary.pid,
      key: primary.key,
      merchantPrivateKey: primary.merchantPrivateKey,
      platformPublicKey: primary.platformPublicKey,
      epayApiVersion: primary.epayApiVersion,
      epayMapi: primary.epayMapi,
      epayOrderCheck: primary.epayOrderCheck,
      epayOrderTimeout: primary.epayOrderTimeout,
      epayOrderTitle: primary.epayOrderTitle,
      epayV2Method: primary.epayV2Method,
      epayV2Device: primary.epayV2Device,
      epayProfiles: profiles.map((item) => ({ ...item })),
      epayInterfaces: interfaces.map((item) => ({ ...item })),
      notifyUrl: props.initialValue?.notifyUrl || "/api/payments/epay/notify",
      returnUrl: props.initialValue?.returnUrl || "/order/{orderNo}?token={token}",
    });
    saved.value = true;
    emit("saved", result);
  } catch (error) {
    errorMessage.value = normalizeTelefuncError(error, "保存失败");
  } finally {
    saving.value = false;
  }
}
</script>

<style scoped>
.ek-label {
  display: flex;
  align-items: center;
  min-height: 2.75rem;
  font-size: 0.95rem;
  font-weight: 600;
  color: #424245;
}

.ek-input {
  width: 100%;
  min-height: 2.75rem;
  border-radius: 14px;
  border: 1px solid #d2d2d7;
  background: #ffffff;
  color: #1d1d1f;
  padding: 0 1rem;
  outline: none;
}

.ek-input::placeholder {
  color: #86868b;
}

.ek-input:focus {
  border-color: #0071e3;
  box-shadow: 0 0 0 4px rgb(0 113 227 / 0.14);
}

.icon-btn {
  min-height: 2rem;
  border-radius: 999px;
  background: #f5f5f7;
  padding: 0 0.75rem;
  font-size: 0.8rem;
  font-weight: 700;
}
</style>
