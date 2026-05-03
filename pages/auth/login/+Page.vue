<template>
  <div class="mx-auto max-w-md rounded-[30px] bg-white p-8 shadow-sm">
    <p class="text-sm font-semibold text-[#6e6e73]">用户登录</p>
    <h1 class="mt-2 text-3xl font-semibold text-[#1d1d1f]">登录后购买商品</h1>
    <form class="mt-8 space-y-4" method="post" :action="callbackUrl">
      <input type="hidden" name="csrfToken" :value="csrfToken" />
      <label class="flex flex-col gap-1.5">
        <span class="text-sm font-medium">用户名或邮箱</span>
        <input name="username" class="auth-input" autocomplete="username" required />
      </label>
      <label class="flex flex-col gap-1.5">
        <span class="text-sm font-medium">密码</span>
        <input name="password" type="password" class="auth-input" autocomplete="current-password" required />
      </label>
      <AppButton type="submit" variant="primary" :disabled="!csrfToken" block>登录</AppButton>
      <p v-if="errorMessage" class="text-sm text-error">{{ errorMessage }}</p>
    </form>
    <p class="mt-5 text-center text-sm text-[#6e6e73]">
      还没有账号？<a :href="`/auth/register?redirect=${encodeURIComponent(redirect)}`" class="font-semibold text-[#0071e3]">立即注册</a>
    </p>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { usePageContext } from "vike-vue/usePageContext";
import AppButton from "../../../components/AppButton.vue";

const pageContext = usePageContext();
const csrfToken = ref("");
const redirect = computed(() => {
  const raw = pageContext.urlParsed?.search?.redirect;
  return typeof raw === "string" && raw.startsWith("/") ? raw : "/";
});
const callbackUrl = computed(() => `/api/auth/callback/user-credentials?callbackUrl=${encodeURIComponent(redirect.value)}`);
const errorMessage = computed(() => {
  const error = pageContext.urlParsed?.search?.error;
  return error ? "用户名或密码错误" : "";
});

onMounted(async () => {
  const response = await fetch("/api/auth/csrf");
  const data = await response.json() as { csrfToken?: string };
  csrfToken.value = data.csrfToken ?? "";
});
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
