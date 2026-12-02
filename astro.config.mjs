// @ts-check
import { defineConfig } from 'astro/config';
import cloudflare from '@astrojs/cloudflare';

// Sito statico (pagine pre-generate), servito da Cloudflare Workers come file statici.
export default defineConfig({
  // Indirizzo pubblico del sito, usato per i link canonici e le anteprime social. Impostalo quando avrai il dominio.
  site: process.env.SITE_URL || undefined,
  output: 'static',
  adapter: cloudflare({
    imageService: 'passthrough',     // le immagini sono già ottimizzate (WebP)
    prerenderEnvironment: 'node'     // le pagine si generano in Node: leggono i dati del progetto
  }),
  session: false,                    // nessuna sessione: non serve uno spazio KV su Cloudflare
  devToolbar: { enabled: false },
  build: { inlineStylesheets: 'never' }
});
