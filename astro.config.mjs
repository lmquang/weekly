// @ts-check
import { defineConfig } from 'astro/config';
import mdx from '@astrojs/mdx';
import tailwindcss from '@tailwindcss/vite';

function rehypeLazyImages() {
  return (tree) => {
    const visit = (node) => {
      if (node.type === 'element' && node.tagName === 'img') {
        node.properties = {
          ...node.properties,
          loading: 'lazy',
          decoding: 'async',
          fetchpriority: 'low',
          className: [...(node.properties?.className ?? []), 'lazy-image'],
        };
      }

      if (node.children) {
        node.children.forEach(visit);
      }
    };

    visit(tree);
  };
}

// https://astro.build/config
export default defineConfig({
  site: 'https://techmemo.cc',
  server: {
    host: true,
    port: parseInt(process.env.PORT || '4321'),
    allowedHosts: true,
  },
  integrations: [mdx()],
  markdown: {
    rehypePlugins: [rehypeLazyImages],
  },
  vite: {
    plugins: [tailwindcss()],
    server: {
      proxy: {
        '/api': 'http://127.0.0.1:8788',
      },
    },
  }
});
