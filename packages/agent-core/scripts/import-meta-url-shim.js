// Injetado pelo esbuild (ver build-exe.mjs) só na build empacotada
// (--format=cjs, pro pkg). CJS não tem import.meta.url — depois de
// bundlar tudo num arquivo só, o __filename do bundle É a resposta certa
// pra tudo que antes usava import.meta.url pra achar "onde estou" (o
// código sempre usava isso só pra achar a raiz do pacote a partir de um
// arquivo — depois do bundle só existe um arquivo, então isso continua
// correto). `__filename` aqui é o global de módulo do CJS, injetado pelo
// wrapper do Node — sempre existe em código empacotado com format: 'cjs'.
import { pathToFileURL } from 'node:url'
export const import_meta_url = pathToFileURL(__filename).href
