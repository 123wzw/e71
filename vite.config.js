import glsl from 'vite-plugin-glsl';

export default {
  plugins: [glsl()],
  server: {
    port: 3000,
    open: true
  }
};
