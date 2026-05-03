<template>
  <div class="mx-auto max-w-md rounded-[30px] bg-white p-8 shadow-sm">
    <p class="text-sm font-semibold text-[#6e6e73]">用户注册</p>
    <h1 class="mt-2 text-3xl font-semibold text-[#1d1d1f]">创建购买账号</h1>
    <div class="mt-8 space-y-4">
      <label class="flex flex-col gap-1.5">
        <span class="text-sm font-medium">用户名</span>
        <input v-model.trim="form.username" class="auth-input" autocomplete="username" placeholder="3-32 位字母数字下划线" />
      </label>
      <label class="flex flex-col gap-1.5">
        <span class="text-sm font-medium">邮箱</span>
        <input v-model.trim="form.email" type="email" class="auth-input" autocomplete="email" placeholder="name@example.com" />
      </label>
      <label class="flex flex-col gap-1.5">
        <span class="text-sm font-medium">密码</span>
        <input v-model="form.password" type="password" class="auth-input" autocomplete="new-password" placeholder="至少 8 位" />
      </label>
      <AppButton variant="primary" :loading="submitting" block @click="handleRegister">注册账号</AppButton>
      <p v-if="message" class="text-sm" :class="messageType === 'success' ? 'text-success' : 'text-error'">{{ message }}</p>
    </div>
    <p class="mt-5 text-center text-sm text-[#6e6e73]">
      已有账号？<a :href="`/auth/login?redirect=${encodeURIComponent(redirect)}`" class="font-semibold text-[#0071e3]">去登录</a>
    </p>
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, ref } from "vue";
import { usePageContext } from "vike-vue/usePageContext";
import AppButton from "../../../components/AppButton.vue";
import { normalizeTelefuncError } from "../../../lib/app-error";
import { onRegisterUser } from "../register.telefunc";

const pageContext = usePageContext();
const submitting = ref(false);
const message = ref("");
const messageType = ref<"success" | "error">("error");
const redirect = computed(() => {
  const raw = pageContext.urlParsed?.search?.redirect;
  return typeof raw === "string" && raw.startsWith("/") ? raw : "/";
});
const form = reactive({
  username: "",
  email: "",
  password: "",
});

async function handleRegister() {
  submitting.value = true;
  message.value = "";
  try {
    await onRegisterUser(form);
    messageType.value = "success";
    message.value = "注册成功，请登录。";
    window.setTimeout(() => {
      window.location.href = `/auth/login?redirect=${encodeURIComponent(redirect.value)}`;
    }, 700);
  } catch (error) {
    messageType.value = "error";
    message.value = normalizeTelefuncError(error, "注册失败");
  } finally {
    submitting.value = false;
  }
}
</script>

<style scoped>
.auth-input {
  min-height: 3.25rem;
  border-radius: 14px;
  border: 1px solid #d2d2d7;
  background: #fff;
  color: #1d1d1f;
  padding: 0 1rem;
  outline: none;
}

.auth-input:focus {
  border-color: #0071e3;
  box-shadow: 0 0 0 4px rgb(0 113 227 / 0.14);
}
</style>
