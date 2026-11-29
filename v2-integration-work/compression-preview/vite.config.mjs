import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
import {fileURLToPath} from 'node:url';
export default defineConfig({
  base:'/A8-Tunnel/',root:fileURLToPath(new URL('.',import.meta.url)),plugins:[react()],
  publicDir:fileURLToPath(new URL('../../public/',import.meta.url)),
  server:{host:'127.0.0.1',port:4180,strictPort:true,fs:{allow:[fileURLToPath(new URL('../..',import.meta.url))]}},
  build:{copyPublicDir:true,outDir:fileURLToPath(new URL('../../docs/',import.meta.url)),emptyOutDir:true},
});
