/**
 * Maps the `data-page` value on a page's body to the function that renders it.
 *
 * Kept apart from main.js so the build can run the very same controllers to
 * write each page's content into its HTML. Modules load on demand, so a visitor
 * only downloads the code for the page they opened.
 */

export const PAGE_CONTROLLERS = {
  home: () => import('./render-home.js').then((module) => module.initHomePage()),
  about: () => import('./render-about.js').then((module) => module.initAboutPage()),
  services: () => import('./render-services.js').then((module) => module.initServicesPage()),
  'service-detail': () => import('./render-services.js').then((module) => module.initServiceDetailPage()),
  blogs: () => import('./render-blogs.js').then((module) => module.initBlogsPage()),
  'blog-post': () => import('./render-blogs.js').then((module) => module.initBlogPostPage()),
  courses: () => import('./render-courses.js').then((module) => module.initCoursesPage()),
  'course-detail': () => import('./render-courses.js').then((module) => module.initCourseDetailPage()),
  'open-source': () => import('./render-open-source.js').then((module) => module.initOpenSourcePage()),
  'open-source-detail': () => import('./render-open-source.js').then((module) => module.initRepositoryDetailPage()),
  contact: () => import('./render-contact.js').then((module) => module.initContactPage()),
  videos: () => import('./render-videos.js').then((module) => module.initVideosPage()),
  links: () => import('./render-links.js').then((module) => module.initLinksPage()),
  'clear-cache': () => import('./render-clear-cache.js').then((module) => module.initClearCachePage())
};
