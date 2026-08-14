import { createRouter, createWebHistory } from 'vue-router'

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: '/',
      redirect: '/ad-campaign'
    },
    {
      path: '/ad-campaign',
      name: 'ad-campaign',
      component: () => import('@/views/AdCampaign.vue'),
      meta: { title: '广告投放表格生成器' }
    },
    {
      path: '/ad-campaign-embed',
      name: 'ad-campaign-embed',
      component: () => import('@/views/AdCampaign.vue'),
      meta: { title: '广告投放表格生成器', embed: true }
    },
    {
      path: '/video-generation',
      name: 'video-generation',
      component: () => import('@/views/VideoGeneration.vue'),
      meta: { title: 'FFmpeg 视频生成工具' }
    },
    {
      path: '/video-generation-embed',
      name: 'video-generation-embed',
      component: () => import('@/views/VideoGeneration.vue'),
      meta: { title: 'FFmpeg 视频生成工具', embed: true }
    },
    {
      path: '/image-stitch',
      name: 'image-stitch',
      component: () => import('@/views/ImageStitch.vue'),
      meta: { title: '图片拼接素材工具' }
    }
  ]
})

router.beforeEach((to, from, next) => {
  if (to.meta.title) {
    document.title = to.meta.title
  }
  next()
})

export default router
