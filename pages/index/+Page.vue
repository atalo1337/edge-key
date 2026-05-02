<template>
  <div class="space-y-12">
    <section class="grid min-h-[520px] items-center gap-8 rounded-[34px] bg-white px-6 py-12 text-center md:px-12 lg:grid-cols-[1fr_0.9fr] lg:text-left">
      <div class="mx-auto max-w-2xl lg:mx-0">
        <p class="text-sm font-semibold text-[#6e6e73]">{{ site.siteSubtitle || '数字交付，简洁高效。' }}</p>
        <h1 class="mt-3 text-5xl font-semibold leading-tight tracking-normal text-[#1d1d1f] md:text-7xl">
          {{ site.siteName || 'edgeKey' }}
        </h1>
        <p v-if="site.notice" class="mx-auto mt-5 max-w-xl text-lg leading-8 text-[#6e6e73] lg:mx-0">
          {{ site.notice }}
        </p>
        <div class="mt-8 flex flex-wrap justify-center gap-3 lg:justify-start">
          <a href="#products" class="rounded-full bg-[#0071e3] px-6 py-3 text-sm font-semibold text-white hover:bg-[#0077ed]">浏览商品</a>
          <a href="/query" class="rounded-full bg-[#f5f5f7] px-6 py-3 text-sm font-semibold text-[#0071e3] hover:bg-[#ebebed]">查询订单</a>
        </div>
      </div>
      <div class="relative mx-auto aspect-square w-full max-w-[460px] overflow-hidden rounded-[34px] bg-[#f5f5f7]">
        <img class="h-full w-full object-cover" src="../../assets/home-n.png" alt="hero" />
      </div>
    </section>

    <section id="products" class="space-y-6">
      <div class="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <p class="text-sm font-semibold text-[#6e6e73]">商城</p>
          <h2 class="mt-1 text-4xl font-semibold tracking-normal text-[#1d1d1f]">选购商品。</h2>
        </div>
        <div v-if="catalog.categories.length" class="flex flex-wrap gap-2">
          <button class="rounded-full px-4 py-2 text-sm font-medium transition" :class="activeCategoryId === null ? 'bg-[#1d1d1f] text-white' : 'bg-white text-[#1d1d1f]'" @click="activeCategoryId = null">
            全部
          </button>
          <button v-for="category in catalog.categories" :key="category.id" class="rounded-full px-4 py-2 text-sm font-medium transition" :class="activeCategoryId === category.id ? 'bg-[#1d1d1f] text-white' : 'bg-white text-[#1d1d1f]'" @click="activeCategoryId = category.id">
            {{ category.name }}
          </button>
        </div>
      </div>

      <div v-if="filteredProducts.length" class="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
        <article v-for="product in filteredProducts" :key="product.id" class="group overflow-hidden rounded-[30px] bg-white transition duration-300 hover:-translate-y-1">
          <a :href="`/product/${product.slug}`" class="block text-inherit">
            <div class="aspect-[4/3] bg-[#f5f5f7]">
              <img :src="product.coverImage || emptyCoverUrl" :alt="product.name" class="h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]" />
            </div>
            <div class="space-y-3 p-6">
              <div class="flex items-start justify-between gap-4">
                <div>
                  <p class="text-sm text-[#6e6e73]">{{ product.categoryName || '商品' }}</p>
                  <h3 class="mt-1 text-2xl font-semibold tracking-normal text-[#1d1d1f]">{{ product.name }}</h3>
                </div>
                <span class="shrink-0 rounded-full bg-[#f5f5f7] px-3 py-1 text-sm font-semibold text-[#1d1d1f]">{{ formatCents(product.price) }}</span>
              </div>
              <p class="line-clamp-2 min-h-12 text-sm leading-6 text-[#6e6e73]">{{ product.subtitle }}</p>
              <span class="inline-flex text-sm font-semibold text-[#0071e3]">查看详情</span>
            </div>
          </a>
        </article>
      </div>

      <div v-else class="rounded-[30px] bg-white p-10 text-center text-[#6e6e73]">
        暂无可售商品。
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import { useData } from "vike-vue/useData";
import { formatCents } from "../../lib/utils/money";
import emptyCoverUrl from "../../assets/empty.jpg";
import type { Data } from "./+data";

const { site, catalog } = useData<Data>();
const activeCategoryId = ref<number | null>(null);
const filteredProducts = computed(() => {
  if (activeCategoryId.value === null) {
    return catalog.products;
  }

  return catalog.products.filter((product) => product.categoryId === activeCategoryId.value);
});
</script>
