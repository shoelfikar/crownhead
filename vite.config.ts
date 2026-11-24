import { defineConfig } from 'vite'

// The licenses of the libraries inside the build have to be published with it.
export default defineConfig({ build: { license: { fileName: 'licenses.md' } } })
