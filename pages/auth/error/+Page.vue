<template>
  <main class="min-h-screen bg-[#f5f5f7] px-6 py-16 text-[#1d1d1f]">
    <section class="mx-auto max-w-xl rounded-[30px] bg-white p-8 shadow-sm">
      <p class="text-sm font-semibold text-[#6e6e73]">认证提示</p>
      <h1 class="mt-3 text-3xl font-semibold tracking-normal">登录暂时没有完成</h1>
      <p class="mt-4 leading-7 text-[#424245]">
        可能是账号密码不正确、认证密钥未配置，或线上数据库还没执行最新迁移。请返回对应入口重新登录。
      </p>
      <div class="mt-6 flex flex-wrap gap-3">
        <a class="rounded-full bg-[#0071e3] px-5 py-2 text-sm font-semibold text-white" href="/auth/login">用户登录</a>
        <a class="rounded-full border border-[#d2d2d7] px-5 py-2 text-sm font-semibold text-[#1d1d1f]" href="/admin/login">后台登录</a>
      </div>
    </section>
  </main>
</template>
