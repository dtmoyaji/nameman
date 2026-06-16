import { App } from "./App.ts";

const root = document.getElementById("app");
if (root) {
  const app = new App();
  app.mount(root);
}
