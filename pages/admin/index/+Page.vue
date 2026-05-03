<template>
  <div class="space-y-6">
    <section class="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
      <article v-for="metric in metrics" :key="metric.label" class="card border border-[#2b3541] bg-[#1d252e] shadow-sm">
        <div class="card-body">
          <div class="text-sm text-[#aab6c5]">{{ metric.label }}</div>
          <div class="text-3xl font-bold text-[#f5f7fb]">{{ metric.value }}</div>
        </div>
      </article>
    </section>
    <section class="card border border-[#2b3541] bg-[#1d252e] shadow-sm">
      <div class="card-body">
        <h2 class="card-title text-[#f5f7fb]">当前状态</h2>
        <p class="text-sm text-[#c7d2df]">仪表盘已接入真实统计，后续还会继续补操作日志和更多异常处理。</p>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { useData } from "vike-vue/useData";
import type { Data } from "./+data";

const { metrics } = useData<Data>();
</script>
