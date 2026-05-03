<template>
  <div class="admin-login-page flex min-h-screen items-center justify-center px-4">
    <section class="admin-login-card w-full max-w-md">
      <div class="space-y-4">
        <div>
          <p class="text-sm uppercase tracking-[0.2em] text-[#4f7cff]">EdgeKey Admin</p>
          <h1 class="mt-3 text-3xl font-semibold text-white">后台登录</h1>
        </div>
        <p class="text-sm leading-7 text-slate-300">
          使用管理员账号登录后台，进行商品、库存、订单和支付配置管理。
        </p>
        <div v-if="errorMsg" class="alert alert-error text-sm">{{ errorMsg }}</div>
        <form class="space-y-4" method="post" action="/api/auth/callback/admin-credentials?callbackUrl=/admin">
          <input type="hidden" name="csrfToken" :value="csrfToken" />
          <label class="flex flex-col gap-1.5">
            <span class="text-sm font-medium text-slate-200">用户名</span>
            <input name="username" class="admin-login-input" autocomplete="username" placeholder="admin" required />
          </label>
          <label class="flex flex-col gap-1.5">
            <span class="text-sm font-medium text-slate-200">密码</span>
            <input name="password" type="password" class="admin-login-input" autocomplete="current-password" placeholder="请输入密码" required />
          </label>
          <AppButton type="submit" variant="primary" :loading="loading" :disabled="!csrfToken" block>
            登录后台
          </AppButton>
        </form>
        <div class="rounded-2xl bg-black/20 p-3 text-xs leading-6 text-slate-300">
          首次初始化完成后，请立即前往“个人资料”修改管理员密码。
        </div>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from "vue";
import AppButton from "../../../components/AppButton.vue";

const csrfToken = ref("");
const loading = ref(true);
const errorMsg = ref("");

const ERROR_MAP: Record<string, string> = {
  CredentialsSignin: "用户名或密码错误",
  password_upgrade_failed: "登录成功但密码升级失败，请重置密码后重试",
};

onMounted(async () => {
  const params = new URLSearchParams(location.search);
  const code = params.get("code") ?? params.get("error");
  if (code) errorMsg.value = ERROR_MAP[code] ?? "登录失败，请重试";
  try {
    const response = await fetch("/api/auth/csrf", {
      credentials: "same-origin",
    });
    const data = (await response.json()) as { csrfToken?: string };
    csrfToken.value = data.csrfToken ?? "";
  } finally {
    loading.value = false;
  }
});
</script>

<style scoped>
.admin-login-page {
  background:
    radial-gradient(circle at top left, rgb(40 72 170 / 0.24), transparent 34rem),
    #111820;
}

.admin-login-card {
  border-radius: 18px;
  border: 1px solid rgb(255 255 255 / 0.06);
  background: #1b222a;
  box-shadow: 0 24px 80px rgb(0 0 0 / 0.32);
  padding: 2.25rem;
}

.admin-login-input {
  width: 100%;
  height: 3.25rem;
  border-radius: 12px;
  border: 1px solid rgb(148 163 184 / 0.42);
  background: #ffffff;
  color: #111827;
  padding: 0 1rem;
  font-size: 1rem;
  line-height: 1.5;
  outline: none;
  caret-color: #0071e3;
  box-shadow: inset 0 1px 2px rgb(15 23 42 / 0.08);
}

.admin-login-input::placeholder {
  color: #64748b;
}

.admin-login-input:focus {
  border-color: #7dd3fc;
  box-shadow: 0 0 0 4px rgb(125 211 252 / 0.24);
}
</style>
