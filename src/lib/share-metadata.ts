export function shareMetadata({ title, content, image, url, alt }: {
  title: string; content: string; image: string; url: string; alt: string
}) {
  return { meta: [
    { title }, { name: 'description', content }, { name: 'robots', content: 'noindex,nofollow' },
    { property: 'og:type', content: 'website' }, { property: 'og:locale', content: 'ko_KR' },
    { property: 'og:site_name', content: '어셈블' }, { property: 'og:title', content: title }, { property: 'og:description', content },
    { property: 'og:url', content: url },
    { property: 'og:image', content: image }, { property: 'og:image:type', content: 'image/png' },
    { property: 'og:image:width', content: '1200' }, { property: 'og:image:height', content: '630' }, { property: 'og:image:alt', content: alt },
    { name: 'twitter:card', content: 'summary_large_image' }, { name: 'twitter:title', content: title },
    { name: 'twitter:description', content }, { name: 'twitter:image', content: image }, { name: 'twitter:image:alt', content: alt },
  ] }
}
