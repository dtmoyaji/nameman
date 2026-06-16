const PORT = Number(process.env.PORT ?? 3456);

import index from "../index.dev.html";

const server = Bun.serve({
  port: PORT,
  routes: {
    "/": index,
  },
  development: {
    hmr: true,
    console: true,
  },
});

console.log(`nameman: http://localhost:${server.port}`);
